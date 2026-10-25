use std::fs;
use std::path::{Component, Path, PathBuf};

use crate::error::{PatchApplicationError, PatchApplicationResult};

/// Default protected relative path prefixes (POSIX components from workspace root).
pub const DEFAULT_PROTECTED_PREFIXES: &[&str] = &[
    ".git",
    ".Alpha_Workspace",
    ".harness-patch-staging",
    ".harness-patch-journal",
];

#[derive(Debug, Clone)]
pub struct PathPolicy {
    pub protected_prefixes: Vec<String>,
}

impl Default for PathPolicy {
    fn default() -> Self {
        Self {
            protected_prefixes: DEFAULT_PROTECTED_PREFIXES
                .iter()
                .map(|s| (*s).to_string())
                .collect(),
        }
    }
}

#[derive(Debug, Clone)]
pub struct ResolvedTarget {
    /// Relative path using `/` separators for evidence.
    pub relative_display: String,
    /// Absolute canonicalized path (file may not exist yet for Add).
    pub absolute: PathBuf,
    /// Absolute parent directory (must already exist).
    pub parent: PathBuf,
}

/// Resolve a patch-relative path under a trusted workspace root.
///
/// Rejects absolute paths, `..` traversal, symlink escapes, protected prefixes,
/// and non-regular existing targets. Does **not** create parent directories.
pub fn resolve_target(
    workspace_root: &Path,
    relative: &Path,
    policy: &PathPolicy,
    for_create: bool,
) -> PatchApplicationResult<ResolvedTarget> {
    if relative.is_absolute() {
        return Err(PatchApplicationError::AbsolutePath(format!(
            "{}",
            relative.display()
        )));
    }
    for comp in relative.components() {
        match comp {
            Component::ParentDir => {
                return Err(PatchApplicationError::PathTraversal(format!(
                    "{}",
                    relative.display()
                )));
            }
            Component::RootDir | Component::Prefix(_) => {
                return Err(PatchApplicationError::AbsolutePath(format!(
                    "{}",
                    relative.display()
                )));
            }
            Component::CurDir => {
                return Err(PatchApplicationError::PathTraversal(format!(
                    "'.' component not allowed: {}",
                    relative.display()
                )));
            }
            Component::Normal(os) => {
                let s = os.to_string_lossy();
                if s.contains('\0') {
                    return Err(PatchApplicationError::InvalidPatchSyntax(format!(
                        "NUL in path: {}",
                        relative.display()
                    )));
                }
            }
        }
    }

    let relative_display = relative
        .components()
        .map(|c| c.as_os_str().to_string_lossy())
        .collect::<Vec<_>>()
        .join("/");

    if relative_display.is_empty() {
        return Err(PatchApplicationError::InvalidPatchSyntax(
            "empty target path".into(),
        ));
    }

    for prefix in &policy.protected_prefixes {
        if relative_display == *prefix || relative_display.starts_with(&format!("{prefix}/")) {
            return Err(PatchApplicationError::ProtectedPath(relative_display));
        }
    }

    let root_canon = fs::canonicalize(workspace_root).map_err(|e| {
        PatchApplicationError::Io(format!(
            "canonicalize workspace root {}: {e}",
            workspace_root.display()
        ))
    })?;

    let joined = root_canon.join(relative);
    let parent = joined
        .parent()
        .ok_or_else(|| PatchApplicationError::MissingParentDirectory(relative_display.clone()))?;

    // Parent must exist already (no mkdir in this phase).
    let parent_meta = fs::symlink_metadata(parent)
        .map_err(|_| PatchApplicationError::MissingParentDirectory(relative_display.clone()))?;
    if parent_meta.file_type().is_symlink() {
        return Err(PatchApplicationError::SymlinkEscape(format!(
            "parent is symlink: {relative_display}"
        )));
    }
    if !parent_meta.is_dir() {
        return Err(PatchApplicationError::MissingParentDirectory(
            relative_display.clone(),
        ));
    }
    let parent_canon = fs::canonicalize(parent).map_err(|e| {
        PatchApplicationError::Io(format!("canonicalize parent of {relative_display}: {e}"))
    })?;
    if !is_within(&root_canon, &parent_canon) {
        return Err(PatchApplicationError::SymlinkEscape(format!(
            "parent escapes root: {relative_display}"
        )));
    }

    // Walk each component under root without following symlinks for intermediate dirs.
    let mut cursor = root_canon.clone();
    let comps: Vec<_> = relative.components().collect();
    for (idx, comp) in comps.iter().enumerate() {
        let Component::Normal(name) = comp else {
            return Err(PatchApplicationError::PathTraversal(
                relative_display.clone(),
            ));
        };
        let next = cursor.join(name);
        let is_last = idx + 1 == comps.len();
        match fs::symlink_metadata(&next) {
            Ok(meta) => {
                if meta.file_type().is_symlink() {
                    return Err(PatchApplicationError::SymlinkEscape(
                        relative_display.clone(),
                    ));
                }
                if is_last {
                    if for_create {
                        return Err(PatchApplicationError::TargetExists(
                            relative_display.clone(),
                        ));
                    }
                    if !meta.is_file() {
                        return Err(PatchApplicationError::UnsupportedFileType(format!(
                            "{relative_display} is not a regular file"
                        )));
                    }
                } else if !meta.is_dir() {
                    return Err(PatchApplicationError::UnsupportedFileType(format!(
                        "intermediate component not a directory: {relative_display}"
                    )));
                }
                cursor = next;
            }
            Err(_) if is_last && for_create => {
                cursor = next;
            }
            Err(_) if is_last => {
                return Err(PatchApplicationError::TargetMissing(
                    relative_display.clone(),
                ));
            }
            Err(_) => {
                return Err(PatchApplicationError::MissingParentDirectory(
                    relative_display.clone(),
                ));
            }
        }
    }

    if !is_within(&root_canon, &cursor) && cursor.exists() {
        return Err(PatchApplicationError::SymlinkEscape(
            relative_display.clone(),
        ));
    }
    // For create, ensure final path string is still under root (lexical).
    if !cursor.starts_with(&root_canon) {
        return Err(PatchApplicationError::SymlinkEscape(
            relative_display.clone(),
        ));
    }

    Ok(ResolvedTarget {
        relative_display,
        absolute: cursor,
        parent: parent_canon,
    })
}

fn is_within(root: &Path, candidate: &Path) -> bool {
    candidate.starts_with(root)
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn rejects_absolute_and_dotdot() {
        let dir = tempdir().unwrap();
        let policy = PathPolicy::default();
        assert!(matches!(
            resolve_target(dir.path(), Path::new("/etc/passwd"), &policy, true),
            Err(PatchApplicationError::AbsolutePath(_))
        ));
        assert!(matches!(
            resolve_target(dir.path(), Path::new("../x"), &policy, true),
            Err(PatchApplicationError::PathTraversal(_))
        ));
    }
}
