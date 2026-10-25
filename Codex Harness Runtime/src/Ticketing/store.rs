use std::path::{Path, PathBuf};

use rusqlite::{params, Connection, OptionalExtension, Transaction, TransactionBehavior};
use serde_json::Value;
use time::OffsetDateTime;

use super::error::{TicketingError, TicketingResult};
use super::types::*;

const SCHEMA: &str = r#"
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS agents (
    agent_id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    declared_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tickets (
    ticket_id TEXT PRIMARY KEY NOT NULL,
    title TEXT NOT NULL,
    status TEXT NOT NULL,
    blocked_reason TEXT,
    review_epoch INTEGER NOT NULL,
    review_gate TEXT NOT NULL,
    location_epoch INTEGER,
    criteria_epoch INTEGER,
    plan_epoch INTEGER,
    created_at TEXT NOT NULL,
    resolved_at TEXT,
    withdrawn_at TEXT,
    active_session_id TEXT,
    workspace_hint TEXT
);

CREATE TABLE IF NOT EXISTS sessions (
    session_id TEXT PRIMARY KEY NOT NULL,
    agent_id TEXT NOT NULL,
    ticket_id TEXT NOT NULL,
    authz_epoch INTEGER NOT NULL,
    bound_at TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1,
    FOREIGN KEY(agent_id) REFERENCES agents(agent_id),
    FOREIGN KEY(ticket_id) REFERENCES tickets(ticket_id)
);

CREATE TABLE IF NOT EXISTS ticket_events (
    event_id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticket_id TEXT NOT NULL,
    seq INTEGER NOT NULL,
    event_type TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE(ticket_id, seq),
    FOREIGN KEY(ticket_id) REFERENCES tickets(ticket_id)
);

CREATE TABLE IF NOT EXISTS problem_revisions (
    ticket_id TEXT NOT NULL,
    revision INTEGER NOT NULL,
    review_epoch INTEGER NOT NULL,
    text TEXT NOT NULL,
    author TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY(ticket_id, revision),
    FOREIGN KEY(ticket_id) REFERENCES tickets(ticket_id)
);

CREATE TABLE IF NOT EXISTS location_revisions (
    ticket_id TEXT NOT NULL,
    revision INTEGER NOT NULL,
    review_epoch INTEGER NOT NULL,
    refined_description TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY(ticket_id, revision),
    FOREIGN KEY(ticket_id) REFERENCES tickets(ticket_id)
);

CREATE TABLE IF NOT EXISTS criteria_revisions (
    ticket_id TEXT NOT NULL,
    revision INTEGER NOT NULL,
    review_epoch INTEGER NOT NULL,
    criteria_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY(ticket_id, revision),
    FOREIGN KEY(ticket_id) REFERENCES tickets(ticket_id)
);

CREATE TABLE IF NOT EXISTS plan_revisions (
    ticket_id TEXT NOT NULL,
    revision INTEGER NOT NULL,
    review_epoch INTEGER NOT NULL,
    steps_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY(ticket_id, revision),
    FOREIGN KEY(ticket_id) REFERENCES tickets(ticket_id)
);

CREATE TABLE IF NOT EXISTS stage_progress (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticket_id TEXT NOT NULL,
    phase_id TEXT NOT NULL,
    status TEXT NOT NULL,
    message TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY(ticket_id) REFERENCES tickets(ticket_id)
);

CREATE TABLE IF NOT EXISTS progress_notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticket_id TEXT NOT NULL,
    text TEXT NOT NULL,
    author TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY(ticket_id) REFERENCES tickets(ticket_id)
);

CREATE TABLE IF NOT EXISTS acceptance_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticket_id TEXT NOT NULL,
    review_epoch INTEGER NOT NULL,
    rows_json TEXT NOT NULL,
    valid INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY(ticket_id) REFERENCES tickets(ticket_id)
);

CREATE TABLE IF NOT EXISTS user_questions (
    question_id TEXT PRIMARY KEY NOT NULL,
    ticket_id TEXT NOT NULL,
    question TEXT NOT NULL,
    answer TEXT,
    status TEXT NOT NULL,
    asked_at TEXT NOT NULL,
    answered_at TEXT,
    FOREIGN KEY(ticket_id) REFERENCES tickets(ticket_id)
);

CREATE TABLE IF NOT EXISTS tool_audits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticket_id TEXT NOT NULL,
    call_id TEXT NOT NULL,
    phase TEXT NOT NULL,
    tool_name TEXT NOT NULL,
    args_digest TEXT,
    call_state TEXT,
    detail TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY(ticket_id) REFERENCES tickets(ticket_id)
);

CREATE TABLE IF NOT EXISTS execution_leases (
    ticket_id TEXT PRIMARY KEY NOT NULL,
    call_id TEXT NOT NULL,
    session_id TEXT NOT NULL,
    agent_id TEXT NOT NULL,
    authz_epoch INTEGER NOT NULL,
    review_epoch INTEGER NOT NULL,
    workspace_hint TEXT NOT NULL,
    acquired_at TEXT NOT NULL,
    FOREIGN KEY(ticket_id) REFERENCES tickets(ticket_id)
);
"#;

#[derive(Debug)]
pub(crate) struct TicketStore {
    path: PathBuf,
}

#[derive(Debug, Clone)]
pub(crate) struct TicketRow {
    pub ticket_id: TicketId,
    pub title: String,
    pub status: TicketStatus,
    pub blocked_reason: Option<BlockedReason>,
    pub review_epoch: u64,
    pub review_gate: ReviewGate,
    pub location_epoch: Option<u64>,
    pub criteria_epoch: Option<u64>,
    pub plan_epoch: Option<u64>,
    pub created_at: OffsetDateTime,
    pub resolved_at: Option<OffsetDateTime>,
    pub withdrawn_at: Option<OffsetDateTime>,
    pub active_session_id: Option<SessionId>,
    pub workspace_hint: Option<String>,
}

impl TicketStore {
    pub fn open(data_dir: impl AsRef<Path>) -> TicketingResult<Self> {
        let data_dir = data_dir.as_ref();
        std::fs::create_dir_all(data_dir)
            .map_err(|e| TicketingError::Storage(format!("create data dir: {e}")))?;
        let path = data_dir.join("ticketing.sqlite3");
        let store = Self { path };
        {
            let conn = store.connect()?;
            conn.execute_batch(SCHEMA)?;
        }
        Ok(store)
    }

    pub fn db_path(&self) -> &Path {
        &self.path
    }

    pub fn connect(&self) -> TicketingResult<Connection> {
        let conn = Connection::open(&self.path)?;
        conn.execute_batch("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;")?;
        Ok(conn)
    }

    pub fn with_transaction<T, F>(&self, f: F) -> TicketingResult<T>
    where
        F: FnOnce(&Transaction<'_>) -> TicketingResult<T>,
    {
        self.with_transaction_behavior(TransactionBehavior::Deferred, f)
    }

    /// Exclusive writer transaction — used for lease acquire / effect-boundary checks.
    pub fn with_immediate_transaction<T, F>(&self, f: F) -> TicketingResult<T>
    where
        F: FnOnce(&Transaction<'_>) -> TicketingResult<T>,
    {
        self.with_transaction_behavior(TransactionBehavior::Immediate, f)
    }

    fn with_transaction_behavior<T, F>(
        &self,
        behavior: TransactionBehavior,
        f: F,
    ) -> TicketingResult<T>
    where
        F: FnOnce(&Transaction<'_>) -> TicketingResult<T>,
    {
        let mut conn = self.connect()?;
        let tx = conn.transaction_with_behavior(behavior)?;
        match f(&tx) {
            Ok(value) => {
                tx.commit()?;
                Ok(value)
            }
            Err(err) => {
                // Drop rolls back.
                Err(err)
            }
        }
    }

    pub fn insert_agent(tx: &Transaction<'_>, agent: &AgentIdentity) -> TicketingResult<()> {
        tx.execute(
            "INSERT INTO agents(agent_id, name, declared_at) VALUES (?1, ?2, ?3)",
            params![agent.agent_id, agent.name, format_time(agent.declared_at)?],
        )?;
        Ok(())
    }

    pub fn get_agent(
        tx: &Transaction<'_>,
        agent_id: &str,
    ) -> TicketingResult<Option<AgentIdentity>> {
        let result = tx.query_row(
            "SELECT agent_id, name, declared_at FROM agents WHERE agent_id = ?1",
            params![agent_id],
            |row| {
                let declared_at = parse_time(&row.get::<_, String>(2)?).map_err(|e| {
                    rusqlite::Error::ToSqlConversionFailure(Box::new(std::io::Error::other(
                        e.to_string(),
                    )))
                })?;
                Ok(AgentIdentity {
                    agent_id: row.get(0)?,
                    name: row.get(1)?,
                    declared_at,
                })
            },
        );
        match result {
            Ok(v) => Ok(Some(v)),
            Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
            Err(e) => Err(e.into()),
        }
    }

    pub fn insert_ticket(
        tx: &Transaction<'_>,
        row: &TicketRow,
        description: &str,
    ) -> TicketingResult<()> {
        tx.execute(
            "INSERT INTO tickets(
                ticket_id, title, status, blocked_reason, review_epoch, review_gate,
                location_epoch, criteria_epoch, plan_epoch, created_at, resolved_at,
                withdrawn_at, active_session_id, workspace_hint
            ) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14)",
            params![
                row.ticket_id,
                row.title,
                status_str(row.status),
                row.blocked_reason.as_ref().map(blocked_to_json),
                row.review_epoch as i64,
                gate_str(row.review_gate),
                row.location_epoch.map(|v| v as i64),
                row.criteria_epoch.map(|v| v as i64),
                row.plan_epoch.map(|v| v as i64),
                format_time(row.created_at)?,
                opt_time(row.resolved_at)?,
                opt_time(row.withdrawn_at)?,
                row.active_session_id,
                row.workspace_hint,
            ],
        )?;
        let now = row.created_at;
        Self::append_problem(
            tx,
            &row.ticket_id,
            1,
            row.review_epoch,
            description,
            ActorKind::User,
            now,
        )?;
        Self::append_event(
            tx,
            &row.ticket_id,
            "created",
            &TicketEventPayload::Created {
                title: row.title.clone(),
                description: description.to_string(),
            },
            now,
        )?;
        Ok(())
    }

    pub fn list_open_ticket_summaries(
        tx: &Transaction<'_>,
    ) -> TicketingResult<Vec<crate::TicketSummary>> {
        let mut stmt = tx.prepare(
            "SELECT ticket_id, title, status, review_gate, active_session_id
             FROM tickets
             WHERE status NOT IN ('resolved', 'withdrawn')
             ORDER BY created_at ASC",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, String>(3)?,
                row.get::<_, Option<String>>(4)?,
            ))
        })?;
        let mut out = Vec::new();
        for row in rows {
            let (ticket_id, title, status, gate, active_session_id) = row?;
            out.push(crate::TicketSummary {
                ticket_id,
                title,
                status: parse_status(&status)?,
                review_gate: parse_gate(&gate)?,
                active_session_id,
            });
        }
        Ok(out)
    }

    pub fn list_ticket_summaries(
        tx: &Transaction<'_>,
    ) -> TicketingResult<Vec<crate::TicketSummary>> {
        let mut stmt = tx.prepare(
            "SELECT ticket_id, title, status, review_gate, active_session_id
             FROM tickets
             ORDER BY created_at DESC",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, String>(3)?,
                row.get::<_, Option<String>>(4)?,
            ))
        })?;
        let mut out = Vec::new();
        for row in rows {
            let (ticket_id, title, status, gate, active_session_id) = row?;
            out.push(crate::TicketSummary {
                ticket_id,
                title,
                status: parse_status(&status)?,
                review_gate: parse_gate(&gate)?,
                active_session_id,
            });
        }
        Ok(out)
    }

    pub fn load_ticket(tx: &Transaction<'_>, ticket_id: &str) -> TicketingResult<TicketRow> {
        tx.query_row(
            "SELECT ticket_id, title, status, blocked_reason, review_epoch, review_gate,
                    location_epoch, criteria_epoch, plan_epoch, created_at, resolved_at,
                    withdrawn_at, active_session_id, workspace_hint
             FROM tickets WHERE ticket_id = ?1",
            params![ticket_id],
            |row| {
                Ok(TicketRow {
                    ticket_id: row.get(0)?,
                    title: row.get(1)?,
                    status: parse_status(&row.get::<_, String>(2)?).map_err(sqlite_err)?,
                    blocked_reason: parse_blocked(row.get::<_, Option<String>>(3)?)
                        .map_err(sqlite_err)?,
                    review_epoch: row.get::<_, i64>(4)? as u64,
                    review_gate: parse_gate(&row.get::<_, String>(5)?).map_err(sqlite_err)?,
                    location_epoch: row.get::<_, Option<i64>>(6)?.map(|v| v as u64),
                    criteria_epoch: row.get::<_, Option<i64>>(7)?.map(|v| v as u64),
                    plan_epoch: row.get::<_, Option<i64>>(8)?.map(|v| v as u64),
                    created_at: parse_time(&row.get::<_, String>(9)?).map_err(sqlite_err)?,
                    resolved_at: parse_opt_time(row.get(10)?).map_err(sqlite_err)?,
                    withdrawn_at: parse_opt_time(row.get(11)?).map_err(sqlite_err)?,
                    active_session_id: row.get(12)?,
                    workspace_hint: row.get(13)?,
                })
            },
        )
        .map_err(|e| match e {
            rusqlite::Error::QueryReturnedNoRows => {
                TicketingError::InvalidTicket(format!("unknown ticket {ticket_id}"))
            }
            other => other.into(),
        })
    }

    pub fn update_ticket_row(tx: &Transaction<'_>, row: &TicketRow) -> TicketingResult<()> {
        tx.execute(
            "UPDATE tickets SET
                title=?2, status=?3, blocked_reason=?4, review_epoch=?5, review_gate=?6,
                location_epoch=?7, criteria_epoch=?8, plan_epoch=?9, created_at=?10,
                resolved_at=?11, withdrawn_at=?12, active_session_id=?13, workspace_hint=?14
             WHERE ticket_id=?1",
            params![
                row.ticket_id,
                row.title,
                status_str(row.status),
                row.blocked_reason.as_ref().map(blocked_to_json),
                row.review_epoch as i64,
                gate_str(row.review_gate),
                row.location_epoch.map(|v| v as i64),
                row.criteria_epoch.map(|v| v as i64),
                row.plan_epoch.map(|v| v as i64),
                format_time(row.created_at)?,
                opt_time(row.resolved_at)?,
                opt_time(row.withdrawn_at)?,
                row.active_session_id,
                row.workspace_hint,
            ],
        )?;
        Ok(())
    }

    pub fn append_event(
        tx: &Transaction<'_>,
        ticket_id: &str,
        event_type: &str,
        payload: &TicketEventPayload,
        at: OffsetDateTime,
    ) -> TicketingResult<i64> {
        let next_seq: i64 = tx.query_row(
            "SELECT COALESCE(MAX(seq), 0) + 1 FROM ticket_events WHERE ticket_id = ?1",
            params![ticket_id],
            |row| row.get(0),
        )?;
        tx.execute(
            "INSERT INTO ticket_events(ticket_id, seq, event_type, payload_json, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5)",
            params![
                ticket_id,
                next_seq,
                event_type,
                serde_json::to_string(payload)?,
                format_time(at)?,
            ],
        )?;
        Ok(next_seq)
    }

    pub fn next_revision(
        tx: &Transaction<'_>,
        table: &str,
        ticket_id: &str,
    ) -> TicketingResult<u64> {
        let sql =
            format!("SELECT COALESCE(MAX(revision), 0) + 1 FROM {table} WHERE ticket_id = ?1");
        let rev: i64 = tx.query_row(&sql, params![ticket_id], |row| row.get(0))?;
        Ok(rev as u64)
    }

    pub fn append_problem(
        tx: &Transaction<'_>,
        ticket_id: &str,
        revision: u64,
        review_epoch: u64,
        text: &str,
        author: ActorKind,
        at: OffsetDateTime,
    ) -> TicketingResult<()> {
        tx.execute(
            "INSERT INTO problem_revisions(ticket_id, revision, review_epoch, text, author, created_at)
             VALUES (?1,?2,?3,?4,?5,?6)",
            params![
                ticket_id,
                revision as i64,
                review_epoch as i64,
                text,
                actor_str(author),
                format_time(at)?,
            ],
        )?;
        Ok(())
    }

    pub fn append_location(
        tx: &Transaction<'_>,
        ticket_id: &str,
        revision: u64,
        review_epoch: u64,
        text: &str,
        at: OffsetDateTime,
    ) -> TicketingResult<()> {
        tx.execute(
            "INSERT INTO location_revisions(ticket_id, revision, review_epoch, refined_description, created_at)
             VALUES (?1,?2,?3,?4,?5)",
            params![
                ticket_id,
                revision as i64,
                review_epoch as i64,
                text,
                format_time(at)?,
            ],
        )?;
        Ok(())
    }

    pub fn append_criteria(
        tx: &Transaction<'_>,
        ticket_id: &str,
        revision: u64,
        review_epoch: u64,
        criteria: &[AcceptanceCriterion],
        at: OffsetDateTime,
    ) -> TicketingResult<()> {
        tx.execute(
            "INSERT INTO criteria_revisions(ticket_id, revision, review_epoch, criteria_json, created_at)
             VALUES (?1,?2,?3,?4,?5)",
            params![
                ticket_id,
                revision as i64,
                review_epoch as i64,
                serde_json::to_string(criteria)?,
                format_time(at)?,
            ],
        )?;
        Ok(())
    }

    pub fn append_plan(
        tx: &Transaction<'_>,
        ticket_id: &str,
        revision: u64,
        review_epoch: u64,
        steps: &[PlanStep],
        at: OffsetDateTime,
    ) -> TicketingResult<()> {
        tx.execute(
            "INSERT INTO plan_revisions(ticket_id, revision, review_epoch, steps_json, created_at)
             VALUES (?1,?2,?3,?4,?5)",
            params![
                ticket_id,
                revision as i64,
                review_epoch as i64,
                serde_json::to_string(steps)?,
                format_time(at)?,
            ],
        )?;
        Ok(())
    }

    pub fn invalidate_acceptance(
        tx: &Transaction<'_>,
        ticket_id: &str,
        reason: &str,
        review_epoch: u64,
        at: OffsetDateTime,
    ) -> TicketingResult<()> {
        tx.execute(
            "UPDATE acceptance_records SET valid = 0 WHERE ticket_id = ?1 AND valid = 1",
            params![ticket_id],
        )?;
        Self::append_event(
            tx,
            ticket_id,
            "acceptance_invalidated",
            &TicketEventPayload::AcceptanceInvalidated {
                reason: reason.to_string(),
                review_epoch,
            },
            at,
        )?;
        Ok(())
    }

    pub fn insert_acceptance(
        tx: &Transaction<'_>,
        ticket_id: &str,
        record: &AcceptanceVerificationRecord,
    ) -> TicketingResult<()> {
        tx.execute(
            "INSERT INTO acceptance_records(ticket_id, review_epoch, rows_json, valid, created_at)
             VALUES (?1,?2,?3,?4,?5)",
            params![
                ticket_id,
                record.review_epoch as i64,
                serde_json::to_string(&record.rows)?,
                record.valid as i64,
                format_time(record.created_at)?,
            ],
        )?;
        Ok(())
    }

    pub fn current_criteria(
        tx: &Transaction<'_>,
        ticket_id: &str,
        review_epoch: u64,
    ) -> TicketingResult<Option<Vec<AcceptanceCriterion>>> {
        let json: Option<String> = tx
            .query_row(
                "SELECT criteria_json FROM criteria_revisions
             WHERE ticket_id = ?1 AND review_epoch = ?2
             ORDER BY revision DESC LIMIT 1",
                params![ticket_id, review_epoch as i64],
                |row| row.get(0),
            )
            .optional()?;
        json.map(|j| serde_json::from_str(&j).map_err(Into::into))
            .transpose()
    }

    pub fn current_plan(
        tx: &Transaction<'_>,
        ticket_id: &str,
        review_epoch: u64,
    ) -> TicketingResult<Option<Vec<PlanStep>>> {
        let json: Option<String> = tx
            .query_row(
                "SELECT steps_json FROM plan_revisions
             WHERE ticket_id = ?1 AND review_epoch = ?2
             ORDER BY revision DESC LIMIT 1",
                params![ticket_id, review_epoch as i64],
                |row| row.get(0),
            )
            .optional()?;
        json.map(|j| serde_json::from_str(&j).map_err(Into::into))
            .transpose()
    }

    pub fn phase_history(
        tx: &Transaction<'_>,
        ticket_id: &str,
    ) -> TicketingResult<Vec<StageProgress>> {
        let mut stmt = tx.prepare(
            "SELECT phase_id, status, message, created_at FROM stage_progress
             WHERE ticket_id = ?1 ORDER BY id ASC",
        )?;
        let rows = stmt.query_map(params![ticket_id], |row| {
            Ok(StageProgress {
                phase_id: row.get(0)?,
                status: parse_phase(&row.get::<_, String>(1)?).map_err(sqlite_err)?,
                message: row.get(2)?,
                created_at: parse_time(&row.get::<_, String>(3)?).map_err(sqlite_err)?,
            })
        })?;
        collect_mapped(rows)
    }

    pub fn insert_phase(
        tx: &Transaction<'_>,
        ticket_id: &str,
        phase: &StageProgress,
    ) -> TicketingResult<()> {
        tx.execute(
            "INSERT INTO stage_progress(ticket_id, phase_id, status, message, created_at)
             VALUES (?1,?2,?3,?4,?5)",
            params![
                ticket_id,
                phase.phase_id,
                phase_str(phase.status),
                phase.message,
                format_time(phase.created_at)?,
            ],
        )?;
        Ok(())
    }

    pub fn insert_progress(
        tx: &Transaction<'_>,
        ticket_id: &str,
        note: &ProgressNote,
    ) -> TicketingResult<()> {
        tx.execute(
            "INSERT INTO progress_notes(ticket_id, text, author, created_at) VALUES (?1,?2,?3,?4)",
            params![
                ticket_id,
                note.text,
                actor_str(note.author),
                format_time(note.created_at)?,
            ],
        )?;
        Ok(())
    }

    pub fn upsert_session(tx: &Transaction<'_>, binding: &TicketBinding) -> TicketingResult<()> {
        tx.execute(
            "UPDATE sessions SET active = 0 WHERE ticket_id = ?1 OR session_id = ?2",
            params![binding.ticket_id, binding.session_id],
        )?;
        tx.execute(
            "INSERT INTO sessions(session_id, agent_id, ticket_id, authz_epoch, bound_at, active)
             VALUES (?1,?2,?3,?4,?5,1)
             ON CONFLICT(session_id) DO UPDATE SET
                agent_id=excluded.agent_id,
                ticket_id=excluded.ticket_id,
                authz_epoch=excluded.authz_epoch,
                bound_at=excluded.bound_at,
                active=1",
            params![
                binding.session_id,
                binding.agent_id,
                binding.ticket_id,
                binding.authz_epoch as i64,
                format_time(binding.bound_at)?,
            ],
        )?;
        Ok(())
    }

    pub fn load_session(
        tx: &Transaction<'_>,
        session_id: &str,
    ) -> TicketingResult<Option<SessionContext>> {
        match tx.query_row(
            "SELECT session_id, agent_id, ticket_id, authz_epoch FROM sessions
             WHERE session_id = ?1 AND active = 1",
            params![session_id],
            |row| {
                Ok(SessionContext {
                    session_id: row.get(0)?,
                    agent_id: row.get(1)?,
                    ticket_id: row.get(2)?,
                    authz_epoch: row.get::<_, i64>(3)? as u64,
                })
            },
        ) {
            Ok(v) => Ok(Some(v)),
            Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
            Err(e) => Err(e.into()),
        }
    }

    pub fn deactivate_sessions_for_ticket(
        tx: &Transaction<'_>,
        ticket_id: &str,
    ) -> TicketingResult<()> {
        tx.execute(
            "UPDATE sessions SET active = 0 WHERE ticket_id = ?1",
            params![ticket_id],
        )?;
        Ok(())
    }

    pub fn insert_question(
        tx: &Transaction<'_>,
        ticket_id: &str,
        q: &UserQuestion,
    ) -> TicketingResult<()> {
        tx.execute(
            "INSERT INTO user_questions(question_id, ticket_id, question, answer, status, asked_at, answered_at)
             VALUES (?1,?2,?3,?4,?5,?6,?7)",
            params![
                q.question_id,
                ticket_id,
                q.question,
                q.answer,
                question_status_str(q.status),
                format_time(q.asked_at)?,
                opt_time(q.answered_at)?,
            ],
        )?;
        Ok(())
    }

    pub fn load_question(
        tx: &Transaction<'_>,
        ticket_id: &str,
        question_id: &str,
    ) -> TicketingResult<UserQuestion> {
        tx.query_row(
            "SELECT question_id, question, answer, status, asked_at, answered_at
             FROM user_questions WHERE ticket_id = ?1 AND question_id = ?2",
            params![ticket_id, question_id],
            |row| {
                Ok(UserQuestion {
                    question_id: row.get(0)?,
                    question: row.get(1)?,
                    answer: row.get(2)?,
                    status: parse_question_status(&row.get::<_, String>(3)?).map_err(sqlite_err)?,
                    asked_at: parse_time(&row.get::<_, String>(4)?).map_err(sqlite_err)?,
                    answered_at: parse_opt_time(row.get(5)?).map_err(sqlite_err)?,
                })
            },
        )
        .map_err(|e| match e {
            rusqlite::Error::QueryReturnedNoRows => {
                TicketingError::InvalidTicket(format!("unknown question {question_id}"))
            }
            other => other.into(),
        })
    }

    pub fn update_question(
        tx: &Transaction<'_>,
        ticket_id: &str,
        q: &UserQuestion,
    ) -> TicketingResult<()> {
        tx.execute(
            "UPDATE user_questions SET answer=?3, status=?4, answered_at=?5
             WHERE ticket_id=?1 AND question_id=?2",
            params![
                ticket_id,
                q.question_id,
                q.answer,
                question_status_str(q.status),
                opt_time(q.answered_at)?,
            ],
        )?;
        Ok(())
    }

    pub fn insert_tool_audit(
        tx: &Transaction<'_>,
        ticket_id: &str,
        event: &ToolAuditEvent,
    ) -> TicketingResult<()> {
        tx.execute(
            "INSERT INTO tool_audits(ticket_id, call_id, phase, tool_name, args_digest, call_state, detail, created_at)
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8)",
            params![
                ticket_id,
                event.call_id,
                audit_phase_str(event.phase),
                event.tool_name,
                event.args_digest,
                event.call_state.map(call_state_str),
                event.detail,
                format_time(event.created_at)?,
            ],
        )?;
        Ok(())
    }

    pub fn load_execution_lease(
        tx: &Transaction<'_>,
        ticket_id: &str,
    ) -> TicketingResult<Option<ExecutionLease>> {
        match tx.query_row(
            "SELECT ticket_id, call_id, session_id, agent_id, authz_epoch, review_epoch,
                    workspace_hint, acquired_at
             FROM execution_leases WHERE ticket_id = ?1",
            params![ticket_id],
            Self::execution_lease_from_row,
        ) {
            Ok(v) => Ok(Some(v)),
            Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
            Err(e) => Err(e.into()),
        }
    }

    /// Enumerate all durable execution leases (startup reconciliation; no raw SQLite).
    pub fn list_execution_leases(tx: &Transaction<'_>) -> TicketingResult<Vec<ExecutionLease>> {
        let mut stmt = tx.prepare(
            "SELECT ticket_id, call_id, session_id, agent_id, authz_epoch, review_epoch,
                    workspace_hint, acquired_at
             FROM execution_leases
             ORDER BY acquired_at ASC, ticket_id ASC, call_id ASC",
        )?;
        let rows = stmt.query_map([], Self::execution_lease_from_row)?;
        let mut out = Vec::new();
        for row in rows {
            out.push(row?);
        }
        Ok(out)
    }

    fn execution_lease_from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<ExecutionLease> {
        Ok(ExecutionLease {
            ticket_id: row.get(0)?,
            call_id: row.get(1)?,
            session_id: row.get(2)?,
            agent_id: row.get(3)?,
            authz_epoch: row.get::<_, i64>(4)? as u64,
            review_epoch: row.get::<_, i64>(5)? as u64,
            workspace_hint: row.get(6)?,
            acquired_at: parse_time(&row.get::<_, String>(7)?).map_err(sqlite_err)?,
        })
    }

    pub fn insert_execution_lease(
        tx: &Transaction<'_>,
        lease: &ExecutionLease,
    ) -> TicketingResult<()> {
        tx.execute(
            "INSERT INTO execution_leases(
                ticket_id, call_id, session_id, agent_id, authz_epoch, review_epoch,
                workspace_hint, acquired_at
             ) VALUES (?1,?2,?3,?4,?5,?6,?7,?8)",
            params![
                lease.ticket_id,
                lease.call_id,
                lease.session_id,
                lease.agent_id,
                lease.authz_epoch as i64,
                lease.review_epoch as i64,
                lease.workspace_hint,
                format_time(lease.acquired_at)?,
            ],
        )?;
        Ok(())
    }

    pub fn delete_execution_lease(
        tx: &Transaction<'_>,
        ticket_id: &str,
        call_id: &str,
    ) -> TicketingResult<bool> {
        let n = tx.execute(
            "DELETE FROM execution_leases WHERE ticket_id = ?1 AND call_id = ?2",
            params![ticket_id, call_id],
        )?;
        Ok(n > 0)
    }

    /// Read back durable tool audits for one call id (ordered by insert id).
    pub fn list_tool_audits_for_call(
        tx: &Transaction<'_>,
        ticket_id: &str,
        call_id: &str,
    ) -> TicketingResult<Vec<ToolAuditEvent>> {
        // Ensure the ticket row exists (same boundary as other ticket-scoped reads).
        let _ = Self::load_ticket(tx, ticket_id)?;
        let mut stmt = tx.prepare(
            "SELECT call_id, phase, tool_name, args_digest, call_state, detail, created_at
             FROM tool_audits
             WHERE ticket_id=?1 AND call_id=?2
             ORDER BY id ASC",
        )?;
        let mapped = stmt.query_map(params![ticket_id, call_id], |r| {
            Ok(ToolAuditEvent {
                call_id: r.get(0)?,
                phase: parse_audit_phase(&r.get::<_, String>(1)?).map_err(sqlite_err)?,
                tool_name: r.get(2)?,
                args_digest: r.get(3)?,
                call_state: match r.get::<_, Option<String>>(4)? {
                    Some(s) => Some(parse_call_state(&s).map_err(sqlite_err)?),
                    None => None,
                },
                detail: r.get(5)?,
                created_at: parse_time(&r.get::<_, String>(6)?).map_err(sqlite_err)?,
            })
        })?;
        collect_mapped(mapped)
    }

    pub fn event_count(tx: &Transaction<'_>, ticket_id: &str) -> TicketingResult<i64> {
        Ok(tx.query_row(
            "SELECT COUNT(*) FROM ticket_events WHERE ticket_id = ?1",
            params![ticket_id],
            |row| row.get(0),
        )?)
    }

    pub fn load_view(tx: &Transaction<'_>, ticket_id: &str) -> TicketingResult<TicketView> {
        let row = Self::load_ticket(tx, ticket_id)?;
        let problem_revisions = {
            let mut stmt = tx.prepare(
                "SELECT revision, review_epoch, text, author, created_at FROM problem_revisions
                 WHERE ticket_id=?1 ORDER BY revision ASC",
            )?;
            let mapped = stmt.query_map(params![ticket_id], |r| {
                Ok(ProblemRevision {
                    revision: r.get::<_, i64>(0)? as u64,
                    review_epoch: r.get::<_, i64>(1)? as u64,
                    text: r.get(2)?,
                    author: parse_actor(&r.get::<_, String>(3)?).map_err(sqlite_err)?,
                    created_at: parse_time(&r.get::<_, String>(4)?).map_err(sqlite_err)?,
                })
            })?;
            collect_mapped(mapped)?
        };
        let location_revisions = {
            let mut stmt = tx.prepare(
                "SELECT revision, review_epoch, refined_description, created_at FROM location_revisions
                 WHERE ticket_id=?1 ORDER BY revision ASC",
            )?;
            let mapped = stmt.query_map(params![ticket_id], |r| {
                Ok(RefinedLocationRevision {
                    revision: r.get::<_, i64>(0)? as u64,
                    review_epoch: r.get::<_, i64>(1)? as u64,
                    refined_description: r.get(2)?,
                    created_at: parse_time(&r.get::<_, String>(3)?).map_err(sqlite_err)?,
                })
            })?;
            collect_mapped(mapped)?
        };
        let criteria_revisions = {
            let mut stmt = tx.prepare(
                "SELECT revision, review_epoch, criteria_json, created_at FROM criteria_revisions
                 WHERE ticket_id=?1 ORDER BY revision ASC",
            )?;
            let mapped = stmt.query_map(params![ticket_id], |r| {
                let criteria: Vec<AcceptanceCriterion> =
                    serde_json::from_str(&r.get::<_, String>(2)?)
                        .map_err(|e| rusqlite::Error::ToSqlConversionFailure(Box::new(e)))?;
                Ok(CriteriaRevision {
                    revision: r.get::<_, i64>(0)? as u64,
                    review_epoch: r.get::<_, i64>(1)? as u64,
                    criteria,
                    created_at: parse_time(&r.get::<_, String>(3)?).map_err(sqlite_err)?,
                })
            })?;
            collect_mapped(mapped)?
        };
        let plan_revisions = {
            let mut stmt = tx.prepare(
                "SELECT revision, review_epoch, steps_json, created_at FROM plan_revisions
                 WHERE ticket_id=?1 ORDER BY revision ASC",
            )?;
            let mapped = stmt.query_map(params![ticket_id], |r| {
                let steps: Vec<PlanStep> = serde_json::from_str(&r.get::<_, String>(2)?)
                    .map_err(|e| rusqlite::Error::ToSqlConversionFailure(Box::new(e)))?;
                Ok(PlanRevision {
                    revision: r.get::<_, i64>(0)? as u64,
                    review_epoch: r.get::<_, i64>(1)? as u64,
                    steps,
                    created_at: parse_time(&r.get::<_, String>(3)?).map_err(sqlite_err)?,
                })
            })?;
            collect_mapped(mapped)?
        };
        let stage_progress = Self::phase_history(tx, ticket_id)?;
        let progress_notes = {
            let mut stmt = tx.prepare(
                "SELECT text, author, created_at FROM progress_notes WHERE ticket_id=?1 ORDER BY id ASC",
            )?;
            let mapped = stmt.query_map(params![ticket_id], |r| {
                Ok(ProgressNote {
                    text: r.get(0)?,
                    author: parse_actor(&r.get::<_, String>(1)?).map_err(sqlite_err)?,
                    created_at: parse_time(&r.get::<_, String>(2)?).map_err(sqlite_err)?,
                })
            })?;
            collect_mapped(mapped)?
        };
        let acceptance_records = {
            let mut stmt = tx.prepare(
                "SELECT review_epoch, rows_json, valid, created_at FROM acceptance_records
                 WHERE ticket_id=?1 ORDER BY id ASC",
            )?;
            let mapped = stmt.query_map(params![ticket_id], |r| {
                let rows: Vec<AcceptanceVerificationRow> =
                    serde_json::from_str(&r.get::<_, String>(1)?)
                        .map_err(|e| rusqlite::Error::ToSqlConversionFailure(Box::new(e)))?;
                Ok(AcceptanceVerificationRecord {
                    review_epoch: r.get::<_, i64>(0)? as u64,
                    rows,
                    valid: r.get::<_, i64>(2)? != 0,
                    created_at: parse_time(&r.get::<_, String>(3)?).map_err(sqlite_err)?,
                })
            })?;
            collect_mapped(mapped)?
        };
        let questions = {
            let mut stmt = tx.prepare(
                "SELECT question_id, question, answer, status, asked_at, answered_at
                 FROM user_questions WHERE ticket_id=?1 ORDER BY asked_at ASC",
            )?;
            let mapped = stmt.query_map(params![ticket_id], |r| {
                Ok(UserQuestion {
                    question_id: r.get(0)?,
                    question: r.get(1)?,
                    answer: r.get(2)?,
                    status: parse_question_status(&r.get::<_, String>(3)?).map_err(sqlite_err)?,
                    asked_at: parse_time(&r.get::<_, String>(4)?).map_err(sqlite_err)?,
                    answered_at: parse_opt_time(r.get(5)?).map_err(sqlite_err)?,
                })
            })?;
            collect_mapped(mapped)?
        };
        let tool_audits = {
            let mut stmt = tx.prepare(
                "SELECT call_id, phase, tool_name, args_digest, call_state, detail, created_at
                 FROM tool_audits WHERE ticket_id=?1 ORDER BY id ASC",
            )?;
            let mapped = stmt.query_map(params![ticket_id], |r| {
                Ok(ToolAuditEvent {
                    call_id: r.get(0)?,
                    phase: parse_audit_phase(&r.get::<_, String>(1)?).map_err(sqlite_err)?,
                    tool_name: r.get(2)?,
                    args_digest: r.get(3)?,
                    call_state: match r.get::<_, Option<String>>(4)? {
                        Some(s) => Some(parse_call_state(&s).map_err(sqlite_err)?),
                        None => None,
                    },
                    detail: r.get(5)?,
                    created_at: parse_time(&r.get::<_, String>(6)?).map_err(sqlite_err)?,
                })
            })?;
            collect_mapped(mapped)?
        };
        let active_binding = if let Some(session_id) = &row.active_session_id {
            Self::load_session(tx, session_id)?.map(|s| TicketBinding {
                ticket_id: s.ticket_id,
                agent_id: s.agent_id,
                session_id: s.session_id,
                authz_epoch: s.authz_epoch,
                bound_at: row.created_at,
            })
        } else {
            None
        };

        Ok(TicketView {
            ticket_id: row.ticket_id,
            title: row.title,
            status: row.status,
            blocked_reason: row.blocked_reason,
            review_epoch: row.review_epoch,
            review_gate: row.review_gate,
            created_at: row.created_at,
            resolved_at: row.resolved_at,
            withdrawn_at: row.withdrawn_at,
            problem_revisions,
            location_revisions,
            criteria_revisions,
            plan_revisions,
            stage_progress,
            progress_notes,
            acceptance_records,
            questions,
            tool_audits,
            active_binding,
        })
    }
}

fn collect_mapped<T, I>(mapped: I) -> TicketingResult<Vec<T>>
where
    I: Iterator<Item = Result<T, rusqlite::Error>>,
{
    let mut out = Vec::new();
    for item in mapped {
        out.push(item?);
    }
    Ok(out)
}

fn sqlite_err(e: TicketingError) -> rusqlite::Error {
    rusqlite::Error::ToSqlConversionFailure(Box::new(std::io::Error::other(e.to_string())))
}

fn format_time(t: OffsetDateTime) -> TicketingResult<String> {
    t.format(&time::format_description::well_known::Rfc3339)
        .map_err(|e| TicketingError::Storage(e.to_string()))
}

fn opt_time(t: Option<OffsetDateTime>) -> TicketingResult<Option<String>> {
    t.map(format_time).transpose()
}

fn parse_time(s: &str) -> Result<OffsetDateTime, TicketingError> {
    OffsetDateTime::parse(s, &time::format_description::well_known::Rfc3339)
        .map_err(|e| TicketingError::Storage(e.to_string()))
}

fn parse_opt_time(s: Option<String>) -> Result<Option<OffsetDateTime>, TicketingError> {
    s.map(|v| parse_time(&v)).transpose()
}

fn status_str(s: TicketStatus) -> &'static str {
    match s {
        TicketStatus::InProgress => "in_progress",
        TicketStatus::Blocked => "blocked",
        TicketStatus::Resolved => "resolved",
        TicketStatus::Withdrawn => "withdrawn",
    }
}

fn parse_status(s: &str) -> Result<TicketStatus, TicketingError> {
    match s {
        "in_progress" => Ok(TicketStatus::InProgress),
        "blocked" => Ok(TicketStatus::Blocked),
        "resolved" => Ok(TicketStatus::Resolved),
        "withdrawn" => Ok(TicketStatus::Withdrawn),
        other => Err(TicketingError::Storage(format!("bad status {other}"))),
    }
}

fn gate_str(g: ReviewGate) -> &'static str {
    match g {
        ReviewGate::Open => "open",
        ReviewGate::Closed => "closed",
    }
}

fn parse_gate(s: &str) -> Result<ReviewGate, TicketingError> {
    match s {
        "open" => Ok(ReviewGate::Open),
        "closed" => Ok(ReviewGate::Closed),
        other => Err(TicketingError::Storage(format!("bad gate {other}"))),
    }
}

fn blocked_to_json(b: &BlockedReason) -> String {
    serde_json::to_string(b).unwrap_or_else(|_| "\"other\"".into())
}

fn parse_blocked(s: Option<String>) -> Result<Option<BlockedReason>, TicketingError> {
    match s {
        None => Ok(None),
        Some(raw) => {
            let v: Value = serde_json::from_str(&raw)?;
            Ok(Some(serde_json::from_value(v)?))
        }
    }
}

fn actor_str(a: ActorKind) -> &'static str {
    match a {
        ActorKind::User => "user",
        ActorKind::Agent => "agent",
        ActorKind::Runtime => "runtime",
    }
}

fn parse_actor(s: &str) -> Result<ActorKind, TicketingError> {
    match s {
        "user" => Ok(ActorKind::User),
        "agent" => Ok(ActorKind::Agent),
        "runtime" => Ok(ActorKind::Runtime),
        other => Err(TicketingError::Storage(format!("bad actor {other}"))),
    }
}

fn phase_str(p: PhaseStatus) -> &'static str {
    match p {
        PhaseStatus::Started => "started",
        PhaseStatus::Completed => "completed",
        PhaseStatus::Blocked => "blocked",
    }
}

fn parse_phase(s: &str) -> Result<PhaseStatus, TicketingError> {
    match s {
        "started" => Ok(PhaseStatus::Started),
        "completed" => Ok(PhaseStatus::Completed),
        "blocked" => Ok(PhaseStatus::Blocked),
        other => Err(TicketingError::Storage(format!("bad phase {other}"))),
    }
}

fn question_status_str(s: QuestionStatus) -> &'static str {
    match s {
        QuestionStatus::AwaitingUser => "awaiting_user",
        QuestionStatus::Answered => "answered",
    }
}

fn parse_question_status(s: &str) -> Result<QuestionStatus, TicketingError> {
    match s {
        "awaiting_user" => Ok(QuestionStatus::AwaitingUser),
        "answered" => Ok(QuestionStatus::Answered),
        other => Err(TicketingError::Storage(format!(
            "bad question status {other}"
        ))),
    }
}

fn audit_phase_str(p: ToolAuditPhase) -> &'static str {
    match p {
        ToolAuditPhase::Intent => "intent",
        ToolAuditPhase::Authorized => "authorized",
        ToolAuditPhase::Executing => "executing",
        ToolAuditPhase::Result => "result",
    }
}

fn parse_audit_phase(s: &str) -> Result<ToolAuditPhase, TicketingError> {
    match s {
        "intent" => Ok(ToolAuditPhase::Intent),
        "authorized" => Ok(ToolAuditPhase::Authorized),
        "executing" => Ok(ToolAuditPhase::Executing),
        "result" => Ok(ToolAuditPhase::Result),
        other => Err(TicketingError::Storage(format!("bad audit phase {other}"))),
    }
}

fn call_state_str(s: ToolCallState) -> &'static str {
    match s {
        ToolCallState::PendingIntent => "pending_intent",
        ToolCallState::Executing => "executing",
        ToolCallState::Completed => "completed",
        ToolCallState::Denied => "denied",
        ToolCallState::CancelledKnownClean => "cancelled_known_clean",
        ToolCallState::UnknownFrozen => "unknown_frozen",
    }
}

fn parse_call_state(s: &str) -> Result<ToolCallState, TicketingError> {
    match s {
        "pending_intent" => Ok(ToolCallState::PendingIntent),
        "executing" => Ok(ToolCallState::Executing),
        "completed" => Ok(ToolCallState::Completed),
        "denied" => Ok(ToolCallState::Denied),
        "cancelled_known_clean" => Ok(ToolCallState::CancelledKnownClean),
        "unknown_frozen" => Ok(ToolCallState::UnknownFrozen),
        other => Err(TicketingError::Storage(format!("bad call state {other}"))),
    }
}
