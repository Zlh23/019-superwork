//! Codex Harness Runtime — Ticketing Domain library root (B0.1).
//!
//! Bootstrap exception: this first minimum Harness implementation may use Cursor
//! native editor because Harness ApplyPatches does not exist yet.
//!
//! Once Ticketing + ApplyPatches are both usable and proven, subsequent Harness
//! source/test edits must use Harness ApplyPatches bound to a Harness ticket.
//!
//! # Feature `test-support`
//! Optional, non-default. Enables deterministic `complete_apply_execution`
//! failpoints for ToolHarness integration tests. Production builds must leave
//! this feature disabled (`cargo check --workspace --locked`).

#![deny(clippy::all)]
#![allow(clippy::module_inception)]

mod error;
mod service;
mod store;
mod types;

pub use error::{TicketingError, TicketingResult};
pub use service::TicketService;
pub use types::*;
