//! CodexRuntime startup serialization + crash-recovery tests.
//!
//! Simulates process death by creating Intent+lease then dropping process-local
//! objects without completing them (SIGKILL analogue). Requires non-default
//! features:
//!
//! ```text
//! cargo test --workspace --locked \
//!   --features codex-harness-patch-application/test-support,codex-harness-codex-runtime/test-support
//! ```

use std::fs;
use std::os::unix::fs::symlink;
use std::path::Path;
use std::process::Command;
use std::sync::{Arc, Barrier};
use std::thread;
use std::time::Duration;

use codex_harness_codex_runtime::{CodexRuntime, CodexRuntimeError, RuntimeConfig};
use codex_harness_patch_application::{
    freeze_marker_confirmed_regular, PatchInput, PatchStatus, ToolHarness, ToolHarnessError,
    APPLY_PATCHES_TOOL_NAME,
};
use codex_harness_runtime::{
    ActorContext, PlanStep, ReviewGate, TicketBinding, TicketService, ToolAuditEvent,
    ToolAuditPhase, ToolCallState,
};
use codex_harness_workspace_isolation::{WorkspaceIsolationConfig, WorkspaceIsolationService};
use tempfile::tempdir;
use time::OffsetDateTime;

struct CrashFixture {
    data_dir: tempfile::TempDir,
    workspace: tempfile::TempDir,
    tickets: TicketService,
    binding: TicketBinding,
    ticket_id: String,
    call_id: String,
    digest: String,
}

fn seed_bound_ready(tickets: &TicketService, workspace: &Path) -> (TicketBinding, String) {
    let agent = tickets.declare_agent("runtime-recovery-agent").unwrap();
    let ticket = tickets
        .create_ticket("crash recovery", "orphaned lease must freeze")
        .unwrap();
    let binding = tickets
        .bind_ticket(&ticket.ticket_id, &agent.agent_id, Some("sess-rt-1"))
        .unwrap();
    let actor = ActorContext::agent(&agent.agent_id, &binding.session_id);
    tickets
        .update_refined_location(&actor, &ticket.ticket_id, "src/CodexRuntime")
        .unwrap();
    tickets
        .update_acceptance_criteria(&actor, &ticket.ticket_id, &["recovered".into()])
        .unwrap();
    tickets
        .update_plan(
            &actor,
            &ticket.ticket_id,
            &[PlanStep {
                id: "recover".into(),
                title: "startup reconcile".into(),
            }],
        )
        .unwrap();
    assert_eq!(
        tickets
            .get_ticket_view(&ticket.ticket_id)
            .unwrap()
            .review_gate,
        ReviewGate::Open
    );
    tickets
        .set_workspace_mapping(&ActorContext::runtime(), &ticket.ticket_id, workspace)
        .unwrap();
    (binding, ticket.ticket_id)
}

/// Simulate SIGKILL: durable Intent+lease committed, process objects dropped.
fn simulate_crash_with_orphan_lease() -> CrashFixture {
    let data_dir = tempdir().unwrap();
    let workspace = tempdir().unwrap();
    let tickets = TicketService::open(data_dir.path()).unwrap();
    let (binding, ticket_id) = seed_bound_ready(&tickets, workspace.path());

    let call_id = format!("call_crash_{}", uuid_like());
    let digest = "digest-crash-orphan-001".to_string();
    let session = codex_harness_runtime::SessionContext {
        session_id: binding.session_id.clone(),
        agent_id: binding.agent_id.clone(),
        ticket_id: ticket_id.clone(),
        authz_epoch: binding.authz_epoch,
    };
    let intent = ToolAuditEvent {
        call_id: call_id.clone(),
        phase: ToolAuditPhase::Intent,
        tool_name: APPLY_PATCHES_TOOL_NAME.into(),
        args_digest: Some(digest.clone()),
        call_state: Some(ToolCallState::PendingIntent),
        detail: Some("simulated pre-crash Intent".into()),
        created_at: OffsetDateTime::now_utc(),
    };
    let lease = tickets
        .begin_apply_execution(&session, &call_id, intent)
        .expect("durable Intent+lease");
    assert_eq!(lease.call_id, call_id);
    assert!(tickets.has_execution_lease(&ticket_id).unwrap());

    // Drop in-process objects — lease remains in SQLite (SIGKILL analogue).
    drop(tickets);

    let tickets = TicketService::open(data_dir.path()).unwrap();
    assert!(
        tickets.has_execution_lease(&ticket_id).unwrap(),
        "lease must survive reopen"
    );

    CrashFixture {
        data_dir,
        workspace,
        tickets,
        binding,
        ticket_id,
        call_id,
        digest,
    }
}

/// Orphan lease whose workspace_hint walks through a **parent** symlink component.
///
/// Layout: `tree/via_link` → `tree/real_ws`, workspace = `tree/via_link/project`
/// (parent component is a symlink; leaf is an otherwise valid directory).
///
/// Returns `(data_dir, workspace_tree, ticket_id)` — keep `workspace_tree` alive
/// for the duration of the assertion.
fn simulate_crash_with_symlink_parent_workspace() -> (tempfile::TempDir, tempfile::TempDir, String)
{
    let data_dir = tempdir().unwrap();
    let tree = tempdir().unwrap();
    let real = tree.path().join("real_ws");
    fs::create_dir(&real).unwrap();
    let project = real.join("project");
    fs::create_dir(&project).unwrap();
    let via = tree.path().join("via_link");
    symlink(&real, &via).unwrap();
    let workspace_via_parent_link = via.join("project");
    assert!(
        fs::symlink_metadata(&via).unwrap().file_type().is_symlink(),
        "via_link must be a symlink parent component"
    );
    assert!(
        workspace_via_parent_link.is_dir(),
        "leaf project dir must exist via the symlink parent"
    );

    let tickets = TicketService::open(data_dir.path()).unwrap();
    let (binding, ticket_id) = seed_bound_ready(&tickets, &workspace_via_parent_link);
    let call_id = format!("call_symlink_parent_{}", uuid_like());
    let session = codex_harness_runtime::SessionContext {
        session_id: binding.session_id.clone(),
        agent_id: binding.agent_id.clone(),
        ticket_id: ticket_id.clone(),
        authz_epoch: binding.authz_epoch,
    };
    let intent = ToolAuditEvent {
        call_id: call_id.clone(),
        phase: ToolAuditPhase::Intent,
        tool_name: APPLY_PATCHES_TOOL_NAME.into(),
        args_digest: Some("digest-symlink-parent".into()),
        call_state: Some(ToolCallState::PendingIntent),
        detail: None,
        created_at: OffsetDateTime::now_utc(),
    };
    tickets
        .begin_apply_execution(&session, &call_id, intent)
        .unwrap();
    drop(tickets);
    (data_dir, tree, ticket_id)
}

fn uuid_like() -> String {
    use std::time::{SystemTime, UNIX_EPOCH};
    let n = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    format!("{n:x}")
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

/// Minimal isolation service so `ToolHarness::new` compiles; Ready mapping is
/// not required for freeze-denial assertions that only need apply to fail closed.
fn open_isolation(
    data_path: &Path,
    tickets: TicketService,
) -> (tempfile::TempDir, Arc<WorkspaceIsolationService>) {
    let root = tempdir().unwrap();
    let repo = root.path().join("repo");
    let managed = root.path().join("managed");
    fs::create_dir_all(&repo).unwrap();
    fs::create_dir_all(&managed).unwrap();
    git(&repo, &["-c", "init.defaultBranch=main", "init"]);
    git(&repo, &["config", "user.email", "test@example.com"]);
    git(&repo, &["config", "user.name", "Test"]);
    fs::write(repo.join("tracked.txt"), b"ok\n").unwrap();
    git(&repo, &["add", "tracked.txt"]);
    git(&repo, &["commit", "-m", "baseline"]);
    let isolation = Arc::new(
        WorkspaceIsolationService::open(
            WorkspaceIsolationConfig {
                repository_root: repo,
                managed_worktree_root: managed,
                data_dir: data_path.join("workspaces"),
                default_baseline_ref: "HEAD".into(),
                git_timeout: Duration::from_secs(30),
            },
            tickets,
        )
        .expect("open isolation"),
    );
    (root, isolation)
}

#[test]
fn startup_reconciles_orphan_lease_freeze_unknown_and_denies_new_apply() {
    let fx = simulate_crash_with_orphan_lease();
    let data_path = fx.data_dir.path().to_path_buf();
    let workspace_path = fx.workspace.path().to_path_buf();
    let call_id = fx.call_id.clone();
    let digest = fx.digest.clone();
    let ticket_id = fx.ticket_id.clone();
    let binding = fx.binding.clone();
    drop(fx.tickets); // reopen TicketService via data_dir for assertions

    let (runtime, startup) =
        CodexRuntime::start(RuntimeConfig::new(&data_path)).expect("startup must succeed");
    assert_eq!(startup.reconciled_call_ids, vec![call_id.clone()]);
    assert!(startup
        .frozen_workspaces
        .iter()
        .any(|p| p == &workspace_path));
    assert_eq!(runtime.data_dir(), data_path.as_path());
    assert!(freeze_marker_confirmed_regular(&workspace_path));

    let tickets = TicketService::open(runtime.data_dir()).unwrap();
    assert!(!tickets.has_execution_lease(&ticket_id).unwrap());
    let audits = tickets
        .list_tool_audits_for_call(&ticket_id, &call_id)
        .unwrap();
    let result = audits
        .iter()
        .find(|a| a.phase == ToolAuditPhase::Result)
        .expect("Result audit");
    assert_eq!(result.call_state, Some(ToolCallState::UnknownFrozen));
    assert_eq!(result.args_digest.as_deref(), Some(digest.as_str()));
    assert_eq!(result.call_id, call_id);
    assert_eq!(result.tool_name, APPLY_PATCHES_TOOL_NAME);

    // New apply stays denied: freeze marker + no Ready isolation write root.
    let (_iso_root, isolation) =
        open_isolation(&data_path, TicketService::open(&data_path).unwrap());
    let harness = ToolHarness::new(TicketService::open(&data_path).unwrap(), isolation);
    let session = harness.runtime_session_from_live_binding(&binding).unwrap();
    let denied = harness.dispatch_apply_patches(
        &session,
        &PatchInput {
            patch: "*** Begin Patch\n*** Add File: x.txt\n+x\n*** End Patch\n".into(),
        },
    );
    match denied {
        Ok(blocked) => {
            assert_eq!(blocked.status, PatchStatus::Unknown);
            assert!(blocked.freeze_required);
        }
        Err(err) => {
            assert!(
                matches!(
                    err,
                    ToolHarnessError::WorkspaceNotWritable(_)
                        | ToolHarnessError::MissingWorkspaceMapping
                ),
                "apply must stay denied after freeze: {err}"
            );
        }
    }

    // Repeated startup is idempotent (no leases left).
    drop(runtime);
    let (_runtime2, startup2) =
        CodexRuntime::start(RuntimeConfig::new(&data_path)).expect("second start");
    assert!(startup2.reconciled_call_ids.is_empty());
    assert!(freeze_marker_confirmed_regular(&workspace_path));
    let tickets = TicketService::open(&data_path).unwrap();
    let audits2 = tickets
        .list_tool_audits_for_call(&ticket_id, &call_id)
        .unwrap();
    assert_eq!(
        audits2
            .iter()
            .filter(|a| a.phase == ToolAuditPhase::Result
                && a.call_state == Some(ToolCallState::UnknownFrozen))
            .count(),
        1,
        "must not duplicate UnknownFrozen on idle restart"
    );
}

#[test]
fn terminal_persist_failure_retains_lease_and_fails_startup() {
    let fx = simulate_crash_with_orphan_lease();
    let data_path = fx.data_dir.path().to_path_buf();
    let ticket_id = fx.ticket_id.clone();
    drop(fx.tickets);

    let tickets = TicketService::open(&data_path).unwrap();
    tickets.inject_complete_apply_execution_fail_sticky();
    let err = CodexRuntime::start_with_tickets(RuntimeConfig::new(&data_path), tickets)
        .expect_err("startup must fail when terminal Result cannot persist");
    match err {
        CodexRuntimeError::LeaseReconciliationFailed { detail, .. } => {
            assert!(
                detail.contains("UnknownFrozen") || detail.contains("persist"),
                "{detail}"
            );
        }
        other => panic!("unexpected error: {other}"),
    }
    let tickets = TicketService::open(&data_path).unwrap();
    assert!(
        tickets.has_execution_lease(&ticket_id).unwrap(),
        "lease must be retained after terminal persist failure"
    );
    // Freeze may have been written before persist failed — evidence kept.
    assert!(freeze_marker_confirmed_regular(fx.workspace.path()));

    // Cleared failpoint (fresh TicketService inside start): recovery succeeds.
    let (runtime, startup) = CodexRuntime::start(RuntimeConfig::new(&data_path)).unwrap();
    assert_eq!(startup.reconciled_call_ids, vec![fx.call_id.clone()]);
    let tickets = TicketService::open(runtime.data_dir()).unwrap();
    assert!(!tickets.has_execution_lease(&ticket_id).unwrap());
}

#[test]
fn invalid_or_missing_workspace_retains_lease_and_fails_startup() {
    let data_dir = tempdir().unwrap();
    let workspace = tempdir().unwrap();
    let tickets = TicketService::open(data_dir.path()).unwrap();
    let (binding, ticket_id) = seed_bound_ready(&tickets, workspace.path());
    let call_id = format!("call_missing_ws_{}", uuid_like());
    let session = codex_harness_runtime::SessionContext {
        session_id: binding.session_id.clone(),
        agent_id: binding.agent_id.clone(),
        ticket_id: ticket_id.clone(),
        authz_epoch: binding.authz_epoch,
    };
    let intent = ToolAuditEvent {
        call_id: call_id.clone(),
        phase: ToolAuditPhase::Intent,
        tool_name: APPLY_PATCHES_TOOL_NAME.into(),
        args_digest: Some("d".into()),
        call_state: Some(ToolCallState::PendingIntent),
        detail: None,
        created_at: OffsetDateTime::now_utc(),
    };
    tickets
        .begin_apply_execution(&session, &call_id, intent)
        .unwrap();
    // Remove workspace directory → unavailable.
    let ws_path = workspace.path().to_path_buf();
    drop(workspace);
    let _ = fs::remove_dir_all(&ws_path);
    drop(tickets);

    let err = CodexRuntime::start(RuntimeConfig::new(data_dir.path())).unwrap_err();
    match err {
        CodexRuntimeError::LeaseReconciliationFailed { detail, .. } => {
            assert!(
                detail.contains("unavailable")
                    || detail.contains("workspace")
                    || detail.contains("mapping")
                    || detail.contains("unresolved")
                    || detail.contains("symlink"),
                "{detail}"
            );
        }
        other => panic!("unexpected: {other}"),
    }
    let tickets = TicketService::open(data_dir.path()).unwrap();
    assert!(tickets.has_execution_lease(&ticket_id).unwrap());
}

#[test]
fn parent_symlink_workspace_component_fails_startup_retains_lease() {
    let (data_dir, tree, ticket_id) = simulate_crash_with_symlink_parent_workspace();
    let err = CodexRuntime::start(RuntimeConfig::new(data_dir.path())).unwrap_err();
    match err {
        CodexRuntimeError::LeaseReconciliationFailed { detail, .. } => {
            assert!(
                detail.contains("symlink")
                    || detail.contains("noncanonical")
                    || detail.contains("symlink-escaped"),
                "{detail}"
            );
        }
        other => panic!("unexpected: {other}"),
    }
    let tickets = TicketService::open(data_dir.path()).unwrap();
    assert!(
        tickets.has_execution_lease(&ticket_id).unwrap(),
        "lease retained when parent path component is a symlink"
    );
    // Keep symlink tree alive through assertions.
    drop(tree);
}

#[test]
fn symlink_freeze_marker_is_not_followed_and_startup_fails() {
    let fx = simulate_crash_with_orphan_lease();
    let data_path = fx.data_dir.path().to_path_buf();
    let ticket_id = fx.ticket_id.clone();
    let journal = fx.workspace.path().join(".harness-patch-journal");
    fs::create_dir_all(&journal).unwrap();
    let outside = fx.workspace.path().join("outside_freeze_target");
    fs::write(&outside, "do-not-write-here\n").unwrap();
    symlink(&outside, journal.join("WORKSPACE_FREEZE")).unwrap();
    drop(fx.tickets);

    let err = CodexRuntime::start(RuntimeConfig::new(&data_path)).unwrap_err();
    match err {
        CodexRuntimeError::LeaseReconciliationFailed { detail, .. } => {
            assert!(
                detail.contains("symlink") || detail.contains("freeze"),
                "{detail}"
            );
        }
        other => panic!("unexpected: {other}"),
    }
    assert_eq!(
        fs::read_to_string(&outside).unwrap(),
        "do-not-write-here\n",
        "must not write through freeze symlink"
    );
    let tickets = TicketService::open(&data_path).unwrap();
    assert!(tickets.has_execution_lease(&ticket_id).unwrap());
}

#[test]
fn concurrent_runtime_lock_denies_second_before_db_open_and_allows_after_drop() {
    let data_dir = tempdir().unwrap();
    // Seed DB once under first successful start path.
    let _ = TicketService::open(data_dir.path()).unwrap();
    let db_path = data_dir.path().join("ticketing.sqlite3");
    let before_meta = fs::metadata(&db_path).unwrap();
    let before_mtime = before_meta.modified().unwrap();
    let before_len = before_meta.len();

    let (rt1, _) = CodexRuntime::start(RuntimeConfig::new(data_dir.path())).unwrap();
    // Second start must fail on instance lock before mutating/opening schema path.
    let err = CodexRuntime::start(RuntimeConfig::new(data_dir.path())).unwrap_err();
    assert!(
        matches!(err, CodexRuntimeError::InstanceLockHeld(_)),
        "{err}"
    );
    let after_meta = fs::metadata(&db_path).unwrap();
    assert_eq!(after_meta.len(), before_len);
    assert_eq!(after_meta.modified().unwrap(), before_mtime);

    drop(rt1);
    thread::sleep(Duration::from_millis(20));
    let (rt2, startup) = CodexRuntime::start(RuntimeConfig::new(data_dir.path())).unwrap();
    assert!(startup.reconciled_call_ids.is_empty());
    drop(rt2);
}

#[test]
fn concurrent_lock_with_threads() {
    let data_dir = tempdir().unwrap();
    let _ = TicketService::open(data_dir.path()).unwrap();
    let path = data_dir.path().to_path_buf();
    let barrier = Arc::new(Barrier::new(2));

    let b1 = Arc::clone(&barrier);
    let p1 = path.clone();
    let t1 = thread::spawn(move || {
        let rt = CodexRuntime::start(RuntimeConfig::new(&p1)).unwrap();
        b1.wait();
        thread::sleep(Duration::from_millis(80));
        drop(rt);
    });

    let b2 = Arc::clone(&barrier);
    let p2 = path.clone();
    let t2 = thread::spawn(move || {
        b2.wait();
        // While t1 holds lock:
        let err = CodexRuntime::start(RuntimeConfig::new(&p2)).unwrap_err();
        assert!(matches!(err, CodexRuntimeError::InstanceLockHeld(_)));
    });

    t1.join().unwrap();
    t2.join().unwrap();
    let _ = CodexRuntime::start(RuntimeConfig::new(&path)).unwrap();
}

#[test]
fn symlink_lock_path_is_rejected() {
    let data_dir = tempdir().unwrap();
    fs::create_dir_all(data_dir.path()).unwrap();
    let outside = data_dir.path().join("lock_symlink_target");
    fs::write(&outside, "do-not-lock-through\n").unwrap();
    let lock_path = data_dir.path().join("codex-runtime.instance.lock");
    symlink(&outside, &lock_path).unwrap();

    let err = CodexRuntime::start(RuntimeConfig::new(data_dir.path())).unwrap_err();
    match err {
        CodexRuntimeError::InstanceLockIo(detail) => {
            assert!(detail.contains("symlink"), "{detail}");
        }
        other => panic!("expected InstanceLockIo for symlink lock, got: {other}"),
    }
    assert_eq!(
        fs::read_to_string(&outside).unwrap(),
        "do-not-lock-through\n",
        "must not open/write through lock symlink"
    );
}

#[test]
fn repeated_recovery_preserves_journal_evidence() {
    let fx = simulate_crash_with_orphan_lease();
    let data_path = fx.data_dir.path().to_path_buf();
    let workspace_path = fx.workspace.path().to_path_buf();
    // Plant leftover journal evidence that must not be deleted.
    let journal = workspace_path.join(".harness-patch-journal");
    fs::create_dir_all(&journal).unwrap();
    let evidence = journal.join("orphan_call.journal");
    fs::write(&evidence, "UNFINISHED evidence\n").unwrap();
    drop(fx.tickets);

    let (rt, _) = CodexRuntime::start(RuntimeConfig::new(&data_path)).unwrap();
    assert!(evidence.is_file(), "journal evidence must remain");
    assert!(freeze_marker_confirmed_regular(&workspace_path));
    drop(rt);

    let (_rt2, startup2) = CodexRuntime::start(RuntimeConfig::new(&data_path)).unwrap();
    assert!(startup2.reconciled_call_ids.is_empty());
    assert!(evidence.is_file());
    let marker = journal.join("WORKSPACE_FREEZE");
    let contents = fs::read_to_string(&marker).unwrap();
    assert!(contents.contains("call_id="));
}
