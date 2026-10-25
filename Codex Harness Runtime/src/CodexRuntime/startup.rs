use std::path::PathBuf;

use codex_harness_patch_application::{
    ensure_durable_workspace_freeze, freeze_marker_confirmed_regular, APPLY_PATCHES_TOOL_NAME,
};
use codex_harness_runtime::{
    ExecutionLease, TicketService, ToolAuditEvent, ToolAuditPhase, ToolCallState,
};
use time::OffsetDateTime;

use super::error::{CodexRuntimeError, CodexRuntimeResult};
use super::lock::RuntimeInstanceLock;
use super::types::{RuntimeConfig, StartupResult};
use super::workspace::ValidatedWorkspaceMapping;

/// CodexRuntime recovery core: single-instance lock + startup lease reconciliation.
///
/// Holds the cross-process instance lock for its lifetime. Dropping the runtime
/// releases the lock (OS also releases on process death).
///
/// Does **not** expose raw [`TicketService`] (no audit insert / bind / workspace
/// mapping authority). Callers that need Ticketing assertions reopen
/// [`TicketService`] on [`Self::data_dir`].
pub struct CodexRuntime {
    lock: RuntimeInstanceLock,
    /// Owned for runtime lifetime (recovery + future phases). Not publicly exposed.
    _tickets: TicketService,
    data_dir: PathBuf,
    /// Workspaces frozen during (or already frozen after) successful recovery.
    frozen_workspaces: Vec<PathBuf>,
}

impl std::fmt::Debug for CodexRuntime {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("CodexRuntime")
            .field("data_dir", &self.data_dir)
            .field("lock", &self.lock)
            .field("frozen_workspaces", &self.frozen_workspaces)
            .finish_non_exhaustive()
    }
}

impl CodexRuntime {
    /// Acquire the instance lock **before** opening Ticketing, then reconcile
    /// orphaned leases.
    ///
    /// Returns [`StartupResult`] listing reconciled call ids and frozen workspaces.
    /// Does **not** report ready while any lease remains unresolved — any
    /// reconciliation failure returns `Err` and retains that lease.
    pub fn start(config: RuntimeConfig) -> CodexRuntimeResult<(Self, StartupResult)> {
        if config.data_dir.as_os_str().is_empty() {
            return Err(CodexRuntimeError::Config("data_dir is empty".into()));
        }
        // Lock first — second instance fails here before SQLite open/schema.
        let lock = RuntimeInstanceLock::try_acquire(&config.data_dir)?;
        let tickets = TicketService::open(&config.data_dir)
            .map_err(|e| CodexRuntimeError::Ticketing(e.to_string()))?;
        finish_start(config, lock, tickets)
    }

    /// Test / failpoint seam: start with a caller-owned [`TicketService`].
    ///
    /// Still acquires [`RuntimeInstanceLock`] **before** reconciliation. The
    /// injected service may already be open (schema already applied); production
    /// uses [`Self::start`].
    #[cfg(feature = "test-support")]
    pub fn start_with_tickets(
        config: RuntimeConfig,
        tickets: TicketService,
    ) -> CodexRuntimeResult<(Self, StartupResult)> {
        if config.data_dir.as_os_str().is_empty() {
            return Err(CodexRuntimeError::Config("data_dir is empty".into()));
        }
        let lock = RuntimeInstanceLock::try_acquire(&config.data_dir)?;
        finish_start(config, lock, tickets)
    }

    pub fn data_dir(&self) -> &std::path::Path {
        &self.data_dir
    }

    pub fn lock_path(&self) -> &std::path::Path {
        self.lock.path()
    }

    pub fn frozen_workspaces(&self) -> &[PathBuf] {
        &self.frozen_workspaces
    }
}

fn finish_start(
    config: RuntimeConfig,
    lock: RuntimeInstanceLock,
    tickets: TicketService,
) -> CodexRuntimeResult<(CodexRuntime, StartupResult)> {
    let startup = reconcile_orphaned_leases(&tickets)?;
    let runtime = CodexRuntime {
        lock,
        _tickets: tickets,
        data_dir: config.data_dir,
        frozen_workspaces: startup.frozen_workspaces.clone(),
    };
    Ok((runtime, startup))
}

fn reconcile_orphaned_leases(tickets: &TicketService) -> CodexRuntimeResult<StartupResult> {
    let leases = tickets
        .list_execution_leases()
        .map_err(|e| CodexRuntimeError::Ticketing(e.to_string()))?;
    let mut result = StartupResult::empty();
    for lease in leases {
        let frozen_root = reconcile_one_lease(tickets, &lease)?;
        result.reconciled_call_ids.push(lease.call_id.clone());
        if !result.frozen_workspaces.iter().any(|p| p == &frozen_root) {
            result.frozen_workspaces.push(frozen_root);
        }
    }
    // Fail closed: after the loop, no leases may remain.
    let remaining = tickets
        .list_execution_leases()
        .map_err(|e| CodexRuntimeError::Ticketing(e.to_string()))?;
    if !remaining.is_empty() {
        let first = &remaining[0];
        return Err(CodexRuntimeError::LeaseReconciliationFailed {
            call_id: first.call_id.clone(),
            ticket_id: first.ticket_id.clone(),
            detail: format!(
                "{} durable lease(s) remain after reconciliation pass",
                remaining.len()
            ),
        });
    }
    Ok(result)
}

fn reconcile_one_lease(
    tickets: &TicketService,
    lease: &ExecutionLease,
) -> CodexRuntimeResult<PathBuf> {
    // Conservative: surviving lease ⇒ interrupted / unknown. Never auto-retry.
    let mapping = ValidatedWorkspaceMapping::resolve_for_lease(tickets, lease)
        .map_err(|e| map_reconcile_err(lease, format!("workspace mapping boundary: {e}")))?;
    let root = mapping.root().to_path_buf();

    let digest = intent_args_digest(tickets, lease)?;
    let detail = format!(
        "CodexRuntime startup reconciliation: interrupted apply (SIGKILL/crash); \
         UnknownFrozen; freeze required; call_id={}",
        lease.call_id
    );

    ensure_durable_workspace_freeze(&root, &lease.call_id, &detail).map_err(|e| {
        CodexRuntimeError::LeaseReconciliationFailed {
            call_id: lease.call_id.clone(),
            ticket_id: lease.ticket_id.clone(),
            detail: format!("durable freeze failed: {e}"),
        }
    })?;
    if !freeze_marker_confirmed_regular(&root) {
        return Err(CodexRuntimeError::LeaseReconciliationFailed {
            call_id: lease.call_id.clone(),
            ticket_id: lease.ticket_id.clone(),
            detail: "freeze marker not confirmed as durable regular file".into(),
        });
    }

    let unknown = ToolAuditEvent {
        call_id: lease.call_id.clone(),
        phase: ToolAuditPhase::Result,
        tool_name: APPLY_PATCHES_TOOL_NAME.into(),
        args_digest: digest,
        call_state: Some(ToolCallState::UnknownFrozen),
        detail: Some(detail),
        created_at: OffsetDateTime::now_utc(),
    };

    tickets
        .complete_apply_execution(lease, unknown)
        .map_err(|e| CodexRuntimeError::LeaseReconciliationFailed {
            call_id: lease.call_id.clone(),
            ticket_id: lease.ticket_id.clone(),
            detail: format!("terminal UnknownFrozen persist failed: {e}"),
        })?;

    // Confirm lease cleared and Result durable for this call_id.
    if tickets
        .has_execution_lease(&lease.ticket_id)
        .map_err(|e| CodexRuntimeError::Ticketing(e.to_string()))?
    {
        return Err(CodexRuntimeError::LeaseReconciliationFailed {
            call_id: lease.call_id.clone(),
            ticket_id: lease.ticket_id.clone(),
            detail: "lease still present after complete_apply_execution".into(),
        });
    }
    let audits = tickets
        .list_tool_audits_for_call(&lease.ticket_id, &lease.call_id)
        .map_err(|e| CodexRuntimeError::Ticketing(e.to_string()))?;
    let has_unknown = audits.iter().any(|a| {
        a.phase == ToolAuditPhase::Result && a.call_state == Some(ToolCallState::UnknownFrozen)
    });
    if !has_unknown {
        return Err(CodexRuntimeError::LeaseReconciliationFailed {
            call_id: lease.call_id.clone(),
            ticket_id: lease.ticket_id.clone(),
            detail: "UnknownFrozen Result not found after complete_apply_execution".into(),
        });
    }
    if !freeze_marker_confirmed_regular(&root) {
        return Err(CodexRuntimeError::LeaseReconciliationFailed {
            call_id: lease.call_id.clone(),
            ticket_id: lease.ticket_id.clone(),
            detail: "freeze marker disappeared after terminal Result".into(),
        });
    }

    Ok(root)
}

fn intent_args_digest(
    tickets: &TicketService,
    lease: &ExecutionLease,
) -> CodexRuntimeResult<Option<String>> {
    let audits = tickets
        .list_tool_audits_for_call(&lease.ticket_id, &lease.call_id)
        .map_err(|e| CodexRuntimeError::Ticketing(e.to_string()))?;
    let intent = audits
        .iter()
        .find(|a| a.phase == ToolAuditPhase::Intent)
        .ok_or_else(|| CodexRuntimeError::LeaseReconciliationFailed {
            call_id: lease.call_id.clone(),
            ticket_id: lease.ticket_id.clone(),
            detail: "Intent audit missing for orphaned lease; refuse silent recovery".into(),
        })?;
    Ok(intent.args_digest.clone())
}

fn map_reconcile_err(lease: &ExecutionLease, detail: String) -> CodexRuntimeError {
    CodexRuntimeError::LeaseReconciliationFailed {
        call_id: lease.call_id.clone(),
        ticket_id: lease.ticket_id.clone(),
        detail,
    }
}
