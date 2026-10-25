//! End-to-end ToolHarness ↔ Ticketing ↔ PatchApplication integration tests.
//!
//! Verifies durable Intent-before-effect, SQLite execution leases, trusted
//! session minting, and fail-closed audit boundaries. No HTTP/MCP transport.
//!
//! Requires feature `test-support` (see `[[test]].required-features`):
//! `cargo test --workspace --locked --features codex-harness-patch-application/test-support`

use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Arc, Barrier};
use std::thread;
use std::time::Duration;

use codex_harness_patch_application::{
    PatchInput, PatchStatus, ToolHarness, ToolHarnessError, TrustedRuntimeSession,
    UntrustedIdentityClaims, APPLY_PATCHES_TOOL_NAME,
};
use codex_harness_runtime::{
    ActorContext, PlanStep, ReviewGate, SessionContext, TicketBinding, TicketService,
    TicketingError, ToolAuditPhase, ToolCallState,
};
use codex_harness_workspace_isolation::{WorkspaceIsolationConfig, WorkspaceIsolationService};
use tempfile::tempdir;

/// Keeps `fx.workspace.path()` call sites stable after switching off TempDir.
struct WorkspacePath(PathBuf);

impl WorkspacePath {
    fn path(&self) -> &Path {
        &self.0
    }
}

struct Fixture {
    /// Temp parent: repo + managed worktrees + ticketing data.
    _root: tempfile::TempDir,
    data_dir: PathBuf,
    /// Managed worktree for the most recent `seed_bound_ready` (or gate-open create).
    workspace: WorkspacePath,
    tickets: TicketService,
    isolation: Arc<WorkspaceIsolationService>,
    harness: ToolHarness,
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

fn open_fixture() -> Fixture {
    let root = tempdir().expect("fixture root");
    let repo = root.path().join("repo");
    let managed = root.path().join("managed-worktrees");
    // Ticketing open root — same path used by reopen helpers in tests.
    let data_dir = root.path().join("tickets");
    let isolation_data = root.path().join("workspaces");
    fs::create_dir_all(&repo).unwrap();
    fs::create_dir_all(&managed).unwrap();
    fs::create_dir_all(&data_dir).unwrap();
    fs::create_dir_all(&isolation_data).unwrap();

    git(&repo, &["-c", "init.defaultBranch=main", "init"]);
    git(&repo, &["config", "user.email", "test@example.com"]);
    git(&repo, &["config", "user.name", "Test"]);
    fs::write(repo.join("tracked.txt"), b"baseline content\n").unwrap();
    git(&repo, &["add", "tracked.txt"]);
    git(&repo, &["commit", "-m", "baseline"]);

    let tickets = TicketService::open(&data_dir).expect("open ticketing");
    let isolation = Arc::new(
        WorkspaceIsolationService::open(
            WorkspaceIsolationConfig {
                repository_root: repo,
                managed_worktree_root: managed,
                data_dir: isolation_data,
                default_baseline_ref: "HEAD".into(),
                git_timeout: Duration::from_secs(30),
            },
            TicketService::open(&data_dir).expect("isolation tickets"),
        )
        .expect("open isolation"),
    );
    // Second connection — same DB (lease must work across connections/processes).
    let harness = ToolHarness::new(
        TicketService::open(&data_dir).expect("harness db"),
        Arc::clone(&isolation),
    );
    Fixture {
        _root: root,
        data_dir,
        workspace: WorkspacePath(PathBuf::new()),
        tickets,
        isolation,
        harness,
    }
}

/// Bind + open review gate + create Ready isolation worktree (sets Ticketing mapping).
fn seed_bound_ready(fx: &mut Fixture) -> (TicketBinding, String, String) {
    let agent = fx.tickets.declare_agent("tool-harness-agent").unwrap();
    let ticket = fx
        .tickets
        .create_ticket("tool harness apply", "need durable apply path")
        .unwrap();
    let binding = fx
        .tickets
        .bind_ticket(&ticket.ticket_id, &agent.agent_id, Some("sess-th-1"))
        .unwrap();
    let actor = ActorContext::agent(&agent.agent_id, &binding.session_id);
    fx.tickets
        .update_refined_location(&actor, &ticket.ticket_id, "src/ToolHarness")
        .unwrap();
    fx.tickets
        .update_acceptance_criteria(&actor, &ticket.ticket_id, &["file written".into()])
        .unwrap();
    fx.tickets
        .update_plan(
            &actor,
            &ticket.ticket_id,
            &[PlanStep {
                id: "apply".into(),
                title: "apply patch via harness".into(),
            }],
        )
        .unwrap();
    assert_eq!(
        fx.tickets
            .get_ticket_view(&ticket.ticket_id)
            .unwrap()
            .review_gate,
        ReviewGate::Open
    );
    let session = SessionContext {
        session_id: binding.session_id.clone(),
        agent_id: binding.agent_id.clone(),
        ticket_id: binding.ticket_id.clone(),
        authz_epoch: binding.authz_epoch,
    };
    let ws = fx
        .isolation
        .create_workspace(&session, None)
        .expect("create Ready worktree");
    fx.workspace = WorkspacePath(ws.worktree_root);
    (binding, ticket.ticket_id, agent.agent_id)
}

fn mint_session(harness: &ToolHarness, binding: &TicketBinding) -> TrustedRuntimeSession {
    harness
        .runtime_session_from_live_binding(binding)
        .expect("live binding mint")
}

fn add_hello_patch() -> &'static str {
    "*** Begin Patch\n\
*** Add File: hello.txt\n\
+hello from tool harness\n\
*** End Patch\n"
}

#[test]
fn e2e_apply_writes_file_and_ordered_durable_audits_share_call_id() {
    let mut fx = open_fixture();
    let (binding, ticket_id, _) = seed_bound_ready(&mut fx);
    let runtime = mint_session(&fx.harness, &binding);

    let result = fx
        .harness
        .dispatch_apply_patches(
            &runtime,
            &PatchInput {
                patch: add_hello_patch().into(),
            },
        )
        .expect("apply");
    assert_eq!(result.status, PatchStatus::Applied);
    assert!(!result.freeze_required);
    assert_eq!(
        fs::read_to_string(fx.workspace.path().join("hello.txt")).unwrap(),
        "hello from tool harness\n"
    );
    assert!(!fx.tickets.has_execution_lease(&ticket_id).unwrap());

    let call_id = result.call_id.clone();
    drop(fx.harness);
    let tickets = TicketService::open(&fx.data_dir).unwrap();
    let audits = tickets
        .list_tool_audits_for_call(&ticket_id, &call_id)
        .unwrap();
    assert_eq!(audits.len(), 4);
    assert_eq!(audits[0].phase, ToolAuditPhase::Intent);
    assert_eq!(audits[1].phase, ToolAuditPhase::Authorized);
    assert_eq!(audits[2].phase, ToolAuditPhase::Executing);
    assert_eq!(audits[3].phase, ToolAuditPhase::Result);
    assert!(audits.iter().all(|a| a.call_id == call_id));
    assert!(audits
        .iter()
        .all(|a| a.tool_name == APPLY_PATCHES_TOOL_NAME));
    assert!(audits
        .iter()
        .all(|a| !a.detail.as_deref().unwrap_or("").contains("Begin Patch")));
    assert_eq!(audits[3].call_state, Some(ToolCallState::Completed));
}

#[test]
fn denied_unbound_session() {
    let mut fx = open_fixture();
    let (binding, ticket_id, _) = seed_bound_ready(&mut fx);
    let runtime = mint_session(&fx.harness, &binding);
    fx.tickets
        .resolve_ticket(&ActorContext::user(), &ticket_id)
        .unwrap();

    let err = fx
        .harness
        .dispatch_apply_patches(
            &runtime,
            &PatchInput {
                patch: add_hello_patch().into(),
            },
        )
        .unwrap_err();
    assert!(matches!(
        err,
        ToolHarnessError::NotBound | ToolHarnessError::TicketTerminal
    ));
    assert!(!fx.workspace.path().join("hello.txt").exists());
}

#[test]
fn mismatched_stale_session_denied() {
    let mut fx = open_fixture();
    let (binding, ticket_id, agent_id) = seed_bound_ready(&mut fx);
    let runtime = mint_session(&fx.harness, &binding);
    let _new = fx
        .tickets
        .bind_ticket(&ticket_id, &agent_id, Some("sess-th-2"))
        .unwrap();

    let err = fx
        .harness
        .dispatch_apply_patches(
            &runtime,
            &PatchInput {
                patch: add_hello_patch().into(),
            },
        )
        .unwrap_err();
    assert!(matches!(
        err,
        ToolHarnessError::NotBound | ToolHarnessError::ContextSpoofDenied
    ));
    assert!(!fx.workspace.path().join("hello.txt").exists());
}

#[test]
fn just_bound_gate_closed_can_mint_and_refine_but_not_apply() {
    let mut fx = open_fixture();
    let agent = fx.tickets.declare_agent("g").unwrap();
    let ticket = fx
        .tickets
        .create_ticket("closed", "no review data yet")
        .unwrap();
    let binding = fx
        .tickets
        .bind_ticket(&ticket.ticket_id, &agent.agent_id, None)
        .unwrap();
    assert_eq!(
        fx.tickets
            .get_ticket_view(&ticket.ticket_id)
            .unwrap()
            .review_gate,
        ReviewGate::Closed
    );

    // Mint must work with Closed gate (bootstrap before refine/plan).
    let runtime = fx
        .harness
        .runtime_session_from_live_binding(&binding)
        .expect("mint while gate closed");

    let actor = ActorContext::agent(&agent.agent_id, &binding.session_id);
    fx.tickets
        .update_refined_location(&actor, &ticket.ticket_id, "src/ToolHarness")
        .unwrap();
    fx.tickets
        .update_acceptance_criteria(&actor, &ticket.ticket_id, &["done".into()])
        .unwrap();
    // Plan not written yet → gate still closed; apply denied (before Ready worktree).
    let err = fx
        .harness
        .dispatch_apply_patches(
            &runtime,
            &PatchInput {
                patch: add_hello_patch().into(),
            },
        )
        .unwrap_err();
    assert!(matches!(err, ToolHarnessError::ReviewGateClosed));

    // Complete plan → gate opens → Ready isolation → apply with same trusted session.
    fx.tickets
        .update_plan(
            &actor,
            &ticket.ticket_id,
            &[PlanStep {
                id: "p1".into(),
                title: "apply".into(),
            }],
        )
        .unwrap();
    assert_eq!(
        fx.tickets
            .get_ticket_view(&ticket.ticket_id)
            .unwrap()
            .review_gate,
        ReviewGate::Open
    );
    let session = SessionContext {
        session_id: binding.session_id.clone(),
        agent_id: binding.agent_id.clone(),
        ticket_id: binding.ticket_id.clone(),
        authz_epoch: binding.authz_epoch,
    };
    let ws = fx
        .isolation
        .create_workspace(&session, None)
        .expect("create Ready worktree after gate open");
    fx.workspace = WorkspacePath(ws.worktree_root);
    let result = fx
        .harness
        .dispatch_apply_patches(
            &runtime,
            &PatchInput {
                patch: add_hello_patch().into(),
            },
        )
        .expect("apply after gate open");
    assert_eq!(result.status, PatchStatus::Applied);
    assert_eq!(
        fs::read_to_string(fx.workspace.path().join("hello.txt")).unwrap(),
        "hello from tool harness\n"
    );
}

#[test]
fn spoofed_tool_args_denied() {
    let mut fx = open_fixture();
    let (binding, _, _) = seed_bound_ready(&mut fx);
    let runtime = mint_session(&fx.harness, &binding);

    let err = fx
        .harness
        .dispatch_apply_patches_with_claims(
            &runtime,
            &PatchInput {
                patch: add_hello_patch().into(),
            },
            &UntrustedIdentityClaims {
                ticket_id: Some("forged-ticket".into()),
                ..UntrustedIdentityClaims::none()
            },
        )
        .unwrap_err();
    assert!(matches!(err, ToolHarnessError::ContextSpoofDenied));

    let err = fx
        .harness
        .dispatch_apply_patches_with_claims(
            &runtime,
            &PatchInput {
                patch: add_hello_patch().into(),
            },
            &UntrustedIdentityClaims {
                workspace_root: Some("/tmp/evil".into()),
                ..UntrustedIdentityClaims::none()
            },
        )
        .unwrap_err();
    assert!(matches!(err, ToolHarnessError::ModelSuppliedAuthority));
    assert!(!fx.workspace.path().join("hello.txt").exists());
}

#[test]
fn forged_binding_cannot_mint_trusted_session() {
    let mut fx = open_fixture();
    let (binding, _, _) = seed_bound_ready(&mut fx);
    let forged = TicketBinding {
        ticket_id: "forged-ticket".into(),
        agent_id: binding.agent_id.clone(),
        session_id: binding.session_id.clone(),
        authz_epoch: binding.authz_epoch,
        bound_at: binding.bound_at,
    };
    let err = fx
        .harness
        .runtime_session_from_live_binding(&forged)
        .unwrap_err();
    assert!(matches!(
        err,
        ToolHarnessError::NotBound | ToolHarnessError::ContextSpoofDenied
    ));
}

#[test]
fn missing_workspace_mapping_denied() {
    let fx = open_fixture();
    let agent = fx.tickets.declare_agent("m").unwrap();
    let ticket = fx
        .tickets
        .create_ticket("no map", "workspace unset")
        .unwrap();
    let binding = fx
        .tickets
        .bind_ticket(&ticket.ticket_id, &agent.agent_id, None)
        .unwrap();
    let actor = ActorContext::agent(&agent.agent_id, &binding.session_id);
    fx.tickets
        .update_refined_location(&actor, &ticket.ticket_id, "loc")
        .unwrap();
    fx.tickets
        .update_acceptance_criteria(&actor, &ticket.ticket_id, &["c".into()])
        .unwrap();
    fx.tickets
        .update_plan(
            &actor,
            &ticket.ticket_id,
            &[PlanStep {
                id: "p1".into(),
                title: "t".into(),
            }],
        )
        .unwrap();
    let runtime = mint_session(&fx.harness, &binding);
    let err = fx
        .harness
        .dispatch_apply_patches(
            &runtime,
            &PatchInput {
                patch: add_hello_patch().into(),
            },
        )
        .unwrap_err();
    assert!(matches!(err, ToolHarnessError::MissingWorkspaceMapping));
}

#[test]
fn pre_effect_audit_failure_after_intent_no_workspace_write() {
    let mut fx = open_fixture();
    let (binding, ticket_id, _) = seed_bound_ready(&mut fx);
    let runtime = mint_session(&fx.harness, &binding);
    // Intent is committed inside begin_apply_execution; fail the next phase.
    fx.harness.inject_audit_failure(ToolAuditPhase::Authorized);

    let err = fx
        .harness
        .dispatch_apply_patches(
            &runtime,
            &PatchInput {
                patch: add_hello_patch().into(),
            },
        )
        .unwrap_err();
    assert!(matches!(err, ToolHarnessError::AuditPersistFailed { .. }));
    assert!(!fx.workspace.path().join("hello.txt").exists());
    assert!(!fx.tickets.has_execution_lease(&ticket_id).unwrap());

    let view = fx.tickets.get_ticket_view(&ticket_id).unwrap();
    let apply_audits: Vec<_> = view
        .tool_audits
        .iter()
        .filter(|a| a.tool_name == APPLY_PATCHES_TOOL_NAME)
        .collect();
    assert!(apply_audits
        .iter()
        .any(|a| a.phase == ToolAuditPhase::Intent));
    let call_id = apply_audits[0].call_id.clone();
    let audits = fx
        .tickets
        .list_tool_audits_for_call(&ticket_id, &call_id)
        .unwrap();
    assert!(audits.iter().any(|a| {
        a.phase == ToolAuditPhase::Result
            && a.call_state == Some(ToolCallState::CancelledKnownClean)
    }));
}

#[test]
fn authorized_and_executing_failures_record_known_clean_denial_same_call_id() {
    for phase in [ToolAuditPhase::Authorized, ToolAuditPhase::Executing] {
        let mut fx = open_fixture();
        let (binding, ticket_id, _) = seed_bound_ready(&mut fx);
        let runtime = mint_session(&fx.harness, &binding);
        fx.harness.inject_audit_failure(phase);

        let err = fx
            .harness
            .dispatch_apply_patches(
                &runtime,
                &PatchInput {
                    patch: add_hello_patch().into(),
                },
            )
            .unwrap_err();
        assert!(matches!(err, ToolHarnessError::AuditPersistFailed { .. }));
        assert!(!fx.workspace.path().join("hello.txt").exists());
        assert!(!fx.tickets.has_execution_lease(&ticket_id).unwrap());

        // Reopen SQLite and confirm truthful terminal state.
        let tickets = TicketService::open(&fx.data_dir).unwrap();
        let view = tickets.get_ticket_view(&ticket_id).unwrap();
        let call_id = view
            .tool_audits
            .iter()
            .find(|a| a.phase == ToolAuditPhase::Intent)
            .unwrap()
            .call_id
            .clone();
        let audits = tickets
            .list_tool_audits_for_call(&ticket_id, &call_id)
            .unwrap();
        assert!(audits.iter().all(|a| a.call_id == call_id));
        assert!(audits.iter().any(|a| a.phase == ToolAuditPhase::Intent));
        assert!(audits.iter().any(|a| {
            a.phase == ToolAuditPhase::Result
                && a.call_state == Some(ToolCallState::CancelledKnownClean)
        }));
        assert!(audits
            .iter()
            .all(|a| a.phase != ToolAuditPhase::Result
                || a.call_state != Some(ToolCallState::Completed)));
    }
}

#[test]
fn result_audit_failure_after_applied_returns_unknown_and_freezes() {
    let mut fx = open_fixture();
    let (binding, ticket_id, _) = seed_bound_ready(&mut fx);
    let runtime = mint_session(&fx.harness, &binding);
    // Primary Completed Result fails once at Ticketing boundary; recovery
    // UnknownFrozen complete_apply_execution must still clear the lease.
    fx.harness.inject_complete_apply_execution_failures(1);

    let result = fx
        .harness
        .dispatch_apply_patches(
            &runtime,
            &PatchInput {
                patch: add_hello_patch().into(),
            },
        )
        .expect("Unknown result");
    assert_eq!(result.status, PatchStatus::Unknown);
    assert!(result.freeze_required);
    assert!(fx.workspace.path().join("hello.txt").exists());
    assert!(fx
        .workspace
        .path()
        .join(".harness-patch-journal")
        .join("WORKSPACE_FREEZE")
        .exists());
    assert!(!fx.tickets.has_execution_lease(&ticket_id).unwrap());

    let tickets = TicketService::open(&fx.data_dir).unwrap();
    let call_id = result.call_id.clone();
    let audits = tickets
        .list_tool_audits_for_call(&ticket_id, &call_id)
        .unwrap();
    assert!(audits.iter().any(|a| {
        a.phase == ToolAuditPhase::Result && a.call_state == Some(ToolCallState::UnknownFrozen)
    }));
    assert!(!tickets.has_execution_lease(&ticket_id).unwrap());

    // Freeze marker makes isolation deny writes (WorkspaceNotWritable) before
    // PatchApplication can return Unknown — either outcome must not write.
    let blocked = fx.harness.dispatch_apply_patches(
        &runtime,
        &PatchInput {
            patch: "*** Begin Patch\n*** Add File: second.txt\n+x\n*** End Patch\n".into(),
        },
    );
    match blocked {
        Ok(r) => {
            assert_eq!(r.status, PatchStatus::Unknown);
            assert!(r.freeze_required);
        }
        Err(err) => {
            assert!(
                matches!(
                    err,
                    ToolHarnessError::WorkspaceNotWritable(_)
                        | ToolHarnessError::MissingWorkspaceMapping
                ),
                "post-freeze apply must stay denied: {err}"
            );
        }
    }
    assert!(!fx.workspace.path().join("second.txt").exists());
}

#[test]
fn pre_effect_terminal_result_persist_failure_retains_lease_no_workspace_write() {
    let mut fx = open_fixture();
    let (binding, ticket_id, _) = seed_bound_ready(&mut fx);
    let runtime = mint_session(&fx.harness, &binding);
    fx.harness.inject_audit_failure(ToolAuditPhase::Authorized);
    // Sticky: fail_pre_effect complete + LeaseGuard Drop retry both fail.
    fx.harness.inject_complete_apply_execution_fail_sticky();

    let err = fx
        .harness
        .dispatch_apply_patches(
            &runtime,
            &PatchInput {
                patch: add_hello_patch().into(),
            },
        )
        .unwrap_err();
    assert!(matches!(
        err,
        ToolHarnessError::UnresolvedAfterIntent { .. }
    ));
    assert!(!fx.workspace.path().join("hello.txt").exists());

    let tickets = TicketService::open(&fx.data_dir).unwrap();
    assert!(tickets.has_execution_lease(&ticket_id).unwrap());
    let view = tickets.get_ticket_view(&ticket_id).unwrap();
    let call_id = view
        .tool_audits
        .iter()
        .find(|a| a.phase == ToolAuditPhase::Intent)
        .expect("Intent")
        .call_id
        .clone();
    let audits = tickets
        .list_tool_audits_for_call(&ticket_id, &call_id)
        .unwrap();
    assert!(audits.iter().any(|a| a.phase == ToolAuditPhase::Intent));
    assert!(audits.iter().all(|a| a.phase != ToolAuditPhase::Result));
    assert!(audits.iter().all(|a| a.call_id == call_id));
}

#[test]
fn applied_result_audit_persist_failure_sticky_retains_lease_after_freeze() {
    let mut fx = open_fixture();
    let (binding, ticket_id, _) = seed_bound_ready(&mut fx);
    let runtime = mint_session(&fx.harness, &binding);
    // Primary Completed + recovery UnknownFrozen (handler + Drop) all fail.
    fx.harness.inject_complete_apply_execution_fail_sticky();

    let result = fx
        .harness
        .dispatch_apply_patches(
            &runtime,
            &PatchInput {
                patch: add_hello_patch().into(),
            },
        )
        .expect("Unknown unresolved");
    assert_eq!(result.status, PatchStatus::Unknown);
    assert!(result.freeze_required);
    assert!(fx.workspace.path().join("hello.txt").exists());
    assert!(fx
        .workspace
        .path()
        .join(".harness-patch-journal")
        .join("WORKSPACE_FREEZE")
        .exists());

    let call_id = result.call_id.clone();
    let tickets = TicketService::open(&fx.data_dir).unwrap();
    assert!(tickets.has_execution_lease(&ticket_id).unwrap());
    let audits = tickets
        .list_tool_audits_for_call(&ticket_id, &call_id)
        .unwrap();
    assert!(audits.iter().any(|a| a.phase == ToolAuditPhase::Intent));
    assert!(audits.iter().all(|a| a.phase != ToolAuditPhase::Result));
    assert!(audits.iter().all(|a| a.call_id == call_id));
    let intent_digest = audits
        .iter()
        .find(|a| a.phase == ToolAuditPhase::Intent)
        .and_then(|a| a.args_digest.clone());
    assert!(intent_digest.is_some());
}

#[test]
fn rejected_result_audit_persist_failure_retains_lease() {
    let mut fx = open_fixture();
    let (binding, ticket_id, _) = seed_bound_ready(&mut fx);
    let runtime = mint_session(&fx.harness, &binding);
    fx.harness.inject_complete_apply_execution_fail_sticky();

    let err = fx
        .harness
        .dispatch_apply_patches(
            &runtime,
            &PatchInput {
                patch: "*** Begin Patch\n*** Add File: ../escape.txt\n+x\n*** End Patch\n".into(),
            },
        )
        .unwrap_err();
    assert!(matches!(
        err,
        ToolHarnessError::AuditPersistFailed { phase, .. } if phase == "result"
    ));
    assert!(!fx.workspace.path().join("escape.txt").exists());
    // Drop may best-effort freeze on EffectStarted unwind; that is acceptable.
    // Sticky failpoint still blocks terminal UnknownFrozen commit.

    let tickets = TicketService::open(&fx.data_dir).unwrap();
    assert!(tickets.has_execution_lease(&ticket_id).unwrap());
    let view = tickets.get_ticket_view(&ticket_id).unwrap();
    let call_id = view
        .tool_audits
        .iter()
        .find(|a| a.phase == ToolAuditPhase::Intent)
        .expect("Intent")
        .call_id
        .clone();
    let audits = tickets
        .list_tool_audits_for_call(&ticket_id, &call_id)
        .unwrap();
    assert!(audits.iter().all(|a| a.call_id == call_id));
    // Sticky failpoint: neither Denied Result nor Drop UnknownFrozen committed.
    assert!(audits.iter().all(|a| a.phase != ToolAuditPhase::Result));
}

#[test]
fn lease_serializes_rebind_and_post_blocker_behind_in_flight_apply() {
    let mut fx = open_fixture();
    let data_path: PathBuf = fx.data_dir.clone();
    let (binding, ticket_id, agent_id) = seed_bound_ready(&mut fx);
    let workspace_path = fx.workspace.path().to_path_buf();
    let runtime = mint_session(&fx.harness, &binding);

    let (at_barrier, resume) = fx.harness.install_effect_barrier();
    let harness = Arc::new(fx.harness);
    let runtime = Arc::new(runtime);
    let start = Arc::new(Barrier::new(2));

    let apply_thread = {
        let harness = Arc::clone(&harness);
        let runtime = Arc::clone(&runtime);
        let start = Arc::clone(&start);
        thread::spawn(move || {
            start.wait();
            harness.dispatch_apply_patches(
                &runtime,
                &PatchInput {
                    patch: add_hello_patch().into(),
                },
            )
        })
    };

    start.wait();
    // Wait until apply is paused after lease+Intent+Authorized+Executing.
    at_barrier
        .recv_timeout(Duration::from_secs(5))
        .expect("apply reached effect barrier");

    let other = TicketService::open(&data_path).unwrap();
    assert!(other.has_execution_lease(&ticket_id).unwrap());

    let rebind_err = other
        .bind_ticket(&ticket_id, &agent_id, Some("sess-conflict"))
        .unwrap_err();
    assert!(matches!(rebind_err, TicketingError::ExecutionLeaseHeld(_)));

    let blocker_err = other
        .append_post_blocker_problem(
            &ActorContext::user(),
            &ticket_id,
            "blocker while apply leased",
        )
        .unwrap_err();
    assert!(matches!(blocker_err, TicketingError::ExecutionLeaseHeld(_)));

    // No file yet (still before effect).
    assert!(!workspace_path.join("hello.txt").exists());

    resume.send(()).unwrap();
    let result = apply_thread.join().unwrap().expect("apply ok");
    assert_eq!(result.status, PatchStatus::Applied);
    assert!(workspace_path.join("hello.txt").exists());
    assert!(!TicketService::open(&data_path)
        .unwrap()
        .has_execution_lease(&ticket_id)
        .unwrap());

    // After lease release, rebind succeeds (serialized behind apply).
    TicketService::open(&data_path)
        .unwrap()
        .bind_ticket(&ticket_id, &agent_id, Some("sess-after"))
        .unwrap();
}

#[test]
fn stale_session_denied_even_if_caller_holds_old_runtime_session() {
    let mut fx = open_fixture();
    let (binding, ticket_id, agent_id) = seed_bound_ready(&mut fx);
    let runtime = mint_session(&fx.harness, &binding);
    // Supersede before apply — old trusted session must fail at begin_apply_execution.
    fx.tickets
        .bind_ticket(&ticket_id, &agent_id, Some("sess-newer"))
        .unwrap();
    let err = fx
        .harness
        .dispatch_apply_patches(
            &runtime,
            &PatchInput {
                patch: add_hello_patch().into(),
            },
        )
        .unwrap_err();
    assert!(matches!(
        err,
        ToolHarnessError::NotBound | ToolHarnessError::ContextSpoofDenied
    ));
    assert!(!fx.workspace.path().join("hello.txt").exists());
    assert!(!fx.tickets.has_execution_lease(&ticket_id).unwrap());
}

#[test]
fn panic_before_effect_commits_cancelled_known_clean_and_releases_lease() {
    let mut fx = open_fixture();
    let (binding, ticket_id, _) = seed_bound_ready(&mut fx);
    let runtime = mint_session(&fx.harness, &binding);
    fx.harness.inject_panic_before_effect();

    let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        fx.harness.dispatch_apply_patches(
            &runtime,
            &PatchInput {
                patch: add_hello_patch().into(),
            },
        )
    }));
    assert!(result.is_err());
    assert!(!fx.workspace.path().join("hello.txt").exists());
    assert!(!fx
        .workspace
        .path()
        .join(".harness-patch-journal")
        .join("WORKSPACE_FREEZE")
        .exists());
    assert!(!fx.tickets.has_execution_lease(&ticket_id).unwrap());

    let view = fx.tickets.get_ticket_view(&ticket_id).unwrap();
    let call_id = view
        .tool_audits
        .iter()
        .find(|a| a.phase == ToolAuditPhase::Intent)
        .expect("Intent")
        .call_id
        .clone();
    let audits = fx
        .tickets
        .list_tool_audits_for_call(&ticket_id, &call_id)
        .unwrap();
    assert!(audits.iter().any(|a| {
        a.phase == ToolAuditPhase::Result
            && a.call_state == Some(ToolCallState::CancelledKnownClean)
    }));
}

#[test]
fn panic_after_effect_before_result_unknown_freeze_and_conditional_lease() {
    let mut fx = open_fixture();
    let (binding, ticket_id, _) = seed_bound_ready(&mut fx);
    let runtime = mint_session(&fx.harness, &binding);
    fx.harness.inject_panic_after_effect();

    let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        fx.harness.dispatch_apply_patches(
            &runtime,
            &PatchInput {
                patch: add_hello_patch().into(),
            },
        )
    }));
    assert!(result.is_err());
    // Effect may have applied the file before panic.
    assert!(fx.workspace.path().join("hello.txt").exists());
    assert!(fx
        .workspace
        .path()
        .join(".harness-patch-journal")
        .join("WORKSPACE_FREEZE")
        .exists());
    // Freeze confirmed + durable UnknownFrozen Result ⇒ lease released.
    assert!(!fx.tickets.has_execution_lease(&ticket_id).unwrap());

    let view = fx.tickets.get_ticket_view(&ticket_id).unwrap();
    let call_id = view
        .tool_audits
        .iter()
        .find(|a| a.phase == ToolAuditPhase::Intent)
        .expect("Intent")
        .call_id
        .clone();
    let audits = fx
        .tickets
        .list_tool_audits_for_call(&ticket_id, &call_id)
        .unwrap();
    assert!(audits.iter().any(|a| {
        a.phase == ToolAuditPhase::Result && a.call_state == Some(ToolCallState::UnknownFrozen)
    }));
}

#[test]
fn patch_input_rejects_smuggled_call_id_field() {
    let raw = r#"{"patch":"x","call_id":"nope"}"#;
    let err = serde_json::from_str::<PatchInput>(raw).unwrap_err();
    let msg = err.to_string();
    assert!(msg.contains("unknown field") || msg.contains("call_id"));
}

#[test]
fn preview_requires_trusted_context_but_does_not_write() {
    let mut fx = open_fixture();
    let (binding, _, _) = seed_bound_ready(&mut fx);
    let runtime = mint_session(&fx.harness, &binding);
    let preview = fx
        .harness
        .dispatch_preview_patches(
            &runtime,
            &PatchInput {
                patch: add_hello_patch().into(),
            },
        )
        .unwrap();
    assert_eq!(preview.files.len(), 1);
    assert!(!fx.workspace.path().join("hello.txt").exists());
}
