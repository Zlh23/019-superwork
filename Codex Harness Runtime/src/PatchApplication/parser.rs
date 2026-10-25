//! Codex apply_patch text parser (narrow, auditable subset).
//!
//! Supported hunks: Add File, Delete File, Update File (no Move).
//! Explicitly rejected: Environment ID, Move to, unknown markers.

use std::path::PathBuf;

use crate::error::{PatchApplicationError, PatchApplicationResult};

const BEGIN: &str = "*** Begin Patch";
const END: &str = "*** End Patch";
const ADD: &str = "*** Add File: ";
const DELETE: &str = "*** Delete File: ";
const UPDATE: &str = "*** Update File: ";
const MOVE: &str = "*** Move to: ";
const ENV: &str = "*** Environment ID: ";
const EOF: &str = "*** End of File";
const CTX: &str = "@@";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct UpdateChunk {
    pub change_context: Option<String>,
    pub old_lines: Vec<String>,
    pub new_lines: Vec<String>,
    pub is_end_of_file: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Hunk {
    Add {
        path: PathBuf,
        contents: String,
    },
    Delete {
        path: PathBuf,
    },
    Update {
        path: PathBuf,
        chunks: Vec<UpdateChunk>,
    },
}

impl Hunk {
    pub fn path(&self) -> &std::path::Path {
        match self {
            Hunk::Add { path, .. } | Hunk::Delete { path } | Hunk::Update { path, .. } => path,
        }
    }
}

pub fn parse_codex_patch(patch: &str) -> PatchApplicationResult<Vec<Hunk>> {
    let lines: Vec<&str> = patch.trim().lines().collect();
    if lines.is_empty() {
        return Err(PatchApplicationError::InvalidPatchSyntax(
            "empty patch text".into(),
        ));
    }
    let first = lines[0].trim();
    let last = lines[lines.len() - 1].trim();
    if first != BEGIN {
        return Err(PatchApplicationError::InvalidPatchSyntax(
            "first line must be '*** Begin Patch'".into(),
        ));
    }
    if last != END {
        return Err(PatchApplicationError::InvalidPatchSyntax(
            "last line must be '*** End Patch'".into(),
        ));
    }

    let body = &lines[1..lines.len() - 1];
    let mut hunks = Vec::new();
    let mut i = 0usize;
    while i < body.len() {
        let line = body[i].trim_end();
        let trimmed = line.trim();
        if trimmed.is_empty() {
            i += 1;
            continue;
        }
        if let Some(rest) = trimmed.strip_prefix(ENV) {
            return Err(PatchApplicationError::UnsupportedSyntax(format!(
                "Environment ID is not supported in this phase ({rest})"
            )));
        }
        if let Some(path) = trimmed.strip_prefix(ADD) {
            let path = PathBuf::from(path.trim());
            i += 1;
            let mut content = String::new();
            while i < body.len() {
                let l = body[i];
                let t = l.trim();
                if t.starts_with("*** ") {
                    break;
                }
                if let Some(text) = l.strip_prefix('+') {
                    content.push_str(text);
                    content.push('\n');
                } else if l.trim().is_empty() {
                    // ignore blank separators inside add hunk only if not content
                    return Err(PatchApplicationError::InvalidPatchSyntax(format!(
                        "add hunk for '{}' expects '+' lines, got blank/non-plus at line {}",
                        path.display(),
                        i + 2
                    )));
                } else {
                    return Err(PatchApplicationError::InvalidPatchSyntax(format!(
                        "add hunk for '{}' expects '+' lines at line {}",
                        path.display(),
                        i + 2
                    )));
                }
                i += 1;
            }
            if content.is_empty() {
                return Err(PatchApplicationError::InvalidPatchSyntax(format!(
                    "add hunk for '{}' has no content lines",
                    path.display()
                )));
            }
            hunks.push(Hunk::Add {
                path,
                contents: content,
            });
            continue;
        }
        if let Some(path) = trimmed.strip_prefix(DELETE) {
            hunks.push(Hunk::Delete {
                path: PathBuf::from(path.trim()),
            });
            i += 1;
            continue;
        }
        if let Some(path) = trimmed.strip_prefix(UPDATE) {
            let path = PathBuf::from(path.trim());
            i += 1;
            if i < body.len() && body[i].trim().starts_with(MOVE) {
                return Err(PatchApplicationError::UnsupportedSyntax(format!(
                    "Move to is not supported in this phase (file {})",
                    path.display()
                )));
            }
            let mut chunks = Vec::new();
            while i < body.len() {
                let t = body[i].trim();
                if t.starts_with("*** ") && !t.starts_with(EOF) {
                    break;
                }
                if t == CTX || t.starts_with("@@ ") {
                    let change_context = if t == CTX {
                        None
                    } else {
                        Some(t.trim_start_matches("@@ ").to_string())
                    };
                    i += 1;
                    let mut old_lines = Vec::new();
                    let mut new_lines = Vec::new();
                    let mut is_end_of_file = false;
                    while i < body.len() {
                        let raw = body[i];
                        let tt = raw.trim();
                        if tt == EOF {
                            is_end_of_file = true;
                            i += 1;
                            break;
                        }
                        if tt == CTX || tt.starts_with("@@ ") || tt.starts_with("*** ") {
                            break;
                        }
                        if let Some(rest) = raw.strip_prefix('+') {
                            new_lines.push(rest.to_string());
                        } else if let Some(rest) = raw.strip_prefix('-') {
                            old_lines.push(rest.to_string());
                        } else if let Some(rest) = raw.strip_prefix(' ') {
                            old_lines.push(rest.to_string());
                            new_lines.push(rest.to_string());
                        } else if tt.is_empty() {
                            return Err(PatchApplicationError::InvalidPatchSyntax(format!(
                                "update hunk for '{}' has blank line without prefix at line {}",
                                path.display(),
                                i + 2
                            )));
                        } else {
                            return Err(PatchApplicationError::InvalidPatchSyntax(format!(
                                "update hunk for '{}' has invalid line at {}",
                                path.display(),
                                i + 2
                            )));
                        }
                        i += 1;
                    }
                    chunks.push(UpdateChunk {
                        change_context,
                        old_lines,
                        new_lines,
                        is_end_of_file,
                    });
                    continue;
                }
                return Err(PatchApplicationError::InvalidPatchSyntax(format!(
                    "update hunk for '{}' expected @@ chunk at line {}",
                    path.display(),
                    i + 2
                )));
            }
            if chunks.is_empty() {
                return Err(PatchApplicationError::InvalidPatchSyntax(format!(
                    "update hunk for '{}' is empty",
                    path.display()
                )));
            }
            hunks.push(Hunk::Update { path, chunks });
            continue;
        }
        return Err(PatchApplicationError::InvalidPatchSyntax(format!(
            "unexpected marker at line {}: {trimmed}",
            i + 2
        )));
    }

    if hunks.is_empty() {
        return Err(PatchApplicationError::EmptyPatch);
    }
    Ok(hunks)
}

/// Apply update chunks to file lines with exact-context matching (no fuzzy Unicode pass).
pub fn apply_update_chunks(
    original: &str,
    chunks: &[UpdateChunk],
    path_for_errors: &str,
) -> PatchApplicationResult<String> {
    let mut lines: Vec<String> = split_lines_keep_empty(original);
    let mut cursor = 0usize;

    for chunk in chunks {
        if let Some(ctx) = &chunk.change_context {
            match seek_exact(&lines, std::slice::from_ref(ctx), cursor, false) {
                Some(idx) => cursor = idx + 1,
                None => {
                    return Err(PatchApplicationError::ExactContextConflict(format!(
                        "context '{ctx}' not found in {path_for_errors}"
                    )));
                }
            }
        }

        if chunk.old_lines.is_empty() {
            // Pure addition: append at end (Codex pure-addition chunk semantics).
            lines.extend(chunk.new_lines.clone());
            cursor = lines.len();
            continue;
        }

        let Some(start) = seek_exact(&lines, &chunk.old_lines, cursor, chunk.is_end_of_file) else {
            return Err(PatchApplicationError::ExactContextConflict(format!(
                "expected lines not found in {path_for_errors}"
            )));
        };
        let end = start + chunk.old_lines.len();
        lines.splice(start..end, chunk.new_lines.clone());
        cursor = start + chunk.new_lines.len();
    }

    Ok(join_lines(
        &lines,
        original.ends_with('\n') || original.is_empty(),
    ))
}

fn split_lines_keep_empty(text: &str) -> Vec<String> {
    if text.is_empty() {
        return Vec::new();
    }
    let mut lines: Vec<String> = text.split('\n').map(str::to_string).collect();
    if text.ends_with('\n') {
        lines.pop();
    }
    lines
}

fn join_lines(lines: &[String], trailing_newline: bool) -> String {
    if lines.is_empty() {
        return String::new();
    }
    let mut out = lines.join("\n");
    if trailing_newline {
        out.push('\n');
    }
    out
}

fn seek_exact(lines: &[String], pattern: &[String], start: usize, eof: bool) -> Option<usize> {
    if pattern.is_empty() {
        return Some(start);
    }
    if pattern.len() > lines.len() {
        return None;
    }
    let search_start = if eof && lines.len() >= pattern.len() {
        (lines.len() - pattern.len()).max(start)
    } else {
        start
    };
    for i in search_start..=lines.len().saturating_sub(pattern.len()) {
        if lines[i..i + pattern.len()] == *pattern {
            return Some(i);
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_add_update_delete() {
        let patch = "*** Begin Patch\n\
*** Add File: a.txt\n\
+hello\n\
*** Delete File: b.txt\n\
*** Update File: c.txt\n\
@@\n\
-old\n\
+new\n\
*** End Patch\n";
        let hunks = parse_codex_patch(patch).unwrap();
        assert_eq!(hunks.len(), 3);
    }

    #[test]
    fn rejects_move() {
        let patch = "*** Begin Patch\n\
*** Update File: a.txt\n\
*** Move to: b.txt\n\
@@\n\
-old\n\
+new\n\
*** End Patch\n";
        let err = parse_codex_patch(patch).unwrap_err();
        assert!(matches!(err, PatchApplicationError::UnsupportedSyntax(_)));
    }
}
