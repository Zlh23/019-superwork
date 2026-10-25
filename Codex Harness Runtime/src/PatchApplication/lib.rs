//! Codex Harness Runtime — PatchApplication Domain (bootstrap Core).
//!
//! # Bootstrap exception
//! This first minimum ApplyPatches implementation may use Cursor's native editor
//! because the Harness-owned ApplyPatches MCP endpoint does not exist yet.
//! Once Ticketing + ApplyPatches are end-to-end verified, further Harness
//! source/test edits must go through Harness ApplyPatches bound to a ticket.
//!
//! # Authority boundary
//! Public model-facing inputs are only `{ patch }` (`PatchInput` denies unknown
//! fields). The trusted `WorkspaceRoot` is supplied by the runtime (future
//! WorkspaceIsolation); ticket/session/agent identity never appear in patch
//! arguments.
//!
//! # Write bootstrap boundary
//! There is **no** public apply convenience that mints CallIds or bypasses
//! Intent. Disk writes use `pub(crate)` [`PatchApplicationService::apply_authorized`]
//! with [`TrustedApplyAuth`] (durable Intent proof, crate-minted only). The
//! in-process [`tool_harness::ToolHarness`] adapter is the only supported path
//! that mints that capability after durable Ticketing Intent. This crate still
//! exposes **no** public model/MCP ApplyPatches route — only
//! [`PatchApplicationService::preview_patches`] remains public on PatchApplication.
//!
//! # ToolHarness seam (in-process; CLI/MCP later)
//! Future Codex CLI adapter calls [`tool_harness::ToolHarness::dispatch_apply_patches`]
//! with a [`tool_harness::TrustedRuntimeSession`] + [`PatchInput`] `{ patch }` only.
//! Internally:
//! 1. Validate trusted execution context (Ticketing)
//! 2. `CallId::mint()` + durable Intent / Authorized / Executing audits
//! 3. `TrustedApplyAuth::from_durable_intent(call_id)`
//! 4. `apply_authorized(&auth, &PatchInput { patch })`
//! 5. Durable Result audit (same call id); Result-audit failure after Applied → Unknown/freeze
//!
//! # Atomicity boundary
//! Staged/journaled replacement with controlled rollback is **not** power-loss
//! atomic across multiple files. Callers must treat `Unknown` as freeze-required.
//! On `Unknown`, journal/backup/staging and a workspace freeze marker are kept.
//! Cleanup errors fail closed (Unknown + freeze); success requires proven removal.
//! Path presence probes distinguish only `NotFound` from present; other I/O
//! errors never count as clean absence.
//!
//! # Crash recovery freeze seam
//! [`ensure_durable_workspace_freeze`] is the narrow recovery API used by
//! CodexRuntime startup: append-only freeze marker for a `call_id`, refuse
//! symlink write-through at `WORKSPACE_FREEZE`, never delete journal evidence,
//! and confirm a durable regular file before returning `Ok`.
//!
//! # Single-writer / TOCTOU (honest limits)
//! Add uses exclusive `create_new`. Update/Delete re-read baselines immediately
//! before each replacement. Residual multi-writer races assume a single-writer
//! isolated worktree; OS-level races that leave unclear state must freeze, never
//! claim clean success. This is not a full cross-process lock.
//!
//! # Upstream Codex
//! Never calls Codex's direct apply/write path (which can leave partial writes).
//! This crate owns parsing, planning, staging, and replacement.

#![deny(clippy::all)]
#![allow(clippy::module_inception)]
// Write path remains `pub(crate)`; ToolHarness (same crate) is the minting path.
#![allow(dead_code)]

mod apply;
mod digest;
mod error;
mod parser;
mod path_safety;
mod plan;
mod service;
mod types;

#[path = "../ToolHarness/mod.rs"]
pub mod tool_harness;

pub use apply::{
    classify_workspace_transaction_state, ensure_durable_workspace_freeze,
    freeze_marker_confirmed_regular, ApplyHooks, PathProbeInject, PrepareCreateInject, ScanInject,
};
pub use error::{PatchApplicationError, PatchApplicationResult};
pub use service::PatchApplicationService;
pub use tool_harness::{
    ToolHarness, ToolHarnessError, ToolHarnessResult, TrustedRuntimeSession,
    UntrustedIdentityClaims, APPLY_PATCHES_TOOL_NAME,
};
pub use types::*;

#[cfg(test)]
#[path = "../../test/PatchApplication/preview_apply.rs"]
mod preview_apply;

#[cfg(test)]
#[path = "../../test/PatchApplication/safety_rollback.rs"]
mod safety_rollback;
