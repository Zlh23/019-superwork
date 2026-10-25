use serde::{Deserialize, Serialize};

use crate::error::{PatchApplicationError, PatchApplicationResult};

/// Model-facing patch payload. Never carries workspace root, ticket, agent,
/// session, or caller-selected call IDs. Unknown fields are rejected so a model
/// cannot smuggle a `call_id` through MCP/JSON args.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PatchInput {
    pub patch: String,
}

/// Opaque call IDs used in path joins: only `[A-Za-z0-9_-]`, length 1..=128.
pub fn validate_opaque_call_id(call_id: &str) -> PatchApplicationResult<()> {
    if call_id.is_empty() || call_id.len() > 128 {
        return Err(PatchApplicationError::InvalidPatchSyntax(format!(
            "invalid call_id length {}",
            call_id.len()
        )));
    }
    if !call_id
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
    {
        return Err(PatchApplicationError::PathTraversal(format!(
            "call_id must be opaque [A-Za-z0-9_-], got {call_id:?}"
        )));
    }
    Ok(())
}

/// Trusted runtime-only opaque call identity (not a write capability by itself).
///
/// Minting an id does **not** authorize disk writes. Writes require
/// [`TrustedApplyAuth`] after durable Intent (Ticketing / ToolHarness).
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct CallId(String);

impl CallId {
    /// Mint a new opaque id (`patch_` + UUID hex). ToolHarness may create ids;
    /// Intent persistence + [`TrustedApplyAuth`] still required before apply.
    pub fn mint() -> Self {
        Self(format!("patch_{}", uuid::Uuid::new_v4().simple()))
    }

    /// Validate a runtime-supplied opaque id (e.g. reloaded from Intent record).
    pub fn try_from_trusted(raw: impl AsRef<str>) -> PatchApplicationResult<Self> {
        let s = raw.as_ref();
        validate_opaque_call_id(s)?;
        Ok(Self(s.to_string()))
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }

    pub fn into_string(self) -> String {
        self.0
    }
}

impl std::fmt::Display for CallId {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.0)
    }
}

impl AsRef<str> for CallId {
    fn as_ref(&self) -> &str {
        &self.0
    }
}

impl TryFrom<String> for CallId {
    type Error = PatchApplicationError;

    fn try_from(value: String) -> Result<Self, Self::Error> {
        CallId::try_from_trusted(value)
    }
}

/// Capability proving durable Intent was recorded for this [`CallId`] (and ticket).
///
/// # Bootstrap boundary
/// Construction is `pub(crate)` only — there is **no** public model/tool write
/// route that can bypass Intent. [`crate::tool_harness::ToolHarness`] mints this
/// after a real Ticketing Intent persist; in-crate PatchApplication tests may
/// also call [`TrustedApplyAuth::from_durable_intent`] directly.
///
/// Public MCP/model schema remains `{ patch }` only.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TrustedApplyAuth {
    call_id: CallId,
    /// Sealed proof slot — only crate-trusted code can construct this type.
    _intent_durable: IntentDurableProof,
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct IntentDurableProof;

impl TrustedApplyAuth {
    /// Record that Intent for `call_id` is already durable (Ticketing/ToolHarness).
    ///
    /// Not callable from outside this crate; not a model-facing API.
    pub(crate) fn from_durable_intent(call_id: CallId) -> PatchApplicationResult<Self> {
        CallId::try_from_trusted(call_id.as_str())?;
        Ok(Self {
            call_id,
            _intent_durable: IntentDurableProof,
        })
    }

    pub fn call_id(&self) -> &CallId {
        &self.call_id
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ChangeKind {
    Add,
    Update,
    Delete,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct FileChangePreview {
    /// Path relative to the trusted workspace root (POSIX-ish display).
    pub relative_path: String,
    pub kind: ChangeKind,
    pub diff_summary: String,
    pub baseline_digest: Option<String>,
    pub candidate_digest: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PatchPreview {
    pub files: Vec<FileChangePreview>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PatchStatus {
    Applied,
    Rejected,
    Unknown,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TouchedFileEvidence {
    pub relative_path: String,
    pub kind: ChangeKind,
    pub diff_summary: String,
    pub before_digest: Option<String>,
    pub after_digest: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PatchResult {
    pub call_id: String,
    pub status: PatchStatus,
    pub files: Vec<TouchedFileEvidence>,
    pub error: Option<String>,
    /// When true, ToolHarness must freeze the workspace and must not auto-retry.
    pub freeze_required: bool,
}

impl PatchResult {
    pub fn applied(call_id: String, files: Vec<TouchedFileEvidence>) -> Self {
        Self {
            call_id,
            status: PatchStatus::Applied,
            files,
            error: None,
            freeze_required: false,
        }
    }

    pub fn rejected(call_id: String, error: impl Into<String>) -> Self {
        Self {
            call_id,
            status: PatchStatus::Rejected,
            files: Vec::new(),
            error: Some(error.into()),
            freeze_required: false,
        }
    }

    pub fn unknown(call_id: String, error: impl Into<String>) -> Self {
        Self {
            call_id,
            status: PatchStatus::Unknown,
            files: Vec::new(),
            error: Some(error.into()),
            freeze_required: true,
        }
    }
}
