use codex_harness_runtime::SessionContext;
#[cfg(feature = "test-support")]
use codex_harness_runtime::ToolAuditPhase;

/// Canonical tool name recorded in durable audits (never model-controlled).
pub const APPLY_PATCHES_TOOL_NAME: &str = "apply_patches";

/// Trusted runtime connection / session authority.
///
/// Opaque capability: **no public constructor** accepts raw ticket/session ids.
/// Obtain only via [`crate::tool_harness::ToolHarness::runtime_session_from_live_binding`],
/// which re-validates the binding against durable Ticketing state.
///
/// Model tool args cannot construct this type.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TrustedRuntimeSession {
    session: SessionContext,
}

impl TrustedRuntimeSession {
    /// Crate-internal: only after Ticketing live-binding verification.
    pub(crate) fn from_verified_session(session: SessionContext) -> Self {
        Self { session }
    }

    pub(crate) fn session(&self) -> &SessionContext {
        &self.session
    }

    pub fn ticket_id(&self) -> &str {
        &self.session.ticket_id
    }

    pub fn agent_id(&self) -> &str {
        &self.session.agent_id
    }

    pub fn session_id(&self) -> &str {
        &self.session.session_id
    }

    pub fn authz_epoch(&self) -> u64 {
        self.session.authz_epoch
    }
}

/// Optional untrusted identity/root claims that may appear beside `{ patch }`.
///
/// Production adapters must pass [`UntrustedIdentityClaims::none`]. Tests use
/// non-empty values to prove spoof rejection.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct UntrustedIdentityClaims {
    pub ticket_id: Option<String>,
    pub agent_id: Option<String>,
    pub session_id: Option<String>,
    pub call_id: Option<String>,
    pub workspace_root: Option<String>,
    pub auth_token: Option<String>,
}

impl UntrustedIdentityClaims {
    pub fn none() -> Self {
        Self::default()
    }

    pub fn has_forbidden_authority_fields(&self) -> bool {
        self.call_id.is_some()
            || self.workspace_root.is_some()
            || self.auth_token.is_some()
            || self.session_id.is_some()
    }
}

/// Deterministic failure injection at durable audit phase boundaries (`test-support`).
#[cfg(feature = "test-support")]
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct AuditBoundaryInject {
    /// When set, the next attempt to persist this phase fails (simulates audit persist failure).
    pub fail_on: Option<ToolAuditPhase>,
}
