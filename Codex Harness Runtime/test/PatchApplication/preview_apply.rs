use std::fs;
use std::os::unix::fs::symlink;
use std::path::Path;

use crate::*;
use tempfile::tempdir;

fn apply(s: &PatchApplicationService, patch: &str) -> PatchResult {
    let auth = TrustedApplyAuth::from_durable_intent(CallId::mint()).expect("mint auth");
    s.apply_authorized(
        &auth,
        &PatchInput {
            patch: patch.into(),
        },
    )
}

fn svc(root: &Path) -> PatchApplicationService {
    PatchApplicationService::with_trusted_root(root)
}

fn write(root: &Path, rel: &str, body: &str) {
    let p = root.join(rel);
    if let Some(parent) = p.parent() {
        fs::create_dir_all(parent).unwrap();
    }
    fs::write(p, body).unwrap();
}

#[test]
fn preview_and_apply_add_update_delete() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    write(root, "keep.txt", "keep\n");
    write(root, "old.txt", "line1\nold\nline3\n");
    write(root, "gone.txt", "bye\n");

    let patch = "*** Begin Patch\n\
*** Add File: new.txt\n\
+hello\n\
+world\n\
*** Update File: old.txt\n\
@@\n\
-old\n\
+new\n\
*** Delete File: gone.txt\n\
*** End Patch\n";

    let s = svc(root);
    let preview = s
        .preview_patches(&PatchInput {
            patch: patch.into(),
        })
        .expect("preview");
    assert_eq!(preview.files.len(), 3);
    assert_eq!(preview.files[0].kind, ChangeKind::Add);
    assert!(preview.files[0].candidate_digest.is_some());
    assert_eq!(preview.files[1].kind, ChangeKind::Update);
    assert!(preview.files[1].baseline_digest.is_some());
    assert_eq!(preview.files[2].kind, ChangeKind::Delete);

    let result = apply(&s, patch);
    assert_eq!(result.status, PatchStatus::Applied);
    assert!(!result.freeze_required);
    assert_eq!(result.files.len(), 3);
    assert!(result
        .files
        .iter()
        .all(|f| { f.after_digest.is_some() || f.kind == ChangeKind::Delete }));

    assert_eq!(
        fs::read_to_string(root.join("new.txt")).unwrap(),
        "hello\nworld\n"
    );
    assert_eq!(
        fs::read_to_string(root.join("old.txt")).unwrap(),
        "line1\nnew\nline3\n"
    );
    assert!(!root.join("gone.txt").exists());
    assert_eq!(fs::read_to_string(root.join("keep.txt")).unwrap(), "keep\n");
}

#[test]
fn multi_file_all_or_nothing_preflight_malformed() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    write(root, "a.txt", "a\n");

    let bad = "*** Begin Patch\n*** Add File: b.txt\nno-plus\n*** End Patch\n";
    let s = svc(root);
    let err = s
        .preview_patches(&PatchInput { patch: bad.into() })
        .unwrap_err();
    assert!(matches!(err, PatchApplicationError::InvalidPatchSyntax(_)));
    assert!(!root.join("b.txt").exists());
    assert_eq!(fs::read_to_string(root.join("a.txt")).unwrap(), "a\n");
}

#[test]
fn exact_context_conflict_rejects_whole_batch() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    write(root, "a.txt", "alpha\n");
    write(root, "b.txt", "beta\n");

    let patch = "*** Begin Patch\n\
*** Update File: a.txt\n\
@@\n\
-missing\n\
+nope\n\
*** Update File: b.txt\n\
@@\n\
-beta\n\
+BETA\n\
*** End Patch\n";

    let s = svc(root);
    let err = s
        .preview_patches(&PatchInput {
            patch: patch.into(),
        })
        .unwrap_err();
    assert!(matches!(
        err,
        PatchApplicationError::ExactContextConflict(_)
    ));

    let result = apply(&s, patch);
    assert_eq!(result.status, PatchStatus::Rejected);
    assert_eq!(fs::read_to_string(root.join("a.txt")).unwrap(), "alpha\n");
    assert_eq!(fs::read_to_string(root.join("b.txt")).unwrap(), "beta\n");
}

#[test]
fn absolute_and_dotdot_rejected() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    let s = svc(root);

    let abs = "*** Begin Patch\n*** Add File: /tmp/evil.txt\n+x\n*** End Patch\n";
    assert!(matches!(
        s.preview_patches(&PatchInput { patch: abs.into() })
            .unwrap_err(),
        PatchApplicationError::AbsolutePath(_)
    ));

    let trav = "*** Begin Patch\n*** Add File: ../escape.txt\n+x\n*** End Patch\n";
    assert!(matches!(
        s.preview_patches(&PatchInput { patch: trav.into() })
            .unwrap_err(),
        PatchApplicationError::PathTraversal(_)
    ));
}

#[test]
fn symlink_escape_rejected() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    let outside = tempdir().unwrap();
    write(outside.path(), "secret.txt", "secret\n");
    symlink(outside.path().join("secret.txt"), root.join("link.txt")).unwrap();

    let patch = "*** Begin Patch\n\
*** Update File: link.txt\n\
@@\n\
-secret\n\
+leaked\n\
*** End Patch\n";
    let s = svc(root);
    let err = s
        .preview_patches(&PatchInput {
            patch: patch.into(),
        })
        .unwrap_err();
    assert!(matches!(err, PatchApplicationError::SymlinkEscape(_)));
    assert_eq!(
        fs::read_to_string(outside.path().join("secret.txt")).unwrap(),
        "secret\n"
    );
}

#[test]
fn protected_and_unsupported_paths() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    fs::create_dir_all(root.join(".git")).unwrap();
    write(root, ".git/config", "x\n");
    fs::create_dir_all(root.join("subdir")).unwrap();

    let s = svc(root);
    let prot = "*** Begin Patch\n*** Update File: .git/config\n@@\n-x\n+y\n*** End Patch\n";
    assert!(matches!(
        s.preview_patches(&PatchInput { patch: prot.into() })
            .unwrap_err(),
        PatchApplicationError::ProtectedPath(_)
    ));

    // Missing parent directory (no mkdir): nested/new.txt where nested/ missing
    let missing_parent = "*** Begin Patch\n*** Add File: nested/new.txt\n+hi\n*** End Patch\n";
    assert!(matches!(
        s.preview_patches(&PatchInput {
            patch: missing_parent.into()
        })
        .unwrap_err(),
        PatchApplicationError::MissingParentDirectory(_)
    ));

    // Unsupported: directory as update target
    let dir_target = "*** Begin Patch\n*** Delete File: subdir\n*** End Patch\n";
    assert!(matches!(
        s.preview_patches(&PatchInput {
            patch: dir_target.into()
        })
        .unwrap_err(),
        PatchApplicationError::UnsupportedFileType(_)
    ));
}

#[test]
fn file_changed_between_preview_and_apply() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    write(root, "t.txt", "v1\n");
    let patch = "*** Begin Patch\n*** Update File: t.txt\n@@\n-v1\n+v2\n*** End Patch\n";
    let s = svc(root);
    let preview = s
        .preview_patches(&PatchInput {
            patch: patch.into(),
        })
        .unwrap();
    assert_eq!(preview.files.len(), 1);

    // Mutate baseline after preview.
    fs::write(root.join("t.txt"), "mutated\n").unwrap();

    let result = apply(&s, patch);
    assert_eq!(result.status, PatchStatus::Rejected);
    assert!(
        result
            .error
            .as_deref()
            .unwrap_or("")
            .contains("stale baseline")
            || result
                .error
                .as_deref()
                .unwrap_or("")
                .contains("exact context")
            || result
                .error
                .as_deref()
                .unwrap_or("")
                .contains("expected lines")
    );
    // Apply rebuilds plan from current disk, so context conflict OR if somehow
    // matched — but "mutated" won't match "v1", so Rejected with context conflict.
    assert_eq!(fs::read_to_string(root.join("t.txt")).unwrap(), "mutated\n");
}

#[test]
fn success_digests_present() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    write(root, "x.txt", "one\n");
    let patch = "*** Begin Patch\n*** Update File: x.txt\n@@\n-one\n+two\n*** End Patch\n";
    let s = svc(root);
    let result = apply(&s, patch);
    assert_eq!(result.status, PatchStatus::Applied);
    let f = &result.files[0];
    assert!(f.before_digest.as_ref().unwrap().starts_with("sha256:"));
    assert!(f.after_digest.as_ref().unwrap().starts_with("sha256:"));
    assert_ne!(f.before_digest, f.after_digest);
}

#[test]
fn unsupported_move_and_environment_id() {
    let dir = tempdir().unwrap();
    let s = svc(dir.path());
    let move_patch = "*** Begin Patch\n\
*** Update File: a.txt\n\
*** Move to: b.txt\n\
@@\n\
-x\n\
+y\n\
*** End Patch\n";
    assert!(matches!(
        s.preview_patches(&PatchInput {
            patch: move_patch.into()
        })
        .unwrap_err(),
        PatchApplicationError::UnsupportedSyntax(_)
    ));

    let env_patch = "*** Begin Patch\n\
*** Environment ID: remote\n\
*** Add File: a.txt\n\
+x\n\
*** End Patch\n";
    assert!(matches!(
        s.preview_patches(&PatchInput {
            patch: env_patch.into()
        })
        .unwrap_err(),
        PatchApplicationError::UnsupportedSyntax(_)
    ));
}
