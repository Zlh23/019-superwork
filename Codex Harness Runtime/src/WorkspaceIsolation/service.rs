use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;

#[cfg(feature = "test-support")]
use std::sync::Mutex;

use codex_harness_runtime::{
    ActorContext, ReviewGate, SessionContext, TicketService, TicketStatus,
};
use time::OffsetDateTime;
use uuid::Uuid;

use crate::error::{WorkspaceIsolationError, WorkspaceIsolationResult};
use crate::git::{snapshots_equal, GitHelper};
use crate::paths::{
    assert_managed_outside_repo, validate_canonical_root, validate_ticket_id_for_path,
    worktree_destination,
};
use crate::store::WorkspaceStore;
use crate::types::{WorkspaceIsolationConfig, WorkspaceRecord, WorkspaceState, WorkspaceStatus};

/// Create-path failpoints (test-support only). Never a default feature.
#[derive(Debug, Clone, Default)]
pub struct CreateFailpoints {
    /// Fail after worktree proofs, before/during durable Ready persist.
    /// Must leave Ticketing unmapped so ToolHarness cannot apply.
    pub fail_ready_persist: bool,
    /// After Ready is durably confirmed, fail before/instead of Ticketing mapping.
    /// Manifest must be demoted to BlockedPartial; ToolHarness must stay unmapped.
    pub fail_ticketing_mapping: bool,
    /// After Ticketing mapping TX has committed, fail the mapping response path.
    /// Demote must clear any published mapping so ToolHarness cannot write.
    pub fail_after_ticketing_mapping_commit: bool,
}

/// Narrow WorkspaceIsolation API for this bootstrap phase:
/// `create` / `get` / `status` / `list` only.
///
/// No commit, SafeUndo, retire, or thaw. No model-facing raw store/path writes.
/// Worktree destinations are generated under the configured managed root only.
///
/// # Create ordering (ToolHarness exposure)
/// After Git proofs succeed, this service **first** durably persists
/// [`WorkspaceState::Ready`] and re-reads it, **then** calls Ticketing
/// `set_workspace_mapping`. ToolHarness only becomes writable once the mapping
/// exists; therefore:
/// - Ready persist failure → no mapping → ToolHarness cannot apply.
/// - Crash after Ready, before mapping → no mapping → ToolHarness cannot apply
///   (Ready alone is not enough for Apply; mapping is the ToolHarness gate).
/// - Mapping failure after Ready → demote to [`WorkspaceState::BlockedPartial`]
///   (no mapping left behind) → still not writable.
pub struct WorkspaceIsolationService {
    config: WorkspaceIsolationConfig,
    tickets: TicketService,
    store: WorkspaceStore,
    git: GitHelper,
    #[cfg(feature = "test-support")]
    create_failpoints: Arc<Mutex<CreateFailpoints>>,
}

impl WorkspaceIsolationService {
    /// Open (or create) the durable manifest and validate configured roots.
    pub fn open(
        config: WorkspaceIsolationConfig,
        tickets: TicketService,
    ) -> WorkspaceIsolationResult<Self> {
        let repo = validate_canonical_root(&config.repository_root, true, "repository_root")?;
        let managed =
            validate_canonical_root(&config.managed_worktree_root, true, "managed_worktree_root")?;
        assert_managed_outside_repo(&repo, &managed)?;
        // Confirm repository is a Git checkout.
        let git = GitHelper::new();
        let _ = git.resolve_commit(&repo, "HEAD", config.git_timeout)?;
        let store = WorkspaceStore::open(&config.data_dir)?;
        Ok(Self {
            config: WorkspaceIsolationConfig {
                repository_root: repo,
                managed_worktree_root: managed,
                data_dir: config.data_dir,
                default_baseline_ref: config.default_baseline_ref,
                git_timeout: config.git_timeout,
            },
            tickets,
            store,
            git,
            #[cfg(feature = "test-support")]
            create_failpoints: Arc::new(Mutex::new(CreateFailpoints::default())),
        })
    }

    pub fn config(&self) -> &WorkspaceIsolationConfig {
        &self.config
    }

    #[cfg(feature = "test-support")]
    pub fn git_helper(&self) -> &GitHelper {
        &self.git
    }

    #[cfg(feature = "test-support")]
    pub fn set_create_failpoints(&self, fp: CreateFailpoints) {
        *self.create_failpoints.lock().expect("create failpoints") = fp;
    }

    #[cfg(feature = "test-support")]
    pub fn clear_create_failpoints(&self) {
        *self.create_failpoints.lock().expect("create failpoints") = CreateFailpoints::default();
    }

    /// Create one managed detached Git worktree for the live, bound ticket session.
    ///
    /// Authenticates via [`TicketService::get_execution_context`] (live binding +
    /// open review gate). Destination is generated under the managed root and keyed
    /// by the validated ticket id — never a model-controlled filesystem path.
    pub fn create_workspace(
        &self,
        session: &SessionContext,
        baseline_ref: Option<&str>,
    ) -> WorkspaceIsolationResult<WorkspaceRecord> {
        let ctx = self
            .tickets
            .get_execution_context(session, None, None)
            .map_err(WorkspaceIsolationError::from)?;
        if ctx.binding.ticket_id != session.ticket_id
            || ctx.binding.agent_id != session.agent_id
            || ctx.binding.session_id != session.session_id
            || ctx.authz_epoch != session.authz_epoch
        {
            return Err(WorkspaceIsolationError::AuthDenied(
                "forged or stale session identity".into(),
            ));
        }
        if matches!(ctx.status, TicketStatus::Resolved | TicketStatus::Withdrawn) {
            return Err(WorkspaceIsolationError::InvalidTicket(format!(
                "ticket {} is terminal",
                session.ticket_id
            )));
        }
        if ctx.review_gate != ReviewGate::Open {
            return Err(WorkspaceIsolationError::ReviewGateClosed);
        }
        if ctx.workspace_hint.is_some() {
            return Err(WorkspaceIsolationError::DuplicateWorkspace(format!(
                "ticket {} already has a durable workspace mapping",
                session.ticket_id
            )));
        }

        let ticket_id = session.ticket_id.clone();
        validate_ticket_id_for_path(&ticket_id)?;

        // Refuse recreate/overwrite of any existing manifest row for this ticket.
        self.store.with_transaction(|tx| {
            if let Some(existing) = self.store.get_by_ticket(tx, &ticket_id)? {
                return Err(WorkspaceIsolationError::AlreadyExists(format!(
                    "ticket {} already has workspace {} state={:?}; reopen reads manifest",
                    ticket_id, existing.workspace_id, existing.state
                )));
            }
            Ok(())
        })?;

        let baseline_ref = baseline_ref.unwrap_or(self.config.default_baseline_ref.as_str());
        let baseline_commit = self.git.resolve_commit(
            &self.config.repository_root,
            baseline_ref,
            self.config.git_timeout,
        )?;

        let dest = worktree_destination(&self.config.managed_worktree_root, &ticket_id)?;
        validate_canonical_root(&dest, false, "worktree destination")?;

        let workspace_id = format!("ws_{}", Uuid::new_v4());
        let created_at = OffsetDateTime::now_utc();
        let creating = WorkspaceRecord {
            workspace_id: workspace_id.clone(),
            ticket_id: ticket_id.clone(),
            baseline_commit: baseline_commit.clone(),
            repository_root: self.config.repository_root.clone(),
            worktree_root: dest.clone(),
            created_at,
            state: WorkspaceState::Creating,
            evidence: None,
        };
        self.store.with_transaction(|tx| {
            self.store.insert(tx, &creating)?;
            Ok(())
        })?;

        let before = match self
            .git
            .snapshot_main(&self.config.repository_root, self.config.git_timeout)
        {
            Ok(s) => s,
            Err(e) => {
                self.mark_blocked(
                    &workspace_id,
                    &format!("failed to snapshot main before worktree add: {e}"),
                )?;
                return Err(WorkspaceIsolationError::MainDirtUnchangedProofFailed(
                    e.to_string(),
                ));
            }
        };

        match self.git.worktree_add_detached(
            &self.config.repository_root,
            &dest,
            &baseline_commit,
            self.config.git_timeout,
        ) {
            Ok(()) => {}
            Err(e @ WorkspaceIsolationError::PartialUnknown(_))
            | Err(e @ WorkspaceIsolationError::GitFailed(_)) => {
                let evidence = format!(
                    "git worktree add failed or partial; dest_exists={}; err={e}",
                    dest.exists()
                );
                self.mark_blocked(&workspace_id, &evidence)?;
                // Fail closed — never auto-clean potentially user data under dest.
                return Err(match e {
                    WorkspaceIsolationError::PartialUnknown(msg) => {
                        WorkspaceIsolationError::PartialUnknown(format!("{msg}; {evidence}"))
                    }
                    other => WorkspaceIsolationError::PartialUnknown(format!(
                        "worktree add not proven clean: {other}; {evidence}"
                    )),
                });
            }
            Err(e) => {
                self.mark_blocked(&workspace_id, &e.to_string())?;
                return Err(e);
            }
        }

        let after = match self
            .git
            .snapshot_main(&self.config.repository_root, self.config.git_timeout)
        {
            Ok(s) => s,
            Err(e) => {
                let evidence = format!(
                    "post-add main snapshot failed; worktree may exist at {}; err={e}",
                    dest.display()
                );
                self.mark_blocked(&workspace_id, &evidence)?;
                return Err(WorkspaceIsolationError::MainDirtUnchangedProofFailed(
                    evidence,
                ));
            }
        };

        if !snapshots_equal(&before, &after) {
            let evidence = format!(
                "main HEAD/status changed during worktree add \
                 (before_head={}, after_head={}); worktree at {} retained; \
                 no reset/clean attempted",
                before.head,
                after.head,
                dest.display()
            );
            self.mark_blocked(&workspace_id, &evidence)?;
            return Err(WorkspaceIsolationError::MainDirtUnchangedProofFailed(
                evidence,
            ));
        }

        let wt_head = match self.git.worktree_head(&dest, self.config.git_timeout) {
            Ok(h) => h,
            Err(e) => {
                let evidence = format!("cannot read worktree HEAD after add: {e}");
                self.mark_blocked(&workspace_id, &evidence)?;
                return Err(WorkspaceIsolationError::PartialUnknown(evidence));
            }
        };
        if wt_head != baseline_commit {
            let evidence =
                format!("worktree HEAD {wt_head} != expected baseline {baseline_commit}");
            self.mark_blocked(&workspace_id, &evidence)?;
            return Err(WorkspaceIsolationError::PartialUnknown(evidence));
        }

        // Ordering: durable Ready (and re-read proof) BEFORE Ticketing mapping.
        // ToolHarness writes require the mapping; never publish mapping while
        // manifest is still Creating / unconfirmed Ready.
        #[cfg(feature = "test-support")]
        {
            let fp = self
                .create_failpoints
                .lock()
                .expect("create failpoints")
                .clone();
            if fp.fail_ready_persist {
                let evidence = "injected Ready manifest persist failure; \
                                Ticketing left unmapped"
                    .to_string();
                self.mark_blocked(&workspace_id, &evidence)?;
                return Err(WorkspaceIsolationError::Storage(evidence));
            }
        }

        if let Err(e) = self.store.with_transaction(|tx| {
            self.store.update_state(
                tx,
                &workspace_id,
                WorkspaceState::Ready,
                None,
                Some(&baseline_commit),
            )?;
            Ok(())
        }) {
            let evidence = format!(
                "Ready manifest persist failed before Ticketing mapping: {e}; \
                 Ticketing left unmapped — no ToolHarness exposure"
            );
            let _ = self.mark_blocked(&workspace_id, &evidence);
            return Err(WorkspaceIsolationError::Storage(evidence));
        }

        // Confirm Ready is durable before any mapping that would unlock ToolHarness.
        let confirmed = match self.get_workspace_by_ticket(&ticket_id)? {
            Some(row) if row.state == WorkspaceState::Ready => row,
            Some(row) => {
                let evidence = format!(
                    "Ready persist not confirmed (state={:?}); refusing Ticketing mapping",
                    row.state
                );
                self.mark_blocked(&workspace_id, &evidence)?;
                return Err(WorkspaceIsolationError::Storage(evidence));
            }
            None => {
                let evidence =
                    "Ready persist not confirmed (row missing); refusing Ticketing mapping"
                        .to_string();
                let _ = self.mark_blocked(&workspace_id, &evidence);
                return Err(WorkspaceIsolationError::Storage(evidence));
            }
        };

        #[cfg(feature = "test-support")]
        {
            let fp = self
                .create_failpoints
                .lock()
                .expect("create failpoints")
                .clone();
            if fp.fail_ticketing_mapping {
                let evidence = "injected Ticketing mapping failure after Ready; \
                                demoting to BlockedPartial; no mapping published"
                    .to_string();
                self.demote_after_mapping_failure(&workspace_id, &ticket_id, &evidence)?;
                return Err(WorkspaceIsolationError::Ticketing(evidence));
            }
            if fp.fail_after_ticketing_mapping_commit {
                self.tickets.inject_mapping_response_failure_after_commit();
            }
        }

        if let Err(e) =
            self.tickets
                .set_workspace_mapping(&ActorContext::runtime(), &ticket_id, &dest)
        {
            let evidence = format!(
                "Ready was durable but Ticketing mapping failed: {e}; \
                 demoted to BlockedPartial — ToolHarness must not write; \
                 mapping cleared if previously published; no overwrite/cleanup of worktree"
            );
            self.demote_after_mapping_failure(&workspace_id, &ticket_id, &evidence)?;
            return Err(WorkspaceIsolationError::Ticketing(evidence));
        }

        Ok(confirmed)
    }

    /// Demote manifest and **always** clear Ticketing mapping so demoted rows
    /// cannot remain writable via a stale `workspace_hint`.
    fn demote_after_mapping_failure(
        &self,
        workspace_id: &str,
        ticket_id: &str,
        evidence: &str,
    ) -> WorkspaceIsolationResult<()> {
        // Best-effort clear first: even if demote fails, refuse to leave a hint.
        let _ = self
            .tickets
            .clear_workspace_mapping(&ActorContext::runtime(), ticket_id);
        self.mark_blocked(workspace_id, evidence)?;
        // Second clear after demote covers races where mapping landed between.
        let _ = self
            .tickets
            .clear_workspace_mapping(&ActorContext::runtime(), ticket_id);
        Ok(())
    }

    /// Reopen/read a workspace by ticket id. Never recreates.
    pub fn get_workspace_by_ticket(
        &self,
        ticket_id: &str,
    ) -> WorkspaceIsolationResult<Option<WorkspaceRecord>> {
        self.store
            .with_transaction(|tx| self.store.get_by_ticket(tx, ticket_id))
    }

    pub fn get_workspace_by_id(
        &self,
        workspace_id: &str,
    ) -> WorkspaceIsolationResult<Option<WorkspaceRecord>> {
        self.store
            .with_transaction(|tx| self.store.get_by_id(tx, workspace_id))
    }

    /// Status including freeze-marker detection (PatchApplication durable freeze).
    pub fn status_by_ticket(&self, ticket_id: &str) -> WorkspaceIsolationResult<WorkspaceStatus> {
        let record = self
            .get_workspace_by_ticket(ticket_id)?
            .ok_or_else(|| WorkspaceIsolationError::NotFound(ticket_id.into()))?;
        Ok(self.status_for(&record))
    }

    pub fn status_by_id(&self, workspace_id: &str) -> WorkspaceIsolationResult<WorkspaceStatus> {
        let record = self
            .get_workspace_by_id(workspace_id)?
            .ok_or_else(|| WorkspaceIsolationError::NotFound(workspace_id.into()))?;
        Ok(self.status_for(&record))
    }

    pub fn list_workspaces(&self) -> WorkspaceIsolationResult<Vec<WorkspaceRecord>> {
        self.store.with_transaction(|tx| self.store.list(tx))
    }

    /// Trusted root for ToolHarness / PatchApplication. Denies FrozenUnknown /
    /// BlockedPartial / Creating. Freeze marker also denies writes (caller/ToolHarness).
    pub fn get_workspace_root_for_writes(
        &self,
        ticket_id: &str,
    ) -> WorkspaceIsolationResult<PathBuf> {
        let status = self.status_by_ticket(ticket_id)?;
        if status.writes_denied || status.record.state != WorkspaceState::Ready {
            return Err(WorkspaceIsolationError::FrozenUnknown(format!(
                "workspace {} state={:?} writes_denied={}",
                status.record.workspace_id, status.record.state, status.writes_denied
            )));
        }
        Ok(status.record.worktree_root)
    }

    fn status_for(&self, record: &WorkspaceRecord) -> WorkspaceStatus {
        let freeze_marker_present = freeze_marker_present(&record.worktree_root);
        let writes_denied = matches!(
            record.state,
            WorkspaceState::FrozenUnknown
                | WorkspaceState::BlockedPartial
                | WorkspaceState::Creating
        ) || freeze_marker_present;
        WorkspaceStatus {
            record: record.clone(),
            freeze_marker_present,
            writes_denied,
        }
    }

    fn mark_blocked(&self, workspace_id: &str, evidence: &str) -> WorkspaceIsolationResult<()> {
        self.store.with_transaction(|tx| {
            self.store.update_state(
                tx,
                workspace_id,
                WorkspaceState::BlockedPartial,
                Some(evidence),
                None,
            )?;
            Ok(())
        })
    }
}

fn freeze_marker_present(worktree_root: &Path) -> bool {
    // Matches PatchApplication's WORKSPACE_FREEZE path convention.
    let marker = worktree_root
        .join(".harness-patch-journal")
        .join("WORKSPACE_FREEZE");
    match fs::symlink_metadata(&marker) {
        Ok(meta) => meta.is_file() && !meta.file_type().is_symlink(),
        Err(_) => false,
    }
}

/// Shared Arc helper for tests / future runtime wiring.
pub type SharedWorkspaceIsolation = Arc<WorkspaceIsolationService>;
