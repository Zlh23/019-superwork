//! Staged replacement with journaled rollback.
//!
//! # Atomicity boundary
//! Controlled rollback after observed write failures is **not** power-loss
//! atomic across multiple files. Uncertain recovery => `Unknown` with
//! freeze marker; journal/backups/staging are **preserved** for forensics.
//!
//! # Single-writer / worktree assumptions (honest limits)
//! - Harness assumes a **single writer** on an isolated worktree for the
//!   duration of ApplyPatches. Concurrent writers are out of scope.
//! - **Add:** `create_new` (Unix `O_EXCL`) prevents silent overwrite after
//!   preflight. Between `symlink_metadata` absence check and `create_new`
//!   there is still a tiny race that fails closed (`AlreadyExists` → Rejected).
//! - **Update/Delete:** baselines are re-read immediately before each
//!   replacement. A concurrent writer between that read and `rename`/`unlink`
//!   is **not** fully eliminated on all filesystems/OS ABIs; residual races
//!   that leave unclear state must surface as `Unknown` + freeze, never as
//!   clean success. This is an OS/TOCTOU limit, not a solved guarantee.
//! - Cleanup (`remove_file` / `remove_dir_all`) is fail-closed: any error
//!   other than `NotFound` after a claimed cleanup ⇒ `Unknown` + freeze.
//! - Reserved dirs (`.harness-patch-staging` / `.harness-patch-journal`) are
//!   created/checked with `symlink_metadata` and must be real directories.

use std::fs::{self, File, OpenOptions};
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};

use crate::digest::{content_digest, text_digest};
use crate::error::{PatchApplicationError, PatchApplicationResult};
use crate::plan::PlannedChange;
use crate::types::{validate_opaque_call_id, ChangeKind, PatchResult, TouchedFileEvidence};

pub(crate) const STAGING_DIR: &str = ".harness-patch-staging";
pub(crate) const JOURNAL_DIR: &str = ".harness-patch-journal";
pub(crate) const FREEZE_MARKER: &str = "WORKSPACE_FREEZE";

#[derive(Debug, Clone)]
enum JournalOp {
    Replaced { target: PathBuf, backup: PathBuf },
    Created { target: PathBuf },
    Deleted { target: PathBuf, backup: PathBuf },
}

/// Deterministic injection points for scanner fail-closed tests.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ScanInject {
    JournalReadDir,
    JournalEntryMeta,
    JournalFileRead,
    StagingReadDir,
    StagingEntryMeta,
}

/// Deterministic injection for `symlink_metadata` probe failures (fail closed).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PathProbeInject {
    FreezeMarker,
    CleanupVerify,
    RollbackTarget,
    PrepareStaging,
    PrepareBackup,
    PrepareJournal,
}

/// Deterministic injection during `prepare_call_dirs` create/restat.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PrepareCreateInject {
    /// Fail backup `create_dir` after staging was successfully created by us.
    BackupMkdir,
    /// Fail post-create `symlink_metadata` for staging (dir already created by us).
    StagingRestat,
    /// Fail post-create `symlink_metadata` for backup (dir already created by us).
    BackupRestat,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum PathPresence {
    Absent,
    Present,
}

/// Optional test-only injection hooks.
#[derive(Debug, Clone, Default)]
pub struct ApplyHooks {
    pub fail_after_successful_replacements: Option<usize>,
    pub fail_rollback_at: Option<usize>,
    /// Fail `write_all` on Add after exclusive create (Created already journaled).
    pub fail_add_write_after_create: bool,
    /// Fail `sync_all` on Add after exclusive create (Created already journaled).
    pub fail_add_sync_after_create: bool,
    /// Fail Update tmp stage-copy after creating a partial tmp file.
    pub fail_update_tmp_copy: bool,
    /// When tmp copy/cleanup path runs, pretend cleanup did not succeed.
    pub fail_update_tmp_cleanup: bool,
    /// Make success-path artifact cleanup report failure (→ Unknown).
    pub fail_cleanup_artifacts: bool,
    /// Fail during stage_all (after call dirs created) for setup-cleanup tests.
    pub fail_stage_all: bool,
    pub scan_inject: Option<ScanInject>,
    pub path_probe_inject: Option<PathProbeInject>,
    pub prepare_create_inject: Option<PrepareCreateInject>,
    /// Make cleanup of dirs created in this `prepare_call_dirs` invocation fail.
    pub fail_prepare_created_cleanup: bool,
}

pub fn apply_plan(
    workspace_root: &Path,
    call_id: &str,
    plan: &[PlannedChange],
    hooks: &ApplyHooks,
) -> PatchResult {
    if let Err(e) = validate_opaque_call_id(call_id) {
        return PatchResult::rejected(call_id.to_string(), e.to_string());
    }

    if let Some(blocked) = classify_workspace_transaction_state(workspace_root, call_id, hooks) {
        return blocked;
    }

    if let Err(e) = revalidate_baselines(plan) {
        return PatchResult::rejected(call_id.to_string(), e.to_string());
    }

    let staging_parent = match ensure_reserved_dir(workspace_root, STAGING_DIR) {
        Ok(p) => p,
        Err(e) => return PatchResult::rejected(call_id.to_string(), e.to_string()),
    };
    let journal_parent = match ensure_reserved_dir(workspace_root, JOURNAL_DIR) {
        Ok(p) => p,
        Err(e) => return PatchResult::rejected(call_id.to_string(), e.to_string()),
    };

    let staging_root = staging_parent.join(call_id);
    let journal_path = journal_parent.join(format!("{call_id}.journal"));
    let backup_root = journal_parent.join(format!("{call_id}.backup"));

    if let Err(e) = prepare_call_dirs(&staging_root, &backup_root, &journal_path, hooks) {
        // prepare_call_dirs cleans only dirs it created; pre-existing evidence is
        // never removed. cleanup=None here — do not sweep call paths blindly.
        return map_setup_error(workspace_root, call_id, e, /*cleanup*/ None);
    }

    let staged = match stage_all(plan, &staging_root, hooks) {
        Ok(s) => s,
        Err(e) => {
            return map_setup_error(
                workspace_root,
                call_id,
                e,
                Some((&staging_root, &backup_root, &journal_path, hooks)),
            );
        }
    };

    if let Err(e) = write_journal_header(&journal_path, call_id, plan.len()) {
        return map_setup_error(
            workspace_root,
            call_id,
            e,
            Some((&staging_root, &backup_root, &journal_path, hooks)),
        );
    }

    let mut journal: Vec<JournalOp> = Vec::new();
    let mut evidence: Vec<TouchedFileEvidence> = Vec::new();

    for (idx, change) in plan.iter().enumerate() {
        if let Some(limit) = hooks.fail_after_successful_replacements {
            if journal.len() >= limit {
                return finish_after_failure(
                    FailureCtx {
                        workspace_root,
                        call_id,
                        journal: &journal,
                        hooks,
                        staging_root: &staging_root,
                        backup_root: &backup_root,
                        journal_path: &journal_path,
                    },
                    format!("controlled replacement failure after {limit} op(s)"),
                    false,
                );
            }
        }

        if let Err(e) = revalidate_one_before_replace(change) {
            return finish_after_failure(
                FailureCtx {
                    workspace_root,
                    call_id,
                    journal: &journal,
                    hooks,
                    staging_root: &staging_root,
                    backup_root: &backup_root,
                    journal_path: &journal_path,
                },
                e.to_string(),
                false,
            );
        }

        let result = match change.kind {
            ChangeKind::Add => apply_add(change, &staged, idx, &mut journal, hooks),
            ChangeKind::Update => {
                apply_update(change, &staged, idx, &backup_root, &mut journal, hooks)
            }
            ChangeKind::Delete => apply_delete(change, &backup_root, &mut journal),
        };

        match result {
            Ok(ev) => evidence.push(ev),
            Err(PatchApplicationError::FreezeRequired(msg)) => {
                return finish_after_failure(
                    FailureCtx {
                        workspace_root,
                        call_id,
                        journal: &journal,
                        hooks,
                        staging_root: &staging_root,
                        backup_root: &backup_root,
                        journal_path: &journal_path,
                    },
                    msg,
                    true,
                );
            }
            Err(e) => {
                return finish_after_failure(
                    FailureCtx {
                        workspace_root,
                        call_id,
                        journal: &journal,
                        hooks,
                        staging_root: &staging_root,
                        backup_root: &backup_root,
                        journal_path: &journal_path,
                    },
                    e.to_string(),
                    false,
                );
            }
        }
    }

    if let Err(e) = append_journal(&journal_path, "COMPLETE\n") {
        return finish_after_failure(
            FailureCtx {
                workspace_root,
                call_id,
                journal: &journal,
                hooks,
                staging_root: &staging_root,
                backup_root: &backup_root,
                journal_path: &journal_path,
            },
            format!("failed to finalize journal: {e}"),
            false,
        );
    }

    match cleanup_artifacts_strict(&staging_root, &backup_root, &journal_path, hooks) {
        Ok(()) => PatchResult::applied(call_id.to_string(), evidence),
        Err(msg) => {
            let _ = write_freeze_marker(workspace_root, call_id, &msg);
            let _ = append_journal(
                &journal_path,
                &format!("UNKNOWN freeze_required reason={msg}\n"),
            );
            PatchResult::unknown(
                call_id.to_string(),
                format!("apply completed but cleanup not proven: {msg}"),
            )
        }
    }
}

struct FailureCtx<'a> {
    workspace_root: &'a Path,
    call_id: &'a str,
    journal: &'a [JournalOp],
    hooks: &'a ApplyHooks,
    staging_root: &'a Path,
    backup_root: &'a Path,
    journal_path: &'a Path,
}

/// Setup/stage/header failure: FreezeRequired always Unknown. Cleanup of *this*
/// call's new artifacts must be proven or we freeze with evidence preserved.
fn map_setup_error(
    workspace_root: &Path,
    call_id: &str,
    err: PatchApplicationError,
    cleanup: Option<(&Path, &Path, &Path, &ApplyHooks)>,
) -> PatchResult {
    let reason = err.to_string();
    let force_unknown = matches!(err, PatchApplicationError::FreezeRequired(_));
    let Some((staging_root, backup_root, journal_path, hooks)) = cleanup else {
        if force_unknown {
            let _ = write_freeze_marker(workspace_root, call_id, &reason);
            return PatchResult::unknown(call_id.to_string(), reason);
        }
        return PatchResult::rejected(call_id.to_string(), reason);
    };
    match cleanup_artifacts_strict(staging_root, backup_root, journal_path, hooks) {
        Ok(()) if !force_unknown => PatchResult::rejected(call_id.to_string(), reason),
        Ok(()) => {
            let _ = write_freeze_marker(workspace_root, call_id, &reason);
            PatchResult::unknown(call_id.to_string(), reason)
        }
        Err(cleanup_msg) => {
            let detail = format!("{reason}; setup cleanup not proven: {cleanup_msg}");
            let _ = write_freeze_marker(workspace_root, call_id, &detail);
            let _ = append_journal(
                journal_path,
                &format!("UNKNOWN freeze_required reason={detail}\n"),
            );
            PatchResult::unknown(call_id.to_string(), detail)
        }
    }
}

fn finish_after_failure(ctx: FailureCtx<'_>, reason: String, force_unknown: bool) -> PatchResult {
    match rollback(ctx.journal, ctx.hooks) {
        Ok(()) if !force_unknown => {
            match cleanup_artifacts_strict(
                ctx.staging_root,
                ctx.backup_root,
                ctx.journal_path,
                ctx.hooks,
            ) {
                Ok(()) => {
                    PatchResult::rejected(ctx.call_id.to_string(), format!("{reason}; rolled back"))
                }
                Err(msg) => {
                    let _ = write_freeze_marker(ctx.workspace_root, ctx.call_id, &msg);
                    let _ = append_journal(
                        ctx.journal_path,
                        &format!("UNKNOWN freeze_required reason={msg}\n"),
                    );
                    PatchResult::unknown(
                        ctx.call_id.to_string(),
                        format!("{reason}; rolled back but cleanup not proven: {msg}"),
                    )
                }
            }
        }
        Ok(()) => {
            // force_unknown: preserve evidence; do not claim clean cleanup.
            let detail = format!("{reason}; freeze required after uncertain side effect");
            let _ = write_freeze_marker(ctx.workspace_root, ctx.call_id, &detail);
            let _ = append_journal(
                ctx.journal_path,
                &format!("UNKNOWN freeze_required reason={detail}\n"),
            );
            PatchResult::unknown(ctx.call_id.to_string(), detail)
        }
        Err(msg) => {
            let _ = write_freeze_marker(ctx.workspace_root, ctx.call_id, &msg);
            let _ = append_journal(
                ctx.journal_path,
                &format!("UNKNOWN freeze_required reason={msg}\n"),
            );
            PatchResult::unknown(
                ctx.call_id.to_string(),
                format!("{reason}; rollback uncertain: {msg}"),
            )
        }
    }
}

/// Recovery / ToolHarness freeze seam: ensure a durable regular-file freeze marker.
///
/// Contract:
/// - Does **not** follow or write through a symlink at
///   `.harness-patch-journal/WORKSPACE_FREEZE` (refuse / fail closed).
/// - Does **not** delete or truncate existing journal evidence; appends a line
///   when a regular marker already exists.
/// - Returns `Ok` only after the marker is confirmed present as a non-symlink
///   regular file (via `symlink_metadata`).
/// - Does **not** retry the patch or infer clean state from missing journals.
pub fn ensure_durable_workspace_freeze(
    workspace_root: &Path,
    call_id: &str,
    detail: &str,
) -> PatchApplicationResult<()> {
    write_freeze_marker(workspace_root, call_id, detail)?;
    if !freeze_marker_confirmed_regular(workspace_root) {
        return Err(PatchApplicationError::FreezeRequired(
            "freeze marker unconfirmed as durable regular file after write".into(),
        ));
    }
    Ok(())
}

/// True when `.harness-patch-journal/WORKSPACE_FREEZE` is a non-symlink regular file.
pub fn freeze_marker_confirmed_regular(workspace_root: &Path) -> bool {
    let marker = workspace_root.join(JOURNAL_DIR).join(FREEZE_MARKER);
    match fs::symlink_metadata(&marker) {
        Ok(meta) => meta.file_type().is_file() && !meta.file_type().is_symlink(),
        Err(_) => false,
    }
}

fn write_freeze_marker(
    workspace_root: &Path,
    call_id: &str,
    detail: &str,
) -> PatchApplicationResult<()> {
    let journal_parent = ensure_reserved_dir(workspace_root, JOURNAL_DIR)?;
    let marker = journal_parent.join(FREEZE_MARKER);
    // Refuse symlink at the freeze path — never follow / write-through.
    match fs::symlink_metadata(&marker) {
        Ok(meta) if meta.file_type().is_symlink() => {
            return Err(PatchApplicationError::SymlinkEscape(format!(
                "freeze marker is a symlink at {}; refuse write-through",
                marker.display()
            )));
        }
        Ok(meta) if meta.file_type().is_file() => {
            // Existing regular marker — append only (preserve prior evidence).
        }
        Ok(_) => {
            return Err(PatchApplicationError::UnsupportedFileType(format!(
                "freeze marker is not a regular file at {}",
                marker.display()
            )));
        }
        Err(e) if e.kind() == ErrorKind::NotFound => {
            // Create below with O_NOFOLLOW / exclusive create where available.
        }
        Err(e) => {
            return Err(PatchApplicationError::Io(format!(
                "stat freeze marker {}: {e}",
                marker.display()
            )));
        }
    }

    let mut opts = OpenOptions::new();
    opts.create(true).append(true).write(true);
    // Best-effort: do not follow a symlink that appears between probe and open.
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        opts.custom_flags(libc::O_NOFOLLOW);
    }
    let mut f = opts.open(&marker).map_err(|e| {
        // Re-check for symlink race / Windows equivalent.
        if let Ok(meta) = fs::symlink_metadata(&marker) {
            if meta.file_type().is_symlink() {
                return PatchApplicationError::SymlinkEscape(format!(
                    "freeze marker became symlink at {}; refuse write-through",
                    marker.display()
                ));
            }
        }
        PatchApplicationError::Io(format!("open freeze marker: {e}"))
    })?;
    writeln!(f, "call_id={call_id} detail={detail}")
        .map_err(|e| PatchApplicationError::Io(format!("write freeze marker: {e}")))?;
    f.sync_all()
        .map_err(|e| PatchApplicationError::Io(format!("sync freeze marker: {e}")))?;
    // Confirm we did not open through a symlink that appeared mid-flight.
    match fs::symlink_metadata(&marker) {
        Ok(meta) if meta.file_type().is_symlink() => {
            Err(PatchApplicationError::SymlinkEscape(format!(
                "freeze marker is a symlink after write at {}; refuse",
                marker.display()
            )))
        }
        Ok(meta) if meta.file_type().is_file() => Ok(()),
        Ok(_) => Err(PatchApplicationError::UnsupportedFileType(format!(
            "freeze marker is not a regular file after write at {}",
            marker.display()
        ))),
        Err(e) => Err(PatchApplicationError::Io(format!(
            "restat freeze marker after write: {e}"
        ))),
    }
}

/// Scan the whole workspace transaction state. Any unfinished journal, freeze
/// marker, leftover staging, or **I/O/iteration error** blocks new writes with
/// `Unknown` / freeze-required (fail closed). `call_id` is the operation id
/// minted **before** the scan so Unknown correlates to this attempt.
pub fn classify_workspace_transaction_state(
    workspace_root: &Path,
    call_id: &str,
    hooks: &ApplyHooks,
) -> Option<PatchResult> {
    let journal_parent = workspace_root.join(JOURNAL_DIR);
    match fs::symlink_metadata(&journal_parent) {
        Err(e) if e.kind() == ErrorKind::NotFound => {
            // No journal dir yet — continue to staging scan.
        }
        Err(e) => {
            return Some(PatchResult::unknown(
                call_id.to_string(),
                format!("cannot stat journal dir: {e}; freeze required"),
            ));
        }
        Ok(meta) if meta.file_type().is_symlink() => {
            return Some(PatchResult::unknown(
                call_id.to_string(),
                format!(
                    "journal dir is a symlink at {}; freeze required",
                    journal_parent.display()
                ),
            ));
        }
        Ok(meta) if !meta.is_dir() => {
            return Some(PatchResult::unknown(
                call_id.to_string(),
                format!(
                    "journal path is not a directory at {}; freeze required",
                    journal_parent.display()
                ),
            ));
        }
        Ok(_) => {
            let freeze = journal_parent.join(FREEZE_MARKER);
            match probe_path_nofollow(&freeze, hooks, PathProbeInject::FreezeMarker) {
                Ok(PathPresence::Present) => {
                    return Some(PatchResult::unknown(
                        call_id.to_string(),
                        format!(
                            "workspace freeze marker present at {}; deny new writes",
                            freeze.display()
                        ),
                    ));
                }
                Ok(PathPresence::Absent) => {}
                Err(msg) => {
                    return Some(PatchResult::unknown(
                        call_id.to_string(),
                        format!("freeze marker probe failed: {msg}"),
                    ));
                }
            }
            if let Some(blocked) = scan_journal_entries(&journal_parent, call_id, hooks) {
                return Some(blocked);
            }
        }
    }

    let staging_parent = workspace_root.join(STAGING_DIR);
    match fs::symlink_metadata(&staging_parent) {
        Err(e) if e.kind() == ErrorKind::NotFound => None,
        Err(e) => Some(PatchResult::unknown(
            call_id.to_string(),
            format!("cannot stat staging dir: {e}; freeze required"),
        )),
        Ok(meta) if meta.file_type().is_symlink() => Some(PatchResult::unknown(
            call_id.to_string(),
            format!(
                "staging dir is a symlink at {}; freeze required",
                staging_parent.display()
            ),
        )),
        Ok(meta) if !meta.is_dir() => Some(PatchResult::unknown(
            call_id.to_string(),
            format!(
                "staging path is not a directory at {}; freeze required",
                staging_parent.display()
            ),
        )),
        Ok(_) => scan_staging_entries(&staging_parent, call_id, hooks),
    }
}

fn scan_journal_entries(
    journal_parent: &Path,
    call_id: &str,
    hooks: &ApplyHooks,
) -> Option<PatchResult> {
    if hooks.scan_inject == Some(ScanInject::JournalReadDir) {
        return Some(PatchResult::unknown(
            call_id.to_string(),
            "injected journal read_dir failure; freeze required",
        ));
    }
    let entries = match fs::read_dir(journal_parent) {
        Ok(e) => e,
        Err(e) => {
            return Some(PatchResult::unknown(
                call_id.to_string(),
                format!("journal read_dir failed: {e}; freeze required"),
            ));
        }
    };

    // First pass: index complete journals so orphan backups are detectable.
    let mut complete_journals: Vec<String> = Vec::new();
    let mut collected: Vec<(String, PathBuf)> = Vec::new();
    for entry in entries {
        let entry = match entry {
            Ok(e) => e,
            Err(e) => {
                return Some(PatchResult::unknown(
                    call_id.to_string(),
                    format!("journal entry iteration failed: {e}; freeze required"),
                ));
            }
        };
        let name = entry.file_name().to_string_lossy().into_owned();
        collected.push((name, entry.path()));
    }

    for (name, path) in &collected {
        if name == FREEZE_MARKER {
            // Strictly validated freeze marker only; presence already handled, but
            // re-validate type if it races in.
            if hooks.scan_inject == Some(ScanInject::JournalEntryMeta) {
                return Some(PatchResult::unknown(
                    call_id.to_string(),
                    format!(
                        "injected journal entry metadata failure for {}; freeze required",
                        path.display()
                    ),
                ));
            }
            match fs::symlink_metadata(path) {
                Ok(m) if m.file_type().is_symlink() => {
                    return Some(PatchResult::unknown(
                        call_id.to_string(),
                        format!(
                            "freeze marker is symlink {}; freeze required",
                            path.display()
                        ),
                    ));
                }
                Ok(m) if m.is_file() => {
                    return Some(PatchResult::unknown(
                        call_id.to_string(),
                        format!(
                            "workspace freeze marker present at {}; deny new writes",
                            path.display()
                        ),
                    ));
                }
                Ok(_) => {
                    return Some(PatchResult::unknown(
                        call_id.to_string(),
                        format!(
                            "freeze marker is not a regular file at {}; freeze required",
                            path.display()
                        ),
                    ));
                }
                Err(e) => {
                    return Some(PatchResult::unknown(
                        call_id.to_string(),
                        format!(
                            "cannot stat freeze marker {}: {e}; freeze required",
                            path.display()
                        ),
                    ));
                }
            }
        }
        if name.ends_with(".journal") {
            if hooks.scan_inject == Some(ScanInject::JournalEntryMeta) {
                return Some(PatchResult::unknown(
                    call_id.to_string(),
                    format!(
                        "injected journal entry metadata failure for {}; freeze required",
                        path.display()
                    ),
                ));
            }
            match fs::symlink_metadata(path) {
                Ok(m) if m.file_type().is_symlink() => {
                    return Some(PatchResult::unknown(
                        call_id.to_string(),
                        format!(
                            "journal entry is symlink {}; freeze required",
                            path.display()
                        ),
                    ));
                }
                Ok(m) if m.is_file() => {
                    if hooks.scan_inject == Some(ScanInject::JournalFileRead) {
                        return Some(PatchResult::unknown(
                            call_id.to_string(),
                            format!(
                                "injected journal file read failure for {}; freeze required",
                                path.display()
                            ),
                        ));
                    }
                    let text = match fs::read_to_string(path) {
                        Ok(t) => t,
                        Err(e) => {
                            return Some(PatchResult::unknown(
                                call_id.to_string(),
                                format!(
                                    "cannot read journal {}: {e}; freeze required",
                                    path.display()
                                ),
                            ));
                        }
                    };
                    let stem = name.trim_end_matches(".journal");
                    if text.contains("COMPLETE") {
                        complete_journals.push(stem.to_string());
                        return Some(PatchResult::unknown(
                            call_id.to_string(),
                            format!(
                                "leftover complete journal at {}; residual evidence — freeze required",
                                path.display()
                            ),
                        ));
                    }
                    return Some(PatchResult::unknown(
                        call_id.to_string(),
                        format!(
                            "unfinished journal at {} (owner={stem}); recovery not proven clean — freeze required",
                            path.display()
                        ),
                    ));
                }
                Ok(_) => {
                    return Some(PatchResult::unknown(
                        call_id.to_string(),
                        format!(
                            "journal entry {} is not a regular file; freeze required",
                            path.display()
                        ),
                    ));
                }
                Err(e) => {
                    return Some(PatchResult::unknown(
                        call_id.to_string(),
                        format!(
                            "cannot stat journal entry {}: {e}; freeze required",
                            path.display()
                        ),
                    ));
                }
            }
        }
    }

    // Second pass: backups and any other residual names.
    for (name, path) in &collected {
        if name == FREEZE_MARKER || name.ends_with(".journal") {
            continue;
        }
        if name.ends_with(".backup") {
            let stem = name.trim_end_matches(".backup");
            if !complete_journals.iter().any(|j| j == stem) {
                return Some(PatchResult::unknown(
                    call_id.to_string(),
                    format!(
                        "orphan backup at {} without matching complete journal; freeze required",
                        path.display()
                    ),
                ));
            }
            return Some(PatchResult::unknown(
                call_id.to_string(),
                format!(
                    "leftover backup at {}; residual evidence — freeze required",
                    path.display()
                ),
            ));
        }
        return Some(PatchResult::unknown(
            call_id.to_string(),
            format!(
                "unexpected journal residual entry {name} at {}; freeze required",
                path.display()
            ),
        ));
    }
    None
}

fn scan_staging_entries(
    staging_parent: &Path,
    call_id: &str,
    hooks: &ApplyHooks,
) -> Option<PatchResult> {
    if hooks.scan_inject == Some(ScanInject::StagingReadDir) {
        return Some(PatchResult::unknown(
            call_id.to_string(),
            "injected staging read_dir failure; freeze required",
        ));
    }
    let mut entries = match fs::read_dir(staging_parent) {
        Ok(e) => e,
        Err(e) => {
            return Some(PatchResult::unknown(
                call_id.to_string(),
                format!("staging read_dir failed: {e}; freeze required"),
            ));
        }
    };
    // Any residual entry fails closed (dirs, files, symlinks, or stat errors).
    let entry = entries.next()?;
    let entry = match entry {
        Ok(e) => e,
        Err(e) => {
            return Some(PatchResult::unknown(
                call_id.to_string(),
                format!("staging entry iteration failed: {e}; freeze required"),
            ));
        }
    };
    let path = entry.path();
    if hooks.scan_inject == Some(ScanInject::StagingEntryMeta) {
        return Some(PatchResult::unknown(
            call_id.to_string(),
            format!(
                "injected staging entry metadata failure for {}; freeze required",
                path.display()
            ),
        ));
    }
    match fs::symlink_metadata(&path) {
        Ok(_) => Some(PatchResult::unknown(
            call_id.to_string(),
            format!(
                "leftover staging at {}; deny new writes — freeze required",
                path.display()
            ),
        )),
        Err(e) => Some(PatchResult::unknown(
            call_id.to_string(),
            format!(
                "cannot stat staging entry {}: {e}; freeze required",
                path.display()
            ),
        )),
    }
}

/// Tri-state path probe: only `NotFound` is absence. Every other I/O error
/// fails closed (never treated as clean absence).
fn probe_path_nofollow(
    path: &Path,
    hooks: &ApplyHooks,
    inject: PathProbeInject,
) -> Result<PathPresence, String> {
    if hooks.path_probe_inject == Some(inject) {
        return Err(format!(
            "injected symlink_metadata failure for {} ({inject:?}); freeze required",
            path.display()
        ));
    }
    match fs::symlink_metadata(path) {
        Ok(_) => Ok(PathPresence::Present),
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(PathPresence::Absent),
        Err(e) => Err(format!(
            "symlink_metadata {}: {e}; freeze required",
            path.display()
        )),
    }
}

#[cfg(test)]
pub(crate) fn prepare_call_dirs_for_test(
    staging_root: &Path,
    backup_root: &Path,
    journal_path: &Path,
    hooks: &ApplyHooks,
) -> PatchApplicationResult<()> {
    prepare_call_dirs(staging_root, backup_root, journal_path, hooks)
}

fn revalidate_baselines(plan: &[PlannedChange]) -> PatchApplicationResult<()> {
    for change in plan {
        revalidate_one_before_replace(change)?;
    }
    Ok(())
}

fn revalidate_one_before_replace(change: &PlannedChange) -> PatchApplicationResult<()> {
    match change.kind {
        ChangeKind::Add => match fs::symlink_metadata(&change.resolved.absolute) {
            Ok(meta) if meta.file_type().is_symlink() => Err(PatchApplicationError::SymlinkEscape(
                change.resolved.relative_display.clone(),
            )),
            Ok(_) => Err(PatchApplicationError::TargetExists(
                change.resolved.relative_display.clone(),
            )),
            Err(e) if e.kind() == ErrorKind::NotFound => Ok(()),
            Err(e) => Err(PatchApplicationError::Io(format!(
                "revalidate add {}: {e}",
                change.resolved.relative_display
            ))),
        },
        ChangeKind::Update | ChangeKind::Delete => {
            let meta = fs::symlink_metadata(&change.resolved.absolute).map_err(|e| {
                PatchApplicationError::Io(format!(
                    "revalidate {}: {e}",
                    change.resolved.relative_display
                ))
            })?;
            if meta.file_type().is_symlink() {
                return Err(PatchApplicationError::SymlinkEscape(
                    change.resolved.relative_display.clone(),
                ));
            }
            if !meta.is_file() {
                return Err(PatchApplicationError::UnsupportedFileType(format!(
                    "{} is not a regular file",
                    change.resolved.relative_display
                )));
            }
            let current = fs::read(&change.resolved.absolute).map_err(|e| {
                PatchApplicationError::Io(format!(
                    "revalidate read {}: {e}",
                    change.resolved.relative_display
                ))
            })?;
            let expected = change
                .baseline_bytes
                .as_ref()
                .ok_or_else(|| PatchApplicationError::Io("missing baseline snapshot".into()))?;
            if &current != expected {
                let cur_digest = content_digest(&current);
                let exp = change
                    .baseline_digest
                    .clone()
                    .unwrap_or_else(|| content_digest(expected));
                return Err(PatchApplicationError::StaleBaseline(format!(
                    "{} changed since plan (was {exp}, now {cur_digest})",
                    change.resolved.relative_display
                )));
            }
            Ok(())
        }
    }
}

/// Ensure a single reserved directory under the trusted root is a real directory
/// (not a symlink). Creates it if missing via non-recursive `create_dir`.
pub(crate) fn ensure_reserved_dir(
    workspace_root: &Path,
    name: &str,
) -> PatchApplicationResult<PathBuf> {
    let path = workspace_root.join(name);
    match fs::symlink_metadata(&path) {
        Ok(meta) if meta.file_type().is_symlink() => Err(PatchApplicationError::SymlinkEscape(
            format!("reserved path is symlink: {name}"),
        )),
        Ok(meta) if meta.is_dir() => Ok(path),
        Ok(_) => Err(PatchApplicationError::UnsupportedFileType(format!(
            "reserved path is not a directory: {name}"
        ))),
        Err(e) if e.kind() == ErrorKind::NotFound => {
            fs::create_dir(&path).map_err(|e| {
                PatchApplicationError::Io(format!("create reserved dir {name}: {e}"))
            })?;
            let meta = fs::symlink_metadata(&path)
                .map_err(|e| PatchApplicationError::Io(format!("stat reserved dir {name}: {e}")))?;
            if meta.file_type().is_symlink() || !meta.is_dir() {
                return Err(PatchApplicationError::SymlinkEscape(format!(
                    "reserved path became unsafe after create: {name}"
                )));
            }
            Ok(path)
        }
        Err(e) => Err(PatchApplicationError::Io(format!(
            "stat reserved dir {name}: {e}"
        ))),
    }
}

fn prepare_call_dirs(
    staging_root: &Path,
    backup_root: &Path,
    journal_path: &Path,
    hooks: &ApplyHooks,
) -> PatchApplicationResult<()> {
    // Scanner + unique CallId must guarantee absence. Never delete prior evidence.
    // Probe *all* call paths before creating any, so a colliding journal cannot
    // leave newly created staging/backup behind.
    for (path, label, inject) in [
        (
            staging_root,
            "call staging",
            PathProbeInject::PrepareStaging,
        ),
        (backup_root, "call backup", PathProbeInject::PrepareBackup),
        (
            journal_path,
            "call journal",
            PathProbeInject::PrepareJournal,
        ),
    ] {
        match probe_path_nofollow(path, hooks, inject) {
            Ok(PathPresence::Absent) => {}
            Ok(PathPresence::Present) => {
                return Err(PatchApplicationError::FreezeRequired(format!(
                    "{label} already exists at {}; refuse to destroy prior evidence — freeze required",
                    path.display()
                )));
            }
            Err(msg) => {
                return Err(PatchApplicationError::FreezeRequired(format!(
                    "cannot prove {label} absent: {msg}"
                )));
            }
        }
    }

    // Track only directories this invocation successfully created. Never treat
    // AlreadyExists / concurrent paths as ours.
    let mut created_by_us: Vec<PathBuf> = Vec::new();

    for (path, label, mkdir_inject, restat_inject) in [
        (
            staging_root,
            "call staging",
            None,
            Some(PrepareCreateInject::StagingRestat),
        ),
        (
            backup_root,
            "call backup",
            Some(PrepareCreateInject::BackupMkdir),
            Some(PrepareCreateInject::BackupRestat),
        ),
    ] {
        if mkdir_inject.is_some() && hooks.prepare_create_inject == mkdir_inject {
            return finish_prepare_create_failure(
                &created_by_us,
                hooks,
                PatchApplicationError::Io(format!(
                    "injected mkdir failure for {label} after partial prepare"
                )),
            );
        }

        match fs::create_dir(path) {
            Ok(()) => {
                created_by_us.push(path.to_path_buf());
            }
            Err(e) if e.kind() == ErrorKind::AlreadyExists => {
                // Concurrent appearance — not ours; never remove it. Clean only
                // dirs we created earlier in this invocation.
                return finish_prepare_create_failure(
                    &created_by_us,
                    hooks,
                    PatchApplicationError::FreezeRequired(format!(
                        "{label} appeared during create at {}; freeze required",
                        path.display()
                    )),
                );
            }
            Err(e) => {
                return finish_prepare_create_failure(
                    &created_by_us,
                    hooks,
                    PatchApplicationError::Io(format!("mkdir {label}: {e}")),
                );
            }
        }

        if restat_inject.is_some() && hooks.prepare_create_inject == restat_inject {
            return finish_prepare_create_failure(
                &created_by_us,
                hooks,
                PatchApplicationError::Io(format!("injected post-create stat failure for {label}")),
            );
        }

        match fs::symlink_metadata(path) {
            Ok(meta) if meta.file_type().is_symlink() || !meta.is_dir() => {
                return finish_prepare_create_failure(
                    &created_by_us,
                    hooks,
                    PatchApplicationError::SymlinkEscape(format!("{label} unsafe after create")),
                );
            }
            Ok(_) => {}
            Err(e) => {
                return finish_prepare_create_failure(
                    &created_by_us,
                    hooks,
                    PatchApplicationError::Io(format!("restat {label}: {e}")),
                );
            }
        }
    }
    Ok(())
}

/// On prepare create/restat failure: remove only dirs this invocation created.
/// Proven clean → surface original error (Rejected for Io). Uncertain cleanup →
/// FreezeRequired (Unknown), never claiming clean Rejected with residuals.
fn finish_prepare_create_failure(
    created_by_us: &[PathBuf],
    hooks: &ApplyHooks,
    err: PatchApplicationError,
) -> PatchApplicationResult<()> {
    match clean_dirs_created_by_us(created_by_us, hooks) {
        Ok(()) => Err(err),
        Err(cleanup_msg) => Err(PatchApplicationError::FreezeRequired(format!(
            "{err}; prepare created-dir cleanup not proven: {cleanup_msg}"
        ))),
    }
}

/// Remove only empty dirs we created. Never `remove_dir_all` (could destroy
/// raced-in contents). Absence must be re-proven after each remove.
fn clean_dirs_created_by_us(created_by_us: &[PathBuf], hooks: &ApplyHooks) -> Result<(), String> {
    if hooks.fail_prepare_created_cleanup {
        return Err("injected prepare created-dir cleanup failure; freeze required".into());
    }
    for path in created_by_us.iter().rev() {
        match fs::remove_dir(path) {
            Ok(()) => {}
            Err(e) if e.kind() == ErrorKind::NotFound => {}
            Err(e) => {
                return Err(format!(
                    "remove created dir {}: {e}; freeze required",
                    path.display()
                ));
            }
        }
        match probe_path_nofollow(path, hooks, PathProbeInject::CleanupVerify) {
            Ok(PathPresence::Absent) => {}
            Ok(PathPresence::Present) => {
                return Err(format!(
                    "created dir still present after cleanup {}: freeze required",
                    path.display()
                ));
            }
            Err(msg) => {
                return Err(format!(
                    "created dir cleanup probe failed for {}: {msg}",
                    path.display()
                ));
            }
        }
    }
    Ok(())
}

fn stage_all(
    plan: &[PlannedChange],
    staging_root: &Path,
    hooks: &ApplyHooks,
) -> PatchApplicationResult<Vec<(usize, PathBuf)>> {
    if hooks.fail_stage_all {
        return Err(PatchApplicationError::Io(
            "injected stage_all failure".into(),
        ));
    }
    let mut out = Vec::new();
    for (idx, change) in plan.iter().enumerate() {
        match change.kind {
            ChangeKind::Delete => {}
            ChangeKind::Add | ChangeKind::Update => {
                let bytes = change
                    .candidate_bytes
                    .as_ref()
                    .ok_or_else(|| PatchApplicationError::Io("missing candidate bytes".into()))?;
                let expected = change
                    .candidate_digest
                    .as_ref()
                    .ok_or_else(|| PatchApplicationError::Io("missing candidate digest".into()))?;
                let stage_path = staging_root.join(format!("{idx}.staged"));
                {
                    let mut f = File::create(&stage_path).map_err(|e| {
                        PatchApplicationError::Io(format!("create staged file: {e}"))
                    })?;
                    f.write_all(bytes)
                        .map_err(|e| PatchApplicationError::Io(format!("write staged: {e}")))?;
                    f.sync_all()
                        .map_err(|e| PatchApplicationError::Io(format!("sync staged: {e}")))?;
                }
                let read_back = fs::read(&stage_path)
                    .map_err(|e| PatchApplicationError::Io(format!("read staged: {e}")))?;
                let got = content_digest(&read_back);
                if &got != expected {
                    return Err(PatchApplicationError::Io(format!(
                        "staged digest mismatch for {}: expected {expected}, got {got}",
                        change.resolved.relative_display
                    )));
                }
                out.push((idx, stage_path));
            }
        }
    }
    Ok(out)
}

fn staged_path_for(staged: &[(usize, PathBuf)], idx: usize) -> PatchApplicationResult<&Path> {
    staged
        .iter()
        .find(|(i, _)| *i == idx)
        .map(|(_, p)| p.as_path())
        .ok_or_else(|| PatchApplicationError::Io(format!("missing staged path for index {idx}")))
}

fn apply_add(
    change: &PlannedChange,
    staged: &[(usize, PathBuf)],
    idx: usize,
    journal: &mut Vec<JournalOp>,
    hooks: &ApplyHooks,
) -> PatchApplicationResult<TouchedFileEvidence> {
    let stage = staged_path_for(staged, idx)?;
    let bytes = fs::read(stage)
        .map_err(|e| PatchApplicationError::Io(format!("read staged for add: {e}")))?;

    // Exclusive create: never overwrite a target that appeared after preflight.
    let mut out = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&change.resolved.absolute)
        .map_err(|e| {
            if e.kind() == ErrorKind::AlreadyExists {
                PatchApplicationError::TargetExists(change.resolved.relative_display.clone())
            } else {
                PatchApplicationError::Io(format!(
                    "exclusive create {}: {e}",
                    change.resolved.relative_display
                ))
            }
        })?;

    // Register Created **before** write/sync so any later failure rolls back
    // via journal (clean remove → Rejected; uncertain → Unknown).
    journal.push(JournalOp::Created {
        target: change.resolved.absolute.clone(),
    });

    if hooks.fail_add_write_after_create {
        return Err(PatchApplicationError::Io(format!(
            "injected write failure after create for {}",
            change.resolved.relative_display
        )));
    }

    out.write_all(&bytes).map_err(|e| {
        PatchApplicationError::Io(format!(
            "write new {}: {e}",
            change.resolved.relative_display
        ))
    })?;

    if hooks.fail_add_sync_after_create {
        return Err(PatchApplicationError::Io(format!(
            "injected sync failure after create for {}",
            change.resolved.relative_display
        )));
    }

    out.sync_all().map_err(|e| {
        PatchApplicationError::Io(format!(
            "sync new {}: {e}",
            change.resolved.relative_display
        ))
    })?;

    Ok(TouchedFileEvidence {
        relative_path: change.resolved.relative_display.clone(),
        kind: ChangeKind::Add,
        diff_summary: change.diff_summary.clone(),
        before_digest: None,
        after_digest: change.candidate_digest.clone(),
    })
}

fn apply_update(
    change: &PlannedChange,
    staged: &[(usize, PathBuf)],
    idx: usize,
    backup_root: &Path,
    journal: &mut Vec<JournalOp>,
    hooks: &ApplyHooks,
) -> PatchApplicationResult<TouchedFileEvidence> {
    let stage = staged_path_for(staged, idx)?;
    let backup = backup_root.join(format!("{idx}.bak"));
    fs::copy(&change.resolved.absolute, &backup).map_err(|e| {
        PatchApplicationError::Io(format!("backup {}: {e}", change.resolved.relative_display))
    })?;
    let tmp = change
        .resolved
        .parent
        .join(format!(".harness-tmp-{idx}-{}", uuid_simple()));

    if hooks.fail_update_tmp_copy {
        // Leave a partial tmp so cleanup path is exercised.
        let _ = fs::write(&tmp, b"partial-tmp");
        return match prove_remove_file(&tmp, hooks, hooks.fail_update_tmp_cleanup) {
            Ok(()) => Err(PatchApplicationError::Io(format!(
                "injected stage-copy tmp failure for {}",
                change.resolved.relative_display
            ))),
            Err(msg) => Err(PatchApplicationError::FreezeRequired(msg)),
        };
    }

    if let Err(e) = fs::copy(stage, &tmp) {
        return match prove_remove_file(&tmp, hooks, false) {
            Ok(()) => Err(PatchApplicationError::Io(format!(
                "stage-copy tmp for {}: {e}",
                change.resolved.relative_display
            ))),
            Err(msg) => Err(PatchApplicationError::FreezeRequired(format!(
                "stage-copy failed for {} and tmp cleanup not proven: {msg}",
                change.resolved.relative_display
            ))),
        };
    }

    if let Err(e) = fs::rename(&tmp, &change.resolved.absolute) {
        return match prove_remove_file(&tmp, hooks, hooks.fail_update_tmp_cleanup) {
            Ok(()) => Err(PatchApplicationError::Io(format!(
                "replace {}: {e}",
                change.resolved.relative_display
            ))),
            Err(msg) => Err(PatchApplicationError::FreezeRequired(format!(
                "replace failed for {} and tmp cleanup not proven: {msg}",
                change.resolved.relative_display
            ))),
        };
    }

    journal.push(JournalOp::Replaced {
        target: change.resolved.absolute.clone(),
        backup,
    });
    Ok(TouchedFileEvidence {
        relative_path: change.resolved.relative_display.clone(),
        kind: ChangeKind::Update,
        diff_summary: change.diff_summary.clone(),
        before_digest: change.baseline_digest.clone(),
        after_digest: change.candidate_digest.clone(),
    })
}

/// Remove `path` if present; `NotFound` is success. Any other error, or an
/// injected cleanup failure, is not proven clean.
fn prove_remove_file(path: &Path, hooks: &ApplyHooks, inject_fail: bool) -> Result<(), String> {
    if inject_fail {
        return Err(format!(
            "injected tmp cleanup failure for {}; freeze required",
            path.display()
        ));
    }
    match fs::remove_file(path) {
        Ok(()) => {}
        Err(e) if e.kind() == ErrorKind::NotFound => {}
        Err(e) => {
            return Err(format!(
                "tmp cleanup remove_file {}: {e}; freeze required",
                path.display()
            ));
        }
    }
    match probe_path_nofollow(path, hooks, PathProbeInject::CleanupVerify) {
        Ok(PathPresence::Absent) => Ok(()),
        Ok(PathPresence::Present) => Err(format!(
            "tmp still present after cleanup {}: freeze required",
            path.display()
        )),
        Err(msg) => Err(format!(
            "tmp cleanup presence probe failed for {}: {msg}",
            path.display()
        )),
    }
}

fn apply_delete(
    change: &PlannedChange,
    backup_root: &Path,
    journal: &mut Vec<JournalOp>,
) -> PatchApplicationResult<TouchedFileEvidence> {
    let backup = backup_root.join(format!(
        "{}.bak",
        change.resolved.relative_display.replace('/', "__")
    ));
    fs::copy(&change.resolved.absolute, &backup).map_err(|e| {
        PatchApplicationError::Io(format!(
            "backup delete {}: {e}",
            change.resolved.relative_display
        ))
    })?;
    fs::remove_file(&change.resolved.absolute).map_err(|e| {
        PatchApplicationError::Io(format!("delete {}: {e}", change.resolved.relative_display))
    })?;
    journal.push(JournalOp::Deleted {
        target: change.resolved.absolute.clone(),
        backup,
    });
    Ok(TouchedFileEvidence {
        relative_path: change.resolved.relative_display.clone(),
        kind: ChangeKind::Delete,
        diff_summary: change.diff_summary.clone(),
        before_digest: change.baseline_digest.clone(),
        after_digest: None,
    })
}

fn rollback(journal: &[JournalOp], hooks: &ApplyHooks) -> Result<(), String> {
    for (i, op) in journal.iter().enumerate().rev() {
        if hooks.fail_rollback_at == Some(i) {
            return Err(format!(
                "injected rollback failure at journal index {i}; freeze required"
            ));
        }
        match op {
            JournalOp::Created { target } => {
                match probe_path_nofollow(target, hooks, PathProbeInject::RollbackTarget) {
                    Ok(PathPresence::Present) => {
                        fs::remove_file(target).map_err(|e| {
                            format!(
                                "rollback delete created {}: {e}; freeze required",
                                target.display()
                            )
                        })?;
                    }
                    Ok(PathPresence::Absent) => {}
                    Err(msg) => {
                        return Err(format!(
                            "rollback target probe failed for {}: {msg}",
                            target.display()
                        ));
                    }
                }
            }
            JournalOp::Replaced { target, backup } => {
                fs::copy(backup, target).map_err(|e| {
                    format!(
                        "rollback restore {}: {e}; freeze required",
                        target.display()
                    )
                })?;
            }
            JournalOp::Deleted { target, backup } => {
                if let Some(parent) = target.parent() {
                    match probe_path_nofollow(parent, hooks, PathProbeInject::RollbackTarget) {
                        Ok(PathPresence::Present) => {}
                        Ok(PathPresence::Absent) => {
                            return Err(format!(
                                "rollback recreate {}: parent missing; freeze required",
                                target.display()
                            ));
                        }
                        Err(msg) => {
                            return Err(format!(
                                "rollback parent probe failed for {}: {msg}",
                                target.display()
                            ));
                        }
                    }
                }
                fs::copy(backup, target).map_err(|e| {
                    format!(
                        "rollback undelete {}: {e}; freeze required",
                        target.display()
                    )
                })?;
            }
        }
    }
    for op in journal {
        if let JournalOp::Created { target } = op {
            match probe_path_nofollow(target, hooks, PathProbeInject::RollbackTarget) {
                Ok(PathPresence::Absent) => {}
                Ok(PathPresence::Present) => {
                    return Err(format!(
                        "rollback incomplete: {} still exists; freeze required",
                        target.display()
                    ));
                }
                Err(msg) => {
                    return Err(format!(
                        "rollback verify probe failed for {}: {msg}",
                        target.display()
                    ));
                }
            }
        }
    }
    Ok(())
}

fn write_journal_header(path: &Path, call_id: &str, n: usize) -> PatchApplicationResult<()> {
    let mut f = OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(path)
        .map_err(|e| PatchApplicationError::Io(format!("open journal: {e}")))?;
    writeln!(f, "IN_PROGRESS call_id={call_id} files={n}")
        .map_err(|e| PatchApplicationError::Io(format!("write journal: {e}")))?;
    f.sync_all()
        .map_err(|e| PatchApplicationError::Io(format!("sync journal: {e}")))?;
    Ok(())
}

fn append_journal(path: &Path, line: &str) -> PatchApplicationResult<()> {
    let mut f = OpenOptions::new()
        .create(true)
        .append(true)
        .open(path)
        .map_err(|e| PatchApplicationError::Io(format!("append journal: {e}")))?;
    f.write_all(line.as_bytes())
        .map_err(|e| PatchApplicationError::Io(format!("append journal: {e}")))?;
    f.sync_all()
        .map_err(|e| PatchApplicationError::Io(format!("sync journal: {e}")))?;
    Ok(())
}

/// Fail-closed cleanup: every artifact must be gone or already absent.
fn cleanup_artifacts_strict(
    staging_root: &Path,
    backup_root: &Path,
    journal_path: &Path,
    hooks: &ApplyHooks,
) -> Result<(), String> {
    if hooks.fail_cleanup_artifacts {
        return Err("injected cleanup_artifacts failure; freeze required".into());
    }
    remove_dir_all_proven(staging_root, "staging", hooks)?;
    remove_dir_all_proven(backup_root, "backup", hooks)?;
    match fs::remove_file(journal_path) {
        Ok(()) => {}
        Err(e) if e.kind() == ErrorKind::NotFound => {}
        Err(e) => {
            return Err(format!(
                "cleanup journal {}: {e}; freeze required",
                journal_path.display()
            ));
        }
    }
    match probe_path_nofollow(journal_path, hooks, PathProbeInject::CleanupVerify) {
        Ok(PathPresence::Absent) => Ok(()),
        Ok(PathPresence::Present) => Err(format!(
            "journal still present after cleanup {}; freeze required",
            journal_path.display()
        )),
        Err(msg) => Err(format!(
            "journal cleanup presence probe failed for {}: {msg}",
            journal_path.display()
        )),
    }
}

fn remove_dir_all_proven(path: &Path, label: &str, hooks: &ApplyHooks) -> Result<(), String> {
    match fs::remove_dir_all(path) {
        Ok(()) => {}
        Err(e) if e.kind() == ErrorKind::NotFound => {}
        Err(e) => {
            return Err(format!(
                "cleanup {label} {}: {e}; freeze required",
                path.display()
            ));
        }
    }
    match probe_path_nofollow(path, hooks, PathProbeInject::CleanupVerify) {
        Ok(PathPresence::Absent) => Ok(()),
        Ok(PathPresence::Present) => Err(format!(
            "{label} still present after cleanup {}; freeze required",
            path.display()
        )),
        Err(msg) => Err(format!(
            "{label} cleanup presence probe failed for {}: {msg}",
            path.display()
        )),
    }
}

fn uuid_simple() -> String {
    uuid::Uuid::new_v4().simple().to_string()
}

#[allow(dead_code)]
pub fn digest_file(path: &Path) -> PatchApplicationResult<String> {
    let bytes = fs::read(path).map_err(|e| PatchApplicationError::Io(e.to_string()))?;
    match std::str::from_utf8(&bytes) {
        Ok(s) => Ok(text_digest(s)),
        Err(_) => Ok(content_digest(&bytes)),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::types::PatchStatus;

    #[test]
    fn rejects_traversing_call_ids() {
        assert!(validate_opaque_call_id("../evil").is_err());
        assert!(validate_opaque_call_id("a/b").is_err());
        assert!(validate_opaque_call_id("a.b").is_err());
        assert!(validate_opaque_call_id("patch_ok-1").is_ok());
    }

    #[test]
    fn unknown_status_sets_freeze_flag() {
        let r = PatchResult::unknown("c".into(), "x");
        assert_eq!(r.status, PatchStatus::Unknown);
        assert!(r.freeze_required);
    }
}
