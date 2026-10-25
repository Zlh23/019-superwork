//! Harness MCP STDIO protocol e2e (real rmcp client over tokio duplex).
//!
//! ```text
//! cargo test -p codex-harness-mcp --locked --features test-support
//! ```

use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Arc;
use std::time::Duration;

use codex_harness_mcp::{HarnessMcpConfig, HarnessMcpHandler, HarnessMcpRuntime};
use codex_harness_patch_application::{ensure_durable_workspace_freeze, PatchStatus};
use codex_harness_runtime::{TicketService, ToolAuditPhase};
use rmcp::model::{CallToolRequestParams, CallToolResult, ContentBlock, JsonObject};
use rmcp::ServiceExt;
use serde_json::{json, Value};
use tempfile::tempdir;

struct RepoFixture {
    _root: tempfile::TempDir,
    repo: PathBuf,
    managed: PathBuf,
    data_dir: PathBuf,
}

fn git(repo: &Path, args: &[&str]) {
    let status = Command::new("git")
        .arg("-C")
        .arg(repo)
        .args(args)
        .status()
        .expect("spawn git");
    assert!(status.success(), "git {:?} failed", args);
}

fn open_repo_fixture() -> RepoFixture {
    let root = tempdir().unwrap();
    let repo = root.path().join("repo");
    let managed = root.path().join("managed-worktrees");
    let data_dir = root.path().join("harness-data");
    fs::create_dir_all(&repo).unwrap();
    fs::create_dir_all(&managed).unwrap();
    fs::create_dir_all(&data_dir).unwrap();

    git(&repo, &["-c", "init.defaultBranch=main", "init"]);
    git(&repo, &["config", "user.email", "test@example.com"]);
    git(&repo, &["config", "user.name", "Test"]);
    fs::write(repo.join("tracked.txt"), b"baseline content\n").unwrap();
    git(&repo, &["add", "tracked.txt"]);
    git(&repo, &["commit", "-m", "baseline"]);
    fs::write(repo.join("main-dirty-untracked.bin"), b"dirty\n").unwrap();
    fs::write(
        repo.join("tracked.txt"),
        b"baseline content\nmain local edit\n",
    )
    .unwrap();

    RepoFixture {
        _root: root,
        repo,
        managed,
        data_dir,
    }
}

fn open_runtime(fx: &RepoFixture) -> Arc<HarnessMcpRuntime> {
    let (runtime, _) = HarnessMcpRuntime::open(HarnessMcpConfig {
        repository_root: fx.repo.clone(),
        managed_worktree_root: fx.managed.clone(),
        data_dir: fx.data_dir.clone(),
        default_baseline_ref: "HEAD".into(),
        git_timeout: Duration::from_secs(30),
    })
    .expect("open harness mcp runtime");
    Arc::new(runtime)
}

async fn connect_client(
    runtime: Arc<HarnessMcpRuntime>,
) -> rmcp::service::RunningService<rmcp::RoleClient, ()> {
    let (client_stream, server_stream) = tokio::io::duplex(64 * 1024);
    let handler = HarnessMcpHandler::new(runtime);
    tokio::spawn(async move {
        let server = handler
            .serve(server_stream)
            .await
            .expect("serve harness mcp");
        let _ = server.waiting().await;
    });
    ().serve(client_stream).await.expect("client initialize")
}

fn args_map(v: Value) -> JsonObject {
    match v {
        Value::Object(m) => m,
        _ => panic!("expected object args"),
    }
}

async fn call(
    client: &rmcp::service::RunningService<rmcp::RoleClient, ()>,
    name: &'static str,
    args: Value,
) -> CallToolResult {
    let params = CallToolRequestParams::new(name).with_arguments(args_map(args));
    client.call_tool(params).await.expect("call_tool")
}

fn is_error(result: &CallToolResult) -> bool {
    result.is_error == Some(true)
}

fn structured(result: &CallToolResult) -> Value {
    result
        .structured_content
        .clone()
        .expect("structured_content")
}

fn text_blob(result: &CallToolResult) -> String {
    result
        .content
        .iter()
        .filter_map(|c| match c {
            ContentBlock::Text(t) => Some(t.text.as_str()),
            _ => None,
        })
        .collect::<Vec<_>>()
        .join("\n")
}

#[tokio::test]
async fn initialize_list_tools_and_call_tool() {
    let fx = open_repo_fixture();
    let runtime = open_runtime(&fx);
    let client = connect_client(Arc::clone(&runtime)).await;

    let tools = client.list_tools(None).await.expect("list_tools");
    let names: Vec<_> = tools.tools.iter().map(|t| t.name.as_ref()).collect();
    assert!(names.contains(&"declare_agent"));
    assert!(names.contains(&"apply_patches"));
    assert!(names.contains(&"create_and_bind_ticket"));
    assert!(!names.contains(&"resolve_ticket"));
    assert!(!names.contains(&"answer_user_question"));
    assert!(!names.contains(&"soft_withdraw"));
    assert!(!names.contains(&"create_ticket"));

    let status = call(&client, "session_status", json!({})).await;
    assert!(!is_error(&status));
    assert_eq!(structured(&status)["bound"], false);

    let _ = client.cancel().await;
}

#[tokio::test]
async fn unbound_bound_tools_rejected() {
    let fx = open_repo_fixture();
    let runtime = open_runtime(&fx);
    let client = connect_client(runtime).await;

    let view = call(&client, "get_ticket_view", json!({})).await;
    assert!(is_error(&view), "unbound get_ticket_view must fail");
    assert!(text_blob(&view).contains("bound"));

    let apply = call(
        &client,
        "apply_patches",
        json!({
            "patch": "*** Begin Patch\n*** Add File: x.txt\n+hi\n*** End Patch\n"
        }),
    )
    .await;
    assert!(is_error(&apply), "unbound apply_patches must fail");

    let _ = client.cancel().await;
}

#[tokio::test]
async fn identity_cannot_be_forged_via_args() {
    let fx = open_repo_fixture();
    let runtime = open_runtime(&fx);
    let client = connect_client(runtime).await;

    let err = client
        .call_tool(
            CallToolRequestParams::new("declare_agent").with_arguments(args_map(json!({
                "agent_name": "forger",
                "agent_id": "spoofed-agent",
                "ticket_id": "spoofed-ticket",
                "session_id": "spoofed-session",
            }))),
        )
        .await;
    assert!(err.is_err(), "forged identity keys must be rejected");

    let _ = client.cancel().await;
}

#[tokio::test]
async fn bind_ticket_accepts_target_id_but_bound_tools_reject_spoofed_ids() {
    let fx = open_repo_fixture();
    let runtime = open_runtime(&fx);
    // Pre-create an unbound ticket via Ticketing API (operator/user path).
    let tickets = TicketService::open(&fx.data_dir).unwrap();
    let agent = tickets.declare_agent("prebind-agent").unwrap();
    let ticket = tickets
        .create_ticket("existing", "bind via MCP by ticket_id")
        .unwrap();
    // Agent row above is unused for MCP session; MCP declares its own agent.
    let _ = agent;

    let client = connect_client(runtime).await;
    let declared = call(
        &client,
        "declare_agent",
        json!({ "agent_name": "mcp-binder" }),
    )
    .await;
    assert!(!is_error(&declared));

    let bound = call(
        &client,
        "bind_ticket",
        json!({ "ticket_id": ticket.ticket_id }),
    )
    .await;
    assert!(
        !is_error(&bound),
        "bind_ticket must allow ticket_id: {}",
        text_blob(&bound)
    );

    let spoof = client
        .call_tool(
            CallToolRequestParams::new("get_ticket_view").with_arguments(args_map(json!({
                "ticket_id": "other-ticket",
            }))),
        )
        .await;
    assert!(
        spoof.is_err(),
        "bound tools must reject ticket_id in args even after bind"
    );

    let view = call(&client, "get_ticket_view", json!({})).await;
    assert!(!is_error(&view));
    assert_eq!(structured(&view)["ticket_id"], ticket.ticket_id);

    let _ = client.cancel().await;
}

#[tokio::test]
async fn create_and_bind_ticket_ops_leave_audits() {
    let fx = open_repo_fixture();
    let runtime = open_runtime(&fx);
    let client = connect_client(Arc::clone(&runtime)).await;

    let declared = call(
        &client,
        "declare_agent",
        json!({ "agent_name": "mcp-e2e-agent" }),
    )
    .await;
    assert!(!is_error(&declared));

    let created = call(
        &client,
        "create_and_bind_ticket",
        json!({
            "title": "mcp e2e",
            "description": "exercise ticket mutations via MCP"
        }),
    )
    .await;
    assert!(!is_error(&created), "{}", text_blob(&created));
    let ticket_id = structured(&created)["ticket"]["ticket_id"]
        .as_str()
        .unwrap()
        .to_string();

    let loc = call(
        &client,
        "update_refined_location",
        json!({ "refined_description": "src/HarnessMcp" }),
    )
    .await;
    assert!(!is_error(&loc), "{}", text_blob(&loc));

    let criteria = call(
        &client,
        "update_acceptance_criteria",
        json!({ "criteria": ["mcp works"] }),
    )
    .await;
    assert!(!is_error(&criteria), "{}", text_blob(&criteria));

    let plan = call(
        &client,
        "update_plan",
        json!({ "steps": [{ "id": "s1", "title": "ship mcp" }] }),
    )
    .await;
    assert!(!is_error(&plan), "{}", text_blob(&plan));

    let view = call(&client, "get_ticket_view", json!({})).await;
    assert!(!is_error(&view));
    let view_json = structured(&view);
    assert_eq!(view_json["ticket_id"], ticket_id);
    assert!(!view_json["location_revisions"]
        .as_array()
        .unwrap()
        .is_empty());
    assert!(!view_json["criteria_revisions"]
        .as_array()
        .unwrap()
        .is_empty());
    assert!(!view_json["plan_revisions"].as_array().unwrap().is_empty());

    let audits = view_json["tool_audits"].as_array().unwrap();
    assert!(
        audits
            .iter()
            .any(|a| { a["tool_name"] == "mcp.update_refined_location" && a["phase"] == "intent" }),
        "expected mcp.update_refined_location Intent audit"
    );
    assert!(
        audits
            .iter()
            .any(|a| { a["tool_name"] == "mcp.update_refined_location" && a["phase"] == "result" }),
        "expected mcp.update_refined_location Result audit"
    );

    // Reopen Ticketing independently to prove durability.
    let tickets = TicketService::open(&fx.data_dir).unwrap();
    let durable = tickets.get_ticket_view(&ticket_id).unwrap();
    assert!(durable
        .tool_audits
        .iter()
        .any(|e| e.tool_name == "mcp.get_ticket_view" && e.phase == ToolAuditPhase::Result));

    let _ = client.cancel().await;
}

#[tokio::test]
async fn forbidden_agent_tools_absent_from_list() {
    let fx = open_repo_fixture();
    let runtime = open_runtime(&fx);
    let client = connect_client(runtime).await;
    let tools = client.list_tools(None).await.unwrap();
    let names: Vec<_> = tools.tools.iter().map(|t| t.name.to_string()).collect();
    for forbidden in [
        "answer_user_question",
        "resolve_ticket",
        "soft_withdraw",
        "create_ticket",
    ] {
        assert!(
            !names.contains(&forbidden.to_string()),
            "{forbidden} must not appear in list_tools"
        );
    }
    let _ = client.cancel().await;
}

#[tokio::test]
async fn apply_patches_writes_only_ready_worktree() {
    let fx = open_repo_fixture();
    let runtime = open_runtime(&fx);
    let client = connect_client(Arc::clone(&runtime)).await;

    call(
        &client,
        "declare_agent",
        json!({ "agent_name": "apply-agent" }),
    )
    .await;
    call(
        &client,
        "create_and_bind_ticket",
        json!({
            "title": "apply path",
            "description": "write inside worktree only"
        }),
    )
    .await;
    call(
        &client,
        "update_refined_location",
        json!({ "refined_description": "src/HarnessMcp" }),
    )
    .await;
    call(
        &client,
        "update_acceptance_criteria",
        json!({ "criteria": ["worktree write"] }),
    )
    .await;
    call(
        &client,
        "update_plan",
        json!({ "steps": [{ "id": "w", "title": "write" }] }),
    )
    .await;

    let ws = call(&client, "create_workspace", json!({})).await;
    assert!(!is_error(&ws), "{}", text_blob(&ws));
    let worktree = PathBuf::from(
        structured(&ws)["worktree_root"]
            .as_str()
            .expect("worktree_root"),
    );
    assert!(worktree.starts_with(&fx.managed));

    let apply = call(
        &client,
        "apply_patches",
        json!({
            "patch": "*** Begin Patch\n*** Add File: only-in-worktree.txt\n+hello mcp\n*** End Patch\n"
        }),
    )
    .await;
    assert!(!is_error(&apply), "{}", text_blob(&apply));
    assert_eq!(
        structured(&apply)["status"],
        serde_json::to_value(PatchStatus::Applied).unwrap()
    );

    assert_eq!(
        fs::read_to_string(worktree.join("only-in-worktree.txt")).unwrap(),
        "hello mcp\n"
    );
    assert!(
        !fx.repo.join("only-in-worktree.txt").exists(),
        "main checkout must not receive the patch"
    );

    let _ = client.cancel().await;
}

#[tokio::test]
async fn freeze_denies_apply_after_ready() {
    let fx = open_repo_fixture();
    let runtime = open_runtime(&fx);
    let client = connect_client(Arc::clone(&runtime)).await;

    call(
        &client,
        "declare_agent",
        json!({ "agent_name": "freeze-agent" }),
    )
    .await;
    call(
        &client,
        "create_and_bind_ticket",
        json!({
            "title": "freeze path",
            "description": "deny apply after freeze"
        }),
    )
    .await;
    call(
        &client,
        "update_refined_location",
        json!({ "refined_description": "src/HarnessMcp" }),
    )
    .await;
    call(
        &client,
        "update_acceptance_criteria",
        json!({ "criteria": ["freeze"] }),
    )
    .await;
    call(
        &client,
        "update_plan",
        json!({ "steps": [{ "id": "f", "title": "freeze" }] }),
    )
    .await;
    let ws = call(&client, "create_workspace", json!({})).await;
    assert!(!is_error(&ws), "{}", text_blob(&ws));
    let worktree = PathBuf::from(structured(&ws)["worktree_root"].as_str().unwrap());

    ensure_durable_workspace_freeze(&worktree, "call_mcp_freeze", "e2e freeze").expect("freeze");

    let apply = call(
        &client,
        "apply_patches",
        json!({
            "patch": "*** Begin Patch\n*** Add File: should-not-write.txt\n+nope\n*** End Patch\n"
        }),
    )
    .await;
    assert!(is_error(&apply), "frozen workspace must deny apply");
    assert!(!worktree.join("should-not-write.txt").exists());
    assert!(!fx.repo.join("should-not-write.txt").exists());

    let _ = client.cancel().await;
}

#[tokio::test]
async fn duplex_stream_carries_only_json_rpc_framing() {
    // When serving on duplex, the MCP byte stream must not contain log lines.
    // Client API only surfaces protocol results (initialize/list/call) — no stderr
    // pollution on the transport.
    let fx = open_repo_fixture();
    let runtime = open_runtime(&fx);
    let client = connect_client(runtime).await;

    let tools = client.list_tools(None).await.expect("list_tools");
    assert!(!tools.tools.is_empty());
    let status = call(&client, "session_status", json!({})).await;
    assert!(!is_error(&status));
    // Structured JSON result proves framing decoded as JSON-RPC tool result.
    assert!(structured(&status).is_object());

    let _ = client.cancel().await;
}

fn git_rev_parse(repo: &Path, rev: &str) -> String {
    let out = Command::new("git")
        .arg("-C")
        .arg(repo)
        .args(["rev-parse", rev])
        .output()
        .expect("git rev-parse");
    assert!(out.status.success(), "rev-parse {rev} failed");
    String::from_utf8_lossy(&out.stdout).trim().to_string()
}

async fn seed_bound_open_gate(
    client: &rmcp::service::RunningService<rmcp::RoleClient, ()>,
    agent: &str,
    title: &str,
) {
    call(client, "declare_agent", json!({ "agent_name": agent })).await;
    let created = call(
        client,
        "create_and_bind_ticket",
        json!({ "title": title, "description": "mcp audit/workspace e2e" }),
    )
    .await;
    assert!(!is_error(&created), "{}", text_blob(&created));
    call(
        client,
        "update_refined_location",
        json!({ "refined_description": "src/HarnessMcp" }),
    )
    .await;
    call(
        client,
        "update_acceptance_criteria",
        json!({ "criteria": ["ok"] }),
    )
    .await;
    call(
        client,
        "update_plan",
        json!({ "steps": [{ "id": "s1", "title": "step" }] }),
    )
    .await;
}

#[tokio::test]
async fn mcp_intent_audit_failure_blocks_plan_mutation() {
    let fx = open_repo_fixture();
    let runtime = open_runtime(&fx);
    let client = connect_client(Arc::clone(&runtime)).await;

    call(
        &client,
        "declare_agent",
        json!({ "agent_name": "intent-fail-agent" }),
    )
    .await;
    let created = call(
        &client,
        "create_and_bind_ticket",
        json!({
            "title": "intent fail",
            "description": "plan must not change when Intent audit fails"
        }),
    )
    .await;
    assert!(!is_error(&created));
    let ticket_id = structured(&created)["ticket"]["ticket_id"]
        .as_str()
        .unwrap()
        .to_string();

    // Open gate stages before the failing plan write.
    call(
        &client,
        "update_refined_location",
        json!({ "refined_description": "src/HarnessMcp" }),
    )
    .await;
    call(
        &client,
        "update_acceptance_criteria",
        json!({ "criteria": ["intent"] }),
    )
    .await;

    runtime
        .tickets()
        .inject_record_tool_audit_failure_on(ToolAuditPhase::Intent);

    let plan = call(
        &client,
        "update_plan",
        json!({ "steps": [{ "id": "blocked", "title": "must not land" }] }),
    )
    .await;
    assert!(is_error(&plan), "Intent audit failure must reject tool");
    let msg = text_blob(&plan);
    assert!(
        msg.contains("Intent audit") && msg.contains("not executed"),
        "expected Intent-not-executed message, got: {msg}"
    );

    let view = runtime.tickets().get_ticket_view(&ticket_id).unwrap();
    assert!(
        view.plan_revisions.is_empty(),
        "plan must be unchanged when Intent audit fails"
    );
    assert!(
        view.stage_progress.is_empty(),
        "phase/progress must be unchanged when Intent audit fails"
    );

    let _ = client.cancel().await;
}

#[tokio::test]
async fn mcp_result_audit_failure_returns_uncertain_after_business_effect() {
    let fx = open_repo_fixture();
    let runtime = open_runtime(&fx);
    let client = connect_client(Arc::clone(&runtime)).await;

    seed_bound_open_gate(&client, "result-fail-agent", "result fail").await;
    let view_before = call(&client, "get_ticket_view", json!({})).await;
    assert!(!is_error(&view_before));
    let ticket_id = structured(&view_before)["ticket_id"]
        .as_str()
        .unwrap()
        .to_string();
    let notes_before = structured(&view_before)["progress_notes"]
        .as_array()
        .map(|a| a.len())
        .unwrap_or(0);

    runtime
        .tickets()
        .inject_record_tool_audit_failure_on(ToolAuditPhase::Result);

    let progress = call(
        &client,
        "append_progress",
        json!({ "text": "progress that may land before Result audit fails" }),
    )
    .await;
    assert!(
        is_error(&progress),
        "Result audit failure must surface as MCP isError"
    );
    let msg = text_blob(&progress);
    assert!(
        msg.contains("uncertain failure") && msg.contains("Do not retry blindly"),
        "expected uncertain failure guidance, got: {msg}"
    );

    let view = runtime.tickets().get_ticket_view(&ticket_id).unwrap();
    assert!(
        view.progress_notes.len() > notes_before,
        "business append_progress may have completed; state must reflect that (not a silent clean failure)"
    );

    let _ = client.cancel().await;
}

#[tokio::test]
async fn create_workspace_rejects_baseline_ref_and_uses_operator_baseline() {
    let fx = open_repo_fixture();
    let expected_commit = git_rev_parse(&fx.repo, "HEAD");
    let runtime = open_runtime(&fx);
    let client = connect_client(Arc::clone(&runtime)).await;

    let tools = client.list_tools(None).await.expect("list_tools");
    let create = tools
        .tools
        .iter()
        .find(|t| t.name == "create_workspace")
        .expect("create_workspace listed");
    let schema = create.input_schema.as_ref();
    let props = schema.get("properties").and_then(|p| p.as_object());
    assert!(
        props
            .map(|p| !p.contains_key("baseline_ref") && !p.contains_key("baselineRef"))
            .unwrap_or(true),
        "create_workspace schema must not advertise baseline_ref: {schema:?}"
    );

    seed_bound_open_gate(&client, "baseline-agent", "baseline gate").await;

    let rejected = call(
        &client,
        "create_workspace",
        json!({ "baseline_ref": "HEAD~1" }),
    )
    .await;
    assert!(is_error(&rejected), "model baseline_ref must be rejected");
    assert!(
        text_blob(&rejected).contains("baseline_ref"),
        "{}",
        text_blob(&rejected)
    );

    let ws = call(&client, "create_workspace", json!({})).await;
    assert!(!is_error(&ws), "{}", text_blob(&ws));
    let body = structured(&ws);
    assert_eq!(
        body["resolved_baseline_commit"].as_str().unwrap(),
        expected_commit
    );
    let worktree = PathBuf::from(body["worktree_root"].as_str().unwrap());
    let worktree_head = git_rev_parse(&worktree, "HEAD");
    assert_eq!(
        worktree_head, expected_commit,
        "worktree HEAD must match operator-configured baseline (HEAD)"
    );
    assert!(
        !body.as_object().unwrap().contains_key("baseline_ref"),
        "response must not echo a model baseline_ref"
    );

    let _ = client.cancel().await;
}
