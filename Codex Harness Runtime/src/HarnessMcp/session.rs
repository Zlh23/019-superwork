use codex_harness_patch_application::TrustedRuntimeSession;
use codex_harness_runtime::{AgentIdentity, SessionContext, TicketBinding};

/// Transport-session authority for one MCP STDIO connection.
///
/// Identity is never taken from tool args (`agent_id` / `ticket_id` / `session_id`).
#[derive(Debug, Default)]
pub struct McpSessionState {
    declared_agent: Option<AgentIdentity>,
    binding: Option<TicketBinding>,
    trusted: Option<TrustedRuntimeSession>,
}

impl McpSessionState {
    pub fn declared_agent(&self) -> Option<&AgentIdentity> {
        self.declared_agent.as_ref()
    }

    pub fn binding(&self) -> Option<&TicketBinding> {
        self.binding.as_ref()
    }

    pub fn trusted(&self) -> Option<&TrustedRuntimeSession> {
        self.trusted.as_ref()
    }

    pub fn is_bound(&self) -> bool {
        self.trusted.is_some()
    }

    pub fn set_declared_agent(&mut self, agent: AgentIdentity) {
        // Re-declare clears prior binding — new agent cannot inherit old ticket authority.
        self.declared_agent = Some(agent);
        self.binding = None;
        self.trusted = None;
    }

    pub fn set_bound(&mut self, binding: TicketBinding, trusted: TrustedRuntimeSession) {
        self.binding = Some(binding);
        self.trusted = Some(trusted);
    }

    pub fn session_context(&self) -> Option<SessionContext> {
        let trusted = self.trusted.as_ref()?;
        Some(SessionContext {
            session_id: trusted.session_id().to_string(),
            agent_id: trusted.agent_id().to_string(),
            ticket_id: trusted.ticket_id().to_string(),
            authz_epoch: trusted.authz_epoch(),
        })
    }

    pub fn status_json(&self) -> serde_json::Value {
        match (self.declared_agent.as_ref(), self.binding.as_ref()) {
            (None, _) => serde_json::json!({
                "bound": false,
                "declared": false,
            }),
            (Some(agent), None) => serde_json::json!({
                "bound": false,
                "declared": true,
                "agent_id": agent.agent_id,
                "agent_name": agent.name,
            }),
            (Some(agent), Some(binding)) => serde_json::json!({
                "bound": true,
                "declared": true,
                "agent_id": agent.agent_id,
                "agent_name": agent.name,
                "ticket_id": binding.ticket_id,
                "session_id": binding.session_id,
                "authz_epoch": binding.authz_epoch,
            }),
        }
    }
}
