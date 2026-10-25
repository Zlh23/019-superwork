use codex_harness_runtime::*;
use tempfile::tempdir;
use time::OffsetDateTime;

fn open_service() -> (tempfile::TempDir, TicketService) {
    let dir = tempdir().expect("tempdir");
    let svc = TicketService::open(dir.path()).expect("open");
    (dir, svc)
}

fn ready(svc: &TicketService) -> (AgentIdentity, TicketBinding, String) {
    let agent = svc.declare_agent("agent-x").unwrap();
    let ticket = svc.create_ticket("t", "problem").unwrap();
    let binding = svc
        .bind_ticket(&ticket.ticket_id, &agent.agent_id, Some("s1"))
        .unwrap();
    let actor = ActorContext::agent(&agent.agent_id, &binding.session_id);
    svc.update_refined_location(&actor, &ticket.ticket_id, "loc")
        .unwrap();
    svc.update_acceptance_criteria(&actor, &ticket.ticket_id, &["c1".into()])
        .unwrap();
    svc.update_plan(
        &actor,
        &ticket.ticket_id,
        &[PlanStep {
            id: "p1".into(),
            title: "step".into(),
        }],
    )
    .unwrap();
    (agent, binding, ticket.ticket_id)
}

#[test]
fn agent_cannot_resolve_or_soft_withdraw_or_answer() {
    let (_dir, svc) = open_service();
    let (agent, binding, ticket_id) = ready(&svc);
    let agent_actor = ActorContext::agent(&agent.agent_id, &binding.session_id);
    assert!(matches!(
        svc.resolve_ticket(&agent_actor, &ticket_id),
        Err(TicketingError::UserOnly)
    ));
    assert!(matches!(
        svc.soft_withdraw(&agent_actor, &ticket_id),
        Err(TicketingError::UserOnly)
    ));
    let q = svc
        .ask_user_question(&agent_actor, &ticket_id, "need clarification?")
        .unwrap();
    assert!(matches!(
        svc.answer_user_question(&agent_actor, &ticket_id, &q.question_id, "no"),
        Err(TicketingError::UserOnly)
    ));
    let answered = svc
        .answer_user_question(&ActorContext::user(), &ticket_id, &q.question_id, "yes")
        .unwrap();
    assert_eq!(answered.status, QuestionStatus::Answered);
}

#[test]
fn spoofed_identity_rejected() {
    let (_dir, svc) = open_service();
    let (agent, binding, ticket_id) = ready(&svc);
    let session = SessionContext {
        session_id: binding.session_id.clone(),
        agent_id: agent.agent_id.clone(),
        ticket_id: ticket_id.clone(),
        authz_epoch: binding.authz_epoch,
    };
    assert!(matches!(
        svc.get_execution_context(&session, Some("forged-ticket"), None),
        Err(TicketingError::ContextSpoofDenied)
    ));
    assert!(matches!(
        svc.get_execution_context(&session, None, Some("forged-agent")),
        Err(TicketingError::ContextSpoofDenied)
    ));
    let mut forged = session.clone();
    forged.ticket_id = "forged".into();
    assert!(matches!(
        svc.get_execution_context(&forged, None, None),
        Err(TicketingError::ContextSpoofDenied)
    ));
}

#[test]
fn post_blocker_closes_gate_and_requires_rewrite() {
    let (_dir, svc) = open_service();
    let (agent, binding, ticket_id) = ready(&svc);
    let actor = ActorContext::agent(&agent.agent_id, &binding.session_id);
    svc.advance_phase(&actor, &ticket_id, "p1", PhaseStatus::Completed, None)
        .unwrap();
    svc.set_acceptance_verification(
        &actor,
        &ticket_id,
        &[AcceptanceVerificationRow {
            criterion: "c1".into(),
            result: AcceptanceResult::Passed,
            evidence: "ok".into(),
        }],
    )
    .unwrap();

    let before = svc.get_ticket_view(&ticket_id).unwrap();
    assert_eq!(before.review_gate, ReviewGate::Open);
    assert_eq!(
        before.acceptance_records.iter().filter(|r| r.valid).count(),
        1
    );

    let after = svc
        .append_post_blocker_problem(&actor, &ticket_id, "new blocker found")
        .unwrap();
    assert_eq!(after.review_epoch, before.review_epoch + 1);
    assert_eq!(after.review_gate, ReviewGate::Closed);
    assert_eq!(after.problem_revisions.len(), 2);
    assert!(after.acceptance_records.iter().all(|r| !r.valid));
    // Prior revisions retained.
    assert!(!after.location_revisions.is_empty());
    assert!(!after.criteria_revisions.is_empty());
    assert!(!after.plan_revisions.is_empty());

    let session = SessionContext {
        session_id: binding.session_id.clone(),
        agent_id: agent.agent_id.clone(),
        ticket_id: ticket_id.clone(),
        authz_epoch: binding.authz_epoch,
    };
    assert!(matches!(
        svc.get_execution_context(&session, None, None),
        Err(TicketingError::ReviewGateClosed)
    ));

    // Only clearing verification is insufficient: missing new plan still closed.
    svc.update_refined_location(&actor, &ticket_id, "new loc")
        .unwrap();
    assert!(matches!(
        svc.update_plan(
            &actor,
            &ticket_id,
            &[PlanStep {
                id: "p1".into(),
                title: "again".into(),
            }]
        ),
        Err(TicketingError::PrerequisiteMissing(_))
    ));
    svc.update_acceptance_criteria(&actor, &ticket_id, &["c2".into()])
        .unwrap();
    let reopened = svc
        .update_plan(
            &actor,
            &ticket_id,
            &[PlanStep {
                id: "p1".into(),
                title: "again".into(),
            }],
        )
        .unwrap();
    assert_eq!(reopened.review_gate, ReviewGate::Open);
    assert!(svc.get_execution_context(&session, None, None).is_ok());
}

#[test]
fn acceptance_matrix_requires_exact_coverage_order_and_evidence() {
    let (_dir, svc) = open_service();
    let (agent, binding, ticket_id) = ready(&svc);
    let actor = ActorContext::agent(&agent.agent_id, &binding.session_id);
    // Expand criteria to two items.
    svc.update_refined_location(&actor, &ticket_id, "loc2")
        .unwrap();
    svc.update_acceptance_criteria(&actor, &ticket_id, &["a".into(), "b".into()])
        .unwrap();
    svc.update_plan(
        &actor,
        &ticket_id,
        &[PlanStep {
            id: "p1".into(),
            title: "s".into(),
        }],
    )
    .unwrap();

    assert!(matches!(
        svc.set_acceptance_verification(
            &actor,
            &ticket_id,
            &[AcceptanceVerificationRow {
                criterion: "a".into(),
                result: AcceptanceResult::Passed,
                evidence: "only one".into(),
            }]
        ),
        Err(TicketingError::VerificationInvalid(_))
    ));
    assert!(matches!(
        svc.set_acceptance_verification(
            &actor,
            &ticket_id,
            &[
                AcceptanceVerificationRow {
                    criterion: "b".into(),
                    result: AcceptanceResult::Passed,
                    evidence: "wrong order".into(),
                },
                AcceptanceVerificationRow {
                    criterion: "a".into(),
                    result: AcceptanceResult::Passed,
                    evidence: "wrong order".into(),
                },
            ]
        ),
        Err(TicketingError::VerificationInvalid(_))
    ));
    assert!(matches!(
        svc.set_acceptance_verification(
            &actor,
            &ticket_id,
            &[
                AcceptanceVerificationRow {
                    criterion: "a".into(),
                    result: AcceptanceResult::Passed,
                    evidence: " ".into(),
                },
                AcceptanceVerificationRow {
                    criterion: "b".into(),
                    result: AcceptanceResult::Passed,
                    evidence: "ok".into(),
                },
            ]
        ),
        Err(TicketingError::VerificationInvalid(_))
    ));
}

#[test]
fn soft_withdraw_keeps_history_and_unbinds() {
    let (_dir, svc) = open_service();
    let (agent, binding, ticket_id) = ready(&svc);
    let events_before = svc.event_count(&ticket_id).unwrap();
    let withdrawn = svc
        .soft_withdraw(&ActorContext::user(), &ticket_id)
        .unwrap();
    assert_eq!(withdrawn.status, TicketStatus::Withdrawn);
    assert!(withdrawn.active_binding.is_none());
    assert!(svc.event_count(&ticket_id).unwrap() > events_before);
    assert!(!withdrawn.problem_revisions.is_empty());

    let session = SessionContext {
        session_id: binding.session_id,
        agent_id: agent.agent_id,
        ticket_id,
        authz_epoch: binding.authz_epoch,
    };
    assert!(matches!(
        svc.get_execution_context(&session, None, None),
        Err(TicketingError::NotBound)
    ));
}

#[test]
fn human_review_requires_complete_plan_and_passing_matrix() {
    let (_dir, svc) = open_service();
    let (agent, binding, ticket_id) = ready(&svc);
    let actor = ActorContext::agent(&agent.agent_id, &binding.session_id);
    assert!(matches!(
        svc.request_human_review(&actor, &ticket_id),
        Err(TicketingError::IllegalTransition(_))
    ));
    svc.advance_phase(&actor, &ticket_id, "p1", PhaseStatus::Completed, None)
        .unwrap();
    assert!(matches!(
        svc.request_human_review(&actor, &ticket_id),
        Err(TicketingError::IllegalTransition(_))
    ));
    svc.set_acceptance_verification(
        &actor,
        &ticket_id,
        &[AcceptanceVerificationRow {
            criterion: "c1".into(),
            result: AcceptanceResult::Failed,
            evidence: "nope".into(),
        }],
    )
    .unwrap();
    assert!(matches!(
        svc.request_human_review(&actor, &ticket_id),
        Err(TicketingError::IllegalTransition(_))
    ));
}

#[test]
fn transaction_failure_does_not_partially_commit_post_blocker() {
    let (_dir, svc) = open_service();
    let (_agent, _binding, ticket_id) = ready(&svc);
    let before = svc.get_ticket_view(&ticket_id).unwrap();
    let err = svc
        .append_post_blocker_problem(&ActorContext::user(), &ticket_id, "   ")
        .unwrap_err();
    assert!(matches!(err, TicketingError::InvalidTicket(_)));
    let after = svc.get_ticket_view(&ticket_id).unwrap();
    assert_eq!(after.review_epoch, before.review_epoch);
    assert_eq!(after.review_gate, before.review_gate);
    assert_eq!(
        after.problem_revisions.len(),
        before.problem_revisions.len()
    );
}

#[test]
fn audit_persist_failure_is_observable() {
    let (_dir, svc) = open_service();
    let event = ToolAuditEvent {
        call_id: "c".into(),
        phase: ToolAuditPhase::Intent,
        tool_name: "shell".into(),
        args_digest: None,
        call_state: Some(ToolCallState::PendingIntent),
        detail: None,
        created_at: OffsetDateTime::now_utc(),
    };
    let err = svc.record_tool_audit("missing-ticket", event).unwrap_err();
    assert!(matches!(err, TicketingError::AuditPersistFailed(_)));
}

#[test]
fn phase_order_enforced() {
    let (_dir, svc) = open_service();
    let (agent, binding, ticket_id) = ready(&svc);
    let actor = ActorContext::agent(&agent.agent_id, &binding.session_id);
    // Add second step then try to complete it first.
    svc.update_refined_location(&actor, &ticket_id, "loc")
        .unwrap();
    svc.update_acceptance_criteria(&actor, &ticket_id, &["c1".into()])
        .unwrap();
    svc.update_plan(
        &actor,
        &ticket_id,
        &[
            PlanStep {
                id: "p1".into(),
                title: "one".into(),
            },
            PlanStep {
                id: "p2".into(),
                title: "two".into(),
            },
        ],
    )
    .unwrap();
    assert!(matches!(
        svc.advance_phase(&actor, &ticket_id, "p2", PhaseStatus::Started, None),
        Err(TicketingError::PhaseOrderViolation(_))
    ));
}

#[test]
fn unauthorized_agent_writes_make_zero_state_or_event_changes() {
    let (_dir, svc) = open_service();
    let agent = svc.declare_agent("agent-authz").unwrap();
    let ticket = svc.create_ticket("authz", "problem").unwrap();
    let ticket_id = ticket.ticket_id.clone();

    // Missing binding: Agent must not write.
    let unbound = ActorContext::agent(&agent.agent_id, "session_missing");
    let events_before = svc.event_count(&ticket_id).unwrap();
    let view_before = svc.get_ticket_view(&ticket_id).unwrap();
    assert!(matches!(
        svc.update_refined_location(&unbound, &ticket_id, "should-not-land"),
        Err(TicketingError::NotBound)
    ));
    assert!(matches!(
        svc.append_progress(&unbound, &ticket_id, "nope"),
        Err(TicketingError::NotBound)
    ));
    assert_eq!(svc.event_count(&ticket_id).unwrap(), events_before);
    let after_unbound = svc.get_ticket_view(&ticket_id).unwrap();
    assert_eq!(
        after_unbound.location_revisions.len(),
        view_before.location_revisions.len()
    );
    assert_eq!(
        after_unbound.progress_notes.len(),
        view_before.progress_notes.len()
    );

    let binding = svc
        .bind_ticket(&ticket_id, &agent.agent_id, Some("sess-live"))
        .unwrap();
    let events_bound = svc.event_count(&ticket_id).unwrap();

    // Forged agent id against a live session.
    let forged_agent = ActorContext::agent("agent_forged", &binding.session_id);
    assert!(matches!(
        svc.update_refined_location(&forged_agent, &ticket_id, "forged"),
        Err(TicketingError::ContextSpoofDenied)
    ));

    // Stale/wrong session id while another binding is active.
    let stale_session = ActorContext::agent(&agent.agent_id, "sess-stale");
    assert!(matches!(
        svc.update_acceptance_criteria(&stale_session, &ticket_id, &["c".into()]),
        Err(TicketingError::NotBound)
    ));

    // Cross-ticket: live binding for ticket A must not mutate ticket B.
    let other = svc.create_ticket("other", "other problem").unwrap();
    let other_agent = svc.declare_agent("agent-other").unwrap();
    let other_binding = svc
        .bind_ticket(&other.ticket_id, &other_agent.agent_id, Some("sess-other"))
        .unwrap();
    let cross = ActorContext::agent(&other_agent.agent_id, &other_binding.session_id);
    let other_events_before = svc.event_count(&ticket_id).unwrap();
    assert!(matches!(
        svc.update_refined_location(&cross, &ticket_id, "cross-ticket"),
        Err(TicketingError::NotBound)
    ));
    assert_eq!(svc.event_count(&ticket_id).unwrap(), other_events_before);

    // Rebind bumps authz epoch and revokes the prior live session.
    let rebound = svc
        .bind_ticket(&ticket_id, &agent.agent_id, Some("sess-rebound"))
        .unwrap();
    assert!(rebound.authz_epoch > binding.authz_epoch);
    let revoked = ActorContext::agent(&agent.agent_id, &binding.session_id);
    let events_after_rebind = svc.event_count(&ticket_id).unwrap();
    let locs_before = svc
        .get_ticket_view(&ticket_id)
        .unwrap()
        .location_revisions
        .len();
    assert!(matches!(
        svc.update_refined_location(&revoked, &ticket_id, "revoked-session"),
        Err(TicketingError::NotBound)
    ));
    assert_eq!(svc.event_count(&ticket_id).unwrap(), events_after_rebind);
    assert_eq!(
        svc.get_ticket_view(&ticket_id)
            .unwrap()
            .location_revisions
            .len(),
        locs_before
    );

    // Incomplete Agent actor context (missing session) makes no writes.
    let incomplete = ActorContext {
        kind: ActorKind::Agent,
        agent_id: Some(agent.agent_id.clone()),
        session_id: None,
    };
    assert!(matches!(
        svc.append_progress(&incomplete, &ticket_id, "incomplete"),
        Err(TicketingError::NotBound)
    ));
    assert_eq!(svc.event_count(&ticket_id).unwrap(), events_after_rebind);
    // Binding event from first bind is retained; unauthorized attempts added nothing.
    assert!(events_bound > events_before);
}

#[test]
fn authorized_bound_agent_mutations_still_work() {
    let (_dir, svc) = open_service();
    let agent = svc.declare_agent("agent-ok").unwrap();
    let ticket = svc.create_ticket("ok", "problem").unwrap();
    let binding = svc
        .bind_ticket(&ticket.ticket_id, &agent.agent_id, Some("sess-ok"))
        .unwrap();
    let actor = ActorContext::agent(&agent.agent_id, &binding.session_id);
    let events_before = svc.event_count(&ticket.ticket_id).unwrap();

    let located = svc
        .update_refined_location(&actor, &ticket.ticket_id, "authorized-loc")
        .unwrap();
    assert_eq!(located.location_revisions.len(), 1);
    assert!(svc.event_count(&ticket.ticket_id).unwrap() > events_before);

    svc.update_acceptance_criteria(&actor, &ticket.ticket_id, &["c1".into()])
        .unwrap();
    let planned = svc
        .update_plan(
            &actor,
            &ticket.ticket_id,
            &[PlanStep {
                id: "p1".into(),
                title: "step".into(),
            }],
        )
        .unwrap();
    assert_eq!(planned.review_gate, ReviewGate::Open);

    let progressed = svc
        .append_progress(&actor, &ticket.ticket_id, "bound progress")
        .unwrap();
    assert_eq!(progressed.progress_notes.len(), 1);
}
