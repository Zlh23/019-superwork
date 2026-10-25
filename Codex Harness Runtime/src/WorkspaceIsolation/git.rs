//! Git invocation helpers. Always use `Command` argument vectors — never a shell string.
//!
//! # Timeout / cancellation (this phase)
//! Each Git subprocess is bounded by [`crate::WorkspaceIsolationConfig::git_timeout`].
//! On expiry the child is killed (`kill` / `kill_on_drop` best-effort). There is **no**
//! cooperative async cancellation token yet; callers cannot mid-flight cancel without
//! waiting for the timeout or process exit. Documented remaining limit for later phases.

use std::io::Read;
use std::path::Path;
use std::process::{Command, Stdio};
use std::thread;
use std::time::{Duration, Instant};

#[cfg(feature = "test-support")]
use std::sync::{Arc, Mutex};

use crate::error::{WorkspaceIsolationError, WorkspaceIsolationResult};

#[derive(Debug, Clone, Default)]
pub struct MainCheckoutSnapshot {
    pub head: String,
    /// Raw stdout of `git status --porcelain=v2 -z --untracked-files=all`.
    pub porcelain_v2_z: Vec<u8>,
}

/// Deterministic Git failpoints (test-support only).
#[derive(Debug, Clone, Default)]
pub struct GitFailpoints {
    /// After a successful `worktree add`, mutate main dirt so the post-check fails.
    pub mutate_main_dirt_after_add: bool,
    /// Simulate a partial/unknown `worktree add` without claiming clean failure.
    pub inject_partial_worktree_add: bool,
    /// Force `worktree add` to return a GitFailed error (known failure, no dest).
    pub inject_worktree_add_error: Option<String>,
}

#[derive(Clone, Default)]
pub struct GitHelper {
    #[cfg(feature = "test-support")]
    failpoints: Arc<Mutex<GitFailpoints>>,
}

impl GitHelper {
    pub fn new() -> Self {
        Self {
            #[cfg(feature = "test-support")]
            failpoints: Arc::new(Mutex::new(GitFailpoints::default())),
        }
    }

    #[cfg(feature = "test-support")]
    pub fn set_failpoints(&self, fp: GitFailpoints) {
        *self.failpoints.lock().expect("git failpoints") = fp;
    }

    #[cfg(feature = "test-support")]
    pub fn clear_failpoints(&self) {
        *self.failpoints.lock().expect("git failpoints") = GitFailpoints::default();
    }

    pub fn resolve_commit(
        &self,
        repo: &Path,
        baseline_ref: &str,
        timeout: Duration,
    ) -> WorkspaceIsolationResult<String> {
        let out = self.run(repo, &["rev-parse", "--verify", baseline_ref], timeout)?;
        let hash = String::from_utf8_lossy(&out).trim().to_string();
        if hash.len() < 7 || !hash.chars().all(|c| c.is_ascii_hexdigit()) {
            return Err(WorkspaceIsolationError::GitFailed(format!(
                "baseline did not resolve to a commit hash: {baseline_ref} -> {hash}"
            )));
        }
        Ok(hash)
    }

    pub fn snapshot_main(
        &self,
        repo: &Path,
        timeout: Duration,
    ) -> WorkspaceIsolationResult<MainCheckoutSnapshot> {
        let head = self.resolve_commit(repo, "HEAD", timeout)?;
        let porcelain_v2_z = self.run(
            repo,
            &["status", "--porcelain=v2", "-z", "--untracked-files=all"],
            timeout,
        )?;
        Ok(MainCheckoutSnapshot {
            head,
            porcelain_v2_z,
        })
    }

    pub fn worktree_add_detached(
        &self,
        repo: &Path,
        worktree_path: &Path,
        commit: &str,
        timeout: Duration,
    ) -> WorkspaceIsolationResult<()> {
        #[cfg(feature = "test-support")]
        {
            let fp = self.failpoints.lock().expect("git failpoints").clone();
            if let Some(msg) = fp.inject_worktree_add_error {
                return Err(WorkspaceIsolationError::GitFailed(msg));
            }
            if fp.inject_partial_worktree_add {
                // Leave evidence of an occupied/partial destination without a clean add.
                let _ = std::fs::create_dir_all(worktree_path);
                let _ = std::fs::write(worktree_path.join(".harness-partial-evidence"), b"partial");
                return Err(WorkspaceIsolationError::PartialUnknown(
                    "injected partial git worktree add; destination may contain evidence; \
                     no automatic cleanup"
                        .into(),
                ));
            }
        }

        let path_str = worktree_path.to_str().ok_or_else(|| {
            WorkspaceIsolationError::UnsafePath("worktree path is not valid UTF-8".into())
        })?;
        self.run(
            repo,
            &["worktree", "add", "--detach", path_str, commit],
            timeout,
        )?;

        #[cfg(feature = "test-support")]
        {
            let fp = self.failpoints.lock().expect("git failpoints").clone();
            if fp.mutate_main_dirt_after_add {
                let marker = repo.join(".harness-injected-main-dirt");
                let _ = std::fs::write(&marker, b"injected after worktree add\n");
            }
        }

        Ok(())
    }

    pub fn worktree_head(
        &self,
        worktree: &Path,
        timeout: Duration,
    ) -> WorkspaceIsolationResult<String> {
        self.resolve_commit(worktree, "HEAD", timeout)
    }

    /// Run `git -C <repo> <args…>` with a wall-clock timeout. Never uses a shell.
    fn run(
        &self,
        repo: &Path,
        args: &[&str],
        timeout: Duration,
    ) -> WorkspaceIsolationResult<Vec<u8>> {
        let repo_str = repo.to_str().ok_or_else(|| {
            WorkspaceIsolationError::UnsafePath("repository path is not valid UTF-8".into())
        })?;
        let mut cmd = Command::new("git");
        cmd.arg("-C")
            .arg(repo_str)
            .args(args)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());

        let mut child = cmd.spawn().map_err(|e| {
            WorkspaceIsolationError::GitFailed(format!("spawn git {:?}: {e}", args))
        })?;

        let stdout = child.stdout.take();
        let stderr = child.stderr.take();
        let out_handle = thread::spawn(move || {
            let mut buf = Vec::new();
            if let Some(mut r) = stdout {
                let _ = r.read_to_end(&mut buf);
            }
            buf
        });
        let err_handle = thread::spawn(move || {
            let mut buf = Vec::new();
            if let Some(mut r) = stderr {
                let _ = r.read_to_end(&mut buf);
            }
            buf
        });

        let deadline = Instant::now() + timeout;
        loop {
            match child.try_wait() {
                Ok(Some(status)) => {
                    let stdout = out_handle.join().unwrap_or_default();
                    let stderr = err_handle.join().unwrap_or_default();
                    if !status.success() {
                        let err = String::from_utf8_lossy(&stderr);
                        let out = String::from_utf8_lossy(&stdout);
                        // Ambiguous exit with possible side effects → PartialUnknown.
                        // Known clean failures (e.g. invalid ref before add) stay GitFailed
                        // when stderr clearly indicates rejection and dest was untouched —
                        // caller decides based on destination existence.
                        return Err(WorkspaceIsolationError::GitFailed(format!(
                            "git {:?} exited {status}: stderr={err} stdout={out}",
                            args
                        )));
                    }
                    return Ok(stdout);
                }
                Ok(None) => {
                    if Instant::now() >= deadline {
                        let _ = child.kill();
                        let _ = child.wait();
                        let _ = out_handle.join();
                        let _ = err_handle.join();
                        return Err(WorkspaceIsolationError::PartialUnknown(format!(
                            "git {:?} timed out after {:?}; child killed best-effort; \
                             outcome may be partial — evidence must be retained",
                            args, timeout
                        )));
                    }
                    thread::sleep(Duration::from_millis(20));
                }
                Err(e) => {
                    let _ = child.kill();
                    return Err(WorkspaceIsolationError::PartialUnknown(format!(
                        "git {:?} wait error: {e}; outcome unknown",
                        args
                    )));
                }
            }
        }
    }
}

pub fn snapshots_equal(a: &MainCheckoutSnapshot, b: &MainCheckoutSnapshot) -> bool {
    a.head == b.head && a.porcelain_v2_z == b.porcelain_v2_z
}
