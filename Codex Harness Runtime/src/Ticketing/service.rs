use std::path::Path;
#[cfg(feature = "test-support")]
use std::sync::atomic::{AtomicI32, Ordering};
#[cfg(feature = "test-support")]
use std::sync::Mutex;

use rusqlite::Transaction;
use time::OffsetDateTime;
use uuid::Uuid;

use super::error::{TicketingError, TicketingResult};
use super::store::{TicketRow, TicketStore};
use super::types::*;

/// Durable Ticketing API surface for the Harness Runtime.
pub struct TicketService {
    store: TicketStore,
    /// Test seam (`test-support`): remaining `complete_apply_execution` failures.
    /// `0` = off; `>0` = one-shot countdown; `<0` = sticky until cleared.
    #[cfg(feature = "test-support")]
    complete_apply_fail_remaining: AtomicI32,
    /// Test seam (`test-support`): after mapping TX commits, fail before view return.
    #[cfg(feature = "test-support")]
    fail_mapping_response_after_commit: AtomicI32,
    /// Test seam (`test-support`): fail next `record_tool_audit` for this phase (one-shot).
    #[cfg(feature = "test-support")]
    fail_record_tool_audit_phase: Mutex<Option<ToolAuditPhase>>,
}

impl TicketService {
    /// Open or create the SQLite WAL store under an explicit data directory.
    pub fn open(data_dir: impl AsRef<Path>) -> TicketingResult<Self> {
        Ok(Self {
            store: TicketStore::open(data_dir)?,
            #[cfg(feature = "test-support")]
            complete_apply_fail_remaining: AtomicI32::new(0),
            #[cfg(feature = "test-support")]
            fail_mapping_response_after_commit: AtomicI32::new(0),
            #[cfg(feature = "test-support")]
            fail_record_tool_audit_phase: Mutex::new(None),
        })
    }

    /// Test-only (`test-support`): fail the next `count` [`Self::complete_apply_execution`] calls.
    #[cfg(feature = "test-support")]
    pub fn inject_complete_apply_execution_failures(&self, count: u32) {
        let n = i32::try_from(count).unwrap_or(i32::MAX);
        self.complete_apply_fail_remaining
            .store(n.max(0), Ordering::SeqCst);
    }

    /// Test-only (`test-support`): fail every [`Self::complete_apply_execution`] until cleared.
    #[cfg(feature = "test-support")]
    pub fn inject_complete_apply_execution_fail_sticky(&self) {
        self.complete_apply_fail_remaining
            .store(-1, Ordering::SeqCst);
    }

    /// Test-only (`test-support`): clear complete-apply persistence failpoints.
    #[cfg(feature = "test-support")]
    pub fn clear_complete_apply_execution_inject(&self) {
        self.complete_apply_fail_remaining
            .store(0, Ordering::SeqCst);
    }

    /// Test-only: fail next `set_workspace_mapping` **after** the mapping TX commits
    /// (simulates response/view failure with durable hint already published).
    #[cfg(feature = "test-support")]
    pub fn inject_mapping_response_failure_after_commit(&self) {
        self.fail_mapping_response_after_commit
            .store(1, Ordering::SeqCst);
    }

    /// Test-only: clear mapping post-commit response failpoint.
    #[cfg(feature = "test-support")]
    pub fn clear_mapping_response_inject(&self) {
        self.fail_mapping_response_after_commit
            .store(0, Ordering::SeqCst);
    }

    /// Test-only: fail the next [`Self::record_tool_audit`] whose phase matches.
    #[cfg(feature = "test-support")]
    pub fn inject_record_tool_audit_failure_on(&self, phase: ToolAuditPhase) {
        *self
            .fail_record_tool_audit_phase
            .lock()
            .expect("audit failpoint") = Some(phase);
    }

    /// Test-only: clear `record_tool_audit` phase failpoint.
    #[cfg(feature = "test-support")]
    pub fn clear_record_tool_audit_inject(&self) {
        *self
            .fail_record_tool_audit_phase
            .lock()
            .expect("audit failpoint") = None;
    }

    #[cfg(feature = "test-support")]
    fn take_record_tool_audit_inject(&self, phase: ToolAuditPhase) -> bool {
        let mut guard = self
            .fail_record_tool_audit_phase
            .lock()
            .expect("audit failpoint");
        if *guard == Some(phase) {
            *guard = None;
            true
        } else {
            false
        }
    }

    #[cfg(feature = "test-support")]
    fn take_mapping_response_inject_failure(&self) -> bool {
        self.fail_mapping_response_after_commit
            .compare_exchange(1, 0, Ordering::SeqCst, Ordering::SeqCst)
            .is_ok()
    }

    #[cfg(feature = "test-support")]
    fn take_complete_apply_inject_failure(&self) -> bool {
        loop {
            let cur = self.complete_apply_fail_remaining.load(Ordering::SeqCst);
            if cur == 0 {
                return false;
            }
            if cur < 0 {
                return true;
            }
            match self.complete_apply_fail_remaining.compare_exchange(
                cur,
                cur - 1,
                Ordering::SeqCst,
                Ordering::SeqCst,
            ) {
                Ok(_) => return true,
                Err(_) => continue,
            }
        }
    }

    pub fn db_path(&self) -> &Path {
        self.store.db_path()
    }

    /// Declare a named Agent under the trusted runtime boundary.
    pub fn declare_agent(&self, agent_name: &str) -> TicketingResult<AgentIdentity> {
        let name = agent_name.trim();
        if name.is_empty() {
            return Err(TicketingError::InvalidAgent("empty name".into()));
        }
        let agent = AgentIdentity {
            agent_id: format!("agent_{}", Uuid::new_v4()),
            name: name.to_string(),
            declared_at: OffsetDateTime::now_utc(),
        };
        self.store.with_transaction(|tx| {
            TicketStore::insert_agent(tx, &agent)?;
            Ok(())
        })?;
        Ok(agent)
    }

    /// Create a ticket. Does not auto-bind a session.
    ///
    /// Prefer [`Self::create_and_bind_ticket`] for agent-facing MCP so a failed
    /// bind cannot leave an orphaned unbound ticket from a partial create+bind.
    pub fn create_ticket(&self, title: &str, description: &str) -> TicketingResult<TicketView> {
        let title = title.trim();
        let description = description.trim();
        if title.is_empty() || description.is_empty() {
            return Err(TicketingError::InvalidTicket(
                "title and description required".into(),
            ));
        }
        let ticket_id = format!("ticket_{}", Uuid::new_v4());
        let now = OffsetDateTime::now_utc();
        let row = new_ticket_row(ticket_id.clone(), title.to_string(), now);
        self.store.with_transaction(|tx| {
            TicketStore::insert_ticket(tx, &row, description)?;
            Ok(())
        })?;
        self.get_ticket_view(&ticket_id)
    }

    /// Atomically create a ticket and bind the declared agent in one transaction.
    ///
    /// On any failure nothing is committed — no unbound orphan ticket and no
    /// dangling session. This is the only agent-facing create path for MCP.
    pub fn create_and_bind_ticket(
        &self,
        title: &str,
        description: &str,
        agent_id: &str,
        session_id: Option<&str>,
    ) -> TicketingResult<(TicketView, TicketBinding)> {
        let title = title.trim();
        let description = description.trim();
        if title.is_empty() || description.is_empty() {
            return Err(TicketingError::InvalidTicket(
                "title and description required".into(),
            ));
        }
        let ticket_id = format!("ticket_{}", Uuid::new_v4());
        let now = OffsetDateTime::now_utc();
        let row = new_ticket_row(ticket_id.clone(), title.to_string(), now);
        let binding = self.store.with_transaction(|tx| {
            if TicketStore::get_agent(tx, agent_id)?.is_none() {
                return Err(TicketingError::NoAgent);
            }
            TicketStore::insert_ticket(tx, &row, description)?;
            bind_ticket_in_tx(tx, &ticket_id, agent_id, session_id, now)
        })?;
        let view = self.get_ticket_view(&ticket_id)?;
        Ok((view, binding))
    }

    /// Bind an authenticated session to an active ticket.
    pub fn bind_ticket(
        &self,
        ticket_id: &str,
        agent_id: &str,
        session_id: Option<&str>,
    ) -> TicketingResult<TicketBinding> {
        let now = OffsetDateTime::now_utc();
        self.store
            .with_transaction(|tx| bind_ticket_in_tx(tx, ticket_id, agent_id, session_id, now))
    }

    /// List non-terminal tickets for bind UX (id/title/status only).
    pub fn list_open_tickets(&self) -> TicketingResult<Vec<TicketSummary>> {
        self.store
            .with_transaction(TicketStore::list_open_ticket_summaries)
    }

    pub fn list_tickets(&self) -> TicketingResult<Vec<TicketSummary>> {
        self.store
            .with_transaction(TicketStore::list_ticket_summaries)
    }

    /// Validate a live binding/session identity and authz epoch **without**
    /// requiring `ReviewGate::Open` or a workspace mapping.
    ///
    /// Used to mint opaque trusted runtime sessions right after bind, so agents
    /// can refine location/criteria/plan under the authenticated session. Side
    /// effects (ApplyPatches) still go through [`Self::get_execution_context`] /
    /// [`Self::begin_apply_execution`] which require an open gate and mapping.
    pub fn validate_live_binding(
        &self,
        session: &SessionContext,
    ) -> TicketingResult<TicketBinding> {
        self.store.with_transaction(|tx| {
            let (stored, row) = load_live_session_ticket(tx, session)?;
            Ok(TicketBinding {
                ticket_id: stored.ticket_id,
                agent_id: stored.agent_id,
                session_id: stored.session_id,
                authz_epoch: stored.authz_epoch,
                bound_at: row.created_at,
            })
        })
    }

    /// Resolve execution context from Runtime SessionContext only.
    /// Optional claimed ids must match the session or be absent.
    ///
    /// Requires live binding, non-terminal ticket, and `ReviewGate::Open`
    /// (workspace mapping is still optional here; apply lease enforces it).
    pub fn get_execution_context(
        &self,
        session: &SessionContext,
        claimed_ticket_id: Option<&str>,
        claimed_agent_id: Option<&str>,
    ) -> TicketingResult<ExecutionContext> {
        if let Some(claimed) = claimed_ticket_id {
            if claimed != session.ticket_id {
                return Err(TicketingError::ContextSpoofDenied);
            }
        }
        if let Some(claimed) = claimed_agent_id {
            if claimed != session.agent_id {
                return Err(TicketingError::ContextSpoofDenied);
            }
        }

        self.store.with_transaction(|tx| {
            let (stored, row) = load_live_session_ticket(tx, session)?;
            if row.review_gate == ReviewGate::Closed {
                return Err(TicketingError::ReviewGateClosed);
            }
            Ok(ExecutionContext {
                binding: TicketBinding {
                    ticket_id: stored.ticket_id,
                    agent_id: stored.agent_id,
                    session_id: stored.session_id,
                    authz_epoch: stored.authz_epoch,
                    bound_at: row.created_at,
                },
                authz_epoch: stored.authz_epoch,
                review_epoch: row.review_epoch,
                review_gate: row.review_gate,
                status: row.status,
                blocked_reason: row.blocked_reason,
                workspace_hint: row.workspace_hint,
            })
        })
    }

    pub fn update_refined_location(
        &self,
        actor: &ActorContext,
        ticket_id: &str,
        refined_description: &str,
    ) -> TicketingResult<TicketView> {
        let text = refined_description.trim();
        if text.is_empty() {
            return Err(TicketingError::InvalidTicket(
                "empty refined location".into(),
            ));
        }
        let now = OffsetDateTime::now_utc();
        self.store.with_transaction(|tx| {
            let mut row = TicketStore::load_ticket(tx, ticket_id)?;
            ensure_actor_may_mutate(tx, actor, ticket_id, &row)?;
            ensure_mutable(&row)?;
            ensure_no_execution_lease(tx, ticket_id)?;
            let revision = TicketStore::next_revision(tx, "location_revisions", ticket_id)?;
            TicketStore::append_location(tx, ticket_id, revision, row.review_epoch, text, now)?;
            row.location_epoch = Some(row.review_epoch);
            // Changing location invalidates criteria/plan for this epoch until rewritten.
            row.criteria_epoch = None;
            row.plan_epoch = None;
            TicketStore::invalidate_acceptance(
                tx,
                ticket_id,
                "location_updated",
                row.review_epoch,
                now,
            )?;
            if row.status == TicketStatus::Blocked
                && matches!(row.blocked_reason, Some(BlockedReason::HumanReview))
            {
                row.status = TicketStatus::InProgress;
                row.blocked_reason = None;
            }
            refresh_gate(&mut row);
            TicketStore::update_ticket_row(tx, &row)?;
            TicketStore::append_event(
                tx,
                ticket_id,
                "location_updated",
                &TicketEventPayload::LocationUpdated {
                    refined_description: text.to_string(),
                    review_epoch: row.review_epoch,
                },
                now,
            )?;
            Ok(())
        })?;
        self.get_ticket_view(ticket_id)
    }

    pub fn update_acceptance_criteria(
        &self,
        actor: &ActorContext,
        ticket_id: &str,
        criteria: &[String],
    ) -> TicketingResult<TicketView> {
        if criteria.is_empty() || criteria.iter().any(|c| c.trim().is_empty()) {
            return Err(TicketingError::InvalidTicket(
                "non-empty criteria required".into(),
            ));
        }
        let now = OffsetDateTime::now_utc();
        self.store.with_transaction(|tx| {
            let mut row = TicketStore::load_ticket(tx, ticket_id)?;
            ensure_actor_may_mutate(tx, actor, ticket_id, &row)?;
            ensure_mutable(&row)?;
            ensure_no_execution_lease(tx, ticket_id)?;
            if row.location_epoch != Some(row.review_epoch) {
                return Err(TicketingError::PrerequisiteMissing(
                    "refined location for current epoch required".into(),
                ));
            }
            let mapped: Vec<AcceptanceCriterion> = criteria
                .iter()
                .enumerate()
                .map(|(index, text)| AcceptanceCriterion {
                    index,
                    text: text.trim().to_string(),
                })
                .collect();
            let revision = TicketStore::next_revision(tx, "criteria_revisions", ticket_id)?;
            TicketStore::append_criteria(tx, ticket_id, revision, row.review_epoch, &mapped, now)?;
            row.criteria_epoch = Some(row.review_epoch);
            row.plan_epoch = None;
            TicketStore::invalidate_acceptance(
                tx,
                ticket_id,
                "criteria_updated",
                row.review_epoch,
                now,
            )?;
            if row.status == TicketStatus::Blocked
                && matches!(row.blocked_reason, Some(BlockedReason::HumanReview))
            {
                row.status = TicketStatus::InProgress;
                row.blocked_reason = None;
            }
            refresh_gate(&mut row);
            TicketStore::update_ticket_row(tx, &row)?;
            TicketStore::append_event(
                tx,
                ticket_id,
                "criteria_updated",
                &TicketEventPayload::CriteriaUpdated {
                    criteria: mapped.iter().map(|c| c.text.clone()).collect(),
                    review_epoch: row.review_epoch,
                },
                now,
            )?;
            Ok(())
        })?;
        self.get_ticket_view(ticket_id)
    }

    pub fn update_plan(
        &self,
        actor: &ActorContext,
        ticket_id: &str,
        steps: &[PlanStep],
    ) -> TicketingResult<TicketView> {
        if steps.is_empty()
            || steps
                .iter()
                .any(|s| s.id.trim().is_empty() || s.title.trim().is_empty())
        {
            return Err(TicketingError::InvalidTicket(
                "non-empty plan steps required".into(),
            ));
        }
        let now = OffsetDateTime::now_utc();
        self.store.with_transaction(|tx| {
            let mut row = TicketStore::load_ticket(tx, ticket_id)?;
            ensure_actor_may_mutate(tx, actor, ticket_id, &row)?;
            ensure_mutable(&row)?;
            ensure_no_execution_lease(tx, ticket_id)?;
            if row.criteria_epoch != Some(row.review_epoch) {
                return Err(TicketingError::PrerequisiteMissing(
                    "acceptance criteria for current epoch required".into(),
                ));
            }
            let revision = TicketStore::next_revision(tx, "plan_revisions", ticket_id)?;
            TicketStore::append_plan(tx, ticket_id, revision, row.review_epoch, steps, now)?;
            row.plan_epoch = Some(row.review_epoch);
            TicketStore::invalidate_acceptance(
                tx,
                ticket_id,
                "plan_updated",
                row.review_epoch,
                now,
            )?;
            if row.status == TicketStatus::Blocked
                && matches!(row.blocked_reason, Some(BlockedReason::HumanReview))
            {
                row.status = TicketStatus::InProgress;
                row.blocked_reason = None;
            }
            refresh_gate(&mut row);
            TicketStore::update_ticket_row(tx, &row)?;
            TicketStore::append_event(
                tx,
                ticket_id,
                "plan_updated",
                &TicketEventPayload::PlanUpdated {
                    steps: steps.to_vec(),
                    review_epoch: row.review_epoch,
                },
                now,
            )?;
            Ok(())
        })?;
        self.get_ticket_view(ticket_id)
    }

    pub fn advance_phase(
        &self,
        actor: &ActorContext,
        ticket_id: &str,
        phase_id: &str,
        status: PhaseStatus,
        message: Option<&str>,
    ) -> TicketingResult<TicketView> {
        let now = OffsetDateTime::now_utc();
        self.store.with_transaction(|tx| {
            let row = TicketStore::load_ticket(tx, ticket_id)?;
            ensure_actor_may_mutate(tx, actor, ticket_id, &row)?;
            ensure_mutable(&row)?;
            ensure_no_execution_lease(tx, ticket_id)?;
            if row.plan_epoch != Some(row.review_epoch) {
                return Err(TicketingError::PrerequisiteMissing(
                    "plan for current epoch required".into(),
                ));
            }
            let plan = TicketStore::current_plan(tx, ticket_id, row.review_epoch)?
                .ok_or_else(|| TicketingError::PrerequisiteMissing("plan missing".into()))?;
            let idx = plan.iter().position(|s| s.id == phase_id).ok_or_else(|| {
                TicketingError::PhaseOrderViolation(format!("unknown phase {phase_id}"))
            })?;
            let history = TicketStore::phase_history(tx, ticket_id)?;
            // Prior plan steps for this epoch must already be Completed before starting a later one.
            for earlier in plan.iter().take(idx) {
                let done = history
                    .iter()
                    .any(|h| h.phase_id == earlier.id && h.status == PhaseStatus::Completed);
                if !done {
                    return Err(TicketingError::PhaseOrderViolation(format!(
                        "phase {} not completed before {}",
                        earlier.id, phase_id
                    )));
                }
            }
            let phase = StageProgress {
                phase_id: phase_id.to_string(),
                status,
                message: message.map(str::to_string),
                created_at: now,
            };
            TicketStore::insert_phase(tx, ticket_id, &phase)?;
            TicketStore::append_event(
                tx,
                ticket_id,
                "phase_advanced",
                &TicketEventPayload::PhaseAdvanced {
                    phase_id: phase.phase_id.clone(),
                    status,
                    message: phase.message.clone(),
                },
                now,
            )?;
            Ok(())
        })?;
        self.get_ticket_view(ticket_id)
    }

    pub fn append_progress(
        &self,
        actor: &ActorContext,
        ticket_id: &str,
        text: &str,
    ) -> TicketingResult<TicketView> {
        let text = text.trim();
        if text.is_empty() {
            return Err(TicketingError::InvalidTicket("empty progress".into()));
        }
        let now = OffsetDateTime::now_utc();
        let author = actor.kind;
        self.store.with_transaction(|tx| {
            let row = TicketStore::load_ticket(tx, ticket_id)?;
            ensure_actor_may_mutate(tx, actor, ticket_id, &row)?;
            ensure_mutable(&row)?;
            ensure_no_execution_lease(tx, ticket_id)?;
            let note = ProgressNote {
                text: text.to_string(),
                author,
                created_at: now,
            };
            TicketStore::insert_progress(tx, ticket_id, &note)?;
            TicketStore::append_event(
                tx,
                ticket_id,
                "progress_appended",
                &TicketEventPayload::ProgressAppended {
                    text: note.text.clone(),
                    author,
                },
                now,
            )?;
            Ok(())
        })?;
        self.get_ticket_view(ticket_id)
    }

    /// Persist a tool audit event. Failure is observable; callers must not proceed.
    pub fn record_tool_audit(&self, ticket_id: &str, event: ToolAuditEvent) -> TicketingResult<()> {
        #[cfg(feature = "test-support")]
        if self.take_record_tool_audit_inject(event.phase) {
            return Err(TicketingError::AuditPersistFailed(format!(
                "injected record_tool_audit failure at {:?}",
                event.phase
            )));
        }
        self.store
            .with_transaction(|tx| {
                let row = TicketStore::load_ticket(tx, ticket_id)?;
                if matches!(row.status, TicketStatus::Withdrawn) {
                    return Err(TicketingError::IllegalTransition(
                        "cannot audit withdrawn ticket".into(),
                    ));
                }
                TicketStore::insert_tool_audit(tx, ticket_id, &event)?;
                TicketStore::append_event(
                    tx,
                    ticket_id,
                    "tool_audit",
                    &TicketEventPayload::ToolAudit(event.clone()),
                    event.created_at,
                )?;
                Ok(())
            })
            .map_err(|e| match e {
                TicketingError::AuditPersistFailed(_) => e,
                other => TicketingError::AuditPersistFailed(other.to_string()),
            })
    }

    /// Bind a trusted workspace root to a ticket. Model args never supply this.
    ///
    /// Only User/Runtime actors (trusted transport boundary) may set the mapping.
    pub fn set_workspace_mapping(
        &self,
        actor: &ActorContext,
        ticket_id: &str,
        workspace_root: impl AsRef<Path>,
    ) -> TicketingResult<TicketView> {
        if !matches!(actor.kind, ActorKind::User | ActorKind::Runtime) {
            return Err(TicketingError::UserOnly);
        }
        let root = workspace_root.as_ref();
        if !root.is_absolute() {
            return Err(TicketingError::WorkspaceMapping(
                "workspace root must be absolute".into(),
            ));
        }
        let hint = root
            .to_str()
            .ok_or_else(|| {
                TicketingError::WorkspaceMapping("workspace root is not valid UTF-8".into())
            })?
            .to_string();
        self.store.with_transaction(|tx| {
            let mut row = TicketStore::load_ticket(tx, ticket_id)?;
            ensure_actor_may_mutate(tx, actor, ticket_id, &row)?;
            ensure_mutable(&row)?;
            ensure_no_execution_lease(tx, ticket_id)?;
            row.workspace_hint = Some(hint);
            TicketStore::update_ticket_row(tx, &row)?;
            Ok(())
        })?;
        #[cfg(feature = "test-support")]
        if self.take_mapping_response_inject_failure() {
            return Err(TicketingError::WorkspaceMapping(
                "injected mapping response failure after durable commit".into(),
            ));
        }
        self.get_ticket_view(ticket_id)
    }

    /// Clear Ticketing workspace mapping (Runtime/User only).
    ///
    /// Used when WorkspaceIsolation demotes after a mapping was (or may have
    /// been) published, so ToolHarness cannot keep writing via a stale hint.
    pub fn clear_workspace_mapping(
        &self,
        actor: &ActorContext,
        ticket_id: &str,
    ) -> TicketingResult<TicketView> {
        if !matches!(actor.kind, ActorKind::User | ActorKind::Runtime) {
            return Err(TicketingError::UserOnly);
        }
        self.store.with_transaction(|tx| {
            let mut row = TicketStore::load_ticket(tx, ticket_id)?;
            ensure_actor_may_mutate(tx, actor, ticket_id, &row)?;
            ensure_no_execution_lease(tx, ticket_id)?;
            row.workspace_hint = None;
            TicketStore::update_ticket_row(tx, &row)?;
            Ok(())
        })?;
        self.get_ticket_view(ticket_id)
    }

    /// Reopen/read durable tool audits for one call id via Ticketing API (no raw DB).
    pub fn list_tool_audits_for_call(
        &self,
        ticket_id: &str,
        call_id: &str,
    ) -> TicketingResult<Vec<ToolAuditEvent>> {
        self.store
            .with_transaction(|tx| TicketStore::list_tool_audits_for_call(tx, ticket_id, call_id))
    }

    /// Atomically verify live authz/review epochs, acquire a durable execution lease,
    /// and commit the Intent audit. Intent is durable before this returns.
    ///
    /// Conflicting mutations are blocked until [`Self::release_execution_lease`].
    pub fn begin_apply_execution(
        &self,
        session: &SessionContext,
        call_id: &str,
        intent: ToolAuditEvent,
    ) -> TicketingResult<ExecutionLease> {
        if intent.call_id != call_id {
            return Err(TicketingError::InvalidTicket(
                "Intent call_id must match lease call_id".into(),
            ));
        }
        if intent.phase != ToolAuditPhase::Intent {
            return Err(TicketingError::InvalidTicket(
                "begin_apply_execution requires Intent phase".into(),
            ));
        }
        self.store
            .with_immediate_transaction(|tx| {
                let (row, workspace_hint) = authorize_side_effect_context(tx, session)?;
                if let Some(existing) = TicketStore::load_execution_lease(tx, &row.ticket_id)? {
                    return Err(TicketingError::ExecutionLeaseHeld(format!(
                        "{} held by call {}",
                        existing.ticket_id, existing.call_id
                    )));
                }
                let now = OffsetDateTime::now_utc();
                let lease = ExecutionLease {
                    ticket_id: row.ticket_id.clone(),
                    call_id: call_id.to_string(),
                    session_id: session.session_id.clone(),
                    agent_id: session.agent_id.clone(),
                    authz_epoch: session.authz_epoch,
                    review_epoch: row.review_epoch,
                    workspace_hint,
                    acquired_at: now,
                };
                TicketStore::insert_execution_lease(tx, &lease)?;
                TicketStore::insert_tool_audit(tx, &lease.ticket_id, &intent)?;
                TicketStore::append_event(
                    tx,
                    &lease.ticket_id,
                    "tool_audit",
                    &TicketEventPayload::ToolAudit(intent.clone()),
                    intent.created_at,
                )?;
                Ok(lease)
            })
            .map_err(|e| match e {
                TicketingError::AuditPersistFailed(_)
                | TicketingError::ExecutionLeaseHeld(_)
                | TicketingError::ExecutionLeaseStale(_)
                | TicketingError::NotBound
                | TicketingError::ContextSpoofDenied
                | TicketingError::ReviewGateClosed
                | TicketingError::WorkspaceMapping(_)
                | TicketingError::InvalidTicket(_) => e,
                other => TicketingError::AuditPersistFailed(other.to_string()),
            })
    }

    /// Re-verify lease snapshot against live ticket/session at the last effect boundary.
    pub fn assert_execution_lease(&self, lease: &ExecutionLease) -> TicketingResult<()> {
        self.store.with_immediate_transaction(|tx| {
            let live =
                TicketStore::load_execution_lease(tx, &lease.ticket_id)?.ok_or_else(|| {
                    TicketingError::ExecutionLeaseStale("lease missing at effect boundary".into())
                })?;
            if live.call_id != lease.call_id
                || live.authz_epoch != lease.authz_epoch
                || live.review_epoch != lease.review_epoch
                || live.session_id != lease.session_id
                || live.agent_id != lease.agent_id
                || live.workspace_hint != lease.workspace_hint
            {
                return Err(TicketingError::ExecutionLeaseStale(
                    "lease snapshot mismatch".into(),
                ));
            }
            let session = SessionContext {
                session_id: lease.session_id.clone(),
                agent_id: lease.agent_id.clone(),
                ticket_id: lease.ticket_id.clone(),
                authz_epoch: lease.authz_epoch,
            };
            let (row, hint) = authorize_side_effect_context(tx, &session)?;
            if row.review_epoch != lease.review_epoch {
                return Err(TicketingError::ExecutionLeaseStale(
                    "review_epoch changed under lease".into(),
                ));
            }
            if hint != lease.workspace_hint {
                return Err(TicketingError::ExecutionLeaseStale(
                    "workspace mapping changed under lease".into(),
                ));
            }
            Ok(())
        })
    }

    /// Release a durable execution lease (idempotent if already gone / wrong call).
    pub fn release_execution_lease(&self, ticket_id: &str, call_id: &str) -> TicketingResult<()> {
        self.store.with_immediate_transaction(|tx| {
            let _ = TicketStore::delete_execution_lease(tx, ticket_id, call_id)?;
            Ok(())
        })
    }

    /// Persist Result audit and release the lease in one immediate transaction.
    pub fn complete_apply_execution(
        &self,
        lease: &ExecutionLease,
        result: ToolAuditEvent,
    ) -> TicketingResult<()> {
        if result.call_id != lease.call_id || result.phase != ToolAuditPhase::Result {
            return Err(TicketingError::InvalidTicket(
                "complete_apply_execution requires Result for lease call_id".into(),
            ));
        }
        #[cfg(feature = "test-support")]
        if self.take_complete_apply_inject_failure() {
            return Err(TicketingError::AuditPersistFailed(
                "injected complete_apply_execution persistence failure".into(),
            ));
        }
        self.store
            .with_immediate_transaction(|tx| {
                let live =
                    TicketStore::load_execution_lease(tx, &lease.ticket_id)?.ok_or_else(|| {
                        TicketingError::ExecutionLeaseStale("lease missing at completion".into())
                    })?;
                if live.call_id != lease.call_id {
                    return Err(TicketingError::ExecutionLeaseStale(
                        "lease call_id mismatch at completion".into(),
                    ));
                }
                TicketStore::insert_tool_audit(tx, &lease.ticket_id, &result)?;
                TicketStore::append_event(
                    tx,
                    &lease.ticket_id,
                    "tool_audit",
                    &TicketEventPayload::ToolAudit(result.clone()),
                    result.created_at,
                )?;
                TicketStore::delete_execution_lease(tx, &lease.ticket_id, &lease.call_id)?;
                Ok(())
            })
            .map_err(|e| match e {
                TicketingError::AuditPersistFailed(_)
                | TicketingError::ExecutionLeaseStale(_)
                | TicketingError::InvalidTicket(_) => e,
                other => TicketingError::AuditPersistFailed(other.to_string()),
            })
    }

    /// Whether a ticket currently holds an execution lease (tests / diagnostics).
    pub fn has_execution_lease(&self, ticket_id: &str) -> TicketingResult<bool> {
        self.store
            .with_transaction(|tx| Ok(TicketStore::load_execution_lease(tx, ticket_id)?.is_some()))
    }

    /// Enumerate all durable execution leases without exposing raw SQLite.
    ///
    /// Each row is an Intent+lease that survived process death / SIGKILL and
    /// requires CodexRuntime startup reconciliation before the runtime reports ready.
    pub fn list_execution_leases(&self) -> TicketingResult<Vec<ExecutionLease>> {
        self.store
            .with_transaction(TicketStore::list_execution_leases)
    }

    /// Read the durable workspace mapping for a ticket (runtime mapping boundary).
    ///
    /// Does not expose raw SQLite. Used by CodexRuntime startup recovery to
    /// resolve `ExecutionLease::workspace_hint` against the live ticket row.
    pub fn workspace_hint_for_ticket(&self, ticket_id: &str) -> TicketingResult<Option<String>> {
        self.store
            .with_transaction(|tx| Ok(TicketStore::load_ticket(tx, ticket_id)?.workspace_hint))
    }

    pub fn set_acceptance_verification(
        &self,
        actor: &ActorContext,
        ticket_id: &str,
        rows: &[AcceptanceVerificationRow],
    ) -> TicketingResult<TicketView> {
        let now = OffsetDateTime::now_utc();
        self.store.with_transaction(|tx| {
            let row = TicketStore::load_ticket(tx, ticket_id)?;
            ensure_actor_may_mutate(tx, actor, ticket_id, &row)?;
            ensure_mutable(&row)?;
            ensure_no_execution_lease(tx, ticket_id)?;
            if row.plan_epoch != Some(row.review_epoch) {
                return Err(TicketingError::PrerequisiteMissing(
                    "plan for current epoch required".into(),
                ));
            }
            let criteria = TicketStore::current_criteria(tx, ticket_id, row.review_epoch)?
                .ok_or_else(|| TicketingError::PrerequisiteMissing("criteria missing".into()))?;
            validate_acceptance_matrix(&criteria, rows)?;
            TicketStore::invalidate_acceptance(
                tx,
                ticket_id,
                "replaced_by_new_verification",
                row.review_epoch,
                now,
            )?;
            let record = AcceptanceVerificationRecord {
                review_epoch: row.review_epoch,
                rows: rows.to_vec(),
                valid: true,
                created_at: now,
            };
            TicketStore::insert_acceptance(tx, ticket_id, &record)?;
            TicketStore::append_event(
                tx,
                ticket_id,
                "acceptance_set",
                &TicketEventPayload::AcceptanceSet {
                    rows: rows.to_vec(),
                    review_epoch: row.review_epoch,
                },
                now,
            )?;
            Ok(())
        })?;
        self.get_ticket_view(ticket_id)
    }

    pub fn request_human_review(
        &self,
        actor: &ActorContext,
        ticket_id: &str,
    ) -> TicketingResult<TicketView> {
        let now = OffsetDateTime::now_utc();
        self.store.with_transaction(|tx| {
            let mut row = TicketStore::load_ticket(tx, ticket_id)?;
            ensure_actor_may_mutate(tx, actor, ticket_id, &row)?;
            ensure_mutable(&row)?;
            ensure_no_execution_lease(tx, ticket_id)?;
            if row.plan_epoch != Some(row.review_epoch) {
                return Err(TicketingError::PrerequisiteMissing("plan required".into()));
            }
            let plan = TicketStore::current_plan(tx, ticket_id, row.review_epoch)?
                .ok_or_else(|| TicketingError::PrerequisiteMissing("plan missing".into()))?;
            let history = TicketStore::phase_history(tx, ticket_id)?;
            for step in &plan {
                let done = history
                    .iter()
                    .any(|h| h.phase_id == step.id && h.status == PhaseStatus::Completed);
                if !done {
                    return Err(TicketingError::IllegalTransition(format!(
                        "plan step {} not completed",
                        step.id
                    )));
                }
            }
            let view_criteria = TicketStore::current_criteria(tx, ticket_id, row.review_epoch)?
                .ok_or_else(|| TicketingError::PrerequisiteMissing("criteria missing".into()))?;
            let acceptance = {
                let full = TicketStore::load_view(tx, ticket_id)?;
                full.acceptance_records
                    .into_iter()
                    .rev()
                    .find(|r| r.valid && r.review_epoch == row.review_epoch)
            };
            let Some(acceptance) = acceptance else {
                return Err(TicketingError::IllegalTransition(
                    "valid acceptance verification required".into(),
                ));
            };
            if acceptance
                .rows
                .iter()
                .any(|r| r.result != AcceptanceResult::Passed)
            {
                return Err(TicketingError::IllegalTransition(
                    "all acceptance rows must pass".into(),
                ));
            }
            validate_acceptance_matrix(&view_criteria, &acceptance.rows)?;

            row.status = TicketStatus::Blocked;
            row.blocked_reason = Some(BlockedReason::HumanReview);
            TicketStore::update_ticket_row(tx, &row)?;
            TicketStore::append_event(
                tx,
                ticket_id,
                "human_review_requested",
                &TicketEventPayload::HumanReviewRequested,
                now,
            )?;
            Ok(())
        })?;
        self.get_ticket_view(ticket_id)
    }

    pub fn ask_user_question(
        &self,
        actor: &ActorContext,
        ticket_id: &str,
        question: &str,
    ) -> TicketingResult<UserQuestion> {
        let question = question.trim();
        if question.is_empty() {
            return Err(TicketingError::InvalidTicket("empty question".into()));
        }
        let now = OffsetDateTime::now_utc();
        let q = UserQuestion {
            question_id: format!("q_{}", Uuid::new_v4()),
            question: question.to_string(),
            answer: None,
            status: QuestionStatus::AwaitingUser,
            asked_at: now,
            answered_at: None,
        };
        self.store.with_transaction(|tx| {
            let mut row = TicketStore::load_ticket(tx, ticket_id)?;
            ensure_actor_may_mutate(tx, actor, ticket_id, &row)?;
            ensure_mutable(&row)?;
            ensure_no_execution_lease(tx, ticket_id)?;
            TicketStore::insert_question(tx, ticket_id, &q)?;
            row.status = TicketStatus::Blocked;
            row.blocked_reason = Some(BlockedReason::AwaitingUser);
            TicketStore::update_ticket_row(tx, &row)?;
            TicketStore::append_event(
                tx,
                ticket_id,
                "question_asked",
                &TicketEventPayload::QuestionAsked {
                    question_id: q.question_id.clone(),
                    question: q.question.clone(),
                },
                now,
            )?;
            Ok(())
        })?;
        Ok(q)
    }

    pub fn answer_user_question(
        &self,
        actor: &ActorContext,
        ticket_id: &str,
        question_id: &str,
        answer: &str,
    ) -> TicketingResult<UserQuestion> {
        if !actor.is_user() {
            return Err(TicketingError::UserOnly);
        }
        let answer = answer.trim();
        if answer.is_empty() {
            return Err(TicketingError::InvalidTicket("empty answer".into()));
        }
        let now = OffsetDateTime::now_utc();
        self.store.with_transaction(|tx| {
            let mut row = TicketStore::load_ticket(tx, ticket_id)?;
            ensure_mutable(&row)?;
            ensure_no_execution_lease(tx, ticket_id)?;
            let mut q = TicketStore::load_question(tx, ticket_id, question_id)?;
            if q.status != QuestionStatus::AwaitingUser {
                return Err(TicketingError::IllegalTransition(
                    "question already answered".into(),
                ));
            }
            q.answer = Some(answer.to_string());
            q.status = QuestionStatus::Answered;
            q.answered_at = Some(now);
            TicketStore::update_question(tx, ticket_id, &q)?;
            if matches!(row.blocked_reason, Some(BlockedReason::AwaitingUser)) {
                row.status = TicketStatus::InProgress;
                row.blocked_reason = None;
            }
            TicketStore::update_ticket_row(tx, &row)?;
            TicketStore::append_event(
                tx,
                ticket_id,
                "question_answered",
                &TicketEventPayload::QuestionAnswered {
                    question_id: q.question_id.clone(),
                    answer: answer.to_string(),
                },
                now,
            )?;
            Ok(q)
        })
    }

    pub fn resolve_ticket(
        &self,
        actor: &ActorContext,
        ticket_id: &str,
    ) -> TicketingResult<TicketView> {
        if !actor.is_user() {
            return Err(TicketingError::UserOnly);
        }
        let now = OffsetDateTime::now_utc();
        self.store.with_transaction(|tx| {
            let mut row = TicketStore::load_ticket(tx, ticket_id)?;
            ensure_no_execution_lease(tx, ticket_id)?;
            if matches!(row.status, TicketStatus::Resolved | TicketStatus::Withdrawn) {
                return Err(TicketingError::IllegalTransition(format!(
                    "already {:?}",
                    row.status
                )));
            }
            row.status = TicketStatus::Resolved;
            row.blocked_reason = None;
            row.resolved_at = Some(now);
            row.active_session_id = None;
            TicketStore::deactivate_sessions_for_ticket(tx, ticket_id)?;
            TicketStore::update_ticket_row(tx, &row)?;
            TicketStore::append_event(
                tx,
                ticket_id,
                "resolved",
                &TicketEventPayload::Resolved,
                now,
            )?;
            Ok(())
        })?;
        self.get_ticket_view(ticket_id)
    }

    /// Soft-withdraw: status only. Never mutates worktree content.
    pub fn soft_withdraw(
        &self,
        actor: &ActorContext,
        ticket_id: &str,
    ) -> TicketingResult<TicketView> {
        if !actor.is_user() {
            return Err(TicketingError::UserOnly);
        }
        let now = OffsetDateTime::now_utc();
        self.store.with_transaction(|tx| {
            let mut row = TicketStore::load_ticket(tx, ticket_id)?;
            ensure_no_execution_lease(tx, ticket_id)?;
            if matches!(row.status, TicketStatus::Resolved | TicketStatus::Withdrawn) {
                return Err(TicketingError::IllegalTransition(format!(
                    "already {:?}",
                    row.status
                )));
            }
            row.status = TicketStatus::Withdrawn;
            row.blocked_reason = None;
            row.withdrawn_at = Some(now);
            row.active_session_id = None;
            TicketStore::deactivate_sessions_for_ticket(tx, ticket_id)?;
            TicketStore::update_ticket_row(tx, &row)?;
            TicketStore::append_event(
                tx,
                ticket_id,
                "soft_withdrawn",
                &TicketEventPayload::SoftWithdrawn,
                now,
            )?;
            Ok(())
        })?;
        self.get_ticket_view(ticket_id)
    }

    /// Atomically append a problem revision, bump epoch, close gate, invalidate acceptance.
    pub fn append_post_blocker_problem(
        &self,
        actor: &ActorContext,
        ticket_id: &str,
        problem_text: &str,
    ) -> TicketingResult<TicketView> {
        let problem_text = problem_text.trim();
        if problem_text.is_empty() {
            return Err(TicketingError::InvalidTicket("empty problem".into()));
        }
        let now = OffsetDateTime::now_utc();
        let author = actor.kind;
        self.store.with_transaction(|tx| {
            let mut row = TicketStore::load_ticket(tx, ticket_id)?;
            ensure_actor_may_mutate(tx, actor, ticket_id, &row)?;
            ensure_mutable(&row)?;
            ensure_no_execution_lease(tx, ticket_id)?;
            let new_epoch = row.review_epoch + 1;
            let revision = TicketStore::next_revision(tx, "problem_revisions", ticket_id)?;
            TicketStore::append_problem(
                tx,
                ticket_id,
                revision,
                new_epoch,
                problem_text,
                author,
                now,
            )?;
            row.review_epoch = new_epoch;
            row.review_gate = ReviewGate::Closed;
            row.location_epoch = None;
            row.criteria_epoch = None;
            row.plan_epoch = None;
            row.status = TicketStatus::InProgress;
            row.blocked_reason = None;
            TicketStore::invalidate_acceptance(
                tx,
                ticket_id,
                "post_blocker_problem",
                new_epoch,
                now,
            )?;
            TicketStore::update_ticket_row(tx, &row)?;
            TicketStore::append_event(
                tx,
                ticket_id,
                "post_blocker_problem",
                &TicketEventPayload::PostBlockerProblem {
                    problem_text: problem_text.to_string(),
                    review_epoch: new_epoch,
                },
                now,
            )?;
            Ok(())
        })?;
        self.get_ticket_view(ticket_id)
    }

    pub fn get_ticket_view(&self, ticket_id: &str) -> TicketingResult<TicketView> {
        self.store
            .with_transaction(|tx| TicketStore::load_view(tx, ticket_id))
    }

    pub fn event_count(&self, ticket_id: &str) -> TicketingResult<i64> {
        self.store
            .with_transaction(|tx| TicketStore::event_count(tx, ticket_id))
    }
}

fn ensure_mutable(row: &TicketRow) -> TicketingResult<()> {
    match row.status {
        TicketStatus::Resolved | TicketStatus::Withdrawn => Err(TicketingError::IllegalTransition(
            format!("ticket is {:?}", row.status),
        )),
        TicketStatus::InProgress | TicketStatus::Blocked => Ok(()),
    }
}

fn ensure_no_execution_lease(tx: &Transaction<'_>, ticket_id: &str) -> TicketingResult<()> {
    if TicketStore::load_execution_lease(tx, ticket_id)?.is_some() {
        return Err(TicketingError::ExecutionLeaseHeld(ticket_id.to_string()));
    }
    Ok(())
}

fn new_ticket_row(ticket_id: String, title: String, now: OffsetDateTime) -> TicketRow {
    TicketRow {
        ticket_id,
        title,
        status: TicketStatus::InProgress,
        blocked_reason: None,
        review_epoch: 1,
        review_gate: ReviewGate::Closed,
        location_epoch: None,
        criteria_epoch: None,
        plan_epoch: None,
        created_at: now,
        resolved_at: None,
        withdrawn_at: None,
        active_session_id: None,
        workspace_hint: None,
    }
}

fn bind_ticket_in_tx(
    tx: &Transaction<'_>,
    ticket_id: &str,
    agent_id: &str,
    session_id: Option<&str>,
    now: OffsetDateTime,
) -> TicketingResult<TicketBinding> {
    if TicketStore::get_agent(tx, agent_id)?.is_none() {
        return Err(TicketingError::NoAgent);
    }
    let mut row = TicketStore::load_ticket(tx, ticket_id)?;
    ensure_no_execution_lease(tx, ticket_id)?;
    match row.status {
        TicketStatus::Resolved | TicketStatus::Withdrawn => {
            return Err(TicketingError::BindDenied(format!(
                "ticket is {:?}",
                row.status
            )));
        }
        TicketStatus::InProgress | TicketStatus::Blocked => {}
    }
    let session_id = session_id
        .map(str::to_string)
        .unwrap_or_else(|| format!("session_{}", Uuid::new_v4()));
    let authz_epoch = row
        .active_session_id
        .as_ref()
        .and_then(|sid| TicketStore::load_session(tx, sid).ok().flatten())
        .map(|s| s.authz_epoch + 1)
        .unwrap_or(1);
    let binding = TicketBinding {
        ticket_id: ticket_id.to_string(),
        agent_id: agent_id.to_string(),
        session_id: session_id.clone(),
        authz_epoch,
        bound_at: now,
    };
    TicketStore::upsert_session(tx, &binding)?;
    row.active_session_id.replace(session_id);
    TicketStore::update_ticket_row(tx, &row)?;
    TicketStore::append_event(
        tx,
        ticket_id,
        "bound",
        &TicketEventPayload::Bound {
            agent_id: binding.agent_id.clone(),
            session_id: binding.session_id.clone(),
            authz_epoch: binding.authz_epoch,
        },
        now,
    )?;
    Ok(binding)
}

/// Live session identity check: active binding + matching epochs; no gate/workspace.
fn load_live_session_ticket(
    tx: &Transaction<'_>,
    session: &SessionContext,
) -> TicketingResult<(SessionContext, TicketRow)> {
    let stored =
        TicketStore::load_session(tx, &session.session_id)?.ok_or(TicketingError::NotBound)?;
    if stored.ticket_id != session.ticket_id
        || stored.agent_id != session.agent_id
        || stored.authz_epoch != session.authz_epoch
    {
        return Err(TicketingError::ContextSpoofDenied);
    }
    let row = TicketStore::load_ticket(tx, &stored.ticket_id)?;
    if matches!(row.status, TicketStatus::Resolved | TicketStatus::Withdrawn) {
        return Err(TicketingError::NotBound);
    }
    if row.active_session_id.as_deref() != Some(stored.session_id.as_str()) {
        return Err(TicketingError::NotBound);
    }
    Ok((stored, row))
}

fn authorize_side_effect_context(
    tx: &Transaction<'_>,
    session: &SessionContext,
) -> TicketingResult<(TicketRow, String)> {
    let (_stored, row) = load_live_session_ticket(tx, session)?;
    if row.status == TicketStatus::Blocked {
        return Err(TicketingError::ReviewGateClosed);
    }
    if row.review_gate != ReviewGate::Open {
        return Err(TicketingError::ReviewGateClosed);
    }
    let hint = row.workspace_hint.clone().ok_or_else(|| {
        TicketingError::WorkspaceMapping("workspace mapping required for apply lease".into())
    })?;
    Ok((row, hint))
}

/// Shared transactional authorization for mutating APIs.
///
/// User/Runtime actors are admitted only via the trusted runtime/transport boundary;
/// their identity fields are not treated as model-supplied authority.
/// Agent actors must match the target ticket's live binding: active session id,
/// agent id, session id, and the authz epoch recorded on that live session.
/// Missing, stale, revoked, cross-ticket, and forged bindings are rejected before
/// any event or state write.
fn ensure_actor_may_mutate(
    tx: &Transaction<'_>,
    actor: &ActorContext,
    ticket_id: &str,
    row: &TicketRow,
) -> TicketingResult<()> {
    match actor.kind {
        ActorKind::User | ActorKind::Runtime => Ok(()),
        ActorKind::Agent => {
            let Some(agent_id) = actor.agent_id.as_deref() else {
                return Err(TicketingError::NotBound);
            };
            let Some(session_id) = actor.session_id.as_deref() else {
                return Err(TicketingError::NotBound);
            };
            let Some(active_session_id) = row.active_session_id.as_deref() else {
                return Err(TicketingError::NotBound);
            };
            if active_session_id != session_id {
                // Stale/revoked/rebound session (including superseded authz epoch).
                return Err(TicketingError::NotBound);
            }
            let stored =
                TicketStore::load_session(tx, session_id)?.ok_or(TicketingError::NotBound)?;
            if stored.ticket_id != ticket_id {
                return Err(TicketingError::ContextSpoofDenied);
            }
            if stored.agent_id != agent_id {
                return Err(TicketingError::ContextSpoofDenied);
            }
            if stored.session_id != session_id {
                return Err(TicketingError::ContextSpoofDenied);
            }
            // `stored.authz_epoch` is the live binding epoch. Superseded epochs are
            // rejected above when the prior session is deactivated or no longer active.
            if stored.authz_epoch == 0 {
                return Err(TicketingError::NotBound);
            }
            Ok(())
        }
    }
}

fn refresh_gate(row: &mut TicketRow) {
    let open = row.location_epoch == Some(row.review_epoch)
        && row.criteria_epoch == Some(row.review_epoch)
        && row.plan_epoch == Some(row.review_epoch);
    row.review_gate = if open {
        ReviewGate::Open
    } else {
        ReviewGate::Closed
    };
}

fn validate_acceptance_matrix(
    criteria: &[AcceptanceCriterion],
    rows: &[AcceptanceVerificationRow],
) -> TicketingResult<()> {
    if rows.len() != criteria.len() {
        return Err(TicketingError::VerificationInvalid(
            "row count must equal criteria count".into(),
        ));
    }
    for (idx, (criterion, row)) in criteria.iter().zip(rows.iter()).enumerate() {
        if row.criterion != criterion.text {
            return Err(TicketingError::VerificationInvalid(format!(
                "criterion text mismatch at index {idx}"
            )));
        }
        if row.evidence.trim().is_empty() {
            return Err(TicketingError::VerificationInvalid(format!(
                "empty evidence at index {idx}"
            )));
        }
    }
    Ok(())
}
