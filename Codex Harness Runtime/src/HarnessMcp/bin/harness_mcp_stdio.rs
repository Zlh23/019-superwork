//! STDIO entrypoint for Codex Harness MCP.
//!
//! Diagnostics → stderr only. stdout is reserved for MCP framing.

use std::sync::Arc;

use codex_harness_mcp::{HarnessMcpConfig, HarnessMcpHandler, HarnessMcpRuntime};
use rmcp::ServiceExt;

fn stdio() -> (tokio::io::Stdin, tokio::io::Stdout) {
    (tokio::io::stdin(), tokio::io::stdout())
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    // Never write diagnostics to stdout — MCP framing only.
    eprintln!("codex-harness-mcp: starting stdio server");

    let config = HarnessMcpConfig::from_env().map_err(|e| {
        eprintln!("codex-harness-mcp: config error: {e}");
        e
    })?;
    eprintln!(
        "codex-harness-mcp: repository_root={} managed_worktree_root={} data_dir={}",
        config.repository_root.display(),
        config.managed_worktree_root.display(),
        config.data_dir.display()
    );

    let (runtime, startup) = HarnessMcpRuntime::open(config).map_err(|e| {
        eprintln!("codex-harness-mcp: startup error: {e}");
        e
    })?;
    if !startup.reconciled_call_ids.is_empty() {
        eprintln!(
            "codex-harness-mcp: reconciled {} orphaned lease(s)",
            startup.reconciled_call_ids.len()
        );
    }
    if !startup.frozen_workspaces.is_empty() {
        eprintln!(
            "codex-harness-mcp: {} workspace(s) frozen during recovery",
            startup.frozen_workspaces.len()
        );
    }

    let handler = HarnessMcpHandler::new(Arc::new(runtime));
    let running = handler.serve(stdio()).await.map_err(|e| {
        eprintln!("codex-harness-mcp: serve error: {e}");
        e
    })?;
    eprintln!("codex-harness-mcp: serving on stdio");
    running.waiting().await?;
    eprintln!("codex-harness-mcp: client disconnected");
    Ok(())
}
