use thiserror::Error;

pub type WorkspaceIsolationResult<T> = Result<T, WorkspaceIsolationError>;

/// Typed fail-closed errors for WorkspaceIsolation (this phase).
#[derive(Debug, Error, Clone, PartialEq, Eq)]
pub enum WorkspaceIsolationError {
    #[error("session / ticket authentication failed: {0}")]
    AuthDenied(String),
    #[error("review gate closed")]
    ReviewGateClosed,
    #[error("ticket is terminal or invalid: {0}")]
    InvalidTicket(String),
    #[error("duplicate workspace for ticket: {0}")]
    DuplicateWorkspace(String),
    #[error("workspace already exists and must not be recreated: {0}")]
    AlreadyExists(String),
    #[error("unsafe or invalid path: {0}")]
    UnsafePath(String),
    #[error("destination occupied: {0}")]
    DestinationOccupied(String),
    #[error("path traversal / symlink escape: {0}")]
    PathEscape(String),
    #[error("main checkout dirt protection failed: {0}")]
    MainDirtUnchangedProofFailed(String),
    #[error("git operation failed: {0}")]
    GitFailed(String),
    #[error("git outcome unknown / partial; evidence retained: {0}")]
    PartialUnknown(String),
    #[error("workspace frozen unknown; writes denied: {0}")]
    FrozenUnknown(String),
    #[error("workspace not found: {0}")]
    NotFound(String),
    #[error("ticketing error: {0}")]
    Ticketing(String),
    #[error("storage error: {0}")]
    Storage(String),
    #[error("configuration error: {0}")]
    Config(String),
}

impl From<rusqlite::Error> for WorkspaceIsolationError {
    fn from(value: rusqlite::Error) -> Self {
        WorkspaceIsolationError::Storage(value.to_string())
    }
}

impl From<serde_json::Error> for WorkspaceIsolationError {
    fn from(value: serde_json::Error) -> Self {
        WorkspaceIsolationError::Storage(value.to_string())
    }
}

impl From<codex_harness_runtime::TicketingError> for WorkspaceIsolationError {
    fn from(value: codex_harness_runtime::TicketingError) -> Self {
        use codex_harness_runtime::TicketingError as T;
        match value {
            T::ContextSpoofDenied => {
                WorkspaceIsolationError::AuthDenied("context spoof denied".into())
            }
            T::NotBound => WorkspaceIsolationError::AuthDenied("not bound".into()),
            T::ReviewGateClosed => WorkspaceIsolationError::ReviewGateClosed,
            other => WorkspaceIsolationError::Ticketing(other.to_string()),
        }
    }
}
