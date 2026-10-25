//! ToolHarness Core — in-process adapter binding Ticketing auth to PatchApplication.
//!
//! # Scope (this phase)
//! Wires authenticated Ticketing execution context to PatchApplication's
//! `pub(crate)` write path (`TrustedApplyAuth` / `apply_authorized`). No HTTP or
//! MCP transport. No public model-facing ApplyPatches route is exposed.
//!
//! # Future Codex CLI adapter seam
//! HTTP/MCP/Codex public apply routes stay **unavailable** until a transport-level
//! trusted-session capability exists. When wired, the adapter must:
//!
//! 1. Obtain [`TrustedRuntimeSession`] only via
//!    [`ToolHarness::runtime_session_from_live_binding`] after authenticating the
//!    connection (never by wrapping model-supplied ids).
//! 2. Parse model tool args into [`crate::PatchInput`] — schema is **only**
//!    `{ patch }` (`deny_unknown_fields`).
//! 3. Call [`ToolHarness::dispatch_apply_patches`] (lease-backed).
//! 4. Map [`ToolHarnessError`] / [`crate::PatchResult`] to the tool response.
//!
//! Do **not** expose raw `TicketService` (workspace mapping / bind / raw audit)
//! to the model-facing adapter, mint [`crate::TrustedApplyAuth`] in CLI code, or
//! call `apply_authorized` from transport.
//!
//! # Execution lease
//! `begin_apply_execution` commits Intent and a durable SQLite lease in one
//! IMMEDIATE transaction. Conflicting Ticketing mutations are rejected while the
//! lease is held. Epochs are re-checked at the effect boundary.
//!
//! # Panic / abnormal unwind
//! - Before effect: Drop tries atomic `CancelledKnownClean` via
//!   `complete_apply_execution`; on commit failure the lease is **retained**.
//! - After effect start: Drop best-effort freezes the workspace, then commits
//!   `UnknownFrozen` via `complete_apply_execution`. Lease clears only when
//!   freeze is confirmed **and** that terminal Result commit succeeds.
//!
//! # Process crash / SIGKILL
//! `Drop` does not run. Orphaned durable leases remain blocking until
//! `codex-harness-codex-runtime` startup reconciliation freezes the workspace
//! and commits `UnknownFrozen`. This module does **not** auto-clear them.
//! Public HTTP/MCP apply stays unavailable until a transport boundary exists.
//!
//! # Test hooks (`test-support`)
//! Deterministic inject/barrier/panic seams (`inject_*`, `install_effect_barrier`,
//! and Ticketing `complete_apply_execution` failpoints) compile **only** when the
//! crate feature `test-support` is enabled. It is **not** a default feature.
//! `codex-harness-patch-application/test-support` enables
//! `codex-harness-runtime/test-support`. Integration test `tool_harness_apply`
//! requires it:
//!
//! ```text
//! cargo test --workspace --locked --features codex-harness-patch-application/test-support
//! ```
//!
//! Production surface (no hooks):
//!
//! ```text
//! cargo check --workspace --locked
//! cargo clippy --workspace --locked --all-targets -- -D warnings
//! ```
//!
//! # Non-goals (later phases)
//! Shell, arbitrary file tools, Exec, UI, generic MCP forwarding, WorkspaceIsolation
//! productization, and real MCP server wiring.

mod error;
mod service;
mod types;

pub use error::{ToolHarnessError, ToolHarnessResult};
pub use service::ToolHarness;
pub use types::{TrustedRuntimeSession, UntrustedIdentityClaims, APPLY_PATCHES_TOOL_NAME};
