use std::path::PathBuf;

/// Narrow startup configuration for the recovery core.
///
/// No network bind / MCP listen address in this phase.
#[derive(Debug, Clone)]
pub struct RuntimeConfig {
    /// Ticketing SQLite data directory (also hosts the instance lock file).
    pub data_dir: PathBuf,
}

impl RuntimeConfig {
    pub fn new(data_dir: impl Into<PathBuf>) -> Self {
        Self {
            data_dir: data_dir.into(),
        }
    }
}

/// Explicit startup outcome — never silently "ready" while leases remain.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StartupResult {
    /// Call ids whose freeze + UnknownFrozen Result + lease delete all confirmed.
    pub reconciled_call_ids: Vec<String>,
    /// Workspace roots that hold a confirmed durable freeze marker after recovery.
    pub frozen_workspaces: Vec<PathBuf>,
}

impl StartupResult {
    pub fn empty() -> Self {
        Self {
            reconciled_call_ids: Vec::new(),
            frozen_workspaces: Vec::new(),
        }
    }

    pub fn is_clean(&self) -> bool {
        self.reconciled_call_ids.is_empty() && self.frozen_workspaces.is_empty()
    }
}
