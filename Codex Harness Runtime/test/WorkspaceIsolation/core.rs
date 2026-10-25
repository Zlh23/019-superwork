//! WorkspaceIsolation core integration tests.
//!
//! Requires non-default `test-support`:
//! ```text
//! cargo test -p codex-harness-workspace-isolation --locked --features test-support
//! ```

use std::fs;
use std::os::unix::fs::symlink;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Arc;
use std::time::Duration;

use codex_harness_patch_application::{
    ensure_durable_workspace_freeze, PatchInput, PatchStatus, ToolHarness, ToolHarnessError,
};
use codex_harness_runtime::{
    ActorContext, PlanStep, ReviewGate, SessionContext, TicketBinding, TicketService,
};
use codex_harness_workspace_isolation::{
    CreateFailpoints, GitFailpoints, WorkspaceIsolationConfig, WorkspaceIsolationError,
    WorkspaceIsolationService, WorkspaceState,
};
use tempfile::tempdir;

struct RepoFixture {
    /// Temp parent holding repo + managed worktrees + ticketing data.
    _root: tempfile::TempDir,
    repo: PathBuf,
    managed: PathBuf,
    data_dir: PathBuf,
    tickets: TicketService,
    isolation: Arc<WorkspaceIsolationService>,
    /// Absolute path to an untracked dirty file in the main checkout.
    dirty_file: PathBuf,
    dirty_bytes: Vec<u8>,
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

fn git_out(repo: &Path, args: &[&str]) -> Vec<u8> {
    let out = Command::new("git")
        .arg("-C")
        .arg(repo)
        .args(args)
        .output()
        .expect("spawn git");
    assert!(
        out.status.success(),
        "git {:?} failed: {}",
        args,
        String::from_utf8_lossy(&out.stderr)
    );
    out.stdout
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

    let dirty_bytes = b"main dirty untracked payload v1\n".to_vec();
    let dirty_file = repo.join("main-dirty-untracked.bin");
    fs::write(&dirty_file, &dirty_bytes).unwrap();

    // Also a modified tracked file (dirty index/worktree).
    fs::write(
        repo.join("tracked.txt"),
        b"baseline content\nmain local edit\n",
    )
    .unwrap();

    let tickets = TicketService::open(data_dir.join("tickets")).unwrap();
    let isolation = Arc::new(
        WorkspaceIsolationService::open(
            WorkspaceIsolationConfig {
                repository_root: repo.clone(),
                managed_worktree_root: managed.clone(),
                data_dir: data_dir.join("workspaces"),
                default_baseline_ref: "HEAD".into(),
                git_timeout: Duration::from_secs(30),
            },
            TicketService::open(data_dir.join("tickets")).unwrap(),
        )
        .expect("open isolation"),
    );

    RepoFixture {
        _root: root,
        repo,
        managed,
        data_dir,
        tickets,
        isolation,
        dirty_file,
        dirty_bytes,
    }
}

fn tool_harness(fx: &RepoFixture) -> ToolHarness {
    ToolHarness::new(
        TicketService::open(fx.data_dir.join("tickets")).unwrap(),
        Arc::clone(&fx.isolation),
    )
}

fn seed_bound_ready(tickets: &TicketService) -> (TicketBinding, SessionContext) {
    let agent = tickets.declare_agent("ws-iso-agent").unwrap();
    let ticket = tickets
        .create_ticket("workspace isolation", "need isolated worktree")
        .unwrap();
    let binding = tickets
        .bind_ticket(&ticket.ticket_id, &agent.agent_id, Some("sess-ws-1"))
        .unwrap();
    let actor = ActorContext::agent(&agent.agent_id, &binding.session_id);
    tickets
        .update_refined_location(&actor, &ticket.ticket_id, "src/WorkspaceIsolation")
        .unwrap();
    tickets
        .update_acceptance_criteria(&actor, &ticket.ticket_id, &["worktree ready".into()])
        .unwrap();
    tickets
        .update_plan(
            &actor,
            &ticket.ticket_id,
            &[PlanStep {
                id: "iso".into(),
                title: "create isolated workspace".into(),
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
    let session = SessionContext {
        session_id: binding.session_id.clone(),
        agent_id: binding.agent_id.clone(),
        ticket_id: binding.ticket_id.clone(),
        authz_epoch: binding.authz_epoch,
    };
    (binding, session)
}

fn main_snapshot(repo: &Path) -> (String, Vec<u8>) {
    let head = String::from_utf8_lossy(&git_out(repo, &["rev-parse", "HEAD"]))
        .trim()
        .to_string();
    let porcelain = git_out(
        repo,
        &["status", "--porcelain=v2", "-z", "--untracked-files=all"],
    );
    (head, porcelain)
}

fn assert_main_dirt_preserved(fx: &RepoFixture, before: &(String, Vec<u8>)) {
    let after = main_snapshot(&fx.repo);
    assert_eq!(before.0, after.0, "main HEAD must be unchanged");
    assert_eq!(
        before.1, after.1,
        "main porcelain status must be byte-identical"
    );
    assert_eq!(
        fs::read(&fx.dirty_file).unwrap(),
        fx.dirty_bytes,
        "untracked dirty file must be preserved byte-for-byte"
    );
    let tracked = fs::read_to_string(fx.repo.join("tracked.txt")).unwrap();
    assert!(
        tracked.contains("main local edit"),
        "main tracked dirty edit must remain"
    );
}

#[test]
fn create_preserves_dirty_main_and_starts_at_baseline() {
    let fx = open_repo_fixture();
    let before = main_snapshot(&fx.repo);
    let (_binding, session) = seed_bound_ready(&fx.tickets);

    let ws = fx
        .isolation
        .create_workspace(&session, None)
        .expect("create workspace");
    assert_eq!(ws.state, WorkspaceState::Ready);
    assert!(ws.worktree_root.starts_with(&fx.managed));
    assert_eq!(ws.worktree_root, fx.managed.join(&session.ticket_id));

    let expected_baseline = String::from_utf8_lossy(&git_out(&fx.repo, &["rev-parse", "HEAD"]))
        .trim()
        .to_string();
    assert_eq!(ws.baseline_commit, expected_baseline);
    let wt_head = String::from_utf8_lossy(&git_out(&ws.worktree_root, &["rev-parse", "HEAD"]))
        .trim()
        .to_string();
    assert_eq!(wt_head, expected_baseline);

    // Worktree is clean at baseline — no main dirty file copied.
    assert!(!ws.worktree_root.join("main-dirty-untracked.bin").exists());
    let wt_tracked = fs::read_to_string(ws.worktree_root.join("tracked.txt")).unwrap();
    assert_eq!(wt_tracked, "baseline content\n");

    assert_main_dirt_preserved(&fx, &before);

    let hint = fx
        .tickets
        .workspace_hint_for_ticket(&session.ticket_id)
        .unwrap()
        .expect("mapping set");
    assert_eq!(PathBuf::from(hint), ws.worktree_root);
}

#[test]
fn patch_via_tool_harness_writes_only_inside_worktree() {
    let fx = open_repo_fixture();
    let before = main_snapshot(&fx.repo);
    let (binding, session) = seed_bound_ready(&fx.tickets);
    let ws = fx.isolation.create_workspace(&session, None).unwrap();

    let harness = tool_harness(&fx);
    let runtime = harness.runtime_session_from_live_binding(&binding).unwrap();
    let result = harness
        .dispatch_apply_patches(
            &runtime,
            &PatchInput {
                patch: "*** Begin Patch\n*** Add File: only-in-worktree.txt\n+hello isolation\n*** End Patch\n"
                    .into(),
            },
        )
        .expect("apply");
    assert_eq!(result.status, PatchStatus::Applied);
    assert_eq!(
        fs::read_to_string(ws.worktree_root.join("only-in-worktree.txt")).unwrap(),
        "hello isolation\n"
    );
    assert!(
        !fx.repo.join("only-in-worktree.txt").exists(),
        "main checkout must not receive the patch"
    );
    assert_main_dirt_preserved(&fx, &before);
}

#[test]
fn forged_stale_and_closed_gate_sessions_denied() {
    let fx = open_repo_fixture();
    let (binding, session) = seed_bound_ready(&fx.tickets);

    let mut forged = session.clone();
    forged.authz_epoch = session.authz_epoch + 99;
    let err = fx.isolation.create_workspace(&forged, None).unwrap_err();
    assert!(
        matches!(
            err,
            WorkspaceIsolationError::AuthDenied(_) | WorkspaceIsolationError::Ticketing(_)
        ),
        "forged epoch denied: {err}"
    );

    // Close gate via post-blocker (increments epoch, closes gate).
    fx.tickets
        .append_post_blocker_problem(
            &ActorContext::user(),
            &binding.ticket_id,
            "blocker closes gate",
        )
        .unwrap();
    let view = fx.tickets.get_ticket_view(&binding.ticket_id).unwrap();
    assert_eq!(view.review_gate, ReviewGate::Closed);
    // Session authz_epoch is stale after rebind semantics — also gate closed.
    let err = fx.isolation.create_workspace(&session, None).unwrap_err();
    assert!(
        matches!(
            err,
            WorkspaceIsolationError::ReviewGateClosed
                | WorkspaceIsolationError::AuthDenied(_)
                | WorkspaceIsolationError::Ticketing(_)
        ),
        "closed gate denied: {err}"
    );
}

#[test]
fn duplicate_ticket_cannot_create_second_worktree() {
    let fx = open_repo_fixture();
    let (_binding, session) = seed_bound_ready(&fx.tickets);
    let first = fx.isolation.create_workspace(&session, None).unwrap();
    let err = fx.isolation.create_workspace(&session, None).unwrap_err();
    assert!(
        matches!(
            err,
            WorkspaceIsolationError::AlreadyExists(_)
                | WorkspaceIsolationError::DuplicateWorkspace(_)
        ),
        "duplicate denied: {err}"
    );
    let again = fx
        .isolation
        .get_workspace_by_ticket(&session.ticket_id)
        .unwrap()
        .unwrap();
    assert_eq!(again.workspace_id, first.workspace_id);
}

#[test]
fn path_symlink_escape_and_occupied_target_denied() {
    let fx = open_repo_fixture();
    let (_binding, session) = seed_bound_ready(&fx.tickets);

    // Occupy the would-be destination.
    let dest = fx.managed.join(&session.ticket_id);
    fs::create_dir_all(&dest).unwrap();
    fs::write(dest.join("preexisting.txt"), b"occupied\n").unwrap();
    let err = fx.isolation.create_workspace(&session, None).unwrap_err();
    assert!(
        matches!(err, WorkspaceIsolationError::DestinationOccupied(_)),
        "occupied denied: {err}"
    );
    // Preexisting content must not be cleaned.
    assert_eq!(
        fs::read_to_string(dest.join("preexisting.txt")).unwrap(),
        "occupied\n"
    );

    // Symlink-escape: managed root that is a symlink must be rejected at open.
    let root = tempdir().unwrap();
    let real_managed = root.path().join("real-managed");
    fs::create_dir_all(&real_managed).unwrap();
    let link_managed = root.path().join("link-managed");
    symlink(&real_managed, &link_managed).unwrap();
    let open_err = WorkspaceIsolationService::open(
        WorkspaceIsolationConfig::with_defaults(
            fx.repo.clone(),
            link_managed,
            root.path().join("data"),
        ),
        TicketService::open(root.path().join("tickets")).unwrap(),
    )
    .err()
    .expect("symlink managed root must be denied");
    assert!(
        matches!(
            open_err,
            WorkspaceIsolationError::PathEscape(_) | WorkspaceIsolationError::UnsafePath(_)
        ),
        "symlink managed root denied: {open_err}"
    );
}

#[test]
fn reopen_reads_manifest_without_recreate() {
    let fx = open_repo_fixture();
    let (_binding, session) = seed_bound_ready(&fx.tickets);
    let created = fx.isolation.create_workspace(&session, None).unwrap();

    let reopened = WorkspaceIsolationService::open(
        WorkspaceIsolationConfig {
            repository_root: fx.repo.clone(),
            managed_worktree_root: fx.managed.clone(),
            data_dir: fx.data_dir.join("workspaces"),
            default_baseline_ref: "HEAD".into(),
            git_timeout: Duration::from_secs(30),
        },
        TicketService::open(fx.data_dir.join("tickets")).unwrap(),
    )
    .unwrap();
    let got = reopened
        .get_workspace_by_ticket(&session.ticket_id)
        .unwrap()
        .expect("manifest row");
    assert_eq!(got.workspace_id, created.workspace_id);
    assert_eq!(got.worktree_root, created.worktree_root);
    assert_eq!(got.baseline_commit, created.baseline_commit);
    assert_eq!(got.state, WorkspaceState::Ready);

    let listed = reopened.list_workspaces().unwrap();
    assert_eq!(listed.len(), 1);
    assert_eq!(listed[0].workspace_id, created.workspace_id);

    let status = reopened.status_by_ticket(&session.ticket_id).unwrap();
    assert!(!status.writes_denied);
    assert_eq!(status.record.state, WorkspaceState::Ready);
}

#[test]
fn partial_outcome_remains_blocking_with_evidence() {
    let fx = open_repo_fixture();
    let (_binding, session) = seed_bound_ready(&fx.tickets);

    fx.isolation.git_helper().set_failpoints(GitFailpoints {
        inject_partial_worktree_add: true,
        ..GitFailpoints::default()
    });
    let err = fx.isolation.create_workspace(&session, None).unwrap_err();
    assert!(
        matches!(err, WorkspaceIsolationError::PartialUnknown(_)),
        "partial: {err}"
    );
    fx.isolation.git_helper().clear_failpoints();

    let row = fx
        .isolation
        .get_workspace_by_ticket(&session.ticket_id)
        .unwrap()
        .expect("blocking row retained");
    assert_eq!(row.state, WorkspaceState::BlockedPartial);
    assert!(row.evidence.as_ref().is_some_and(|e| e.contains("partial")));
    // Destination evidence must not be auto-cleaned.
    assert!(row.worktree_root.join(".harness-partial-evidence").exists());

    // Re-create refused.
    let err = fx.isolation.create_workspace(&session, None).unwrap_err();
    assert!(matches!(err, WorkspaceIsolationError::AlreadyExists(_)));

    // Writes denied.
    let status = fx.isolation.status_by_ticket(&session.ticket_id).unwrap();
    assert!(status.writes_denied);
    let err = fx
        .isolation
        .get_workspace_root_for_writes(&session.ticket_id)
        .unwrap_err();
    assert!(matches!(err, WorkspaceIsolationError::FrozenUnknown(_)));
}

#[test]
fn main_dirt_mutation_after_add_fails_closed() {
    let fx = open_repo_fixture();
    let before = main_snapshot(&fx.repo);
    let (_binding, session) = seed_bound_ready(&fx.tickets);

    fx.isolation.git_helper().set_failpoints(GitFailpoints {
        mutate_main_dirt_after_add: true,
        ..GitFailpoints::default()
    });
    let err = fx.isolation.create_workspace(&session, None).unwrap_err();
    assert!(
        matches!(
            err,
            WorkspaceIsolationError::MainDirtUnchangedProofFailed(_)
        ),
        "dirt proof: {err}"
    );
    fx.isolation.git_helper().clear_failpoints();

    let row = fx
        .isolation
        .get_workspace_by_ticket(&session.ticket_id)
        .unwrap()
        .unwrap();
    assert_eq!(row.state, WorkspaceState::BlockedPartial);
    // Original dirty file still intact (injected marker is additional dirt — we do not clean).
    assert_eq!(fs::read(&fx.dirty_file).unwrap(), fx.dirty_bytes);
    assert_eq!(before.0, main_snapshot(&fx.repo).0, "HEAD unchanged");
}

#[test]
fn frozen_workspace_denies_tool_harness_writes() {
    let fx = open_repo_fixture();
    let (binding, session) = seed_bound_ready(&fx.tickets);
    let ws = fx.isolation.create_workspace(&session, None).unwrap();

    ensure_durable_workspace_freeze(&ws.worktree_root, "call_freeze_test", "test freeze")
        .expect("freeze");
    let status = fx.isolation.status_by_ticket(&session.ticket_id).unwrap();
    assert!(status.freeze_marker_present);
    assert!(status.writes_denied);

    let harness = tool_harness(&fx);
    let runtime = harness.runtime_session_from_live_binding(&binding).unwrap();
    let err = harness
        .dispatch_apply_patches(
            &runtime,
            &PatchInput {
                patch:
                    "*** Begin Patch\n*** Add File: should-not-write.txt\n+nope\n*** End Patch\n"
                        .into(),
            },
        )
        .unwrap_err();
    // Freeze marker makes isolation deny writes before PatchApplication runs.
    assert!(
        matches!(
            err,
            ToolHarnessError::WorkspaceNotWritable(_) | ToolHarnessError::MissingWorkspaceMapping
        ),
        "frozen workspace must deny ToolHarness write: {err}"
    );
    assert!(!ws.worktree_root.join("should-not-write.txt").exists());
    assert!(!fx.repo.join("should-not-write.txt").exists());
}

#[test]
fn ready_persist_failure_leaves_tool_harness_unable_to_apply() {
    let fx = open_repo_fixture();
    let before = main_snapshot(&fx.repo);
    let (binding, session) = seed_bound_ready(&fx.tickets);

    fx.isolation.set_create_failpoints(CreateFailpoints {
        fail_ready_persist: true,
        ..CreateFailpoints::default()
    });
    let err = fx.isolation.create_workspace(&session, None).unwrap_err();
    assert!(
        matches!(err, WorkspaceIsolationError::Storage(_)),
        "ready persist fail: {err}"
    );
    fx.isolation.clear_create_failpoints();

    let row = fx
        .isolation
        .get_workspace_by_ticket(&session.ticket_id)
        .unwrap()
        .expect("blocking row");
    assert_eq!(row.state, WorkspaceState::BlockedPartial);
    assert!(fx
        .tickets
        .workspace_hint_for_ticket(&session.ticket_id)
        .unwrap()
        .is_none());
    assert!(fx
        .isolation
        .get_workspace_root_for_writes(&session.ticket_id)
        .is_err());

    let harness = tool_harness(&fx);
    let runtime = harness.runtime_session_from_live_binding(&binding).unwrap();
    let err = harness
        .dispatch_apply_patches(
            &runtime,
            &PatchInput {
                patch: "*** Begin Patch\n*** Add File: leak.txt\n+no\n*** End Patch\n".into(),
            },
        )
        .unwrap_err();
    assert!(
        matches!(
            err,
            ToolHarnessError::MissingWorkspaceMapping | ToolHarnessError::WorkspaceNotWritable(_)
        ),
        "ToolHarness must not apply without mapping: {err}"
    );
    assert!(!row.worktree_root.join("leak.txt").exists());
    assert!(!fx.repo.join("leak.txt").exists());
    assert_main_dirt_preserved(&fx, &before);
}

#[test]
fn ticketing_mapping_failure_after_ready_demotes_and_denies_writes() {
    let fx = open_repo_fixture();
    let before = main_snapshot(&fx.repo);
    let (binding, session) = seed_bound_ready(&fx.tickets);

    fx.isolation.set_create_failpoints(CreateFailpoints {
        fail_ticketing_mapping: true,
        ..CreateFailpoints::default()
    });
    let err = fx.isolation.create_workspace(&session, None).unwrap_err();
    assert!(
        matches!(err, WorkspaceIsolationError::Ticketing(_)),
        "mapping fail: {err}"
    );
    fx.isolation.clear_create_failpoints();

    let row = fx
        .isolation
        .get_workspace_by_ticket(&session.ticket_id)
        .unwrap()
        .expect("row retained");
    assert_eq!(
        row.state,
        WorkspaceState::BlockedPartial,
        "Ready must be demoted when mapping fails"
    );
    assert!(fx
        .tickets
        .workspace_hint_for_ticket(&session.ticket_id)
        .unwrap()
        .is_none());
    assert!(fx
        .isolation
        .get_workspace_root_for_writes(&session.ticket_id)
        .is_err());

    let harness = tool_harness(&fx);
    let runtime = harness.runtime_session_from_live_binding(&binding).unwrap();
    let err = harness
        .dispatch_apply_patches(
            &runtime,
            &PatchInput {
                patch: "*** Begin Patch\n*** Add File: leak2.txt\n+no\n*** End Patch\n".into(),
            },
        )
        .unwrap_err();
    assert!(
        matches!(
            err,
            ToolHarnessError::MissingWorkspaceMapping | ToolHarnessError::WorkspaceNotWritable(_)
        ),
        "ToolHarness must not apply: {err}"
    );
    assert!(!row.worktree_root.join("leak2.txt").exists());
    assert!(!fx.repo.join("leak2.txt").exists());
    assert_main_dirt_preserved(&fx, &before);
}

#[test]
fn mapping_committed_but_response_failed_demotes_clears_mapping_and_denies_toolharness_write() {
    let fx = open_repo_fixture();
    let before = main_snapshot(&fx.repo);
    let (binding, session) = seed_bound_ready(&fx.tickets);

    fx.isolation.set_create_failpoints(CreateFailpoints {
        fail_after_ticketing_mapping_commit: true,
        ..CreateFailpoints::default()
    });
    let err = fx.isolation.create_workspace(&session, None).unwrap_err();
    assert!(
        matches!(err, WorkspaceIsolationError::Ticketing(_)),
        "post-commit mapping response fail: {err}"
    );
    fx.isolation.clear_create_failpoints();

    let row = fx
        .isolation
        .get_workspace_by_ticket(&session.ticket_id)
        .unwrap()
        .expect("row retained");
    assert_eq!(
        row.state,
        WorkspaceState::BlockedPartial,
        "Ready must be demoted when mapping response fails after commit"
    );
    assert!(fx
        .tickets
        .workspace_hint_for_ticket(&session.ticket_id)
        .unwrap()
        .is_none());
    assert!(fx
        .isolation
        .get_workspace_root_for_writes(&session.ticket_id)
        .is_err());

    let harness = tool_harness(&fx);
    let runtime = harness.runtime_session_from_live_binding(&binding).unwrap();
    let err = harness
        .dispatch_apply_patches(
            &runtime,
            &PatchInput {
                patch: "*** Begin Patch\n*** Add File: leak3.txt\n+no\n*** End Patch\n".into(),
            },
        )
        .unwrap_err();
    assert!(
        matches!(
            err,
            ToolHarnessError::MissingWorkspaceMapping | ToolHarnessError::WorkspaceNotWritable(_)
        ),
        "ToolHarness must not apply after demote+clear: {err}"
    );
    assert!(!row.worktree_root.join("leak3.txt").exists());
    assert!(!fx.repo.join("leak3.txt").exists());
    assert_main_dirt_preserved(&fx, &before);
}
