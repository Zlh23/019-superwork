use std::fs::{self, File, OpenOptions};
use std::io::ErrorKind;
use std::path::{Path, PathBuf};

use fs4::fs_std::FileExt;

use super::error::{CodexRuntimeError, CodexRuntimeResult};

const LOCK_FILE_NAME: &str = "codex-runtime.instance.lock";

/// Cross-process single-instance lock held for the runtime lifetime.
///
/// Uses an advisory exclusive file lock (`fs4`), not a PID lockfile. The OS
/// releases the lock on process death; [`Drop`] releases it on clean shutdown.
/// A second live runtime fails to acquire while the first holds the lock.
///
/// The lock path must be a regular file: symlink lock paths are refused, and
/// Unix opens use `O_NOFOLLOW`.
pub struct RuntimeInstanceLock {
    path: PathBuf,
    file: File,
}

impl std::fmt::Debug for RuntimeInstanceLock {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("RuntimeInstanceLock")
            .field("path", &self.path)
            .finish_non_exhaustive()
    }
}

impl RuntimeInstanceLock {
    /// Try to acquire the exclusive instance lock under `data_dir`.
    ///
    /// Creates `data_dir` if missing. Does **not** open Ticketing / SQLite.
    pub fn try_acquire(data_dir: &Path) -> CodexRuntimeResult<Self> {
        if !data_dir.exists() {
            fs::create_dir_all(data_dir).map_err(|e| {
                CodexRuntimeError::InstanceLockIo(format!(
                    "create data_dir {}: {e}",
                    data_dir.display()
                ))
            })?;
        }
        let path = data_dir.join(LOCK_FILE_NAME);
        refuse_symlink_lock_path(&path)?;

        let mut opts = OpenOptions::new();
        opts.create(true).truncate(false).read(true).write(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            opts.custom_flags(libc::O_NOFOLLOW);
        }
        let file = opts.open(&path).map_err(|e| {
            if let Ok(meta) = fs::symlink_metadata(&path) {
                if meta.file_type().is_symlink() {
                    return CodexRuntimeError::InstanceLockIo(format!(
                        "lock path is a symlink at {}; refuse",
                        path.display()
                    ));
                }
            }
            CodexRuntimeError::InstanceLockIo(format!("open lock {}: {e}", path.display()))
        })?;

        // Confirm durable regular file (no symlink write-through).
        match fs::symlink_metadata(&path) {
            Ok(meta) if meta.file_type().is_symlink() => {
                return Err(CodexRuntimeError::InstanceLockIo(format!(
                    "lock path became symlink at {}; refuse",
                    path.display()
                )));
            }
            Ok(meta) if meta.file_type().is_file() => {}
            Ok(_) => {
                return Err(CodexRuntimeError::InstanceLockIo(format!(
                    "lock path is not a regular file at {}",
                    path.display()
                )));
            }
            Err(e) => {
                return Err(CodexRuntimeError::InstanceLockIo(format!(
                    "restat lock {}: {e}",
                    path.display()
                )));
            }
        }

        match file.try_lock_exclusive() {
            Ok(true) => Ok(Self { path, file }),
            Ok(false) => Err(CodexRuntimeError::InstanceLockHeld(format!(
                "{} (held by another process)",
                path.display()
            ))),
            Err(e) => Err(CodexRuntimeError::InstanceLockIo(format!(
                "try_lock_exclusive {}: {e}",
                path.display()
            ))),
        }
    }

    pub fn path(&self) -> &Path {
        &self.path
    }
}

fn refuse_symlink_lock_path(path: &Path) -> CodexRuntimeResult<()> {
    match fs::symlink_metadata(path) {
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(()),
        Err(e) => Err(CodexRuntimeError::InstanceLockIo(format!(
            "stat lock {}: {e}",
            path.display()
        ))),
        Ok(meta) if meta.file_type().is_symlink() => {
            Err(CodexRuntimeError::InstanceLockIo(format!(
                "lock path is a symlink at {}; refuse no-follow",
                path.display()
            )))
        }
        Ok(meta) if meta.file_type().is_file() => Ok(()),
        Ok(_) => Err(CodexRuntimeError::InstanceLockIo(format!(
            "lock path exists but is not a regular file at {}",
            path.display()
        ))),
    }
}

impl Drop for RuntimeInstanceLock {
    fn drop(&mut self) {
        // Best-effort unlock; OS also releases on process exit.
        let _ = FileExt::unlock(&self.file);
    }
}
