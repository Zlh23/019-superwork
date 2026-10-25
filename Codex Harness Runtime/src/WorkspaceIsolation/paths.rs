use std::fs;
use std::path::{Component, Path, PathBuf};

use crate::error::{WorkspaceIsolationError, WorkspaceIsolationResult};

/// Ticket IDs used as path keys: alphanumeric, underscore, hyphen only.
pub fn validate_ticket_id_for_path(ticket_id: &str) -> WorkspaceIsolationResult<()> {
    if ticket_id.is_empty() || ticket_id.len() > 128 {
        return Err(WorkspaceIsolationError::InvalidTicket(
            "ticket id empty or too long for path key".into(),
        ));
    }
    if !ticket_id
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
    {
        return Err(WorkspaceIsolationError::InvalidTicket(format!(
            "ticket id has unsafe path characters: {ticket_id}"
        )));
    }
    if ticket_id.contains("..") {
        return Err(WorkspaceIsolationError::PathEscape(format!(
            "ticket id traversal: {ticket_id}"
        )));
    }
    Ok(())
}

/// Generate a managed worktree destination under `managed_root`, keyed by ticket id.
/// Never accepts a model-controlled destination path.
pub fn worktree_destination(
    managed_root: &Path,
    ticket_id: &str,
) -> WorkspaceIsolationResult<PathBuf> {
    validate_ticket_id_for_path(ticket_id)?;
    Ok(managed_root.join(ticket_id))
}

/// Require absolute path with no `.` / `..`, every component non-symlink, equals canonicalize
/// when the path exists. Missing leaf is allowed when `must_exist` is false (parent must exist).
pub fn validate_canonical_root(
    path: &Path,
    must_exist: bool,
    label: &str,
) -> WorkspaceIsolationResult<PathBuf> {
    if !path.is_absolute() {
        return Err(WorkspaceIsolationError::UnsafePath(format!(
            "{label} must be absolute: {}",
            path.display()
        )));
    }
    for comp in path.components() {
        match comp {
            Component::CurDir | Component::ParentDir => {
                return Err(WorkspaceIsolationError::PathEscape(format!(
                    "{label} must not contain '.' or '..': {}",
                    path.display()
                )));
            }
            _ => {}
        }
    }

    reject_symlink_components_existing_prefix(path)?;

    if must_exist {
        let meta = fs::symlink_metadata(path).map_err(|e| {
            WorkspaceIsolationError::UnsafePath(format!(
                "{label} unavailable at {}: {e}",
                path.display()
            ))
        })?;
        if meta.file_type().is_symlink() {
            return Err(WorkspaceIsolationError::PathEscape(format!(
                "{label} is a symlink: {}",
                path.display()
            )));
        }
        if !meta.is_dir() {
            return Err(WorkspaceIsolationError::UnsafePath(format!(
                "{label} is not a directory: {}",
                path.display()
            )));
        }
        let canonical = fs::canonicalize(path).map_err(|e| {
            WorkspaceIsolationError::PathEscape(format!(
                "{label} canonicalize failed at {}: {e}",
                path.display()
            ))
        })?;
        if canonical.as_path() != path {
            return Err(WorkspaceIsolationError::PathEscape(format!(
                "{label} noncanonical or symlink-escaped (persisted={}, canonical={})",
                path.display(),
                canonical.display()
            )));
        }
        Ok(path.to_path_buf())
    } else {
        // Destination must not exist yet; parent must be a safe directory.
        if path.exists() {
            return Err(WorkspaceIsolationError::DestinationOccupied(format!(
                "{}",
                path.display()
            )));
        }
        let parent = path.parent().ok_or_else(|| {
            WorkspaceIsolationError::UnsafePath(format!(
                "{label} has no parent: {}",
                path.display()
            ))
        })?;
        validate_canonical_root(parent, true, &format!("{label} parent"))?;
        Ok(path.to_path_buf())
    }
}

/// Fail closed if any existing path component is a symlink.
fn reject_symlink_components_existing_prefix(path: &Path) -> WorkspaceIsolationResult<()> {
    let mut cur = PathBuf::new();
    for component in path.components() {
        match component {
            Component::CurDir | Component::ParentDir => {
                return Err(WorkspaceIsolationError::PathEscape(format!(
                    "path must not contain '.' or '..': {}",
                    path.display()
                )));
            }
            other => {
                cur.push(other.as_os_str());
                match fs::symlink_metadata(&cur) {
                    Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
                        // Remaining suffix need not exist yet.
                        break;
                    }
                    Err(e) => {
                        return Err(WorkspaceIsolationError::UnsafePath(format!(
                            "path component unavailable at {}: {e}",
                            cur.display()
                        )));
                    }
                    Ok(meta) if meta.file_type().is_symlink() => {
                        return Err(WorkspaceIsolationError::PathEscape(format!(
                            "path component is a symlink: {}",
                            cur.display()
                        )));
                    }
                    Ok(_) => {}
                }
            }
        }
    }
    Ok(())
}

/// Ensure managed worktree root is not inside (or equal to) the repository root,
/// and repository is not inside managed (overlap either direction).
pub fn assert_managed_outside_repo(repo: &Path, managed: &Path) -> WorkspaceIsolationResult<()> {
    if managed == repo {
        return Err(WorkspaceIsolationError::Config(
            "managed_worktree_root must not equal repository_root".into(),
        ));
    }
    if managed.starts_with(repo) {
        return Err(WorkspaceIsolationError::Config(
            "managed_worktree_root must not be inside repository_root \
             (would pollute main checkout)"
                .into(),
        ));
    }
    if repo.starts_with(managed) {
        return Err(WorkspaceIsolationError::Config(
            "repository_root must not be inside managed_worktree_root".into(),
        ));
    }
    Ok(())
}

/// Reject equal paths or either path containing the other.
pub fn assert_paths_disjoint(
    a: &Path,
    a_label: &str,
    b: &Path,
    b_label: &str,
) -> WorkspaceIsolationResult<()> {
    if a == b {
        return Err(WorkspaceIsolationError::Config(format!(
            "{a_label} must not equal {b_label}"
        )));
    }
    if a.starts_with(b) {
        return Err(WorkspaceIsolationError::Config(format!(
            "{a_label} must not be inside {b_label}"
        )));
    }
    if b.starts_with(a) {
        return Err(WorkspaceIsolationError::Config(format!(
            "{b_label} must not be inside {a_label}"
        )));
    }
    Ok(())
}

/// Validate an operator directory root **before** creating anything under a
/// missing leaf: absolute, no `.`/`..`, no existing symlink components.
///
/// If the path already exists, it must be a non-symlink directory equal to its
/// canonicalize. If missing, the deepest existing ancestor must be a safe
/// directory; then `create_dir_all` is used and the result is re-validated.
///
/// Callers must invoke this **before** opening SQLite / lock files so rejected
/// symlink or relative configs never touch external targets.
pub fn prepare_operator_directory(path: &Path, label: &str) -> WorkspaceIsolationResult<PathBuf> {
    if !path.is_absolute() {
        return Err(WorkspaceIsolationError::UnsafePath(format!(
            "{label} must be absolute: {}",
            path.display()
        )));
    }
    for comp in path.components() {
        match comp {
            Component::CurDir | Component::ParentDir => {
                return Err(WorkspaceIsolationError::PathEscape(format!(
                    "{label} must not contain '.' or '..': {}",
                    path.display()
                )));
            }
            _ => {}
        }
    }

    // Reject symlink components on any existing prefix **before** create_dir_all.
    reject_symlink_components_existing_prefix(path)?;

    if path.exists() {
        return validate_canonical_root(path, true, label);
    }

    let ancestor = deepest_existing_ancestor(path).ok_or_else(|| {
        WorkspaceIsolationError::UnsafePath(format!(
            "{label} has no existing ancestor: {}",
            path.display()
        ))
    })?;
    validate_canonical_root(&ancestor, true, &format!("{label} ancestor"))?;

    fs::create_dir_all(path).map_err(|e| {
        WorkspaceIsolationError::UnsafePath(format!(
            "{label} create_dir_all failed at {}: {e}",
            path.display()
        ))
    })?;

    validate_canonical_root(path, true, label)
}

/// Deepest existing path prefix of `path` (must be absolute).
fn deepest_existing_ancestor(path: &Path) -> Option<PathBuf> {
    let mut cur = PathBuf::new();
    let mut last_existing = None;
    for component in path.components() {
        cur.push(component.as_os_str());
        match fs::symlink_metadata(&cur) {
            Ok(_) => last_existing = Some(cur.clone()),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => break,
            Err(_) => break,
        }
    }
    last_existing
}
