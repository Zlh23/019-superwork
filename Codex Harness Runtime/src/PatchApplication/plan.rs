use std::collections::HashSet;
use std::fs;
use std::path::Path;

use crate::digest::text_digest;
use crate::error::{PatchApplicationError, PatchApplicationResult};
use crate::parser::{self, Hunk};
use crate::path_safety::{resolve_target, PathPolicy, ResolvedTarget};
use crate::types::{ChangeKind, FileChangePreview, PatchPreview};

#[derive(Debug, Clone)]
pub struct PlannedChange {
    pub resolved: ResolvedTarget,
    pub kind: ChangeKind,
    pub baseline_bytes: Option<Vec<u8>>,
    pub baseline_digest: Option<String>,
    pub candidate_bytes: Option<Vec<u8>>,
    pub candidate_digest: Option<String>,
    pub diff_summary: String,
}

pub fn build_plan(
    workspace_root: &Path,
    patch: &str,
    policy: &PathPolicy,
) -> PatchApplicationResult<Vec<PlannedChange>> {
    let hunks = parser::parse_codex_patch(patch)?;
    let mut seen = HashSet::new();
    let mut planned = Vec::with_capacity(hunks.len());

    for hunk in &hunks {
        let path = hunk.path();
        let key = path.to_string_lossy().replace('\\', "/");
        if !seen.insert(key.clone()) {
            return Err(PatchApplicationError::BatchConflict(format!(
                "duplicate target in batch: {key}"
            )));
        }

        match hunk {
            Hunk::Add { path, contents } => {
                let resolved = resolve_target(workspace_root, path, policy, true)?;
                let candidate_digest = text_digest(contents);
                planned.push(PlannedChange {
                    resolved,
                    kind: ChangeKind::Add,
                    baseline_bytes: None,
                    baseline_digest: None,
                    candidate_bytes: Some(contents.as_bytes().to_vec()),
                    candidate_digest: Some(candidate_digest.clone()),
                    diff_summary: format!("add {} bytes", contents.len()),
                });
            }
            Hunk::Delete { path } => {
                let resolved = resolve_target(workspace_root, path, policy, false)?;
                let baseline = fs::read(&resolved.absolute).map_err(|e| {
                    PatchApplicationError::Io(format!("read {}: {e}", resolved.relative_display))
                })?;
                // Ensure UTF-8 text files only for this phase (reject binary).
                let baseline_text = std::str::from_utf8(&baseline).map_err(|_| {
                    PatchApplicationError::UnsupportedFileType(format!(
                        "{} is not UTF-8 text",
                        resolved.relative_display
                    ))
                })?;
                let baseline_digest = text_digest(baseline_text);
                planned.push(PlannedChange {
                    resolved,
                    kind: ChangeKind::Delete,
                    baseline_bytes: Some(baseline),
                    baseline_digest: Some(baseline_digest),
                    candidate_bytes: None,
                    candidate_digest: None,
                    diff_summary: "delete file".into(),
                });
            }
            Hunk::Update { path, chunks } => {
                let resolved = resolve_target(workspace_root, path, policy, false)?;
                let baseline = fs::read(&resolved.absolute).map_err(|e| {
                    PatchApplicationError::Io(format!("read {}: {e}", resolved.relative_display))
                })?;
                let baseline_text = std::str::from_utf8(&baseline).map_err(|_| {
                    PatchApplicationError::UnsupportedFileType(format!(
                        "{} is not UTF-8 text",
                        resolved.relative_display
                    ))
                })?;
                let new_text =
                    parser::apply_update_chunks(baseline_text, chunks, &resolved.relative_display)?;
                let baseline_digest = text_digest(baseline_text);
                let candidate_digest = text_digest(&new_text);
                let diff_summary = summarize_line_diff(baseline_text, &new_text);
                planned.push(PlannedChange {
                    resolved,
                    kind: ChangeKind::Update,
                    baseline_bytes: Some(baseline),
                    baseline_digest: Some(baseline_digest),
                    candidate_bytes: Some(new_text.into_bytes()),
                    candidate_digest: Some(candidate_digest),
                    diff_summary,
                });
            }
        }
    }

    Ok(planned)
}

pub fn preview_from_plan(plan: &[PlannedChange]) -> PatchPreview {
    PatchPreview {
        files: plan
            .iter()
            .map(|p| FileChangePreview {
                relative_path: p.resolved.relative_display.clone(),
                kind: p.kind,
                diff_summary: p.diff_summary.clone(),
                baseline_digest: p.baseline_digest.clone(),
                candidate_digest: p.candidate_digest.clone(),
            })
            .collect(),
    }
}

fn summarize_line_diff(before: &str, after: &str) -> String {
    let b: HashSet<&str> = before.lines().collect();
    let a: HashSet<&str> = after.lines().collect();
    let removed = before.lines().filter(|l| !a.contains(l)).count();
    let added = after.lines().filter(|l| !b.contains(l)).count();
    format!("~{removed} removed / +{added} added line(s)")
}
