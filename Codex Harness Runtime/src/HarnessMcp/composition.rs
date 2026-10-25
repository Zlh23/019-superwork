use std::sync::Arc;

use codex_harness_codex_runtime::{CodexRuntime, RuntimeConfig, StartupResult};
use codex_harness_patch_application::ToolHarness;
use codex_harness_runtime::TicketService;
use codex_harness_workspace_isolation::{WorkspaceIsolationConfig, WorkspaceIsolationService};

use crate::config::HarnessMcpConfig;
use crate::error::{HarnessMcpError, HarnessMcpResult};

/// Process-owned composition: CodexRuntime lock + Ticketing + Isolation + ToolHarness.
///
/// Opened only from operator [`HarnessMcpConfig`] — never from model cwd.
pub struct HarnessMcpRuntime {
    /// Retains the instance lock for process lifetime.
    _codex_runtime: CodexRuntime,
    tickets: TicketService,
    isolation: Arc<WorkspaceIsolationService>,
    tools: ToolHarness,
}

impl HarnessMcpRuntime {
    /// Start CodexRuntime (lease recovery), then open shared services.
    ///
    /// Operator roots are validated (absolute, no `.`/`..`, no symlink
    /// components, mutually disjoint) and missing managed/data dirs are created
    /// **before** any SQLite or instance-lock open.
    pub fn open(config: HarnessMcpConfig) -> HarnessMcpResult<(Self, StartupResult)> {
        let config = config.validate_and_prepare()?;

        let (codex_runtime, startup) =
            CodexRuntime::start(RuntimeConfig::new(config.data_dir.clone()))
                .map_err(|e| HarnessMcpError::CodexRuntime(e.to_string()))?;

        let tickets = TicketService::open(&config.data_dir)
            .map_err(|e| HarnessMcpError::Ticketing(e.to_string()))?;

        let isolation = Arc::new(
            WorkspaceIsolationService::open(
                WorkspaceIsolationConfig {
                    repository_root: config.repository_root,
                    managed_worktree_root: config.managed_worktree_root,
                    data_dir: config.data_dir.join("workspaces"),
                    default_baseline_ref: config.default_baseline_ref,
                    git_timeout: config.git_timeout,
                },
                TicketService::open(&config.data_dir)
                    .map_err(|e| HarnessMcpError::Ticketing(e.to_string()))?,
            )
            .map_err(|e| HarnessMcpError::WorkspaceIsolation(e.to_string()))?,
        );

        let tools = ToolHarness::new(
            TicketService::open(&config.data_dir)
                .map_err(|e| HarnessMcpError::Ticketing(e.to_string()))?,
            Arc::clone(&isolation),
        );

        Ok((
            Self {
                _codex_runtime: codex_runtime,
                tickets,
                isolation,
                tools,
            },
            startup,
        ))
    }

    pub fn tickets(&self) -> &TicketService {
        &self.tickets
    }

    pub fn isolation(&self) -> &Arc<WorkspaceIsolationService> {
        &self.isolation
    }

    pub fn tools(&self) -> &ToolHarness {
        &self.tools
    }
}
