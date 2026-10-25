//! Harness MCP operator-root path boundary tests.
//!
//! ```text
//! cargo test -p codex-harness-mcp --locked --features test-support --test startup_paths
//! ```

use std::fs;
use std::os::unix::fs::symlink;
use std::path::Path;
use std::process::Command;
use std::time::Duration;

use codex_harness_mcp::{HarnessMcpConfig, HarnessMcpError, HarnessMcpRuntime};
use tempfile::tempdir;

const LOCK_NAME: &str = "codex-runtime.instance.lock";

fn open_err(config: HarnessMcpConfig) -> HarnessMcpError {
    match HarnessMcpRuntime::open(config) {
        Err(e) => e,
        Ok(_) => panic!("expected HarnessMcpRuntime::open to fail"),
    }
}

fn git(repo: &Path, args: &[&str]) {
    let status = Command::new("git")
        .arg("-C")
        .arg(repo)
        .args(args)
        .status()
        .expect("spawn git");
    assert!(status.success(), "git {args:?} failed");
}

fn init_repo(repo: &Path) {
    fs::create_dir_all(repo).unwrap();
    git(repo, &["-c", "init.defaultBranch=main", "init"]);
    git(repo, &["config", "user.email", "test@example.com"]);
    git(repo, &["config", "user.name", "Test"]);
    fs::write(repo.join("tracked.txt"), b"ok\n").unwrap();
    git(repo, &["add", "tracked.txt"]);
    git(repo, &["commit", "-m", "baseline"]);
}

fn cfg(repo: &Path, managed: &Path, data: &Path) -> HarnessMcpConfig {
    HarnessMcpConfig {
        repository_root: repo.to_path_buf(),
        managed_worktree_root: managed.to_path_buf(),
        data_dir: data.to_path_buf(),
        default_baseline_ref: "HEAD".into(),
        git_timeout: Duration::from_secs(30),
    }
}

fn assert_no_runtime_artifacts(dir: &Path) {
    assert!(
        !dir.join(LOCK_NAME).exists(),
        "must not create instance lock under {}",
        dir.display()
    );
    let has_db = fs::read_dir(dir)
        .map(|entries| {
            entries.filter_map(Result::ok).any(|e| {
                e.file_name().to_string_lossy().contains("ticketing")
                    || e.path().extension().is_some_and(|ext| ext == "sqlite")
                    || e.path().extension().is_some_and(|ext| ext == "db")
            })
        })
        .unwrap_or(false);
    assert!(
        !has_db,
        "must not create ticketing/sqlite under {}",
        dir.display()
    );
}

#[test]
fn relative_paths_rejected_before_create() {
    let root = tempdir().unwrap();
    let repo = root.path().join("repo");
    init_repo(&repo);
    let managed = root.path().join("managed");
    fs::create_dir_all(&managed).unwrap();

    let err = open_err(cfg(&repo, &managed, Path::new("relative-data")));
    assert!(
        matches!(err, HarnessMcpError::Config(_)),
        "relative → Config: {err}"
    );
    assert!(
        err.to_string().contains("absolute"),
        "message should mention absolute: {err}"
    );
    assert!(!Path::new("relative-data").exists());
}

#[test]
fn parent_dir_components_rejected() {
    let root = tempdir().unwrap();
    let repo = root.path().join("repo");
    init_repo(&repo);
    let managed = root.path().join("managed");
    let data = root.path().join("data");
    fs::create_dir_all(&managed).unwrap();
    fs::create_dir_all(&data).unwrap();

    let sneaky = root.path().join("other").join("..").join("data-evil");
    let err = open_err(cfg(&repo, &managed, &sneaky));
    assert!(
        err.to_string().contains("..") || err.to_string().contains("Parent"),
        "{err}"
    );
    assert_no_runtime_artifacts(&data);
}

#[test]
fn repository_root_symlink_rejected_without_touching_target() {
    let root = tempdir().unwrap();
    let real_repo = root.path().join("real-repo");
    init_repo(&real_repo);
    let link_repo = root.path().join("link-repo");
    symlink(&real_repo, &link_repo).unwrap();
    let managed = root.path().join("managed");
    let data = root.path().join("data");
    fs::create_dir_all(&managed).unwrap();
    fs::create_dir_all(&data).unwrap();

    let err = open_err(cfg(&link_repo, &managed, &data));
    assert!(
        matches!(err, HarnessMcpError::Config(_)),
        "symlink repo → Config: {err}"
    );
    assert_no_runtime_artifacts(&real_repo);
    assert_no_runtime_artifacts(&data);
}

#[test]
fn data_dir_symlink_rejected_without_creating_lock_in_target() {
    let root = tempdir().unwrap();
    let repo = root.path().join("repo");
    init_repo(&repo);
    let managed = root.path().join("managed");
    let trap = root.path().join("trap-outside");
    let link_data = root.path().join("link-data");
    fs::create_dir_all(&managed).unwrap();
    fs::create_dir_all(&trap).unwrap();
    symlink(&trap, &link_data).unwrap();

    let err = open_err(cfg(&repo, &managed, &link_data));
    assert!(
        matches!(err, HarnessMcpError::Config(_)),
        "symlink data → Config: {err}"
    );
    assert_no_runtime_artifacts(&trap);
    // Link itself must not become a directory with lock either.
    assert_no_runtime_artifacts(&link_data);
}

#[test]
fn managed_inside_repo_rejected_before_mkdir() {
    let root = tempdir().unwrap();
    let repo = root.path().join("repo");
    init_repo(&repo);
    let managed = repo.join("nested-managed");
    let data = root.path().join("data");
    // Do not pre-create managed — open must refuse without creating it.
    fs::create_dir_all(&data).unwrap();

    let err = open_err(cfg(&repo, &managed, &data));
    assert!(
        err.to_string().contains("managed_worktree_root") || err.to_string().contains("inside"),
        "{err}"
    );
    assert!(
        !managed.exists(),
        "must not create managed under repo on reject"
    );
    assert_no_runtime_artifacts(&data);
}

#[test]
fn data_dir_inside_repo_rejected() {
    let root = tempdir().unwrap();
    let repo = root.path().join("repo");
    init_repo(&repo);
    let managed = root.path().join("managed");
    let data = repo.join("harness-data");
    fs::create_dir_all(&managed).unwrap();

    let err = open_err(cfg(&repo, &managed, &data));
    assert!(
        err.to_string().contains("data_dir") || err.to_string().contains("inside"),
        "{err}"
    );
    assert!(!data.exists(), "must not create data_dir under repo");
}

#[test]
fn data_dir_inside_managed_rejected() {
    let root = tempdir().unwrap();
    let repo = root.path().join("repo");
    init_repo(&repo);
    let managed = root.path().join("managed");
    let data = managed.join("data");
    fs::create_dir_all(&managed).unwrap();

    let err = open_err(cfg(&repo, &managed, &data));
    assert!(
        err.to_string().contains("data_dir") || err.to_string().contains("inside"),
        "{err}"
    );
}

#[test]
fn equal_roots_rejected() {
    let root = tempdir().unwrap();
    let repo = root.path().join("repo");
    init_repo(&repo);
    let managed = root.path().join("managed");
    fs::create_dir_all(&managed).unwrap();

    let err = open_err(cfg(&repo, &managed, &repo));
    assert!(
        err.to_string().contains("equal") || err.to_string().contains("inside"),
        "{err}"
    );
}

#[test]
fn safe_missing_managed_and_data_are_created_and_open_succeeds() {
    let root = tempdir().unwrap();
    let repo = root.path().join("repo");
    init_repo(&repo);
    let managed = root.path().join("managed-missing");
    let data = root.path().join("data-missing");
    assert!(!managed.exists());
    assert!(!data.exists());

    let (runtime, _) = HarnessMcpRuntime::open(cfg(&repo, &managed, &data)).expect("safe open");
    assert!(managed.is_dir());
    assert!(data.is_dir());
    assert!(
        data.join(LOCK_NAME).exists(),
        "lock lives under prepared data_dir"
    );
    // Ticketing DB should exist under data_dir (not under repo/managed).
    let db_marker = fs::read_dir(&data)
        .unwrap()
        .filter_map(Result::ok)
        .any(|e| {
            let name = e.file_name().to_string_lossy().to_string();
            name.ends_with(".sqlite") || name.ends_with(".db") || name.contains("ticket")
        });
    assert!(
        db_marker || runtime.tickets().db_path().starts_with(&data),
        "ticketing store must be under data_dir ({})",
        runtime.tickets().db_path().display()
    );
    assert!(!repo.join(LOCK_NAME).exists());
    assert!(!managed.join(LOCK_NAME).exists());
}

#[test]
fn validate_and_prepare_rejects_relative_without_mkdir() {
    // from_env only parses env strings into PathBuf; filesystem enforcement is
    // validate_and_prepare / open (this test), not from_env itself.
    let cfg = HarnessMcpConfig::new("rel-repo", "/tmp/managed-unused", "rel-data");
    let err = cfg.validate_and_prepare().expect_err("relative prepare");
    assert!(err.to_string().contains("absolute"), "{err}");
    assert!(!Path::new("rel-repo").exists());
    assert!(!Path::new("rel-data").exists());
}
