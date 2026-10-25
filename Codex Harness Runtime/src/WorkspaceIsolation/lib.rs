//! Codex Harness Runtime — WorkspaceIsolation (bootstrap phase).
//!
//! # This phase
//! Creates one managed detached Git worktree per live, bound ticket from an
//! explicitly configured repository root and baseline commit (default configured
//! `HEAD`). Destinations are generated under a managed root keyed by validated
//! ticket id — **never** a model-controlled arbitrary filesystem path.
//!
//! Narrow public API: [`WorkspaceIsolationService::create_workspace`],
//! [`get_workspace_by_ticket`](WorkspaceIsolationService::get_workspace_by_ticket) /
//! [`get_workspace_by_id`](WorkspaceIsolationService::get_workspace_by_id),
//! [`status_by_ticket`](WorkspaceIsolationService::status_by_ticket) /
//! [`status_by_id`](WorkspaceIsolationService::status_by_id),
//! [`list_workspaces`](WorkspaceIsolationService::list_workspaces),
//! and [`get_workspace_root_for_writes`](WorkspaceIsolationService::get_workspace_root_for_writes).
//!
//! # Safety
//! - Authenticate via [`codex_harness_runtime::TicketService::get_execution_context`]
//!   (live binding + open review gate); reject forged/stale identities.
//! - Capture main `HEAD` + `git status --porcelain=v2 -z --untracked-files=all`
//!   before create; prove unchanged after; never reset/clean the main checkout.
//! - Git via `std::process::Command` args only (no shell string). Baseline is
//!   resolved to a commit hash before use.
//! - Partial/unknown `git worktree add` → fail closed, retain evidence, **no**
//!   automatic cleanup of potentially user data.
//! - Create ordering: durable manifest `Ready` (+ re-read) **before** Ticketing
//!   `set_workspace_mapping`. Mapping is what unlocks ToolHarness Apply; Ready
//!   alone never exposes a non-Ready (or unmapped) workspace to ToolHarness.
//!   Mapping failure after Ready demotes to `BlockedPartial` with no mapping.
//! - Frozen/BlockedPartial/Creating and PatchApplication freeze markers deny writes.
//!
//! # Explicitly out of scope (this phase)
//! - Commit gate, SafeUndo, RetireWorkspace, thaw / ResolveUnknownCall
//! - Public MCP / HTTP / model-facing ApplyPatches route
//! - Overall Harness-complete claim
//! - Cooperative async cancellation of Git (only wall-clock kill on timeout)
//!
//! # Bootstrap exception
//! Cursor native edits are allowed for this Harness self-bootstrap until a public
//! ApplyPatches routing path exists; later source/tests must use it.
//!
//! # Feature `test-support`
//! Non-default. Enables Git failpoints (`mutate_main_dirt_after_add`,
//! `inject_partial_worktree_add`, `inject_worktree_add_error`) and create-path
//! failpoints (`fail_ready_persist`, `fail_ticketing_mapping`). Never enable in
//! production (`cargo check --workspace --locked` must pass without it).

#![deny(clippy::all)]
#![allow(clippy::module_inception)]

mod error;
mod git;
mod paths;
mod service;
mod store;
mod types;

pub use error::{WorkspaceIsolationError, WorkspaceIsolationResult};
pub use git::{GitFailpoints, GitHelper, MainCheckoutSnapshot};
pub use paths::{
    assert_managed_outside_repo, assert_paths_disjoint, prepare_operator_directory,
    validate_canonical_root,
};
pub use service::{CreateFailpoints, SharedWorkspaceIsolation, WorkspaceIsolationService};
pub use types::{
    TicketId, WorkspaceId, WorkspaceIsolationConfig, WorkspaceRecord, WorkspaceState,
    WorkspaceStatus,
};
