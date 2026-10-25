//! Codex Harness Runtime — CodexRuntime recovery core (startup serialization).
//!
//! # This phase
//! Durable ToolHarness execution leases left by SIGKILL / process crash are
//! reconciled at runtime startup under a cross-process single-instance lock.
//! There is **no** public network / HTTP / MCP / model-facing ApplyPatches route.
//!
//! # Conservative recovery
//! Any lease that survives process startup is an interrupted operation with
//! **unknown** result. This module never infers a clean outcome from missing
//! journal files and never automatically retries a patch. For each lease it:
//! 1. Resolves `workspace_hint` only through
//!    [`workspace::ValidatedWorkspaceMapping`] (configured/validated boundary).
//! 2. Ensures a durable workspace freeze marker for the same `call_id`
//!    ([`codex_harness_patch_application::ensure_durable_workspace_freeze`]).
//! 3. Persists a same-call / same-digest `UnknownFrozen` Result and deletes the
//!    lease atomically via [`codex_harness_runtime::TicketService::complete_apply_execution`].
//!
//! A lease is reported reconciled only when durable freeze **and** terminal
//! Result are both confirmed. Any failure retains the lease and fails startup.
//!
//! # Remaining limits
//! - Full Codex app-server / turn loop / EnsureAuth are out of scope.
//! - WorkspaceIsolation productization is deferred; mapping validation is a
//!   narrow absolute-root boundary (every path component non-symlink, persisted
//!   path must equal canonicalize, must match ticket mapping).
//! - Runtime does **not** expose raw `TicketService` (no bind / mapping / audit
//!   insert authority); reopen Ticketing on `data_dir` for diagnostics.
//! - Frozen workspaces remain write-denied by PatchApplication's freeze scan;
//!   thaw/manual recovery is a later phase.
//! - No public HTTP/MCP/network apply route in this phase.
//! - `test-support` is non-default and must not be enabled in production builds.
//!
//! # Tests
//! Recovery integration tests require both non-default features (CodexRuntime
//! failpoint seam + ToolHarness/Ticketing hooks):
//!
//! ```text
//! cargo test --workspace --locked \
//!   --features codex-harness-patch-application/test-support,codex-harness-codex-runtime/test-support
//! ```

#![deny(clippy::all)]
#![allow(clippy::module_inception)]

mod error;
mod lock;
mod startup;
mod types;
mod workspace;

pub use error::{CodexRuntimeError, CodexRuntimeResult};
pub use lock::RuntimeInstanceLock;
pub use startup::CodexRuntime;
pub use types::{RuntimeConfig, StartupResult};
pub use workspace::ValidatedWorkspaceMapping;
