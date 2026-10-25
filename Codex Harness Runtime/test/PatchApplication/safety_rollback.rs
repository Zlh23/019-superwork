use std::fs;
use std::os::unix::fs::symlink;
use std::path::Path;

use crate::*;
use tempfile::tempdir;

fn write(root: &Path, rel: &str, body: &str) {
    let p = root.join(rel);
    if let Some(parent) = p.parent() {
        fs::create_dir_all(parent).unwrap();
    }
    fs::write(p, body).unwrap();
}

fn auth() -> TrustedApplyAuth {
    TrustedApplyAuth::from_durable_intent(CallId::mint()).expect("mint auth")
}

fn apply(s: &PatchApplicationService, patch: &str) -> PatchResult {
    s.apply_authorized(
        &auth(),
        &PatchInput {
            patch: patch.into(),
        },
    )
}

fn apply_with(s: &PatchApplicationService, a: &TrustedApplyAuth, patch: &str) -> PatchResult {
    s.apply_authorized(
        a,
        &PatchInput {
            patch: patch.into(),
        },
    )
}

#[test]
fn controlled_replacement_failure_rolls_back() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    write(root, "a.txt", "A0\n");
    write(root, "b.txt", "B0\n");
    write(root, "c.txt", "C0\n");

    let patch = "*** Begin Patch\n\
*** Update File: a.txt\n\
@@\n\
-A0\n\
+A1\n\
*** Update File: b.txt\n\
@@\n\
-B0\n\
+B1\n\
*** Update File: c.txt\n\
@@\n\
-C0\n\
+C1\n\
*** End Patch\n";

    let s = PatchApplicationService::with_trusted_root(root).with_fail_after_replacements(1);
    let result = apply(&s, patch);
    assert_eq!(result.status, PatchStatus::Rejected);
    assert!(!result.freeze_required);
    assert!(result
        .error
        .as_deref()
        .unwrap_or("")
        .contains("rolled back"));

    assert_eq!(fs::read_to_string(root.join("a.txt")).unwrap(), "A0\n");
    assert_eq!(fs::read_to_string(root.join("b.txt")).unwrap(), "B0\n");
    assert_eq!(fs::read_to_string(root.join("c.txt")).unwrap(), "C0\n");
}

#[test]
fn uncertain_rollback_preserves_evidence_and_freeze_marker() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    write(root, "a.txt", "A0\n");
    write(root, "b.txt", "B0\n");

    let patch = "*** Begin Patch\n\
*** Update File: a.txt\n\
@@\n\
-A0\n\
+A1\n\
*** Update File: b.txt\n\
@@\n\
-B0\n\
+B1\n\
*** End Patch\n";

    let s = PatchApplicationService::with_trusted_root(root)
        .with_fail_after_replacements(1)
        .with_fail_rollback_at(0);
    let result = apply(&s, patch);
    assert_eq!(result.status, PatchStatus::Unknown);
    assert!(result.freeze_required);

    let journal_dir = root.join(".harness-patch-journal");
    assert!(
        journal_dir.join("WORKSPACE_FREEZE").is_file(),
        "freeze marker must remain"
    );
    let journals: Vec<_> = fs::read_dir(&journal_dir)
        .unwrap()
        .filter_map(|e| e.ok())
        .filter(|e| e.file_name().to_string_lossy().ends_with(".journal"))
        .collect();
    assert!(!journals.is_empty(), "journal must be preserved on Unknown");
    let backups: Vec<_> = fs::read_dir(&journal_dir)
        .unwrap()
        .filter_map(|e| e.ok())
        .filter(|e| e.file_name().to_string_lossy().ends_with(".backup"))
        .collect();
    assert!(
        !backups.is_empty(),
        "backup dir must be preserved on Unknown"
    );

    let blocked = apply(
        &PatchApplicationService::with_trusted_root(root),
        "*** Begin Patch\n*** Add File: z.txt\n+z\n*** End Patch\n",
    );
    assert_eq!(blocked.status, PatchStatus::Unknown);
    assert!(blocked.freeze_required);
    assert!(!root.join("z.txt").exists());
}

#[test]
fn unfinished_journal_for_other_call_id_blocks_new_apply() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    fs::create_dir_all(root.join(".harness-patch-journal")).unwrap();
    fs::write(
        root.join(".harness-patch-journal")
            .join("patch_oldsession.journal"),
        "IN_PROGRESS call_id=patch_oldsession files=2\n",
    )
    .unwrap();

    let result = apply(
        &PatchApplicationService::with_trusted_root(root),
        "*** Begin Patch\n*** Add File: x.txt\n+hi\n*** End Patch\n",
    );
    assert_eq!(result.status, PatchStatus::Unknown);
    assert!(result.freeze_required);
    assert!(!root.join("x.txt").exists());
    assert!(result
        .error
        .as_deref()
        .unwrap_or("")
        .contains("unfinished journal"));
}

#[test]
fn reserved_journal_symlink_rejected() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    let outside = tempdir().unwrap();
    symlink(outside.path(), root.join(".harness-patch-journal")).unwrap();
    write(root, "a.txt", "a\n");

    let result = apply(
        &PatchApplicationService::with_trusted_root(root),
        "*** Begin Patch\n*** Update File: a.txt\n@@\n-a\n+b\n*** End Patch\n",
    );
    assert!(
        result.status == PatchStatus::Rejected || result.status == PatchStatus::Unknown,
        "symlink reserved path must not proceed: {:?}",
        result
    );
    assert_eq!(fs::read_to_string(root.join("a.txt")).unwrap(), "a\n");
}

#[test]
fn reserved_staging_symlink_rejected() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    let outside = tempdir().unwrap();
    symlink(outside.path(), root.join(".harness-patch-staging")).unwrap();
    write(root, "a.txt", "a\n");

    let result = apply(
        &PatchApplicationService::with_trusted_root(root),
        "*** Begin Patch\n*** Update File: a.txt\n@@\n-a\n+b\n*** End Patch\n",
    );
    assert!(
        result.status == PatchStatus::Rejected || result.status == PatchStatus::Unknown,
        "{result:?}"
    );
    assert_eq!(fs::read_to_string(root.join("a.txt")).unwrap(), "a\n");
}

#[test]
fn add_does_not_overwrite_target_appearing_after_preflight() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    let patch = "*** Begin Patch\n*** Add File: race.txt\n+from-patch\n*** End Patch\n";
    let s = PatchApplicationService::with_trusted_root(root);

    let preview = s
        .preview_patches(&PatchInput {
            patch: patch.into(),
        })
        .expect("preview while absent");
    assert_eq!(preview.files[0].kind, ChangeKind::Add);

    fs::write(root.join("race.txt"), "attacker\n").unwrap();

    let result = apply(&s, patch);
    assert_eq!(result.status, PatchStatus::Rejected);
    assert_eq!(
        fs::read_to_string(root.join("race.txt")).unwrap(),
        "attacker\n",
        "must not overwrite raced-in file"
    );
}

#[test]
fn opaque_call_id_validation_blocks_traversal() {
    assert!(validate_opaque_call_id("../x").is_err());
    assert!(validate_opaque_call_id("a/b").is_err());
    assert!(validate_opaque_call_id("..").is_err());
    assert!(validate_opaque_call_id("patch_abc-123").is_ok());
    assert!(CallId::try_from_trusted("../evil").is_err());
    assert!(CallId::try_from_trusted("patch_ok").is_ok());
}

#[test]
fn multi_file_success_is_all_applied() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    write(root, "a.txt", "1\n");
    write(root, "b.txt", "2\n");
    let patch = "*** Begin Patch\n\
*** Update File: a.txt\n\
@@\n\
-1\n\
+11\n\
*** Update File: b.txt\n\
@@\n\
-2\n\
+22\n\
*** End Patch\n";
    let result = apply(&PatchApplicationService::with_trusted_root(root), patch);
    assert_eq!(result.status, PatchStatus::Applied);
    assert_eq!(fs::read_to_string(root.join("a.txt")).unwrap(), "11\n");
    assert_eq!(fs::read_to_string(root.join("b.txt")).unwrap(), "22\n");
}

#[test]
fn classify_workspace_reports_freeze_marker() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    fs::create_dir_all(root.join(".harness-patch-journal")).unwrap();
    fs::write(
        root.join(".harness-patch-journal").join("WORKSPACE_FREEZE"),
        "call_id=x detail=test\n",
    )
    .unwrap();
    let op_id = CallId::mint();
    let blocked =
        classify_workspace_transaction_state(root, op_id.as_str(), &ApplyHooks::default())
            .expect("blocked");
    assert_eq!(blocked.status, PatchStatus::Unknown);
    assert!(blocked.freeze_required);
    assert_eq!(blocked.call_id, op_id.as_str());
}

#[test]
fn add_write_failure_after_create_clean_rollback() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    let patch = "*** Begin Patch\n*** Add File: new.txt\n+body\n*** End Patch\n";
    let s = PatchApplicationService::with_trusted_root(root).with_fail_add_write_after_create();
    let result = apply(&s, patch);
    assert_eq!(result.status, PatchStatus::Rejected);
    assert!(!result.freeze_required);
    assert!(result
        .error
        .as_deref()
        .unwrap_or("")
        .contains("rolled back"));
    assert!(
        !root.join("new.txt").exists(),
        "partial add must be removed on clean rollback"
    );
}

#[test]
fn add_sync_failure_after_create_clean_rollback() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    let patch = "*** Begin Patch\n*** Add File: new2.txt\n+body\n*** End Patch\n";
    let s = PatchApplicationService::with_trusted_root(root).with_fail_add_sync_after_create();
    let result = apply(&s, patch);
    assert_eq!(result.status, PatchStatus::Rejected);
    assert!(!result.freeze_required);
    assert!(!root.join("new2.txt").exists());
}

#[test]
fn add_write_failure_uncertain_rollback_freezes() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    let patch = "*** Begin Patch\n*** Add File: stuck.txt\n+body\n*** End Patch\n";
    let s = PatchApplicationService::with_trusted_root(root)
        .with_fail_add_write_after_create()
        .with_fail_rollback_at(0);
    let result = apply(&s, patch);
    assert_eq!(result.status, PatchStatus::Unknown);
    assert!(result.freeze_required);
    assert!(root
        .join(".harness-patch-journal")
        .join("WORKSPACE_FREEZE")
        .is_file());
    let journal_dir = root.join(".harness-patch-journal");
    let journals: Vec<_> = fs::read_dir(&journal_dir)
        .unwrap()
        .filter_map(|e| e.ok())
        .filter(|e| e.file_name().to_string_lossy().ends_with(".journal"))
        .collect();
    assert!(!journals.is_empty());
}

#[test]
fn scan_inject_journal_read_dir_fail_closed_with_op_id() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    fs::create_dir_all(root.join(".harness-patch-journal")).unwrap();
    fs::write(
        root.join(".harness-patch-journal")
            .join("patch_seed.journal"),
        "COMPLETE\n",
    )
    .unwrap();
    write(root, "a.txt", "a\n");

    let a = auth();
    let s = PatchApplicationService::with_trusted_root(root)
        .with_scan_inject(ScanInject::JournalReadDir);
    let result = apply_with(
        &s,
        &a,
        "*** Begin Patch\n*** Update File: a.txt\n@@\n-a\n+b\n*** End Patch\n",
    );
    assert_eq!(result.status, PatchStatus::Unknown);
    assert!(result.freeze_required);
    assert_eq!(result.call_id, a.call_id().as_str());
    assert!(result
        .error
        .as_deref()
        .unwrap_or("")
        .contains("journal read_dir"));
}

#[test]
fn scan_inject_journal_file_read_fail_closed() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    fs::create_dir_all(root.join(".harness-patch-journal")).unwrap();
    fs::write(
        root.join(".harness-patch-journal")
            .join("patch_seed.journal"),
        "COMPLETE\n",
    )
    .unwrap();

    let call_id = CallId::mint();
    let result = classify_workspace_transaction_state(
        root,
        call_id.as_str(),
        &ApplyHooks {
            scan_inject: Some(ScanInject::JournalFileRead),
            ..ApplyHooks::default()
        },
    )
    .expect("blocked");
    assert_eq!(result.status, PatchStatus::Unknown);
    assert_eq!(result.call_id, call_id.as_str());
    assert!(result
        .error
        .as_deref()
        .unwrap_or("")
        .contains("journal file read"));
}

#[test]
fn scan_inject_staging_read_dir_fail_closed() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    fs::create_dir_all(root.join(".harness-patch-staging")).unwrap();
    fs::create_dir_all(root.join(".harness-patch-staging").join("leftover")).unwrap();

    let call_id = CallId::mint();
    let result = classify_workspace_transaction_state(
        root,
        call_id.as_str(),
        &ApplyHooks {
            scan_inject: Some(ScanInject::StagingReadDir),
            ..ApplyHooks::default()
        },
    )
    .expect("blocked");
    assert_eq!(result.call_id, call_id.as_str());
    assert!(result
        .error
        .as_deref()
        .unwrap_or("")
        .contains("staging read_dir"));
}

#[test]
fn update_tmp_copy_failure_cleans_temp() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    write(root, "a.txt", "A0\n");
    let patch = "*** Begin Patch\n*** Update File: a.txt\n@@\n-A0\n+A1\n*** End Patch\n";
    let s = PatchApplicationService::with_trusted_root(root).with_fail_update_tmp_copy();
    let result = apply(&s, patch);
    assert_eq!(result.status, PatchStatus::Rejected);
    assert!(!result.freeze_required);
    assert_eq!(fs::read_to_string(root.join("a.txt")).unwrap(), "A0\n");
    let leftovers: Vec<_> = fs::read_dir(root)
        .unwrap()
        .filter_map(|e| e.ok())
        .filter(|e| e.file_name().to_string_lossy().starts_with(".harness-tmp-"))
        .collect();
    assert!(leftovers.is_empty(), "tmp must be cleaned: {leftovers:?}");
}

#[test]
fn update_tmp_cleanup_unproven_returns_unknown() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    write(root, "a.txt", "A0\n");
    let patch = "*** Begin Patch\n*** Update File: a.txt\n@@\n-A0\n+A1\n*** End Patch\n";
    let s = PatchApplicationService::with_trusted_root(root)
        .with_fail_update_tmp_copy()
        .with_fail_update_tmp_cleanup();
    let result = apply(&s, patch);
    assert_eq!(result.status, PatchStatus::Unknown);
    assert!(result.freeze_required);
    assert!(root
        .join(".harness-patch-journal")
        .join("WORKSPACE_FREEZE")
        .is_file());
}

#[test]
fn cleanup_artifacts_failure_fail_closed_unknown() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    write(root, "a.txt", "1\n");
    let patch = "*** Begin Patch\n*** Update File: a.txt\n@@\n-1\n+2\n*** End Patch\n";
    let s = PatchApplicationService::with_trusted_root(root).with_fail_cleanup_artifacts();
    let result = apply(&s, patch);
    assert_eq!(result.status, PatchStatus::Unknown);
    assert!(result.freeze_required);
    assert!(result.error.as_deref().unwrap_or("").contains("cleanup"));
}

#[test]
fn trusted_auth_same_call_id_after_durable_intent() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    write(root, "a.txt", "old\n");

    let call_id = CallId::mint();
    // Crate-only capability: stands in for Ticketing Intent durability proof.
    let a = TrustedApplyAuth::from_durable_intent(call_id.clone()).unwrap();
    assert_eq!(a.call_id().as_str(), call_id.as_str());

    let result = apply_with(
        &PatchApplicationService::with_trusted_root(root),
        &a,
        "*** Begin Patch\n*** Update File: a.txt\n@@\n-old\n+new\n*** End Patch\n",
    );
    assert_eq!(result.status, PatchStatus::Applied);
    assert_eq!(result.call_id, call_id.as_str());
    assert_eq!(fs::read_to_string(root.join("a.txt")).unwrap(), "new\n");
}

#[test]
fn model_patch_input_rejects_caller_selected_call_id() {
    let err = serde_json::from_str::<PatchInput>(
        r#"{"patch":"*** Begin Patch\n*** End Patch\n","call_id":"evil"}"#,
    );
    assert!(err.is_err(), "model must not supply call_id: {err:?}");

    let ok = serde_json::from_str::<PatchInput>(r#"{"patch":"x"}"#).unwrap();
    assert_eq!(ok.patch, "x");
}

#[test]
fn untrusted_call_id_rejected_at_auth_boundary() {
    assert!(CallId::try_from_trusted("../escape").is_err());
    assert!(CallId::try_from_trusted("a/b").is_err());
    assert!(TrustedApplyAuth::from_durable_intent(CallId::try_from_trusted("ok").unwrap()).is_ok());
}

#[test]
fn freeze_marker_stat_failure_fail_closed() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    fs::create_dir_all(root.join(".harness-patch-journal")).unwrap();
    let call_id = CallId::mint();
    let blocked = classify_workspace_transaction_state(
        root,
        call_id.as_str(),
        &ApplyHooks {
            path_probe_inject: Some(PathProbeInject::FreezeMarker),
            ..ApplyHooks::default()
        },
    )
    .expect("blocked");
    assert_eq!(blocked.status, PatchStatus::Unknown);
    assert_eq!(blocked.call_id, call_id.as_str());
    assert!(blocked
        .error
        .as_deref()
        .unwrap_or("")
        .contains("freeze marker probe"));
}

#[test]
fn cleanup_verify_stat_failure_fail_closed() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    write(root, "a.txt", "1\n");
    let patch = "*** Begin Patch\n*** Update File: a.txt\n@@\n-1\n+2\n*** End Patch\n";
    let s = PatchApplicationService::with_trusted_root(root)
        .with_path_probe_inject(PathProbeInject::CleanupVerify);
    let result = apply(&s, patch);
    assert_eq!(result.status, PatchStatus::Unknown);
    assert!(result.freeze_required);
    assert!(
        result
            .error
            .as_deref()
            .unwrap_or("")
            .contains("probe failed")
            || result.error.as_deref().unwrap_or("").contains("cleanup")
    );
}

#[test]
fn rollback_target_stat_failure_fail_closed() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    let patch = "*** Begin Patch\n*** Add File: r.txt\n+x\n*** End Patch\n";
    let s = PatchApplicationService::with_trusted_root(root)
        .with_fail_add_write_after_create()
        .with_path_probe_inject(PathProbeInject::RollbackTarget);
    let result = apply(&s, patch);
    assert_eq!(result.status, PatchStatus::Unknown);
    assert!(result.freeze_required);
    assert!(
        result.error.as_deref().unwrap_or("").contains("rollback")
            || result
                .error
                .as_deref()
                .unwrap_or("")
                .contains("probe failed")
    );
}

#[test]
fn prepare_existing_staging_dir_not_deleted() {
    let dir = tempdir().unwrap();
    let staging = dir.path().join("call_staging");
    let backup = dir.path().join("call_backup");
    let journal = dir.path().join("call.journal");
    fs::create_dir(&staging).unwrap();
    let evidence = staging.join("PRIOR_EVIDENCE");
    fs::write(&evidence, "keep-me").unwrap();

    let err = crate::apply::prepare_call_dirs_for_test(
        &staging,
        &backup,
        &journal,
        &ApplyHooks::default(),
    )
    .expect_err("must refuse existing staging");
    assert!(matches!(err, PatchApplicationError::FreezeRequired(_)));
    assert_eq!(
        fs::read_to_string(&evidence).unwrap(),
        "keep-me",
        "prior staging evidence must not be deleted"
    );
}

#[test]
fn prepare_existing_journal_file_not_deleted() {
    let dir = tempdir().unwrap();
    let staging = dir.path().join("s");
    let backup = dir.path().join("b");
    let journal = dir.path().join("j.journal");
    fs::write(&journal, "PRIOR_JOURNAL").unwrap();

    let err = crate::apply::prepare_call_dirs_for_test(
        &staging,
        &backup,
        &journal,
        &ApplyHooks::default(),
    )
    .expect_err("must refuse existing journal");
    assert!(matches!(err, PatchApplicationError::FreezeRequired(_)));
    assert_eq!(fs::read_to_string(&journal).unwrap(), "PRIOR_JOURNAL");
    assert!(
        !staging.exists(),
        "must not create staging after journal block"
    );
}

#[test]
fn prepare_injected_metadata_error_fail_closed_no_delete() {
    let dir = tempdir().unwrap();
    let staging = dir.path().join("s");
    let backup = dir.path().join("b");
    let journal = dir.path().join("j.journal");
    fs::create_dir(&staging).unwrap();
    fs::write(staging.join("EVIDENCE"), "x").unwrap();

    let err = crate::apply::prepare_call_dirs_for_test(
        &staging,
        &backup,
        &journal,
        &ApplyHooks {
            path_probe_inject: Some(PathProbeInject::PrepareStaging),
            ..ApplyHooks::default()
        },
    )
    .expect_err("stat inject");
    assert!(matches!(err, PatchApplicationError::FreezeRequired(_)));
    assert!(err.to_string().contains("cannot prove"));
    assert_eq!(fs::read_to_string(staging.join("EVIDENCE")).unwrap(), "x");
}

#[test]
fn prepare_backup_mkdir_failure_cleans_our_staging() {
    let dir = tempdir().unwrap();
    let staging = dir.path().join("s");
    let backup = dir.path().join("b");
    let journal = dir.path().join("j.journal");

    let err = crate::apply::prepare_call_dirs_for_test(
        &staging,
        &backup,
        &journal,
        &ApplyHooks {
            prepare_create_inject: Some(PrepareCreateInject::BackupMkdir),
            ..ApplyHooks::default()
        },
    )
    .expect_err("backup mkdir inject");
    assert!(
        matches!(err, PatchApplicationError::Io(_)),
        "clean prepare failure after our staging cleanup: {err:?}"
    );
    assert!(
        !staging.exists(),
        "staging we created must be removed on clean prepare failure"
    );
    assert!(!backup.exists());
}

#[test]
fn prepare_backup_mkdir_cleanup_unproven_is_unknown_not_rejected_with_residue() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    write(root, "a.txt", "1\n");
    let patch = "*** Begin Patch\n*** Update File: a.txt\n@@\n-1\n+2\n*** End Patch\n";
    let s = PatchApplicationService::with_trusted_root(root)
        .with_prepare_create_inject(PrepareCreateInject::BackupMkdir)
        .with_fail_prepare_created_cleanup();
    let result = apply(&s, patch);
    assert_eq!(
        result.status,
        PatchStatus::Unknown,
        "uncertain prepare cleanup must not be Rejected: {result:?}"
    );
    assert!(result.freeze_required);
    assert!(root
        .join(".harness-patch-journal")
        .join("WORKSPACE_FREEZE")
        .is_file());
    // Our partial staging may remain as evidence — never Rejected+leftover.
    let staging_parent = root.join(".harness-patch-staging");
    if staging_parent.is_dir() {
        let leftovers: Vec<_> = fs::read_dir(&staging_parent)
            .unwrap()
            .filter_map(|e| e.ok())
            .collect();
        assert!(
            !leftovers.is_empty(),
            "uncertain cleanup should preserve created staging evidence"
        );
    }
}

#[test]
fn prepare_backup_mkdir_failure_apply_rejects_without_residue() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    write(root, "a.txt", "1\n");
    let patch = "*** Begin Patch\n*** Update File: a.txt\n@@\n-1\n+2\n*** End Patch\n";
    let s = PatchApplicationService::with_trusted_root(root)
        .with_prepare_create_inject(PrepareCreateInject::BackupMkdir);
    let result = apply(&s, patch);
    assert_eq!(result.status, PatchStatus::Rejected);
    assert!(!result.freeze_required);
    let staging_parent = root.join(".harness-patch-staging");
    if staging_parent.is_dir() {
        let leftovers: Vec<_> = fs::read_dir(&staging_parent)
            .unwrap()
            .filter_map(|e| e.ok())
            .collect();
        assert!(
            leftovers.is_empty(),
            "Rejected prepare must leave no call staging residue: {leftovers:?}"
        );
    }
    let journal_parent = root.join(".harness-patch-journal");
    if journal_parent.is_dir() {
        let leftovers: Vec<_> = fs::read_dir(&journal_parent)
            .unwrap()
            .filter_map(|e| e.ok())
            .filter(|e| {
                let n = e.file_name();
                let n = n.to_string_lossy();
                n.ends_with(".backup") || n.ends_with(".journal")
            })
            .collect();
        assert!(
            leftovers.is_empty(),
            "Rejected prepare must leave no call journal/backup residue: {leftovers:?}"
        );
    }
}

#[test]
fn prepare_staging_restat_failure_cleans_our_staging() {
    let dir = tempdir().unwrap();
    let staging = dir.path().join("s");
    let backup = dir.path().join("b");
    let journal = dir.path().join("j.journal");

    let err = crate::apply::prepare_call_dirs_for_test(
        &staging,
        &backup,
        &journal,
        &ApplyHooks {
            prepare_create_inject: Some(PrepareCreateInject::StagingRestat),
            ..ApplyHooks::default()
        },
    )
    .expect_err("staging restat inject");
    assert!(matches!(err, PatchApplicationError::Io(_)), "{err:?}");
    assert!(
        !staging.exists(),
        "staging created by us must be cleaned after restat failure"
    );
    assert!(!backup.exists());
}

#[test]
fn prepare_staging_restat_cleanup_unproven_unknown() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    write(root, "a.txt", "1\n");
    let patch = "*** Begin Patch\n*** Update File: a.txt\n@@\n-1\n+2\n*** End Patch\n";
    let s = PatchApplicationService::with_trusted_root(root)
        .with_prepare_create_inject(PrepareCreateInject::StagingRestat)
        .with_fail_prepare_created_cleanup();
    let result = apply(&s, patch);
    assert_ne!(
        result.status,
        PatchStatus::Rejected,
        "must not Rejected with possible residual staging: {result:?}"
    );
    assert_eq!(result.status, PatchStatus::Unknown);
    assert!(result.freeze_required);
}

#[test]
fn orphan_backup_dir_blocks_as_unknown() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    fs::create_dir_all(
        root.join(".harness-patch-journal")
            .join("patch_orphan.backup"),
    )
    .unwrap();
    let call_id = CallId::mint();
    let blocked =
        classify_workspace_transaction_state(root, call_id.as_str(), &ApplyHooks::default())
            .expect("blocked");
    assert_eq!(blocked.status, PatchStatus::Unknown);
    assert!(blocked
        .error
        .as_deref()
        .unwrap_or("")
        .contains("orphan backup"));
}

#[test]
fn regular_staging_file_blocks_as_unknown() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    fs::create_dir_all(root.join(".harness-patch-staging")).unwrap();
    fs::write(
        root.join(".harness-patch-staging").join("stray.txt"),
        "residual",
    )
    .unwrap();
    let call_id = CallId::mint();
    let blocked =
        classify_workspace_transaction_state(root, call_id.as_str(), &ApplyHooks::default())
            .expect("blocked");
    assert_eq!(blocked.status, PatchStatus::Unknown);
    assert!(blocked
        .error
        .as_deref()
        .unwrap_or("")
        .contains("leftover staging"));
}

#[test]
fn stage_failure_cleanup_unproven_returns_unknown() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    write(root, "a.txt", "1\n");
    let patch = "*** Begin Patch\n*** Update File: a.txt\n@@\n-1\n+2\n*** End Patch\n";
    let s = PatchApplicationService::with_trusted_root(root)
        .with_fail_stage_all()
        .with_fail_cleanup_artifacts();
    let result = apply(&s, patch);
    assert_eq!(result.status, PatchStatus::Unknown);
    assert!(result.freeze_required);
    assert!(
        result
            .error
            .as_deref()
            .unwrap_or("")
            .contains("cleanup not proven")
            || result.error.as_deref().unwrap_or("").contains("stage_all")
    );
    assert!(root
        .join(".harness-patch-journal")
        .join("WORKSPACE_FREEZE")
        .is_file());
}
