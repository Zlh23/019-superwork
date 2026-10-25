use thiserror::Error;

pub type TicketingResult<T> = Result<T, TicketingError>;

#[derive(Debug, Error, Clone, PartialEq, Eq)]
pub enum TicketingError {
    #[error("invalid agent: {0}")]
    InvalidAgent(String),
    #[error("invalid ticket: {0}")]
    InvalidTicket(String),
    #[error("bind denied: {0}")]
    BindDenied(String),
    #[error("no agent")]
    NoAgent,
    #[error("not bound")]
    NotBound,
    #[error("illegal transition: {0}")]
    IllegalTransition(String),
    #[error("prerequisite missing: {0}")]
    PrerequisiteMissing(String),
    #[error("phase order violation: {0}")]
    PhaseOrderViolation(String),
    #[error("verification invalid: {0}")]
    VerificationInvalid(String),
    #[error("user-only operation")]
    UserOnly,
    #[error("context spoof denied")]
    ContextSpoofDenied,
    #[error("review gate closed")]
    ReviewGateClosed,
    #[error("audit persist failed: {0}")]
    AuditPersistFailed(String),
    #[error("workspace mapping missing or invalid: {0}")]
    WorkspaceMapping(String),
    #[error("execution lease held for ticket: {0}")]
    ExecutionLeaseHeld(String),
    #[error("execution lease invalid or stale: {0}")]
    ExecutionLeaseStale(String),
    #[error("storage error: {0}")]
    Storage(String),
}

impl From<rusqlite::Error> for TicketingError {
    fn from(value: rusqlite::Error) -> Self {
        TicketingError::Storage(value.to_string())
    }
}

impl From<serde_json::Error> for TicketingError {
    fn from(value: serde_json::Error) -> Self {
        TicketingError::Storage(value.to_string())
    }
}
