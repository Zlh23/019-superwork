use serde::{Deserialize, Serialize};
use time::OffsetDateTime;

pub type TicketId = String;
pub type AgentId = String;
pub type SessionId = String;
pub type QuestionId = String;
pub type CallId = String;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ActorKind {
    User,
    Agent,
    Runtime,
}

/// Authenticated caller context. Authority never comes from model-supplied ids alone.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ActorContext {
    pub kind: ActorKind,
    pub agent_id: Option<AgentId>,
    pub session_id: Option<SessionId>,
}

impl ActorContext {
    pub fn user() -> Self {
        Self {
            kind: ActorKind::User,
            agent_id: None,
            session_id: None,
        }
    }

    pub fn agent(agent_id: impl Into<AgentId>, session_id: impl Into<SessionId>) -> Self {
        Self {
            kind: ActorKind::Agent,
            agent_id: Some(agent_id.into()),
            session_id: Some(session_id.into()),
        }
    }

    pub fn runtime() -> Self {
        Self {
            kind: ActorKind::Runtime,
            agent_id: None,
            session_id: None,
        }
    }

    pub fn is_user(&self) -> bool {
        self.kind == ActorKind::User
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AgentIdentity {
    pub agent_id: AgentId,
    pub name: String,
    pub declared_at: OffsetDateTime,
}

/// Runtime-created authority for tool execution. Model args cannot establish this.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SessionContext {
    pub session_id: SessionId,
    pub agent_id: AgentId,
    pub ticket_id: TicketId,
    pub authz_epoch: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TicketBinding {
    pub ticket_id: TicketId,
    pub agent_id: AgentId,
    pub session_id: SessionId,
    pub authz_epoch: u64,
    pub bound_at: OffsetDateTime,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TicketStatus {
    InProgress,
    Blocked,
    Resolved,
    Withdrawn,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum BlockedReason {
    HumanReview,
    AwaitingUser,
    Other(String),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ReviewGate {
    Open,
    Closed,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ProblemRevision {
    pub revision: u64,
    pub review_epoch: u64,
    pub text: String,
    pub author: ActorKind,
    pub created_at: OffsetDateTime,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RefinedLocationRevision {
    pub revision: u64,
    pub review_epoch: u64,
    pub refined_description: String,
    pub created_at: OffsetDateTime,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AcceptanceCriterion {
    pub index: usize,
    pub text: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CriteriaRevision {
    pub revision: u64,
    pub review_epoch: u64,
    pub criteria: Vec<AcceptanceCriterion>,
    pub created_at: OffsetDateTime,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PlanStep {
    pub id: String,
    pub title: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PlanRevision {
    pub revision: u64,
    pub review_epoch: u64,
    pub steps: Vec<PlanStep>,
    pub created_at: OffsetDateTime,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PhaseStatus {
    Started,
    Completed,
    Blocked,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct StageProgress {
    pub phase_id: String,
    pub status: PhaseStatus,
    pub message: Option<String>,
    pub created_at: OffsetDateTime,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ProgressNote {
    pub text: String,
    pub author: ActorKind,
    pub created_at: OffsetDateTime,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AcceptanceResult {
    Passed,
    Failed,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AcceptanceVerificationRow {
    pub criterion: String,
    pub result: AcceptanceResult,
    pub evidence: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AcceptanceVerificationRecord {
    pub review_epoch: u64,
    pub rows: Vec<AcceptanceVerificationRow>,
    pub valid: bool,
    pub created_at: OffsetDateTime,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum QuestionStatus {
    AwaitingUser,
    Answered,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct UserQuestion {
    pub question_id: QuestionId,
    pub question: String,
    pub answer: Option<String>,
    pub status: QuestionStatus,
    pub asked_at: OffsetDateTime,
    pub answered_at: Option<OffsetDateTime>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ToolAuditPhase {
    Intent,
    Authorized,
    Executing,
    Result,
}

/// Call-level state types for unknown-effect tracking (workspace freeze lands later).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ToolCallState {
    PendingIntent,
    Executing,
    Completed,
    Denied,
    CancelledKnownClean,
    UnknownFrozen,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ToolAuditEvent {
    pub call_id: CallId,
    pub phase: ToolAuditPhase,
    pub tool_name: String,
    pub args_digest: Option<String>,
    pub call_state: Option<ToolCallState>,
    pub detail: Option<String>,
    pub created_at: OffsetDateTime,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ExecutionContext {
    pub binding: TicketBinding,
    pub authz_epoch: u64,
    pub review_epoch: u64,
    pub review_gate: ReviewGate,
    pub status: TicketStatus,
    pub blocked_reason: Option<BlockedReason>,
    pub workspace_hint: Option<String>,
}

/// Durable ticket-scoped apply lease. Held from Intent commit through Result audit.
///
/// Conflicting Ticketing mutations (rebind, post-blocker, gate/epoch/workspace
/// changes) are rejected while a lease row exists. Epochs are snapshotted at
/// acquire and re-checked at the effect boundary.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ExecutionLease {
    pub ticket_id: TicketId,
    pub call_id: CallId,
    pub session_id: SessionId,
    pub agent_id: AgentId,
    pub authz_epoch: u64,
    pub review_epoch: u64,
    pub workspace_hint: String,
    pub acquired_at: OffsetDateTime,
}

/// Compact ticket listing for MCP bind UX (no revisions / audits).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TicketSummary {
    pub ticket_id: TicketId,
    pub title: String,
    pub status: TicketStatus,
    pub review_gate: ReviewGate,
    pub active_session_id: Option<SessionId>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TicketView {
    pub ticket_id: TicketId,
    pub title: String,
    pub status: TicketStatus,
    pub blocked_reason: Option<BlockedReason>,
    pub review_epoch: u64,
    pub review_gate: ReviewGate,
    pub created_at: OffsetDateTime,
    pub resolved_at: Option<OffsetDateTime>,
    pub withdrawn_at: Option<OffsetDateTime>,
    pub problem_revisions: Vec<ProblemRevision>,
    pub location_revisions: Vec<RefinedLocationRevision>,
    pub criteria_revisions: Vec<CriteriaRevision>,
    pub plan_revisions: Vec<PlanRevision>,
    pub stage_progress: Vec<StageProgress>,
    pub progress_notes: Vec<ProgressNote>,
    pub acceptance_records: Vec<AcceptanceVerificationRecord>,
    pub questions: Vec<UserQuestion>,
    pub tool_audits: Vec<ToolAuditEvent>,
    pub active_binding: Option<TicketBinding>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub(crate) enum TicketEventPayload {
    Created {
        title: String,
        description: String,
    },
    LocationUpdated {
        refined_description: String,
        review_epoch: u64,
    },
    CriteriaUpdated {
        criteria: Vec<String>,
        review_epoch: u64,
    },
    PlanUpdated {
        steps: Vec<PlanStep>,
        review_epoch: u64,
    },
    PhaseAdvanced {
        phase_id: String,
        status: PhaseStatus,
        message: Option<String>,
    },
    ProgressAppended {
        text: String,
        author: ActorKind,
    },
    AcceptanceSet {
        rows: Vec<AcceptanceVerificationRow>,
        review_epoch: u64,
    },
    AcceptanceInvalidated {
        reason: String,
        review_epoch: u64,
    },
    HumanReviewRequested,
    QuestionAsked {
        question_id: QuestionId,
        question: String,
    },
    QuestionAnswered {
        question_id: QuestionId,
        answer: String,
    },
    Resolved,
    SoftWithdrawn,
    PostBlockerProblem {
        problem_text: String,
        review_epoch: u64,
    },
    Bound {
        agent_id: AgentId,
        session_id: SessionId,
        authz_epoch: u64,
    },
    ToolAudit(ToolAuditEvent),
}
