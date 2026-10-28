import type {
  DomainDocumentFile,
  EnvDomain,
  EnvironmentDoc,
  ProjectSnapshotDTO,
} from "@/shared/bridge/appBridge";

export type DiffKind = "added" | "removed" | "modified" | "unchanged";

export type FeatureChangeCounts = { added: number; removed: number; modified: number };

type FeatureSnapshot = { id: string; summary: string; title?: string; descriptionMarkdown: string; isFuture?: boolean };

export function featureContentChanged(current: FeatureSnapshot, previous: FeatureSnapshot): boolean {
  return current.summary.trim() !== previous.summary.trim()
    || (current.title ?? "").trim() !== (previous.title ?? "").trim()
    || current.descriptionMarkdown.trim() !== previous.descriptionMarkdown.trim()
    || (current.isFuture ?? false) !== (previous.isFuture ?? false);
}

export type TextDiffLine = {
  kind: "context" | "added" | "removed" | "modified";
  currentLine?: number;
  currentText?: string;
  previousLine?: number;
  previousText?: string;
};

export type TextDiffCounts = { added: number; removed: number; modified: number };

function appendLargeDiff(
  previous: string[], current: string[],
  previousStart: number, previousEnd: number,
  currentStart: number, currentEnd: number,
  ops: Array<{ kind: "context" | "added" | "removed"; currentIndex?: number; previousIndex?: number }>,
): void {
  let prefix = 0;
  while (previousStart + prefix < previousEnd && currentStart + prefix < currentEnd && previous[previousStart + prefix] === current[currentStart + prefix]) {
    ops.push({ kind: "context", previousIndex: previousStart + prefix, currentIndex: currentStart + prefix });
    prefix++;
  }
  previousStart += prefix;
  currentStart += prefix;

  let suffix = 0;
  while (previousEnd - suffix > previousStart && currentEnd - suffix > currentStart && previous[previousEnd - suffix - 1] === current[currentEnd - suffix - 1]) suffix++;
  const previousLength = previousEnd - previousStart - suffix;
  const currentLength = currentEnd - currentStart - suffix;
  if (!previousLength) {
    for (let index = currentStart; index < currentEnd - suffix; index++) ops.push({ kind: "added", currentIndex: index });
  } else if (!currentLength) {
    for (let index = previousStart; index < previousEnd - suffix; index++) ops.push({ kind: "removed", previousIndex: index });
  } else if (previousLength === 1 && currentLength === 1) {
    ops.push({ kind: "removed", previousIndex: previousStart }, { kind: "added", currentIndex: currentStart });
  } else {
    const middlePreviousEnd = previousEnd - suffix;
    const middleCurrentEnd = currentEnd - suffix;
    if (previousLength === 1) {
      const match = current.indexOf(previous[previousStart], currentStart);
      if (match >= 0 && match < middleCurrentEnd) {
        for (let index = currentStart; index < match; index++) ops.push({ kind: "added", currentIndex: index });
        ops.push({ kind: "context", previousIndex: previousStart, currentIndex: match });
        for (let index = match + 1; index < middleCurrentEnd; index++) ops.push({ kind: "added", currentIndex: index });
      } else {
        ops.push({ kind: "removed", previousIndex: previousStart });
        for (let index = currentStart; index < middleCurrentEnd; index++) ops.push({ kind: "added", currentIndex: index });
      }
    } else if (currentLength === 1) {
      const match = previous.indexOf(current[currentStart], previousStart);
      if (match >= 0 && match < middlePreviousEnd) {
        for (let index = previousStart; index < match; index++) ops.push({ kind: "removed", previousIndex: index });
        ops.push({ kind: "context", previousIndex: match, currentIndex: currentStart });
        for (let index = match + 1; index < middlePreviousEnd; index++) ops.push({ kind: "removed", previousIndex: index });
      } else {
        for (let index = previousStart; index < middlePreviousEnd; index++) ops.push({ kind: "removed", previousIndex: index });
        ops.push({ kind: "added", currentIndex: currentStart });
      }
    } else {
      const previousMiddle = previousStart + Math.floor(previousLength / 2);
      const left = lcsPrefixLengths(previous, previousStart, previousMiddle, current, currentStart, middleCurrentEnd, false);
      const right = lcsPrefixLengths(previous, previousMiddle, middlePreviousEnd, current, currentStart, middleCurrentEnd, true);
      const middleCurrentLength = middleCurrentEnd - currentStart;
      let split = 0, best = -1;
      for (let index = 0; index <= middleCurrentLength; index++) {
        const score = left[index] + right[middleCurrentLength - index];
        if (score > best) { best = score; split = index; }
      }
      const currentMiddle = currentStart + split;
      appendLargeDiff(previous, current, previousStart, previousMiddle, currentStart, currentMiddle, ops);
      appendLargeDiff(previous, current, previousMiddle, middlePreviousEnd, currentMiddle, middleCurrentEnd, ops);
    }
  }
  for (let index = suffix; index > 0; index--) {
    ops.push({ kind: "context", previousIndex: previousEnd - index, currentIndex: currentEnd - index });
  }
}

function lcsPrefixLengths(previous: string[], previousStart: number, previousEnd: number, current: string[], currentStart: number, currentEnd: number, reverse: boolean): Uint32Array {
  const currentLength = currentEnd - currentStart;
  const previousLength = previousEnd - previousStart;
  const row = new Uint32Array(currentLength + 1);
  for (let previousOffset = 0; previousOffset < previousLength; previousOffset++) {
    const previousLine = previous[reverse ? previousEnd - previousOffset - 1 : previousStart + previousOffset];
    let diagonal = 0;
    for (let currentOffset = 1; currentOffset <= currentLength; currentOffset++) {
      const oldValue = row[currentOffset];
      const currentLine = current[reverse ? currentEnd - currentOffset : currentStart + currentOffset - 1];
      row[currentOffset] = previousLine === currentLine ? diagonal + 1 : Math.max(row[currentOffset], row[currentOffset - 1]);
      diagonal = oldValue;
    }
  }
  return row;
}

/** Align two Markdown text bodies as a split Git-style line diff. */
export function compareTextLines(current: string | null, previous: string | null): { lines: TextDiffLine[]; counts: TextDiffCounts } {
  const split = (value: string | null) => {
    if (value === null || value === "") return [];
    const lines = value.replace(/\r\n?/g, "\n").split("\n");
    if (lines.at(-1) === "") lines.pop();
    return lines;
  };
  const currentLines = split(current);
  const previousLines = split(previous);
  const n = previousLines.length;
  const m = currentLines.length;
  const ops: Array<{ kind: "context" | "added" | "removed"; currentIndex?: number; previousIndex?: number }> = [];

  // Use the compact dynamic-programming table for small inputs and a
  // linear-memory Hirschberg alignment for large inputs so line alignment stays exact.
  if ((n + 1) * (m + 1) > 400_000) {
    appendLargeDiff(previousLines, currentLines, 0, n, 0, m, ops);
  } else {
    const width = m + 1;
    const table = new Uint32Array((n + 1) * width);
    for (let oldIndex = n - 1; oldIndex >= 0; oldIndex--) {
      for (let newIndex = m - 1; newIndex >= 0; newIndex--) {
        const offset = oldIndex * width + newIndex;
        table[offset] = previousLines[oldIndex] === currentLines[newIndex]
          ? table[(oldIndex + 1) * width + newIndex + 1] + 1
          : Math.max(table[(oldIndex + 1) * width + newIndex], table[oldIndex * width + newIndex + 1]);
      }
    }
    let oldIndex = 0, newIndex = 0;
    while (oldIndex < n || newIndex < m) {
      if (oldIndex < n && newIndex < m && previousLines[oldIndex] === currentLines[newIndex]) {
        ops.push({ kind: "context", currentIndex: newIndex++, previousIndex: oldIndex++ });
      } else if (oldIndex < n && (newIndex >= m || table[(oldIndex + 1) * width + newIndex] >= table[oldIndex * width + newIndex + 1])) {
        ops.push({ kind: "removed", previousIndex: oldIndex++ });
      } else {
        ops.push({ kind: "added", currentIndex: newIndex++ });
      }
    }
  }

  const lines: TextDiffLine[] = [];
  let oldLine = 1, newLine = 1, index = 0;
  while (index < ops.length) {
    const op = ops[index];
    if (op.kind === "context") {
      lines.push({ kind: "context", currentLine: newLine++, currentText: currentLines[op.currentIndex!], previousLine: oldLine++, previousText: previousLines[op.previousIndex!] });
      index++;
      continue;
    }
    const removed: number[] = [], added: number[] = [];
    while (index < ops.length && ops[index].kind !== "context") {
      const edit = ops[index++];
      if (edit.kind === "removed") removed.push(edit.previousIndex!);
      else added.push(edit.currentIndex!);
    }
    const paired = Math.min(removed.length, added.length);
    for (let offset = 0; offset < paired; offset++) lines.push({ kind: "modified", previousLine: oldLine++, previousText: previousLines[removed[offset]], currentLine: newLine++, currentText: currentLines[added[offset]] });
    for (let offset = paired; offset < removed.length; offset++) lines.push({ kind: "removed", previousLine: oldLine++, previousText: previousLines[removed[offset]] });
    for (let offset = paired; offset < added.length; offset++) lines.push({ kind: "added", currentLine: newLine++, currentText: currentLines[added[offset]] });
  }
  const counts = lines.reduce<TextDiffCounts>((total, line) => {
    if (line.kind !== "context") total[line.kind]++;
    return total;
  }, { added: 0, removed: 0, modified: 0 });
  return { lines, counts };
}

export function countFeatureChanges(current: DomainDocumentFile[], previous: DomainDocumentFile[]): FeatureChangeCounts {
  const featureMap = (documents: DomainDocumentFile[]) => new Map(documents.flatMap(document =>
    (document.reading?.featureGroups ?? []).flatMap(group =>
      group.features.map(feature => [`${document.path}\u0000${group.title}\u0000${feature.id}`, feature] as const),
    ),
  ));
  const currentFeatures = featureMap(current);
  const previousFeatures = featureMap(previous);
  let added = 0, removed = 0, modified = 0;
  for (const [key, feature] of currentFeatures) {
    const previousFeature = previousFeatures.get(key);
    if (!previousFeature) added++;
    else if (featureContentChanged(feature, previousFeature)) modified++;
  }
  for (const key of previousFeatures.keys()) if (!currentFeatures.has(key)) removed++;
  return { added, removed, modified };
}

export type DiffRow = {
  key: string;
  section: string;
  label: string;
  depth: number;
  kind: DiffKind;
  current?: string;
  previous?: string;
};

export function compareText(current: string | undefined, previous: string | undefined): DiffKind {
  const currentText = current?.trim() ?? "";
  const previousText = previous?.trim() ?? "";
  if (currentText === previousText) return "unchanged";
  if (!previousText) return "added";
  if (!currentText) return "removed";
  return "modified";
}

function appendField(rows: DiffRow[], input: Omit<DiffRow, "kind">): void {
  if (input.current === undefined && input.previous === undefined) return;
  rows.push({ ...input, kind: compareText(input.current, input.previous) });
}

function appendEntity(
  rows: DiffRow[],
  input: Omit<DiffRow, "kind" | "current" | "previous"> & { current?: string; previous?: string; kind?: DiffKind },
): void {
  const kind: DiffKind = input.kind ?? (input.current === undefined
    ? "removed"
    : input.previous === undefined
      ? "added"
      : "unchanged");
  const entity = { ...input };
  delete entity.kind;
  rows.push({ ...entity, kind });
}

function keyed<T>(items: T[], key: (item: T) => string): Map<string, T> {
  return new Map(items.map(item => [key(item), item]));
}

function appendFeatureGroups(
  rows: DiffRow[],
  section: string,
  aspectPath: string,
  current: DomainDocumentFile | undefined,
  previous: DomainDocumentFile | undefined,
  depth: number,
): void {
  const currentGroups = current?.reading?.featureGroups ?? [];
  const previousGroups = previous?.reading?.featureGroups ?? [];
  const currentByTitle = keyed(currentGroups, group => group.title);
  const previousByTitle = keyed(previousGroups, group => group.title);
  const titles = [...new Set([...currentByTitle.keys(), ...previousByTitle.keys()])].sort();

  for (const title of titles) {
    const currentGroup = currentByTitle.get(title);
    const previousGroup = previousByTitle.get(title);
    appendEntity(rows, {
      key: `${aspectPath}/group:${title}`,
      section,
      label: `Feature Group · ${title}`,
      depth,
      current: currentGroup?.title,
      previous: previousGroup?.title,
    });

    const currentFeatures = keyed(currentGroup?.features ?? [], feature => feature.id);
    const previousFeatures = keyed(previousGroup?.features ?? [], feature => feature.id);
    const summaries = [...new Set([...currentFeatures.keys(), ...previousFeatures.keys()])].sort();
    for (const summary of summaries) {
      const currentFeature = currentFeatures.get(summary);
      const previousFeature = previousFeatures.get(summary);
      const descriptionKind = compareText(currentFeature?.descriptionMarkdown, previousFeature?.descriptionMarkdown);
      const futureStatusChanged = currentFeature !== undefined && previousFeature !== undefined
        && (currentFeature.isFuture ?? false) !== (previousFeature.isFuture ?? false);
      appendEntity(rows, {
        key: `${aspectPath}/group:${title}/feature:${summary}`,
        section,
        label: `Feature · ${summary}`,
        depth: depth + 1,
        current: currentFeature ? summary : undefined,
        previous: previousFeature ? summary : undefined,
        kind: currentFeature && previousFeature && (descriptionKind !== "unchanged" || futureStatusChanged) ? "modified" : undefined,
      });
      if (futureStatusChanged) appendField(rows, {
        key: `${aspectPath}/group:${title}/feature:${summary}/status`,
        section,
        label: "状态",
        depth: depth + 2,
        current: currentFeature!.isFuture === true ? "未来占位" : "当前 Feature",
        previous: previousFeature!.isFuture === true ? "未来占位" : "当前 Feature",
      });
      appendField(rows, {
        key: `${aspectPath}/group:${title}/feature:${summary}/description`,
        section,
        label: "详细描述",
        depth: depth + 2,
        current: currentFeature?.descriptionMarkdown,
        previous: previousFeature?.descriptionMarkdown,
      });
    }
  }
}

function appendAspects(
  rows: DiffRow[],
  section: string,
  envName: string,
  domainName: string,
  current: EnvDomain | undefined,
  previous: EnvDomain | undefined,
  depth: number,
): void {
  const currentAspects = keyed(current?.documents ?? [], aspect => aspect.path || aspect.aspect);
  const previousAspects = keyed(previous?.documents ?? [], aspect => aspect.path || aspect.aspect);
  const paths = [...new Set([...currentAspects.keys(), ...previousAspects.keys()])].sort();

  for (const aspectPath of paths) {
    const currentAspect = currentAspects.get(aspectPath);
    const previousAspect = previousAspects.get(aspectPath);
    const label = `Aspect · ${currentAspect?.aspect ?? previousAspect?.aspect ?? aspectPath}`;
    appendEntity(rows, {
      key: `${envName}.${domainName}.${aspectPath}`,
      section,
      label,
      depth,
      current: currentAspect?.aspect,
      previous: previousAspect?.aspect,
    });
    appendFeatureGroups(rows, section, aspectPath, currentAspect, previousAspect, depth + 1);
  }
  if ((current?.externalInterfaces?.length ?? 0) || (previous?.externalInterfaces?.length ?? 0)) {
    const path = `${envName}.${domainName}`;
    const currentDomainAspect = current?.externalInterfaces?.length ? { aspect: "外部接口", path, markdown: "", reading: { featureGroups: [{ title: "外部接口", features: current.externalInterfaces }] } } : undefined;
    const previousDomainAspect = previous?.externalInterfaces?.length ? { aspect: "外部接口", path, markdown: "", reading: { featureGroups: [{ title: "外部接口", features: previous.externalInterfaces }] } } : undefined;
    appendFeatureGroups(rows, section, path, currentDomainAspect, previousDomainAspect, depth + 1);
  }
}

function appendDomains(
  rows: DiffRow[],
  envName: string,
  current: EnvironmentDoc | undefined,
  previous: EnvironmentDoc | undefined,
): void {
  const section = `Environment · ${envName}`;
  const currentDomains = keyed(current?.parts.domains ?? [], domain => domain.name);
  const previousDomains = keyed(previous?.parts.domains ?? [], domain => domain.name);
  const names = [...new Set([...currentDomains.keys(), ...previousDomains.keys()])].sort();

  for (const name of names) {
    const currentDomain = currentDomains.get(name);
    const previousDomain = previousDomains.get(name);
    appendEntity(rows, {
      key: `${envName}.${name}`,
      section,
      label: `Domain · ${name}`,
      depth: 1,
      current: currentDomain?.name,
      previous: previousDomain?.name,
    });
    appendField(rows, {
      key: `${envName}.${name}/description`,
      section,
      label: "简介",
      depth: 2,
      current: currentDomain?.intro,
      previous: previousDomain?.intro,
    });
    appendAspects(rows, section, envName, name, currentDomain, previousDomain, 2);
  }
}

export function computeProjectSnapshotDiffs(
  current: ProjectSnapshotDTO,
  previous: ProjectSnapshotDTO,
): DiffRow[] {
  const rows: DiffRow[] = [];
  const projectSection = "项目";
  appendEntity(rows, {
    key: "project",
    section: projectSection,
    label: "项目",
    depth: 0,
    current: current.name,
    previous: previous.name,
  });
  appendField(rows, {
    key: "project/name",
    section: projectSection,
    label: "项目名称",
    depth: 1,
    current: current.name,
    previous: previous.name,
  });
  appendField(rows, {
    key: "project/version",
    section: projectSection,
    label: "项目版本",
    depth: 1,
    current: current.projectVersionLabel,
    previous: previous.projectVersionLabel,
  });
  appendField(rows, {
    key: "project/description",
    section: projectSection,
    label: "项目说明",
    depth: 1,
    current: current.projectDoc.markdown,
    previous: previous.projectDoc.markdown,
  });

  const currentEnvironments = keyed(current.environments, env => env.name);
  const previousEnvironments = keyed(previous.environments, env => env.name);
  const envNames = [...new Set([...currentEnvironments.keys(), ...previousEnvironments.keys()])].sort();
  for (const name of envNames) {
    const currentEnv = currentEnvironments.get(name);
    const previousEnv = previousEnvironments.get(name);
    const section = `Environment · ${name}`;
    appendEntity(rows, {
      key: `environment:${name}`,
      section,
      label: `Environment · ${name}`,
      depth: 0,
      current: currentEnv?.name,
      previous: previousEnv?.name,
    });
    for (const field of ["description", "dependencies", "communication", "startup"] as const) appendField(rows, {
      key: `environment:${name}/overview/${field}`,
      section,
      label: ({description:"简介",dependencies:"依赖",communication:"通信",startup:"开发启动"} as const)[field],
      depth: 1,
      current: currentEnv?.overview[field],
      previous: previousEnv?.overview[field],
    });
    appendDomains(rows, name, currentEnv, previousEnv);
  }

  const currentOwnership = current.sourceOwnership ?? {};
  const previousOwnership = previous.sourceOwnership ?? {};
  const paths = [...new Set([...Object.keys(currentOwnership), ...Object.keys(previousOwnership)])].sort();
  const ownershipClaims = (record: typeof currentOwnership[string] | undefined) => {
    if (!record) return undefined;
    return record.claims.slice().sort((left, right) => JSON.stringify(left.owner).localeCompare(JSON.stringify(right.owner))).map((claim) =>
      `${JSON.stringify(claim.owner)}: ${claim.ranges.map(([start, end]) => `[${start},${end}]`).join(", ")}`,
    ).join("\n");
  };
  for (const path of paths) {
    const currentRecord = currentOwnership[path];
    const previousRecord = previousOwnership[path];
    appendEntity(rows, {
      key: `source:${path}`,
      section: "源码认领",
      label: path,
      depth: 0,
      current: currentRecord ? path : undefined,
      previous: previousRecord ? path : undefined,
    });
    appendField(rows, {
      key: `source:${path}/claims`,
      section: "源码认领",
      label: "认领 Feature 与行区间",
      depth: 1,
      current: ownershipClaims(currentRecord),
      previous: ownershipClaims(previousRecord),
    });
    const hashValue = (record: typeof currentOwnership[string] | undefined) => !record ? undefined : record.sha256;
    appendField(rows, {
      key: `source:${path}/sha256`,
      section: "源码认领",
      label: "认领时 SHA-256",
      depth: 1,
      current: hashValue(currentRecord),
      previous: hashValue(previousRecord),
    });
  }
  return rows;
}

export function groupDiffRows(rows: DiffRow[]): Array<{ title: string; rows: DiffRow[] }> {
  const groups = new Map<string, DiffRow[]>();
  for (const row of rows) {
    const current = groups.get(row.section) ?? [];
    current.push(row);
    groups.set(row.section, current);
  }
  return [...groups].map(([title, groupRows]) => ({ title, rows: groupRows }));
}

export type { EnvironmentDoc, EnvDomain };
