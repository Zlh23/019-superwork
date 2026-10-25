use codex_harness_runtime::*;
use tempfile::tempdir;
use time::OffsetDateTime;

fn open_service() -> (tempfile::TempDir, TicketService) {
    let dir = tempdir().expect("tempdir");
    let svc = TicketService::open(dir.path()).expect("open");
    (dir, svc)
}

fn seed_ready_ticket(svc: &TicketService) -> (AgentIdentity, TicketBinding, TicketView) {
    let agent = svc.declare_agent("harness-agent").unwrap();
    let ticket = svc
        .create_ticket("lifecycle", "original problem statement")
        .unwrap();
    let binding = svc
        .bind_ticket(&ticket.ticket_id, &agent.agent_id, Some("sess-1"))
        .unwrap();
    let actor = ActorContext::agent(&agent.agent_id, &binding.session_id);
    svc.update_refined_location(&actor, &ticket.ticket_id, "src/Ticketing/service.rs")
        .unwrap();
    svc.update_acceptance_criteria(
        &actor,
        &ticket.ticket_id,
        &["criteria A".into(), "criteria B".into()],
    )
    .unwrap();
    svc.update_plan(
        &actor,
        &ticket.ticket_id,
        &[
            PlanStep {
                id: "p1".into(),
                title: "implement".into(),
            },
            PlanStep {
                id: "p2".into(),
                title: "verify".into(),
            },
        ],
    )
    .unwrap();
    let view = svc.get_ticket_view(&ticket.ticket_id).unwrap();
    (agent, binding, view)
}

#[test]
fn list_tickets_returns_summaries_for_all_created_tickets() {
    let (_dir, svc) = open_service();
    let first = svc
        .create_ticket("第一个工单", "列表应包含已创建工单")
        .unwrap();
    let second = svc
        .create_ticket("第二个工单", "列表应按创建时间倒序")
        .unwrap();

    let tickets = svc.list_tickets().unwrap();

    assert_eq!(tickets.len(), 2);
    assert_eq!(tickets[0].ticket_id, second.ticket_id);
    assert_eq!(tickets[0].title, "第二个工单");
    assert_eq!(tickets[1].ticket_id, first.ticket_id);
    assert_eq!(tickets[1].title, "第一个工单");
}

#[test]
fn full_lifecycle_user_resolve() {
    let (_dir, svc) = open_service();
    let (agent, binding, ticket) = seed_ready_ticket(&svc);
    assert_eq!(ticket.review_gate, ReviewGate::Open);
    assert_eq!(ticket.review_epoch, 1);

    let session = SessionContext {
        session_id: binding.session_id.clone(),
        agent_id: agent.agent_id.clone(),
        ticket_id: ticket.ticket_id.clone(),
        authz_epoch: binding.authz_epoch,
    };
    let ctx = svc.get_execution_context(&session, None, None).unwrap();
    assert_eq!(ctx.review_gate, ReviewGate::Open);

    let actor = ActorContext::agent(&agent.agent_id, &binding.session_id);
    svc.advance_phase(&actor, &ticket.ticket_id, "p1", PhaseStatus::Started, None)
        .unwrap();
    svc.advance_phase(
        &actor,
        &ticket.ticket_id,
        "p1",
        PhaseStatus::Completed,
        None,
    )
    .unwrap();
    svc.advance_phase(
        &actor,
        &ticket.ticket_id,
        "p2",
        PhaseStatus::Completed,
        None,
    )
    .unwrap();
    svc.set_acceptance_verification(
        &actor,
        &ticket.ticket_id,
        &[
            AcceptanceVerificationRow {
                criterion: "criteria A".into(),
                result: AcceptanceResult::Passed,
                evidence: "test A".into(),
            },
            AcceptanceVerificationRow {
                criterion: "criteria B".into(),
                result: AcceptanceResult::Passed,
                evidence: "test B".into(),
            },
        ],
    )
    .unwrap();
    let blocked = svc.request_human_review(&actor, &ticket.ticket_id).unwrap();
    assert_eq!(blocked.status, TicketStatus::Blocked);
    assert_eq!(blocked.blocked_reason, Some(BlockedReason::HumanReview));

    let resolved = svc
        .resolve_ticket(&ActorContext::user(), &ticket.ticket_id)
        .unwrap();
    assert_eq!(resolved.status, TicketStatus::Resolved);
    assert!(resolved.resolved_at.is_some());
}

#[test]
fn event_durability_across_reopen() {
    let dir = tempdir().unwrap();
    let ticket_id;
    let events_before;
    {
        let svc = TicketService::open(dir.path()).unwrap();
        let (_agent, _binding, ticket) = seed_ready_ticket(&svc);
        ticket_id = ticket.ticket_id.clone();
        events_before = svc.event_count(&ticket_id).unwrap();
        assert!(events_before >= 5);
        assert!(svc.db_path().exists());
    }
    let svc = TicketService::open(dir.path()).unwrap();
    let view = svc.get_ticket_view(&ticket_id).unwrap();
    assert_eq!(view.ticket_id, ticket_id);
    assert_eq!(view.review_gate, ReviewGate::Open);
    assert_eq!(svc.event_count(&ticket_id).unwrap(), events_before);
    assert_eq!(view.problem_revisions.len(), 1);
    assert_eq!(view.location_revisions.len(), 1);
    assert_eq!(view.criteria_revisions.len(), 1);
    assert_eq!(view.plan_revisions.len(), 1);
}

#[test]
fn record_tool_audit_intent_before_effect() {
    let (_dir, svc) = open_service();
    let (_agent, _binding, ticket) = seed_ready_ticket(&svc);
    let event = ToolAuditEvent {
        call_id: "call-1".into(),
        phase: ToolAuditPhase::Intent,
        tool_name: "apply_patches".into(),
        args_digest: Some("abc".into()),
        call_state: Some(ToolCallState::PendingIntent),
        detail: None,
        created_at: OffsetDateTime::now_utc(),
    };
    svc.record_tool_audit(&ticket.ticket_id, event).unwrap();
    let view = svc.get_ticket_view(&ticket.ticket_id).unwrap();
    assert_eq!(view.tool_audits.len(), 1);
    assert_eq!(view.tool_audits[0].phase, ToolAuditPhase::Intent);
}
