use std::path::{Path, PathBuf};

use crate::apply::{self, ApplyHooks, PathProbeInject, PrepareCreateInject, ScanInject};
use crate::error::PatchApplicationResult;
use crate::path_safety::PathPolicy;
use crate::plan::{self, PlannedChange};
use crate::types::{PatchInput, PatchPreview, PatchResult, TrustedApplyAuth};

/// PatchApplication Core service.
///
/// Constructed with a **trusted** workspace root from WorkspaceIsolation (future).
/// Model arguments never supply the root, ticket, agent, session, or call id.
///
/// # Bootstrap write boundary
/// There is **no** public `apply_patches({patch})` convenience that mints ids or
/// bypasses Intent. Disk writes go through [`Self::apply_authorized`], which is
/// `pub(crate)` and requires [`TrustedApplyAuth`] (durable Intent proof). The
/// in-crate [`crate::tool_harness::ToolHarness`] adapter is the supported mint
/// path; no public model/MCP write route is exposed yet.
///
/// Public MCP/model args remain `{ patch }` only (`PatchInput` denies unknown fields).
/// Preview remains the only **public** PatchApplication operation.
///
/// # Atomicity disclaimer
/// Staged/journaled replacement with controlled rollback is not power-loss
/// atomic across multiple files. `PatchStatus::Unknown` always sets
/// `freeze_required`, preserves journal/backup/staging evidence, and must not
/// be auto-retried. Any unfinished workspace transaction blocks new writes.
///
/// # Single-writer assumption
/// Concurrent writers on the worktree are out of scope; residual OS races that
/// leave unclear state fail closed as Unknown + freeze.
pub struct PatchApplicationService {
    workspace_root: PathBuf,
    policy: PathPolicy,
    /// Test/injection hooks; production leaves default.
    pub(crate) hooks: ApplyHooks,
}

impl PatchApplicationService {
    /// Bind to a trusted workspace root. Caller must obtain root from
    /// WorkspaceIsolation; this type does not accept root from patch text.
    pub fn with_trusted_root(workspace_root: impl Into<PathBuf>) -> Self {
        Self {
            workspace_root: workspace_root.into(),
            policy: PathPolicy::default(),
            hooks: ApplyHooks::default(),
        }
    }

    pub fn workspace_root(&self) -> &Path {
        &self.workspace_root
    }

    pub fn with_path_policy(mut self, policy: PathPolicy) -> Self {
        self.policy = policy;
        self
    }

    /// Test-only: fail after N successful replacements (for rollback tests).
    pub fn with_fail_after_replacements(mut self, n: usize) -> Self {
        self.hooks.fail_after_successful_replacements = Some(n);
        self
    }

    /// Test-only: inject rollback uncertainty at journal index.
    pub fn with_fail_rollback_at(mut self, index: usize) -> Self {
        self.hooks.fail_rollback_at = Some(index);
        self
    }

    /// Test-only: fail Add write immediately after exclusive create (Created journaled).
    pub fn with_fail_add_write_after_create(mut self) -> Self {
        self.hooks.fail_add_write_after_create = true;
        self
    }

    /// Test-only: fail Add sync immediately after exclusive create (Created journaled).
    pub fn with_fail_add_sync_after_create(mut self) -> Self {
        self.hooks.fail_add_sync_after_create = true;
        self
    }

    /// Test-only: fail Update tmp stage-copy (exercises tmp cleanup).
    pub fn with_fail_update_tmp_copy(mut self) -> Self {
        self.hooks.fail_update_tmp_copy = true;
        self
    }

    /// Test-only: make Update tmp cleanup unprovable → Unknown.
    pub fn with_fail_update_tmp_cleanup(mut self) -> Self {
        self.hooks.fail_update_tmp_cleanup = true;
        self
    }

    /// Test-only: inject scanner failure.
    pub fn with_scan_inject(mut self, inject: ScanInject) -> Self {
        self.hooks.scan_inject = Some(inject);
        self
    }

    /// Test-only: inject path probe (symlink_metadata) failure.
    pub fn with_path_probe_inject(mut self, inject: PathProbeInject) -> Self {
        self.hooks.path_probe_inject = Some(inject);
        self
    }

    /// Test-only: fail success-path artifact cleanup → Unknown.
    pub fn with_fail_cleanup_artifacts(mut self) -> Self {
        self.hooks.fail_cleanup_artifacts = true;
        self
    }

    /// Test-only: fail during stage_all after call dirs exist.
    pub fn with_fail_stage_all(mut self) -> Self {
        self.hooks.fail_stage_all = true;
        self
    }

    /// Test-only: inject prepare create/restat failure.
    pub fn with_prepare_create_inject(mut self, inject: PrepareCreateInject) -> Self {
        self.hooks.prepare_create_inject = Some(inject);
        self
    }

    /// Test-only: fail cleanup of dirs created during prepare.
    pub fn with_fail_prepare_created_cleanup(mut self) -> Self {
        self.hooks.fail_prepare_created_cleanup = true;
        self
    }

    /// `PreviewPatches(input: { patch }) -> PatchPreview`
    ///
    /// Full parse, path safety, and conflict preflight. Writes nothing.
    /// This is the only **public** PatchApplication operation until ToolHarness
    /// exposes an authorized apply route.
    pub fn preview_patches(&self, input: &PatchInput) -> PatchApplicationResult<PatchPreview> {
        let plan = self.plan(&input.patch)?;
        Ok(plan::preview_from_plan(&plan))
    }

    /// Authorized apply after durable Intent (crate-internal / ToolHarness glue).
    ///
    /// Requires [`TrustedApplyAuth`] — not constructible from model args. Call id
    /// is taken from the auth capability (minted before Intent, same id after).
    pub(crate) fn apply_authorized(
        &self,
        auth: &TrustedApplyAuth,
        input: &PatchInput,
    ) -> PatchResult {
        let id = auth.call_id().as_str();
        if let Some(blocked) =
            apply::classify_workspace_transaction_state(&self.workspace_root, id, &self.hooks)
        {
            return blocked;
        }
        let plan = match self.plan(&input.patch) {
            Ok(p) => p,
            Err(e) => return PatchResult::rejected(id.to_string(), e.to_string()),
        };
        apply::apply_plan(&self.workspace_root, id, &plan, &self.hooks)
    }

    fn plan(&self, patch: &str) -> PatchApplicationResult<Vec<PlannedChange>> {
        plan::build_plan(&self.workspace_root, patch, &self.policy)
    }
}
