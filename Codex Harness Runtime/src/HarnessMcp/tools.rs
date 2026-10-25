use std::borrow::Cow;
use std::sync::{Arc, Mutex};

use codex_harness_patch_application::{PatchInput, ToolHarness};
use codex_harness_runtime::{
    AcceptanceResult, AcceptanceVerificationRow, ActorContext, PhaseStatus, PlanStep,
    TicketService, ToolAuditEvent, ToolAuditPhase, ToolCallState,
};
use rmcp::model::{CallToolResult, ContentBlock, JsonObject, Tool, ToolAnnotations};
use rmcp::ErrorData as McpError;
use serde::Deserialize;
use serde_json::{json, Value};
use time::OffsetDateTime;
use uuid::Uuid;

use crate::composition::HarnessMcpRuntime;
use crate::session::McpSessionState;

const FORBIDDEN_IDENTITY_KEYS: &[&str] = &[
    "agent_id",
    "agentId",
    "ticket_id",
    "ticketId",
    "session_id",
    "sessionId",
    "call_id",
    "callId",
    "workspace_root",
    "workspaceRoot",
    "auth_token",
    "authToken",
];

const IDENTITY_TOOLS: &[&str] = &[
    "declare_agent",
    "list_open_tickets",
    "bind_ticket",
    "create_and_bind_ticket",
    "session_status",
];

pub fn tool_definitions() -> Vec<Tool> {
    vec![
        tool(
            "declare_agent",
            "Declare this transport session's agent name. Required before bind/create.",
            object_schema(&[("agent_name", string_prop())], &["agent_name"]),
            true,
        ),
        tool(
            "list_open_tickets",
            "List non-terminal tickets for bind UX (id/title/status).",
            empty_object_schema(),
            true,
        ),
        tool(
            "bind_ticket",
            "Bind the declared agent to an existing open ticket. Identity comes from transport session.",
            object_schema(&[("ticket_id", string_prop())], &["ticket_id"]),
            false,
        ),
        tool(
            "create_and_bind_ticket",
            "Atomically create a ticket and bind the declared agent (no orphan create).",
            object_schema(
                &[
                    ("title", string_prop()),
                    ("description", string_prop()),
                ],
                &["title", "description"],
            ),
            false,
        ),
        tool(
            "session_status",
            "Return whether this transport session is declared/bound.",
            empty_object_schema(),
            true,
        ),
        tool(
            "get_ticket_view",
            "Return the bound ticket view (requires bind).",
            empty_object_schema(),
            true,
        ),
        tool(
            "append_post_blocker_problem",
            "Append a post-blocker problem text on the bound ticket.",
            object_schema(&[("problem_text", string_prop())], &["problem_text"]),
            false,
        ),
        tool(
            "update_refined_location",
            "Update refined location for the bound ticket.",
            object_schema(
                &[("refined_description", string_prop())],
                &["refined_description"],
            ),
            false,
        ),
        tool(
            "update_acceptance_criteria",
            "Replace acceptance criteria for the bound ticket.",
            object_schema(
                &[(
                    "criteria",
                    json!({ "type": "array", "items": { "type": "string" } }),
                )],
                &["criteria"],
            ),
            false,
        ),
        tool(
            "update_plan",
            "Replace plan steps for the bound ticket.",
            object_schema(
                &[(
                    "steps",
                    json!({
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {
                                "id": { "type": "string" },
                                "title": { "type": "string" }
                            },
                            "required": ["id", "title"],
                            "additionalProperties": false
                        }
                    }),
                )],
                &["steps"],
            ),
            false,
        ),
        tool(
            "advance_phase",
            "Advance a plan phase (started|completed|blocked).",
            object_schema(
                &[
                    ("phase_id", string_prop()),
                    (
                        "status",
                        json!({
                            "type": "string",
                            "enum": ["started", "completed", "blocked"]
                        }),
                    ),
                    ("message", string_prop()),
                ],
                &["phase_id", "status"],
            ),
            false,
        ),
        tool(
            "append_progress",
            "Append a progress note on the bound ticket.",
            object_schema(&[("text", string_prop())], &["text"]),
            false,
        ),
        tool(
            "set_acceptance_verification",
            "Set acceptance verification rows for the bound ticket.",
            object_schema(
                &[(
                    "rows",
                    json!({
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {
                                "criterion": { "type": "string" },
                                "result": { "type": "string", "enum": ["passed", "failed"] },
                                "evidence": { "type": "string" }
                            },
                            "required": ["criterion", "result", "evidence"],
                            "additionalProperties": false
                        }
                    }),
                )],
                &["rows"],
            ),
            false,
        ),
        tool(
            "request_human_review",
            "Request human review when all acceptance rows passed.",
            empty_object_schema(),
            false,
        ),
        tool(
            "ask_user_question",
            "Ask the user a question (blocks ticket awaiting_user).",
            object_schema(&[("question", string_prop())], &["question"]),
            false,
        ),
        tool(
            "create_workspace",
            "Create an isolated managed worktree for the bound ticket. Baseline is operator-configured only (no model baseline_ref).",
            empty_object_schema(),
            false,
        ),
        tool(
            "apply_patches",
            "Apply a patch inside the Ready isolated worktree. Args: { patch } only.",
            object_schema(&[("patch", string_prop())], &["patch"]),
            false,
        ),
        tool(
            "preview_patches",
            "Preview a patch without writing. Args: { patch } only.",
            object_schema(&[("patch", string_prop())], &["patch"]),
            true,
        ),
    ]
}

fn tool(
    name: &'static str,
    description: &'static str,
    schema: JsonObject,
    read_only: bool,
) -> Tool {
    let mut t = Tool::new(
        Cow::Borrowed(name),
        Cow::Borrowed(description),
        Arc::new(schema),
    );
    t.annotations = Some(ToolAnnotations::new().read_only(read_only));
    t
}

fn string_prop() -> Value {
    json!({ "type": "string" })
}

fn empty_object_schema() -> JsonObject {
    serde_json::from_value(json!({
        "type": "object",
        "properties": {},
        "additionalProperties": false
    }))
    .expect("schema")
}

fn object_schema(props: &[(&str, Value)], required: &[&str]) -> JsonObject {
    let mut properties = serde_json::Map::new();
    for (k, v) in props {
        properties.insert((*k).to_string(), v.clone());
    }
    let mut obj = serde_json::Map::new();
    obj.insert("type".into(), json!("object"));
    obj.insert("properties".into(), Value::Object(properties));
    obj.insert(
        "required".into(),
        Value::Array(required.iter().map(|s| json!(s)).collect()),
    );
    obj.insert("additionalProperties".into(), json!(false));
    obj
}

pub fn dispatch_tool(
    runtime: &HarnessMcpRuntime,
    session: &Arc<Mutex<McpSessionState>>,
    name: &str,
    arguments: Option<JsonObject>,
) -> Result<CallToolResult, McpError> {
    let args = arguments.unwrap_or_default();
    reject_forged_identity_keys(name, &args)?;

    if !IDENTITY_TOOLS.contains(&name) {
        let guard = session
            .lock()
            .map_err(|_| internal("session lock poisoned"))?;
        if !guard.is_bound() {
            return Ok(tool_error(format!(
                "tool '{name}' requires a bound ticket; call declare_agent then bind_ticket or create_and_bind_ticket"
            )));
        }
        drop(guard);
    }

    match name {
        "declare_agent" => declare_agent(runtime, session, &args),
        "list_open_tickets" => list_open_tickets(runtime),
        "bind_ticket" => bind_ticket(runtime, session, &args),
        "create_and_bind_ticket" => create_and_bind_ticket(runtime, session, &args),
        "session_status" => session_status(session),
        "get_ticket_view" => with_bound_audit(runtime, session, name, &args, |rt, st, _| {
            let ticket_id = st.trusted().expect("bound").ticket_id();
            let view = rt
                .tickets()
                .get_ticket_view(ticket_id)
                .map_err(|e| e.to_string())?;
            Ok(json!(view))
        }),
        "append_post_blocker_problem" => {
            with_bound_audit(runtime, session, name, &args, |rt, st, args| {
                let text: AppendProblemArgs = parse_args(args)?;
                let (actor, ticket_id) = actor_and_ticket(st)?;
                let view = rt
                    .tickets()
                    .append_post_blocker_problem(&actor, &ticket_id, &text.problem_text)
                    .map_err(|e| e.to_string())?;
                Ok(json!(view))
            })
        }
        "update_refined_location" => {
            with_bound_audit(runtime, session, name, &args, |rt, st, args| {
                let body: RefinedLocationArgs = parse_args(args)?;
                let (actor, ticket_id) = actor_and_ticket(st)?;
                let view = rt
                    .tickets()
                    .update_refined_location(&actor, &ticket_id, &body.refined_description)
                    .map_err(|e| e.to_string())?;
                Ok(json!(view))
            })
        }
        "update_acceptance_criteria" => {
            with_bound_audit(runtime, session, name, &args, |rt, st, args| {
                let body: CriteriaArgs = parse_args(args)?;
                let (actor, ticket_id) = actor_and_ticket(st)?;
                let view = rt
                    .tickets()
                    .update_acceptance_criteria(&actor, &ticket_id, &body.criteria)
                    .map_err(|e| e.to_string())?;
                Ok(json!(view))
            })
        }
        "update_plan" => with_bound_audit(runtime, session, name, &args, |rt, st, args| {
            let body: PlanArgs = parse_args(args)?;
            let steps: Vec<PlanStep> = body
                .steps
                .into_iter()
                .map(|s| PlanStep {
                    id: s.id,
                    title: s.title,
                })
                .collect();
            let (actor, ticket_id) = actor_and_ticket(st)?;
            let view = rt
                .tickets()
                .update_plan(&actor, &ticket_id, &steps)
                .map_err(|e| e.to_string())?;
            Ok(json!(view))
        }),
        "advance_phase" => with_bound_audit(runtime, session, name, &args, |rt, st, args| {
            let body: AdvancePhaseArgs = parse_args(args)?;
            let status = parse_phase_status(&body.status)?;
            let (actor, ticket_id) = actor_and_ticket(st)?;
            let view = rt
                .tickets()
                .advance_phase(
                    &actor,
                    &ticket_id,
                    &body.phase_id,
                    status,
                    body.message.as_deref(),
                )
                .map_err(|e| e.to_string())?;
            Ok(json!(view))
        }),
        "append_progress" => with_bound_audit(runtime, session, name, &args, |rt, st, args| {
            let body: ProgressArgs = parse_args(args)?;
            let (actor, ticket_id) = actor_and_ticket(st)?;
            let view = rt
                .tickets()
                .append_progress(&actor, &ticket_id, &body.text)
                .map_err(|e| e.to_string())?;
            Ok(json!(view))
        }),
        "set_acceptance_verification" => {
            with_bound_audit(runtime, session, name, &args, |rt, st, args| {
                let body: VerificationArgs = parse_args(args)?;
                let rows = body
                    .rows
                    .into_iter()
                    .map(|r| {
                        Ok(AcceptanceVerificationRow {
                            criterion: r.criterion,
                            result: parse_acceptance_result(&r.result)?,
                            evidence: r.evidence,
                        })
                    })
                    .collect::<Result<Vec<_>, String>>()?;
                let (actor, ticket_id) = actor_and_ticket(st)?;
                let view = rt
                    .tickets()
                    .set_acceptance_verification(&actor, &ticket_id, &rows)
                    .map_err(|e| e.to_string())?;
                Ok(json!(view))
            })
        }
        "request_human_review" => with_bound_audit(runtime, session, name, &args, |rt, st, _| {
            let (actor, ticket_id) = actor_and_ticket(st)?;
            let view = rt
                .tickets()
                .request_human_review(&actor, &ticket_id)
                .map_err(|e| e.to_string())?;
            Ok(json!(view))
        }),
        "ask_user_question" => with_bound_audit(runtime, session, name, &args, |rt, st, args| {
            let body: QuestionArgs = parse_args(args)?;
            let (actor, ticket_id) = actor_and_ticket(st)?;
            let q = rt
                .tickets()
                .ask_user_question(&actor, &ticket_id, &body.question)
                .map_err(|e| e.to_string())?;
            Ok(json!(q))
        }),
        "create_workspace" => {
            if args.contains_key("baseline_ref") || args.contains_key("baselineRef") {
                return Ok(tool_error(
                    "create_workspace rejects model baseline_ref; baseline comes from operator config default_baseline_ref only",
                ));
            }
            with_bound_audit(runtime, session, name, &args, |rt, st, _args| {
                let session_ctx = st
                    .session_context()
                    .ok_or_else(|| "not bound".to_string())?;
                // Always None — WorkspaceIsolation resolves operator default_baseline_ref.
                let record = rt
                    .isolation()
                    .create_workspace(&session_ctx, None)
                    .map_err(|e| e.to_string())?;
                Ok(json!({
                    "workspace_id": record.workspace_id,
                    "ticket_id": record.ticket_id,
                    "worktree_root": record.worktree_root,
                    "repository_root": record.repository_root,
                    "state": record.state,
                    "resolved_baseline_commit": record.baseline_commit,
                    "created_at": record.created_at,
                    "evidence": record.evidence,
                }))
            })
        }
        "apply_patches" => apply_or_preview(runtime, session, name, &args, false),
        "preview_patches" => apply_or_preview(runtime, session, name, &args, true),
        "answer_user_question" | "resolve_ticket" | "soft_withdraw" | "create_ticket" => {
            Err(McpError::invalid_params(
                format!("forbidden tool '{name}' is not exposed on agent MCP"),
                None,
            ))
        }
        other => Err(McpError::invalid_params(
            format!("unknown tool: {other}"),
            None,
        )),
    }
}

fn apply_or_preview(
    runtime: &HarnessMcpRuntime,
    session: &Arc<Mutex<McpSessionState>>,
    name: &str,
    args: &JsonObject,
    preview: bool,
) -> Result<CallToolResult, McpError> {
    // ToolHarness records its own apply audits; still record MCP Intent+Result for observability.
    with_bound_audit(runtime, session, name, args, |rt, st, args| {
        let body: PatchArgs = parse_args(args)?;
        let trusted = st.trusted().ok_or_else(|| "not bound".to_string())?.clone();
        let input = PatchInput { patch: body.patch };
        if preview {
            let out = rt
                .tools()
                .dispatch_preview_patches(&trusted, &input)
                .map_err(|e| e.to_string())?;
            Ok(json!(out))
        } else {
            let out = rt
                .tools()
                .dispatch_apply_patches(&trusted, &input)
                .map_err(|e| e.to_string())?;
            Ok(json!(out))
        }
    })
}

fn declare_agent(
    runtime: &HarnessMcpRuntime,
    session: &Arc<Mutex<McpSessionState>>,
    args: &JsonObject,
) -> Result<CallToolResult, McpError> {
    let body: DeclareAgentArgs = parse_args(args).map_err(invalid)?;
    let agent = runtime
        .tickets()
        .declare_agent(&body.agent_name)
        .map_err(|e| invalid(e.to_string()))?;
    let mut guard = session
        .lock()
        .map_err(|_| internal("session lock poisoned"))?;
    guard.set_declared_agent(agent.clone());
    Ok(tool_ok(json!({
        "agent_id": agent.agent_id,
        "name": agent.name,
        "declared_at": agent.declared_at,
    })))
}

fn list_open_tickets(runtime: &HarnessMcpRuntime) -> Result<CallToolResult, McpError> {
    let list = runtime
        .tickets()
        .list_open_tickets()
        .map_err(|e| invalid(e.to_string()))?;
    Ok(tool_ok(json!(list)))
}

fn bind_ticket(
    runtime: &HarnessMcpRuntime,
    session: &Arc<Mutex<McpSessionState>>,
    args: &JsonObject,
) -> Result<CallToolResult, McpError> {
    let body: BindTicketArgs = parse_args(args).map_err(invalid)?;
    let mut guard = session
        .lock()
        .map_err(|_| internal("session lock poisoned"))?;
    let agent = guard
        .declared_agent()
        .ok_or_else(|| invalid("declare_agent required before bind_ticket".into()))?
        .clone();
    let binding = runtime
        .tickets()
        .bind_ticket(&body.ticket_id, &agent.agent_id, None)
        .map_err(|e| invalid(e.to_string()))?;
    let trusted = mint_trusted(runtime.tools(), &binding).map_err(invalid)?;
    guard.set_bound(binding.clone(), trusted);
    Ok(tool_ok(json!(binding)))
}

fn create_and_bind_ticket(
    runtime: &HarnessMcpRuntime,
    session: &Arc<Mutex<McpSessionState>>,
    args: &JsonObject,
) -> Result<CallToolResult, McpError> {
    let body: CreateBindArgs = parse_args(args).map_err(invalid)?;
    let mut guard = session
        .lock()
        .map_err(|_| internal("session lock poisoned"))?;
    let agent = guard
        .declared_agent()
        .ok_or_else(|| invalid("declare_agent required before create_and_bind_ticket".into()))?
        .clone();
    let (view, binding) = runtime
        .tickets()
        .create_and_bind_ticket(&body.title, &body.description, &agent.agent_id, None)
        .map_err(|e| invalid(e.to_string()))?;
    let trusted = mint_trusted(runtime.tools(), &binding).map_err(invalid)?;
    guard.set_bound(binding.clone(), trusted);
    Ok(tool_ok(json!({
        "ticket": view,
        "binding": binding,
    })))
}

fn session_status(session: &Arc<Mutex<McpSessionState>>) -> Result<CallToolResult, McpError> {
    let guard = session
        .lock()
        .map_err(|_| internal("session lock poisoned"))?;
    Ok(tool_ok(guard.status_json()))
}

fn with_bound_audit<F>(
    runtime: &HarnessMcpRuntime,
    session: &Arc<Mutex<McpSessionState>>,
    tool_name: &str,
    args: &JsonObject,
    f: F,
) -> Result<CallToolResult, McpError>
where
    F: FnOnce(&HarnessMcpRuntime, &McpSessionState, &JsonObject) -> Result<Value, String>,
{
    let guard = session
        .lock()
        .map_err(|_| internal("session lock poisoned"))?;
    let ticket_id = guard
        .trusted()
        .ok_or_else(|| invalid("not bound".into()))?
        .ticket_id()
        .to_string();
    let call_id = format!("mcp_{}", Uuid::new_v4().simple());
    let mcp_tool = format!("mcp.{tool_name}");
    let digest = Some(short_digest(args));

    // Intent must be durable before any business side effect (including Apply
    // dispatch). ToolHarness still owns its own authoritative apply Intent/Result.
    if let Err(e) = persist_audit(
        runtime.tickets(),
        &ticket_id,
        AuditWrite {
            call_id: &call_id,
            phase: ToolAuditPhase::Intent,
            tool_name: &mcp_tool,
            args_digest: digest.clone(),
            call_state: Some(ToolCallState::PendingIntent),
            detail: None,
        },
    ) {
        return Ok(tool_error(format!(
            "MCP Intent audit persist failed: {e}; operation not executed"
        )));
    }

    let outcome = f(runtime, &guard, args);
    drop(guard);

    match outcome {
        Ok(value) => {
            if let Err(e) = persist_audit(
                runtime.tickets(),
                &ticket_id,
                AuditWrite {
                    call_id: &call_id,
                    phase: ToolAuditPhase::Result,
                    tool_name: &mcp_tool,
                    args_digest: digest,
                    call_state: Some(ToolCallState::Completed),
                    detail: Some("ok"),
                },
            ) {
                return Ok(tool_error(format!(
                    "uncertain failure: business operation may have completed, but MCP Result audit was not persisted ({e}). Do not retry blindly; inspect ticket audits and workspace state."
                )));
            }
            Ok(tool_ok(value))
        }
        Err(err) => {
            if let Err(e) = persist_audit(
                runtime.tickets(),
                &ticket_id,
                AuditWrite {
                    call_id: &call_id,
                    phase: ToolAuditPhase::Result,
                    tool_name: &mcp_tool,
                    args_digest: digest,
                    call_state: Some(ToolCallState::Denied),
                    detail: Some(&err),
                },
            ) {
                return Ok(tool_error(format!(
                    "uncertain failure: business operation returned error ({err}), and MCP Result audit was not persisted ({e}). Do not retry blindly; inspect ticket audits and workspace state."
                )));
            }
            Ok(tool_error(err))
        }
    }
}

struct AuditWrite<'a> {
    call_id: &'a str,
    phase: ToolAuditPhase,
    tool_name: &'a str,
    args_digest: Option<String>,
    call_state: Option<ToolCallState>,
    detail: Option<&'a str>,
}

fn persist_audit(
    tickets: &TicketService,
    ticket_id: &str,
    write: AuditWrite<'_>,
) -> Result<(), String> {
    let event = ToolAuditEvent {
        call_id: write.call_id.to_string(),
        phase: write.phase,
        tool_name: write.tool_name.to_string(),
        args_digest: write.args_digest,
        call_state: write.call_state,
        detail: write.detail.map(str::to_string),
        created_at: OffsetDateTime::now_utc(),
    };
    tickets
        .record_tool_audit(ticket_id, event)
        .map_err(|e| e.to_string())
}

fn mint_trusted(
    tools: &ToolHarness,
    binding: &codex_harness_runtime::TicketBinding,
) -> Result<codex_harness_patch_application::TrustedRuntimeSession, String> {
    tools
        .runtime_session_from_live_binding(binding)
        .map_err(|e| e.to_string())
}

fn actor_and_ticket(st: &McpSessionState) -> Result<(ActorContext, String), String> {
    let trusted = st.trusted().ok_or_else(|| "not bound".to_string())?;
    Ok((
        ActorContext::agent(trusted.agent_id(), trusted.session_id()),
        trusted.ticket_id().to_string(),
    ))
}

fn reject_forged_identity_keys(tool_name: &str, args: &JsonObject) -> Result<(), McpError> {
    for key in FORBIDDEN_IDENTITY_KEYS {
        // `bind_ticket` may take `ticket_id` only as the *target to bind*; that
        // does not authorize later tools — session authority is minted on bind.
        if tool_name == "bind_ticket" && (*key == "ticket_id" || *key == "ticketId") {
            continue;
        }
        if args.contains_key(*key) {
            return Err(McpError::invalid_params(
                format!(
                    "forbidden identity field '{key}' in tool args; identity comes only from transport session"
                ),
                None,
            ));
        }
    }
    Ok(())
}

fn parse_args<T: for<'de> Deserialize<'de>>(args: &JsonObject) -> Result<T, String> {
    serde_json::from_value(Value::Object(args.clone())).map_err(|e| e.to_string())
}

fn parse_phase_status(s: &str) -> Result<PhaseStatus, String> {
    match s {
        "started" => Ok(PhaseStatus::Started),
        "completed" => Ok(PhaseStatus::Completed),
        "blocked" => Ok(PhaseStatus::Blocked),
        other => Err(format!("invalid phase status '{other}'")),
    }
}

fn parse_acceptance_result(s: &str) -> Result<AcceptanceResult, String> {
    match s {
        "passed" => Ok(AcceptanceResult::Passed),
        "failed" => Ok(AcceptanceResult::Failed),
        other => Err(format!("invalid acceptance result '{other}'")),
    }
}

fn short_digest(args: &JsonObject) -> String {
    let raw = serde_json::to_string(args).unwrap_or_default();
    format!("{:x}", simple_hash(&raw))
}

fn simple_hash(s: &str) -> u64 {
    // Lightweight non-crypto digest for audit args_digest only.
    let mut h: u64 = 0xcbf29ce484222325;
    for b in s.as_bytes() {
        h ^= u64::from(*b);
        h = h.wrapping_mul(0x100000001b3);
    }
    h
}

fn tool_ok(value: Value) -> CallToolResult {
    let mut result = CallToolResult::success(vec![ContentBlock::text(
        serde_json::to_string_pretty(&value).unwrap_or_else(|_| value.to_string()),
    )]);
    result.structured_content = Some(value);
    result
}

fn tool_error(message: impl Into<String>) -> CallToolResult {
    CallToolResult::error(vec![ContentBlock::text(message.into())])
}

fn invalid(message: String) -> McpError {
    McpError::invalid_params(message, None)
}

fn internal(message: impl Into<String>) -> McpError {
    McpError::internal_error(message.into(), None)
}

#[derive(Debug, Deserialize)]
struct DeclareAgentArgs {
    agent_name: String,
}

#[derive(Debug, Deserialize)]
struct BindTicketArgs {
    ticket_id: String,
}

#[derive(Debug, Deserialize)]
struct CreateBindArgs {
    title: String,
    description: String,
}

#[derive(Debug, Deserialize)]
struct AppendProblemArgs {
    problem_text: String,
}

#[derive(Debug, Deserialize)]
struct RefinedLocationArgs {
    refined_description: String,
}

#[derive(Debug, Deserialize)]
struct CriteriaArgs {
    criteria: Vec<String>,
}

#[derive(Debug, Deserialize)]
struct PlanStepArgs {
    id: String,
    title: String,
}

#[derive(Debug, Deserialize)]
struct PlanArgs {
    steps: Vec<PlanStepArgs>,
}

#[derive(Debug, Deserialize)]
struct AdvancePhaseArgs {
    phase_id: String,
    status: String,
    message: Option<String>,
}

#[derive(Debug, Deserialize)]
struct ProgressArgs {
    text: String,
}

#[derive(Debug, Deserialize)]
struct VerificationRowArgs {
    criterion: String,
    result: String,
    evidence: String,
}

#[derive(Debug, Deserialize)]
struct VerificationArgs {
    rows: Vec<VerificationRowArgs>,
}

#[derive(Debug, Deserialize)]
struct QuestionArgs {
    question: String,
}

#[derive(Debug, Deserialize)]
struct PatchArgs {
    patch: String,
}
