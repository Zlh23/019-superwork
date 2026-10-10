"use strict";

/**
 * 测试断言用：把 SequenceModel 压成可正则匹配的文本（替代已废弃的 graph）。
 */

function modelBlob(sm) {
  const model = sm || { actors: [], rows: [] };
  const lines = [];
  for (const a of model.actors || []) {
    if (a.isHuman) {
      lines.push("actor " + a.name);
    } else if (/^_E\d+$/.test(a.name)) {
      lines.push(
        "participant " + a.name + " as " + (a.envName || a.name),
      );
    } else {
      lines.push("participant " + a.name + " as " + a.name);
    }
  }
  for (const row of model.rows || []) {
    if (row.kind === "stage") {
      lines.push("stage " + (row.label || ""));
      continue;
    }
    if (row.kind === "note") {
      const actors = (row.note && row.note.actors) || [];
      const text = (row.note && row.note.text) || "";
      lines.push("Note over " + actors.join(",") + ": " + text);
      continue;
    }
    if (row.kind === "message" && row.message) {
      const arrow = row.message.dashed ? "-->>" : "->>";
      lines.push(
        row.message.from +
          arrow +
          row.message.to +
          ": " +
          (row.message.label || ""),
      );
    }
  }
  return lines.join("\n");
}

function modelMessages(sm) {
  return (sm && sm.rows ? sm.rows : [])
    .filter((r) => r.kind === "message" && r.message)
    .map((r) => r.message);
}

function msgLinesFromModel(sm) {
  return modelMessages(sm).map((m) => {
    const arrow = m.dashed ? "-->>" : "->>";
    return m.from + arrow + m.to + ": " + (m.label || "");
  });
}

module.exports = {
  modelBlob,
  modelMessages,
  msgLinesFromModel,
};
