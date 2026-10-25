use thiserror::Error;

pub type PatchApplicationResult<T> = Result<T, PatchApplicationError>;

/// Typed rejection / failure codes for PatchApplication Core.
///
/// Preview returns these as `Err`. Apply maps clean rejections into
/// `PatchResult::Rejected` and uncertain recovery into `PatchResult::Unknown`.
#[derive(Debug, Error, Clone, PartialEq, Eq)]
pub enum PatchApplicationError {
    #[error("invalid patch syntax: {0}")]
    InvalidPatchSyntax(String),
    #[error("unsupported patch feature: {0}")]
    UnsupportedSyntax(String),
    #[error("absolute path rejected: {0}")]
    AbsolutePath(String),
    #[error("path traversal rejected: {0}")]
    PathTraversal(String),
    #[error("symlink escape rejected: {0}")]
    SymlinkEscape(String),
    #[error("protected path rejected: {0}")]
    ProtectedPath(String),
    #[error("unsupported file type: {0}")]
    UnsupportedFileType(String),
    #[error("batch target conflict: {0}")]
    BatchConflict(String),
    #[error("exact context conflict: {0}")]
    ExactContextConflict(String),
    #[error("stale baseline: {0}")]
    StaleBaseline(String),
    #[error("missing parent directory: {0}")]
    MissingParentDirectory(String),
    #[error("target missing: {0}")]
    TargetMissing(String),
    #[error("target already exists: {0}")]
    TargetExists(String),
    #[error("empty patch batch")]
    EmptyPatch,
    #[error("io error: {0}")]
    Io(String),
    /// Cleanup or recovery could not be proven; caller must freeze (Unknown).
    #[error("freeze required: {0}")]
    FreezeRequired(String),
}
