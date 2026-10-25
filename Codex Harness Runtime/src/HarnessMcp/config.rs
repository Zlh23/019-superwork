use std::path::{Component, Path, PathBuf};
use std::time::Duration;

use codex_harness_workspace_isolation::{
    assert_managed_outside_repo, assert_paths_disjoint, prepare_operator_directory,
    validate_canonical_root, WorkspaceIsolationError,
};

use crate::error::{HarnessMcpError, HarnessMcpResult};

/// Operator-configured roots for Harness MCP startup.
///
/// Model cwd is never accepted. Paths come only from process configuration.
#[derive(Debug, Clone)]
pub struct HarnessMcpConfig {
    pub repository_root: PathBuf,
    pub managed_worktree_root: PathBuf,
    /// Shared Ticketing + CodexRuntime data directory (lease recovery + tickets DB).
    pub data_dir: PathBuf,
    pub default_baseline_ref: String,
    pub git_timeout: Duration,
}

impl HarnessMcpConfig {
    pub fn new(
        repository_root: impl Into<PathBuf>,
        managed_worktree_root: impl Into<PathBuf>,
        data_dir: impl Into<PathBuf>,
    ) -> Self {
        Self {
            repository_root: repository_root.into(),
            managed_worktree_root: managed_worktree_root.into(),
            data_dir: data_dir.into(),
            default_baseline_ref: "HEAD".into(),
            git_timeout: Duration::from_secs(60),
        }
    }

    /// Load from environment (stdio binary). Never reads model-supplied cwd.
    ///
    /// Does **not** touch the filesystem — path safety runs in
    /// [`Self::validate_and_prepare`] / [`HarnessMcpRuntime::open`](crate::HarnessMcpRuntime::open).
    ///
    /// Required:
    /// - `HARNESS_MCP_REPOSITORY_ROOT`
    /// - `HARNESS_MCP_MANAGED_WORKTREE_ROOT`
    /// - `HARNESS_MCP_DATA_DIR`
    ///
    /// Optional:
    /// - `HARNESS_MCP_BASELINE_REF` (default `HEAD`)
    /// - `HARNESS_MCP_GIT_TIMEOUT_SECS` (default `60`)
    pub fn from_env() -> HarnessMcpResult<Self> {
        let repository_root = require_env_path("HARNESS_MCP_REPOSITORY_ROOT")?;
        let managed_worktree_root = require_env_path("HARNESS_MCP_MANAGED_WORKTREE_ROOT")?;
        let data_dir = require_env_path("HARNESS_MCP_DATA_DIR")?;
        let default_baseline_ref =
            std::env::var("HARNESS_MCP_BASELINE_REF").unwrap_or_else(|_| "HEAD".into());
        let git_timeout = match std::env::var("HARNESS_MCP_GIT_TIMEOUT_SECS") {
            Ok(s) => {
                let secs: u64 = s.parse().map_err(|_| {
                    HarnessMcpError::Config(
                        "HARNESS_MCP_GIT_TIMEOUT_SECS must be a positive integer".into(),
                    )
                })?;
                Duration::from_secs(secs.max(1))
            }
            Err(_) => Duration::from_secs(60),
        };
        Ok(Self {
            repository_root,
            managed_worktree_root,
            data_dir,
            default_baseline_ref,
            git_timeout,
        })
    }

    /// Lightweight non-filesystem checks (empty strings). Prefer
    /// [`Self::validate_and_prepare`] before startup side effects.
    pub fn validate(&self) -> HarnessMcpResult<()> {
        if self.data_dir.as_os_str().is_empty() {
            return Err(HarnessMcpError::Config("data_dir is empty".into()));
        }
        if self.repository_root.as_os_str().is_empty() {
            return Err(HarnessMcpError::Config("repository_root is empty".into()));
        }
        if self.managed_worktree_root.as_os_str().is_empty() {
            return Err(HarnessMcpError::Config(
                "managed_worktree_root is empty".into(),
            ));
        }
        if self.default_baseline_ref.trim().is_empty() {
            return Err(HarnessMcpError::Config(
                "default_baseline_ref is empty".into(),
            ));
        }
        Ok(())
    }

    /// Validate operator roots **before** SQLite / lock open, materialize missing
    /// managed/data directories safely, and return a config with canonical paths.
    ///
    /// Order (fail closed; no create / lock / DB until safe):
    /// 1. Absolute + no `.`/`..` for all roots (no FS side effects)
    /// 2. `repository_root` must already exist as a safe non-symlink directory
    /// 3. Lexical disjointness on configured paths (before mkdir)
    /// 4. Prepare managed/data (symlink-prefix reject, then create, then re-canonical)
    /// 5. Re-check disjointness on canonical paths
    pub fn validate_and_prepare(self) -> HarnessMcpResult<Self> {
        self.validate()?;

        require_absolute_no_dot_dot(&self.repository_root, "repository_root")?;
        require_absolute_no_dot_dot(&self.managed_worktree_root, "managed_worktree_root")?;
        require_absolute_no_dot_dot(&self.data_dir, "data_dir")?;

        let repository_root = map_path_err(validate_canonical_root(
            &self.repository_root,
            true,
            "repository_root",
        ))?;

        // Refuse overlapping layouts before create_dir_all could write under repo.
        map_path_err(assert_managed_outside_repo(
            &repository_root,
            &self.managed_worktree_root,
        ))?;
        map_path_err(assert_paths_disjoint(
            &self.data_dir,
            "data_dir",
            &repository_root,
            "repository_root",
        ))?;
        map_path_err(assert_paths_disjoint(
            &self.data_dir,
            "data_dir",
            &self.managed_worktree_root,
            "managed_worktree_root",
        ))?;

        let managed_worktree_root = map_path_err(prepare_operator_directory(
            &self.managed_worktree_root,
            "managed_worktree_root",
        ))?;
        let data_dir = map_path_err(prepare_operator_directory(&self.data_dir, "data_dir"))?;

        map_path_err(assert_managed_outside_repo(
            &repository_root,
            &managed_worktree_root,
        ))?;
        map_path_err(assert_paths_disjoint(
            &data_dir,
            "data_dir",
            &repository_root,
            "repository_root",
        ))?;
        map_path_err(assert_paths_disjoint(
            &data_dir,
            "data_dir",
            &managed_worktree_root,
            "managed_worktree_root",
        ))?;

        Ok(Self {
            repository_root,
            managed_worktree_root,
            data_dir,
            default_baseline_ref: self.default_baseline_ref,
            git_timeout: self.git_timeout,
        })
    }
}

fn require_absolute_no_dot_dot(path: &Path, label: &str) -> HarnessMcpResult<()> {
    if !path.is_absolute() {
        return Err(HarnessMcpError::Config(format!(
            "{label} must be absolute: {}",
            path.display()
        )));
    }
    for comp in path.components() {
        match comp {
            Component::CurDir | Component::ParentDir => {
                return Err(HarnessMcpError::Config(format!(
                    "{label} must not contain '.' or '..': {}",
                    path.display()
                )));
            }
            _ => {}
        }
    }
    Ok(())
}

fn map_path_err<T>(r: Result<T, WorkspaceIsolationError>) -> HarnessMcpResult<T> {
    r.map_err(|e| HarnessMcpError::Config(e.to_string()))
}

fn require_env_path(key: &str) -> HarnessMcpResult<PathBuf> {
    let raw = std::env::var(key).map_err(|_| {
        HarnessMcpError::Config(format!("missing required environment variable {key}"))
    })?;
    let path = PathBuf::from(raw.trim());
    if path.as_os_str().is_empty() {
        return Err(HarnessMcpError::Config(format!("{key} is empty")));
    }
    Ok(path)
}
