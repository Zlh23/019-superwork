use std::sync::{Arc, Mutex};

use rmcp::handler::server::ServerHandler;
use rmcp::model::{
    CallToolRequestParams, CallToolResponse, Implementation, ListToolsResult,
    PaginatedRequestParams, ServerCapabilities, ServerConfig,
};
use rmcp::service::{RequestContext, RoleServer};
use rmcp::ErrorData as McpError;

use crate::composition::HarnessMcpRuntime;
use crate::session::McpSessionState;
use crate::tools::{dispatch_tool, tool_definitions};

/// STDIO MCP `ServerHandler` for one transport connection.
#[derive(Clone)]
pub struct HarnessMcpHandler {
    runtime: Arc<HarnessMcpRuntime>,
    session: Arc<Mutex<McpSessionState>>,
}

impl HarnessMcpHandler {
    pub fn new(runtime: Arc<HarnessMcpRuntime>) -> Self {
        Self {
            runtime,
            session: Arc::new(Mutex::new(McpSessionState::default())),
        }
    }

    pub fn runtime(&self) -> &Arc<HarnessMcpRuntime> {
        &self.runtime
    }

    pub fn session(&self) -> &Arc<Mutex<McpSessionState>> {
        &self.session
    }
}

impl ServerHandler for HarnessMcpHandler {
    fn get_info(&self) -> ServerConfig {
        ServerConfig::new(ServerCapabilities::builder().enable_tools().build())
            .with_server_info(Implementation::new(
                "codex-harness-mcp",
                env!("CARGO_PKG_VERSION"),
            ))
            .with_instructions(
                "Codex Harness agent MCP. Identity comes from this transport session after declare_agent + bind/create_and_bind. Never pass agent_id/ticket_id/session_id in tool args. Forbidden: answer_user_question, resolve_ticket, soft_withdraw, create_ticket.",
            )
    }

    async fn list_tools(
        &self,
        _request: Option<PaginatedRequestParams>,
        _context: RequestContext<RoleServer>,
    ) -> Result<ListToolsResult, McpError> {
        Ok(ListToolsResult::with_all_items(tool_definitions()))
    }

    async fn call_tool(
        &self,
        request: CallToolRequestParams,
        _context: RequestContext<RoleServer>,
    ) -> Result<CallToolResponse, McpError> {
        let result = dispatch_tool(
            &self.runtime,
            &self.session,
            request.name.as_ref(),
            request.arguments,
        )?;
        Ok(result.into())
    }
}
