use thiserror::Error;

pub type CodexRuntimeResult<T> = Result<T, CodexRuntimeError>;

#[derive(Debug, Error, Clone, PartialEq, Eq)]
pub enum CodexRuntimeError {
    #[error("another CodexRuntime instance holds the process lock: {0}")]
    InstanceLockHeld(String),
    #[error("failed to acquire CodexRuntime instance lock: {0}")]
    InstanceLockIo(String),
    #[error("ticketing error during startup: {0}")]
    Ticketing(String),
    #[error(
        "startup reconciliation failed for call_id={call_id} ticket={ticket_id}: {detail}; lease retained"
    )]
    LeaseReconciliationFailed {
        call_id: String,
        ticket_id: String,
        detail: String,
    },
    #[error("workspace mapping invalid or unavailable: {0}")]
    WorkspaceMapping(String),
    #[error("configuration error: {0}")]
    Config(String),
}
