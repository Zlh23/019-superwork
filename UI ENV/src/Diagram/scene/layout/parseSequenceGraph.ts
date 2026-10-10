/**
 * 解析 sequenceDiagram 文本 → SequenceModel（测试/调试用）。
 * 主路径：emit 边推边记 sequenceModel，不再经此 parse。
 */

export type ParsedActor = {
  name: string;
  isHuman: boolean;
  envName: string;
};

export type ParsedMessage = {
  from: string;
  to: string;
  label: string;
  dashed: boolean;
};

export type ParsedNote = {
  declarationKind?: "stage-behavior";
  actors: string[];
  text: string;
};

export type ParsedRow =
  | { kind: "execution-step"; step: { id: string; text: string; actor?: string; branches?: Array<{id:string;armId:string;kind:string;label:string}> } }
  | { kind: "stage"; label: string }
  | { kind: "note"; note: ParsedNote }
  | { kind: "switch"; decision: { actor: string; expression: string; cases: Array<{ label: string; target: string; immediate?: boolean }> } }
  | { kind: "message"; message: ParsedMessage };

export type ParsedSequenceGraph = {
  actors: ParsedActor[];
  rows: ParsedRow[];
};

export function parseSequenceGraph(source: string): ParsedSequenceGraph {
  const lines = String(source || "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  const actors: ParsedActor[] = [];
  const seen = new Set<string>();
  const rows: ParsedRow[] = [];
  let boxEnv = "";
  let stageDepth = 0;
  let pendingStageLabel = "";

  function addActor(name: string, isHuman: boolean, envName: string) {
    if (!name || seen.has(name)) return;
    seen.add(name);
    actors.push({ name, isHuman, envName: isHuman ? "" : envName });
  }

  for (const line of lines) {
    if (/^sequenceDiagram\b/i.test(line)) continue;

    const actorM = line.match(/^actor\s+(\S+)/i);
    if (actorM) {
      addActor(actorM[1], true, "");
      continue;
    }

    const boxM = line.match(/^box\s+(?:transparent\s+)?(.+)$/i);
    if (boxM) {
      boxEnv = boxM[1].trim();
      continue;
    }
    if (/^end\b/i.test(line)) {
      if (stageDepth > 0) {
        stageDepth -= 1;
        continue;
      }
      boxEnv = "";
      continue;
    }

    const partM = line.match(/^participant\s+(\S+)(?:\s+as\s+(\S+))?/i);
    if (partM) {
      addActor(partM[2] || partM[1], false, boxEnv);
      continue;
    }

    if (/^rect\b/i.test(line)) {
      stageDepth += 1;
      pendingStageLabel = "";
      continue;
    }

    const noteM = line.match(/^Note\s+over\s+([^:]+):\s*(.*)$/i);
    if (noteM) {
      const span = noteM[1]
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const text = String(noteM[2] || "").trim();
      if (
        stageDepth > 0 &&
        !pendingStageLabel &&
        span.length >= 2 &&
        !/^(?:in-event|out-event|interface|interface-step|event)\b/i.test(text)
      ) {
        pendingStageLabel = text;
        rows.push({ kind: "stage", label: text });
        continue;
      }
      rows.push({ kind: "note", note: { actors: span, text } });
      continue;
    }

    const switchM = line.match(/^Switch\s+over\s+(\S+):\s*(.*?)\s*::\s*(.+)$/i);
    if (switchM) {
      rows.push({
        kind: "switch",
        decision: {
          actor: switchM[1],
          expression: switchM[2],
          cases: switchM[3].split("|").map((raw) => {
            const [label, target = ""] = raw.split("=>");
            return { label: label.trim(), target: target.trim() };
          }),
        },
      });
      continue;
    }

    const msgM = line.match(
      /^(\w+)\s*(-->>|->>)\s*(\w+)\s*:\s*(.*)$/,
    );
    if (msgM) {
      rows.push({
        kind: "message",
        message: {
          from: msgM[1],
          to: msgM[3],
          label: String(msgM[4] || "").trim(),
          dashed: msgM[2] === "-->>",
        },
      });
      // ensure actors exist even if only appear on messages
      addActor(msgM[1], false, "");
      addActor(msgM[3], false, "");
    }
  }

  return { actors, rows };
}
