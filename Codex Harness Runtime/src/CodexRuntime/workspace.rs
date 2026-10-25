use std::fs;
use std::path::{Component, Path, PathBuf};

use codex_harness_runtime::{ExecutionLease, TicketService};

use super::error::{CodexRuntimeError, CodexRuntimeResult};

/// Validated workspace root resolved only through the runtime mapping boundary.
///
/// This phase does not productize WorkspaceIsolation. Validation rules:
/// - Absolute UTF-8 path from the lease hint (no `.` / `..` components)
/// - Matches the ticket's durable `workspace_hint` via Ticketing API
/// - **Every** path component is a non-symlink (walked with `symlink_metadata`)
/// - Absolute persisted path equals `canonicalize` (rejects symlink escape /
///   noncanonical / unresolved paths)
/// - Final path is a real directory
///
/// Missing, mismatched, symlink-escaped, or unavailable mappings fail closed;
/// the caller retains the lease and fails startup.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ValidatedWorkspaceMapping {
    root: PathBuf,
}

impl ValidatedWorkspaceMapping {
    pub fn root(&self) -> &Path {
        &self.root
    }

    /// Resolve a lease's `workspace_hint` against Ticketing's stored mapping.
    pub fn resolve_for_lease(
        tickets: &TicketService,
        lease: &ExecutionLease,
    ) -> CodexRuntimeResult<Self> {
        let hint = lease.workspace_hint.trim();
        if hint.is_empty() {
            return Err(CodexRuntimeError::WorkspaceMapping(
                "lease workspace_hint is empty".into(),
            ));
        }
        let path = Path::new(hint);
        if !path.is_absolute() {
            return Err(CodexRuntimeError::WorkspaceMapping(format!(
                "workspace_hint must be absolute: {hint}"
            )));
        }

        let live_hint = tickets
            .workspace_hint_for_ticket(&lease.ticket_id)
            .map_err(|e| CodexRuntimeError::Ticketing(e.to_string()))?;
        match live_hint {
            None => {
                return Err(CodexRuntimeError::WorkspaceMapping(format!(
                    "ticket {} has no workspace mapping; cannot recover lease",
                    lease.ticket_id
                )));
            }
            Some(live) if live != hint => {
                return Err(CodexRuntimeError::WorkspaceMapping(format!(
                    "lease workspace_hint mismatch with ticket mapping (lease={hint}, ticket={live})"
                )));
            }
            Some(_) => {}
        }

        reject_symlink_components(path)?;

        let canonical = fs::canonicalize(path).map_err(|e| {
            CodexRuntimeError::WorkspaceMapping(format!(
                "workspace unavailable / unresolved at {hint}: {e}"
            ))
        })?;
        if canonical.as_path() != path {
            return Err(CodexRuntimeError::WorkspaceMapping(format!(
                "workspace path is noncanonical or symlink-escaped \
                 (persisted={hint}, canonical={})",
                canonical.display()
            )));
        }

        match fs::symlink_metadata(path) {
            Err(e) => {
                return Err(CodexRuntimeError::WorkspaceMapping(format!(
                    "workspace unavailable at {hint}: {e}"
                )));
            }
            Ok(meta) if meta.file_type().is_symlink() => {
                return Err(CodexRuntimeError::WorkspaceMapping(format!(
                    "workspace root is a symlink (symlink-escaped): {hint}"
                )));
            }
            Ok(meta) if meta.is_dir() => {}
            Ok(_) => {
                return Err(CodexRuntimeError::WorkspaceMapping(format!(
                    "workspace root is not a directory: {hint}"
                )));
            }
        }

        Ok(Self {
            root: path.to_path_buf(),
        })
    }
}

/// Fail closed if any path component is a symlink (not only the final leaf).
fn reject_symlink_components(path: &Path) -> CodexRuntimeResult<()> {
    let mut cur = PathBuf::new();
    for component in path.components() {
        match component {
            Component::CurDir | Component::ParentDir => {
                return Err(CodexRuntimeError::WorkspaceMapping(format!(
                    "workspace path must not contain '.' or '..': {}",
                    path.display()
                )));
            }
            other => {
                cur.push(other.as_os_str());
                match fs::symlink_metadata(&cur) {
                    Err(e) => {
                        return Err(CodexRuntimeError::WorkspaceMapping(format!(
                            "workspace path component unavailable at {}: {e}",
                            cur.display()
                        )));
                    }
                    Ok(meta) if meta.file_type().is_symlink() => {
                        return Err(CodexRuntimeError::WorkspaceMapping(format!(
                            "workspace path component is a symlink (symlink-escaped): {}",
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
