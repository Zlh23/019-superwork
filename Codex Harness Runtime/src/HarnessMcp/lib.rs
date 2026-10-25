//! Codex Harness Runtime — STDIO MCP server (ticket binding + ApplyPatches).
//!
//! # Authority
//! Transport-session state owns agent/ticket identity. Tool args must never
//! supply `agent_id` / `ticket_id` / `session_id` (rejected if present).
//!
//! # Startup
//! [`HarnessMcpRuntime::open`] first
//! [`HarnessMcpConfig::validate_and_prepare`]s operator roots (absolute, no
//! `.`/`..`, no symlink components, mutually disjoint; creates missing
//! managed/data dirs only after prefix checks), then runs
//! [`CodexRuntime::start`] for lease recovery and opens Ticketing /
//! WorkspaceIsolation / ToolHarness — never from model cwd.
//!
//! # Protocol
//! stdout is MCP framing only; diagnostics go to stderr.

#![deny(clippy::all)]
#![allow(clippy::module_inception)]

mod composition;
mod config;
mod error;
mod handler;
mod session;
mod tools;

pub use composition::HarnessMcpRuntime;
pub use config::HarnessMcpConfig;
pub use error::{HarnessMcpError, HarnessMcpResult};
pub use handler::HarnessMcpHandler;
pub use session::McpSessionState;
