use codex_harness_runtime::TicketingError;
use thiserror::Error;

pub type ToolHarnessResult<T> = Result<T, ToolHarnessError>;

#[derive(Debug, Error, Clone, PartialEq, Eq)]
pub enum ToolHarnessError {
    #[error("not bound / no trusted session")]
    NotBound,
    #[error("context spoof denied")]
    ContextSpoofDenied,
    #[error("review gate closed or ticket blocked")]
    ReviewGateClosed,
    #[error("ticket is resolved or withdrawn")]
    TicketTerminal,
    #[error("workspace mapping missing")]
    MissingWorkspaceMapping,
    #[error("workspace isolation not Ready / writes denied: {0}")]
    WorkspaceNotWritable(String),
    #[error("ticketing mapping disagrees with isolation worktree root")]
    WorkspaceMappingMismatch,
    #[error("model must not supply identity or root fields")]
    ModelSuppliedAuthority,
    #[error("execution lease held or stale: {0}")]
    ExecutionLease(String),
    #[error("audit persist failed at {phase}: {detail}")]
    AuditPersistFailed { phase: String, detail: String },
    /// Intent was committed but a later pre-effect audit failed, and a terminal
    /// known-clean denial could not be durably recorded. Callers must recover
    /// by inspecting audits for `call_id`; do not treat as recorded denial.
    #[error("unresolved after Intent (call_id={call_id}): {detail}; terminal denial not recorded")]
    UnresolvedAfterIntent { call_id: String, detail: String },
    #[error("ticketing: {0}")]
    Ticketing(String),
    #[error("patch preview failed: {0}")]
    Preview(String),
}

impl From<TicketingError> for ToolHarnessError {
    fn from(value: TicketingError) -> Self {
        match value {
            TicketingError::NotBound => ToolHarnessError::NotBound,
            TicketingError::ContextSpoofDenied => ToolHarnessError::ContextSpoofDenied,
            TicketingError::ReviewGateClosed => ToolHarnessError::ReviewGateClosed,
            TicketingError::ExecutionLeaseHeld(d) | TicketingError::ExecutionLeaseStale(d) => {
                ToolHarnessError::ExecutionLease(d)
            }
            TicketingError::WorkspaceMapping(_) => ToolHarnessError::MissingWorkspaceMapping,
            TicketingError::AuditPersistFailed(detail) => ToolHarnessError::AuditPersistFailed {
                phase: "unknown".into(),
                detail,
            },
            other => ToolHarnessError::Ticketing(other.to_string()),
        }
    }
}
