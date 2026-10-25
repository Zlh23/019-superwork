use std::path::PathBuf;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use time::OffsetDateTime;

pub type WorkspaceId = String;
pub type TicketId = String;

/// Ready for ToolHarness writes, or frozen after unknown side effects.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WorkspaceState {
    /// Creation in progress; not yet mapped. Not writable.
    Creating,
    /// Successfully created and mapped. Writable unless PatchApplication freeze.
    Ready,
    /// Partial / unknown `git worktree add` (or dirt proof failed). Blocking; no auto-clean.
    BlockedPartial,
    /// Workspace marked frozen-unknown (writes denied via freeze / status).
    FrozenUnknown,
}

/// Operator-configured roots. Model never supplies the worktree destination.
#[derive(Debug, Clone)]
pub struct WorkspaceIsolationConfig {
    /// Canonical Git repository root (main checkout). Absolute, non-symlink.
    pub repository_root: PathBuf,
    /// Managed parent directory for generated worktrees (outside the main checkout).
    pub managed_worktree_root: PathBuf,
    /// Durable SQLite manifest directory.
    pub data_dir: PathBuf,
    /// Default baseline ref when caller omits one (resolved to a commit hash).
    pub default_baseline_ref: String,
    /// Bound on each Git subprocess (kill on expiry). This phase has no async cancel token.
    pub git_timeout: Duration,
}

impl WorkspaceIsolationConfig {
    pub fn with_defaults(
        repository_root: PathBuf,
        managed_worktree_root: PathBuf,
        data_dir: PathBuf,
    ) -> Self {
        Self {
            repository_root,
            managed_worktree_root,
            data_dir,
            default_baseline_ref: "HEAD".into(),
            git_timeout: Duration::from_secs(60),
        }
    }
}

/// Durable workspace manifest row (narrow public view).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct WorkspaceRecord {
    pub workspace_id: WorkspaceId,
    pub ticket_id: TicketId,
    pub baseline_commit: String,
    pub repository_root: PathBuf,
    pub worktree_root: PathBuf,
    pub created_at: OffsetDateTime,
    pub state: WorkspaceState,
    /// Diagnostic text retained on BlockedPartial / FrozenUnknown (no secrets).
    pub evidence: Option<String>,
}

/// Status snapshot returned by [`crate::WorkspaceIsolationService::status`].
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct WorkspaceStatus {
    pub record: WorkspaceRecord,
    /// True when a PatchApplication freeze marker is present under the worktree.
    pub freeze_marker_present: bool,
    /// True when ToolHarness writes must be denied (FrozenUnknown or freeze marker).
    pub writes_denied: bool,
}
