use thiserror::Error;

/// Harness MCP composition / config errors (not tool-level MCP errors).
#[derive(Debug, Error)]
pub enum HarnessMcpError {
    #[error("config: {0}")]
    Config(String),
    #[error("codex runtime: {0}")]
    CodexRuntime(String),
    #[error("ticketing: {0}")]
    Ticketing(String),
    #[error("workspace isolation: {0}")]
    WorkspaceIsolation(String),
    #[error("io: {0}")]
    Io(#[from] std::io::Error),
}

pub type HarnessMcpResult<T> = Result<T, HarnessMcpError>;
