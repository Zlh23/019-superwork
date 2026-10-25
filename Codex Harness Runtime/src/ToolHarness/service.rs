use std::path::{Path, PathBuf};
#[cfg(feature = "test-support")]
use std::sync::atomic::{AtomicBool, Ordering};
#[cfg(feature = "test-support")]
use std::sync::mpsc::{self, Receiver, SyncSender};
use std::sync::Arc;
#[cfg(feature = "test-support")]
use std::sync::Mutex;

use codex_harness_runtime::{
    ExecutionLease, SessionContext, TicketBinding, TicketService, TicketStatus, ToolAuditEvent,
    ToolAuditPhase, ToolCallState,
};
use codex_harness_workspace_isolation::WorkspaceIsolationService;
use time::OffsetDateTime;

use crate::apply::{ensure_durable_workspace_freeze, freeze_marker_confirmed_regular};
use crate::digest::text_digest;
use crate::types::{CallId, PatchInput, PatchPreview, PatchResult, PatchStatus, TrustedApplyAuth};
use crate::PatchApplicationService;

use super::error::{ToolHarnessError, ToolHarnessResult};
#[cfg(feature = "test-support")]
use super::types::AuditBoundaryInject;
use super::types::{TrustedRuntimeSession, UntrustedIdentityClaims, APPLY_PATCHES_TOOL_NAME};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum LeaseGuardPhase {
    /// Intent(+Authorized/Executing) committed; PatchApplication has not started.
    PreEffect,
    /// `apply_authorized` entered; unwind ⇒ Unknown until durable Result/freeze.
    EffectStarted,
}

/// Durable lease cleanup on panic / early return.
///
/// - **PreEffect:** try atomic `CancelledKnownClean` Result via
///   `complete_apply_execution` (Result + lease release). If that commit fails,
///   **retain** the lease (never manually release).
/// - **EffectStarted:** best-effort freeze marker, then atomic `UnknownFrozen`
///   Result via `complete_apply_execution`. Release **only** when freeze is
///   confirmed **and** that terminal commit succeeds. Otherwise retain the lease.
///
/// # Process crash / SIGKILL
/// `Drop` does not run. A durable `execution_leases` row must remain blocking and
/// requires explicit CodexRuntime startup reconciliation. This crate does **not**
/// auto-clear orphaned leases; public HTTP/MCP apply stays unavailable until that
/// recovery path exists.
struct LeaseGuard<'a> {
    tickets: &'a TicketService,
    lease: ExecutionLease,
    digest: String,
    workspace_root: PathBuf,
    phase: LeaseGuardPhase,
    released: bool,
}

impl<'a> LeaseGuard<'a> {
    fn new(tickets: &'a TicketService, lease: &ExecutionLease, digest: String) -> Self {
        Self {
            tickets,
            lease: lease.clone(),
            digest,
            workspace_root: PathBuf::from(&lease.workspace_hint),
            phase: LeaseGuardPhase::PreEffect,
            released: false,
        }
    }

    fn mark_effect_started(&mut self) {
        self.phase = LeaseGuardPhase::EffectStarted;
    }

    fn mark_released(&mut self) {
        self.released = true;
    }

    fn phase(&self) -> LeaseGuardPhase {
        self.phase
    }
}

impl Drop for LeaseGuard<'_> {
    fn drop(&mut self) {
        if self.released {
            return;
        }
        match self.phase {
            LeaseGuardPhase::PreEffect => {
                let denial = ToolAuditEvent {
                    call_id: self.lease.call_id.clone(),
                    phase: ToolAuditPhase::Result,
                    tool_name: APPLY_PATCHES_TOOL_NAME.into(),
                    args_digest: Some(self.digest.clone()),
                    call_state: Some(ToolCallState::CancelledKnownClean),
                    detail: Some(
                        "pre-effect unwind: CancelledKnownClean; no workspace mutation".into(),
                    ),
                    created_at: OffsetDateTime::now_utc(),
                };
                match self.tickets.complete_apply_execution(&self.lease, denial) {
                    Ok(()) => self.released = true,
                    Err(_) => {
                        // Retain durable lease for recovery — do not silently release.
                    }
                }
            }
            LeaseGuardPhase::EffectStarted => {
                let detail = "effect unwind before durable Result: UnknownFrozen; freeze required"
                    .to_string();
                let freeze_ok = ensure_durable_workspace_freeze(
                    &self.workspace_root,
                    &self.lease.call_id,
                    &detail,
                )
                .is_ok()
                    && freeze_marker_confirmed_regular(&self.workspace_root);
                let unknown = ToolAuditEvent {
                    call_id: self.lease.call_id.clone(),
                    phase: ToolAuditPhase::Result,
                    tool_name: APPLY_PATCHES_TOOL_NAME.into(),
                    args_digest: Some(self.digest.clone()),
                    call_state: Some(ToolCallState::UnknownFrozen),
                    detail: Some(detail),
                    created_at: OffsetDateTime::now_utc(),
                };
                if freeze_ok
                    && self
                        .tickets
                        .complete_apply_execution(&self.lease, unknown)
                        .is_ok()
                {
                    self.released = true;
                }
                // Freeze unconfirmed or terminal Result uncommitted ⇒ retain lease.
            }
        }
    }
}

/// In-process ToolHarness adapter (transport-neutral).
///
/// # Authority
/// Does **not** expose raw [`TicketService`] to callers. Trusted identity is
/// minted only via [`Self::runtime_session_from_live_binding`]. Model args are
/// solely [`PatchInput`] `{ patch }`.
///
/// # Workspace writes
/// Apply never trusts Ticketing `workspace_hint` alone. At the effect boundary it
/// requires WorkspaceIsolation manifest `Ready`, matching absolute worktree root,
/// and no freeze / BlockedPartial / Creating (`get_workspace_root_for_writes`).
///
/// # Lease
/// Apply holds a durable SQLite `execution_leases` row from Intent commit through
/// Result audit so concurrent rebind/post-blocker/epoch mutations cannot race
/// the effect. A process-local mutex alone is insufficient; the lease is DB-backed.
pub struct ToolHarness {
    tickets: TicketService,
    isolation: Arc<WorkspaceIsolationService>,
    #[cfg(feature = "test-support")]
    audit_inject: Mutex<AuditBoundaryInject>,
    /// Test barrier: `(signal_paused, wait_resume)`.
    #[cfg(feature = "test-support")]
    effect_barrier: Mutex<Option<(SyncSender<()>, Receiver<()>)>>,
    #[cfg(feature = "test-support")]
    panic_before_effect: AtomicBool,
    #[cfg(feature = "test-support")]
    panic_after_effect: AtomicBool,
}

impl ToolHarness {
    pub fn new(tickets: TicketService, isolation: Arc<WorkspaceIsolationService>) -> Self {
        Self {
            tickets,
            isolation,
            #[cfg(feature = "test-support")]
            audit_inject: Mutex::new(AuditBoundaryInject::default()),
            #[cfg(feature = "test-support")]
            effect_barrier: Mutex::new(None),
            #[cfg(feature = "test-support")]
            panic_before_effect: AtomicBool::new(false),
            #[cfg(feature = "test-support")]
            panic_after_effect: AtomicBool::new(false),
        }
    }

    /// Mint a trusted session only after re-validating a Ticketing-issued binding
    /// against the live SQLite session/ticket rows. Raw id wrapping is impossible.
    ///
    /// Does **not** require `ReviewGate::Open` or workspace mapping so agents can
    /// bind first, then refine location/criteria/plan. ApplyPatches remains gated.
    pub fn runtime_session_from_live_binding(
        &self,
        binding: &TicketBinding,
    ) -> ToolHarnessResult<TrustedRuntimeSession> {
        let session = SessionContext {
            session_id: binding.session_id.clone(),
            agent_id: binding.agent_id.clone(),
            ticket_id: binding.ticket_id.clone(),
            authz_epoch: binding.authz_epoch,
        };
        // Live binding only — forged/stale denied; gate may still be Closed.
        let _ = self.tickets.validate_live_binding(&session)?;
        Ok(TrustedRuntimeSession::from_verified_session(session))
    }

    /// Deterministic audit-boundary failure injection (`test-support` only).
    #[cfg(feature = "test-support")]
    pub fn inject_audit_failure(&self, phase: ToolAuditPhase) {
        *self.audit_inject.lock().expect("audit inject") = AuditBoundaryInject {
            fail_on: Some(phase),
        };
    }

    /// Clear audit-boundary injection (`test-support` only).
    #[cfg(feature = "test-support")]
    pub fn clear_audit_inject(&self) {
        *self.audit_inject.lock().expect("audit inject") = AuditBoundaryInject::default();
    }

    /// Install a rendezvous barrier before the workspace effect (`test-support` only).
    ///
    /// Returns `(at_barrier, resume)`: wait on `at_barrier` until dispatch pauses,
    /// then send on `resume` to continue.
    #[cfg(feature = "test-support")]
    pub fn install_effect_barrier(&self) -> (Receiver<()>, SyncSender<()>) {
        let (at_tx, at_rx) = mpsc::sync_channel(0);
        let (go_tx, go_rx) = mpsc::sync_channel(0);
        *self.effect_barrier.lock().expect("effect barrier mutex") = Some((at_tx, go_rx));
        (at_rx, go_tx)
    }

    /// Panic after lease/Intent and effect-boundary assert, before apply (`test-support`).
    #[cfg(feature = "test-support")]
    pub fn inject_panic_before_effect(&self) {
        self.panic_before_effect.store(true, Ordering::SeqCst);
    }

    /// Panic after `apply_authorized` returns, before Result audit (`test-support`).
    #[cfg(feature = "test-support")]
    pub fn inject_panic_after_effect(&self) {
        self.panic_after_effect.store(true, Ordering::SeqCst);
    }

    /// Fail the next `count` Ticketing `complete_apply_execution` calls (`test-support`).
    #[cfg(feature = "test-support")]
    pub fn inject_complete_apply_execution_failures(&self, count: u32) {
        self.tickets.inject_complete_apply_execution_failures(count);
    }

    /// Fail every Ticketing `complete_apply_execution` until cleared (`test-support`).
    #[cfg(feature = "test-support")]
    pub fn inject_complete_apply_execution_fail_sticky(&self) {
        self.tickets.inject_complete_apply_execution_fail_sticky();
    }

    /// Clear Ticketing complete-apply persistence failpoints (`test-support`).
    #[cfg(feature = "test-support")]
    pub fn clear_complete_apply_execution_inject(&self) {
        self.tickets.clear_complete_apply_execution_inject();
    }

    /// Narrow internal adapter API — future Codex CLI calls this seam **after**
    /// a real trusted-session capability exists at the transport boundary.
    ///
    /// HTTP/MCP/Codex public apply routes remain unavailable until that boundary
    /// exists; this method is the in-process contract under review.
    pub fn dispatch_apply_patches(
        &self,
        runtime: &TrustedRuntimeSession,
        input: &PatchInput,
    ) -> ToolHarnessResult<PatchResult> {
        self.dispatch_apply_patches_with_claims(runtime, input, &UntrustedIdentityClaims::none())
    }

    pub fn dispatch_apply_patches_with_claims(
        &self,
        runtime: &TrustedRuntimeSession,
        input: &PatchInput,
        claims: &UntrustedIdentityClaims,
    ) -> ToolHarnessResult<PatchResult> {
        self.reject_spoofed_claims(claims)?;
        // Soft pre-check (fast deny); authoritative check is begin_apply_execution.
        let _ = self.validate_trusted_execution_context(runtime, claims)?;

        let call_id = CallId::mint();
        let call_id_str = call_id.as_str().to_string();
        let digest = text_digest(&input.patch);

        let intent = ToolAuditEvent {
            call_id: call_id_str.clone(),
            phase: ToolAuditPhase::Intent,
            tool_name: APPLY_PATCHES_TOOL_NAME.into(),
            args_digest: Some(digest.clone()),
            call_state: Some(ToolCallState::PendingIntent),
            detail: Some(format!(
                "agent={} session={} authz_epoch={}",
                runtime.agent_id(),
                runtime.session_id(),
                runtime.authz_epoch()
            )),
            created_at: OffsetDateTime::now_utc(),
        };

        // Intent + durable lease in one IMMEDIATE transaction.
        let lease = self
            .tickets
            .begin_apply_execution(runtime.session(), &call_id_str, intent)
            .map_err(ToolHarnessError::from)?;
        let mut guard = LeaseGuard::new(&self.tickets, &lease, digest.clone());
        // Effect root comes from Isolation Ready gate — never bare Ticketing hint.
        let workspace_root =
            match self.resolve_ready_write_root(&lease.ticket_id, &lease.workspace_hint) {
                Ok(root) => root,
                Err(e) => {
                    return self.fail_pre_effect_after_intent(&lease, &mut guard, &digest, e);
                }
            };

        // Prove Intent reopenable before any further phases / effect.
        self.assert_intent_durable(&lease.ticket_id, &call_id_str, &digest)?;

        // Authorized
        if let Err(e) = self.persist_phase_audit(
            &lease.ticket_id,
            &call_id_str,
            ToolAuditPhase::Authorized,
            Some(digest.clone()),
            None,
            None,
        ) {
            return self.fail_pre_effect_after_intent(&lease, &mut guard, &digest, e);
        }

        // Executing
        if let Err(e) = self.persist_phase_audit(
            &lease.ticket_id,
            &call_id_str,
            ToolAuditPhase::Executing,
            Some(digest.clone()),
            Some(ToolCallState::Executing),
            None,
        ) {
            return self.fail_pre_effect_after_intent(&lease, &mut guard, &digest, e);
        }

        // Last effect boundary: re-verify lease + live epochs before mutation.
        self.tickets
            .assert_execution_lease(&lease)
            .map_err(ToolHarnessError::from)?;

        #[cfg(feature = "test-support")]
        self.run_effect_barrier();
        #[cfg(feature = "test-support")]
        if self.panic_before_effect.swap(false, Ordering::SeqCst) {
            // Still PreEffect — Drop commits CancelledKnownClean when possible.
            panic!("injected panic before patch effect");
        }

        let auth = TrustedApplyAuth::from_durable_intent(call_id).map_err(|e| {
            ToolHarnessError::Ticketing(format!("TrustedApplyAuth mint failed: {e}"))
        })?;
        let patch_svc = PatchApplicationService::with_trusted_root(&workspace_root);
        // Effect lifecycle begins: unwind ⇒ Unknown/freeze path in Drop.
        guard.mark_effect_started();
        debug_assert_eq!(guard.phase(), LeaseGuardPhase::EffectStarted);
        let effect = patch_svc.apply_authorized(&auth, input);

        #[cfg(feature = "test-support")]
        if self.panic_after_effect.swap(false, Ordering::SeqCst) {
            panic!("injected panic after effect before Result audit");
        }

        let (call_state, detail) = match effect.status {
            PatchStatus::Applied => (
                ToolCallState::Completed,
                Some(format!("status=applied files={}", effect.files.len())),
            ),
            PatchStatus::Rejected => (
                ToolCallState::Denied,
                effect
                    .error
                    .clone()
                    .map(|e| format!("status=rejected err={e}")),
            ),
            PatchStatus::Unknown => (
                ToolCallState::UnknownFrozen,
                effect
                    .error
                    .clone()
                    .map(|e| format!("status=unknown err={e}")),
            ),
        };

        let result_event = ToolAuditEvent {
            call_id: call_id_str.clone(),
            phase: ToolAuditPhase::Result,
            tool_name: APPLY_PATCHES_TOOL_NAME.into(),
            args_digest: Some(digest.clone()),
            call_state: Some(call_state),
            detail,
            created_at: OffsetDateTime::now_utc(),
        };

        // Inject Result failure before complete_apply_execution (`test-support`).
        #[cfg(feature = "test-support")]
        {
            let fail_result = {
                let mut inject = self.audit_inject.lock().expect("audit inject");
                if inject.fail_on == Some(ToolAuditPhase::Result) {
                    *inject = AuditBoundaryInject::default();
                    true
                } else {
                    false
                }
            };
            if fail_result {
                return self.handle_result_audit_failure(
                    &lease,
                    &mut guard,
                    &workspace_root,
                    &call_id_str,
                    &digest,
                    effect,
                    "injected audit boundary failure",
                );
            }
        }

        match self.tickets.complete_apply_execution(&lease, result_event) {
            Ok(()) => {
                guard.mark_released();
                Ok(effect)
            }
            Err(audit_err) => self.handle_result_audit_failure(
                &lease,
                &mut guard,
                &workspace_root,
                &call_id_str,
                &digest,
                effect,
                &audit_err.to_string(),
            ),
        }
    }

    pub fn dispatch_preview_patches(
        &self,
        runtime: &TrustedRuntimeSession,
        input: &PatchInput,
    ) -> ToolHarnessResult<PatchPreview> {
        self.dispatch_preview_patches_with_claims(runtime, input, &UntrustedIdentityClaims::none())
    }

    pub fn dispatch_preview_patches_with_claims(
        &self,
        runtime: &TrustedRuntimeSession,
        input: &PatchInput,
        claims: &UntrustedIdentityClaims,
    ) -> ToolHarnessResult<PatchPreview> {
        let ctx = self.validate_trusted_execution_context(runtime, claims)?;
        let hint = ctx
            .workspace_hint
            .as_deref()
            .ok_or(ToolHarnessError::MissingWorkspaceMapping)?;
        let workspace_root = self.resolve_ready_write_root(&ctx.binding.ticket_id, hint)?;
        let patch_svc = PatchApplicationService::with_trusted_root(workspace_root);
        patch_svc
            .preview_patches(input)
            .map_err(|e| ToolHarnessError::Preview(e.to_string()))
    }

    fn reject_spoofed_claims(&self, claims: &UntrustedIdentityClaims) -> ToolHarnessResult<()> {
        if claims.has_forbidden_authority_fields() {
            return Err(ToolHarnessError::ModelSuppliedAuthority);
        }
        Ok(())
    }

    /// Isolation Ready + absolute path agreement with Ticketing mapping.
    fn resolve_ready_write_root(
        &self,
        ticket_id: &str,
        ticketing_hint: &str,
    ) -> ToolHarnessResult<PathBuf> {
        let hint = PathBuf::from(ticketing_hint);
        if !hint.is_absolute() {
            return Err(ToolHarnessError::MissingWorkspaceMapping);
        }
        let isolation_root = self
            .isolation
            .get_workspace_root_for_writes(ticket_id)
            .map_err(|e| ToolHarnessError::WorkspaceNotWritable(e.to_string()))?;
        if isolation_root != hint {
            return Err(ToolHarnessError::WorkspaceMappingMismatch);
        }
        Ok(isolation_root)
    }

    fn validate_trusted_execution_context(
        &self,
        runtime: &TrustedRuntimeSession,
        claims: &UntrustedIdentityClaims,
    ) -> ToolHarnessResult<codex_harness_runtime::ExecutionContext> {
        self.reject_spoofed_claims(claims)?;
        let ctx = self.tickets.get_execution_context(
            runtime.session(),
            claims.ticket_id.as_deref(),
            claims.agent_id.as_deref(),
        )?;
        if matches!(ctx.status, TicketStatus::Resolved | TicketStatus::Withdrawn) {
            return Err(ToolHarnessError::TicketTerminal);
        }
        if ctx.status == TicketStatus::Blocked {
            return Err(ToolHarnessError::ReviewGateClosed);
        }
        if ctx.review_gate != codex_harness_runtime::ReviewGate::Open {
            return Err(ToolHarnessError::ReviewGateClosed);
        }
        let hint = ctx
            .workspace_hint
            .as_deref()
            .ok_or(ToolHarnessError::MissingWorkspaceMapping)?;
        // Soft pre-check; authoritative re-check happens after lease at effect edge.
        let _ = self.resolve_ready_write_root(&ctx.binding.ticket_id, hint)?;
        Ok(ctx)
    }

    fn persist_phase_audit(
        &self,
        ticket_id: &str,
        call_id: &str,
        phase: ToolAuditPhase,
        args_digest: Option<String>,
        call_state: Option<ToolCallState>,
        detail: Option<String>,
    ) -> ToolHarnessResult<()> {
        #[cfg(feature = "test-support")]
        {
            let mut inject = self.audit_inject.lock().expect("audit inject");
            if inject.fail_on == Some(phase) {
                *inject = AuditBoundaryInject::default();
                return Err(ToolHarnessError::AuditPersistFailed {
                    phase: format!("{phase:?}").to_ascii_lowercase(),
                    detail: "injected audit boundary failure".into(),
                });
            }
        }
        let event = ToolAuditEvent {
            call_id: call_id.to_string(),
            phase,
            tool_name: APPLY_PATCHES_TOOL_NAME.into(),
            args_digest,
            call_state,
            detail,
            created_at: OffsetDateTime::now_utc(),
        };
        self.tickets
            .record_tool_audit(ticket_id, event)
            .map_err(|e| ToolHarnessError::AuditPersistFailed {
                phase: format!("{phase:?}").to_ascii_lowercase(),
                detail: e.to_string(),
            })
    }

    fn fail_pre_effect_after_intent(
        &self,
        lease: &ExecutionLease,
        guard: &mut LeaseGuard<'_>,
        digest: &str,
        cause: ToolHarnessError,
    ) -> ToolHarnessResult<PatchResult> {
        let call_id = lease.call_id.clone();
        let denial = ToolAuditEvent {
            call_id: call_id.clone(),
            phase: ToolAuditPhase::Result,
            tool_name: APPLY_PATCHES_TOOL_NAME.into(),
            args_digest: Some(digest.to_string()),
            call_state: Some(ToolCallState::CancelledKnownClean),
            detail: Some(format!(
                "pre-effect audit failed (no workspace mutation): {cause}"
            )),
            created_at: OffsetDateTime::now_utc(),
        };
        match self.tickets.complete_apply_execution(lease, denial) {
            Ok(()) => {
                guard.mark_released();
                Err(cause)
            }
            Err(persist_err) => {
                // Retain durable lease for recovery. Do not mark_released —
                // LeaseGuard Drop may retry CancelledKnownClean; if that also
                // fails the lease remains as blocking evidence.
                Err(ToolHarnessError::UnresolvedAfterIntent {
                    call_id,
                    detail: format!("cause={cause}; terminal denial persist failed: {persist_err}"),
                })
            }
        }
    }

    #[allow(clippy::too_many_arguments)]
    fn handle_result_audit_failure(
        &self,
        lease: &ExecutionLease,
        guard: &mut LeaseGuard<'_>,
        workspace_root: &Path,
        call_id_str: &str,
        digest: &str,
        effect: PatchResult,
        audit_err: &str,
    ) -> ToolHarnessResult<PatchResult> {
        match effect.status {
            PatchStatus::Applied | PatchStatus::Unknown => {
                let freeze_detail = match effect.status {
                    PatchStatus::Applied => format!(
                        "result audit persist failed after Applied: {audit_err}; freeze required"
                    ),
                    PatchStatus::Unknown => format!(
                        "unknown effect; result audit persist failed: {audit_err}; writes remain blocked"
                    ),
                    PatchStatus::Rejected => unreachable!(),
                };
                let freeze_ok =
                    ensure_durable_workspace_freeze(workspace_root, call_id_str, &freeze_detail)
                        .is_ok()
                        && freeze_marker_confirmed_regular(workspace_root);
                if !freeze_ok {
                    // Retain lease — freeze unconfirmed; Drop may retry.
                    return Ok(PatchResult::unknown(
                        call_id_str.to_string(),
                        format!("{freeze_detail}; freeze unconfirmed"),
                    ));
                }
                let unknown = ToolAuditEvent {
                    call_id: call_id_str.to_string(),
                    phase: ToolAuditPhase::Result,
                    tool_name: APPLY_PATCHES_TOOL_NAME.into(),
                    args_digest: Some(digest.to_string()),
                    call_state: Some(ToolCallState::UnknownFrozen),
                    detail: Some(freeze_detail.clone()),
                    created_at: OffsetDateTime::now_utc(),
                };
                match self.tickets.complete_apply_execution(lease, unknown) {
                    Ok(()) => {
                        guard.mark_released();
                        Ok(PatchResult::unknown(call_id_str.to_string(), freeze_detail))
                    }
                    Err(persist_err) => {
                        // Retain lease — terminal UnknownFrozen not durable.
                        // Drop may retry the same recovery path.
                        Ok(PatchResult::unknown(
                            call_id_str.to_string(),
                            format!(
                                "{freeze_detail}; terminal UnknownFrozen persist failed: {persist_err}"
                            ),
                        ))
                    }
                }
            }
            PatchStatus::Rejected => {
                // Keep lease; Drop may conservatively write UnknownFrozen.
                Err(ToolHarnessError::AuditPersistFailed {
                    phase: "result".into(),
                    detail: format!("result audit persist failed after Rejected: {audit_err}"),
                })
            }
        }
    }

    #[cfg(feature = "test-support")]
    fn run_effect_barrier(&self) {
        let taken = self
            .effect_barrier
            .lock()
            .expect("effect barrier mutex")
            .take();
        if let Some((at_tx, go_rx)) = taken {
            let _ = at_tx.send(());
            let _ = go_rx.recv();
        }
    }

    fn assert_intent_durable(
        &self,
        ticket_id: &str,
        call_id: &str,
        digest: &str,
    ) -> ToolHarnessResult<()> {
        let rows = self
            .tickets
            .list_tool_audits_for_call(ticket_id, call_id)
            .map_err(ToolHarnessError::from)?;
        let intent = rows
            .iter()
            .find(|e| e.phase == ToolAuditPhase::Intent)
            .ok_or_else(|| ToolHarnessError::AuditPersistFailed {
                phase: "intent".into(),
                detail: "Intent row missing after begin_apply_execution".into(),
            })?;
        if intent.args_digest.as_deref() != Some(digest)
            || intent.tool_name != APPLY_PATCHES_TOOL_NAME
        {
            return Err(ToolHarnessError::AuditPersistFailed {
                phase: "intent".into(),
                detail: "Intent digest/tool mismatch".into(),
            });
        }
        Ok(())
    }
}
