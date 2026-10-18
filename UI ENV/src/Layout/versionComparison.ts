import type {
  DomainDocumentFile,
  EnvDomain,
  EnvironmentDoc,
  ProjectSnapshotDTO,
} from "@/shared/bridge/appBridge";

export type DiffKind = "added" | "removed" | "modified" | "unchanged";

export type FeatureChangeCounts = { added: number; removed: number };

export function countFeatureChanges(current: DomainDocumentFile[], previous: DomainDocumentFile[]): FeatureChangeCounts {
  const featureKeys = (documents: DomainDocumentFile[]) => new Set(documents.flatMap(document =>
    (document.reading?.featureGroups ?? []).flatMap(group =>
      group.features.map(feature => `${group.title}\u0000${feature.summary}`),
    ),
  ));
  const currentKeys = featureKeys(current);
  const previousKeys = featureKeys(previous);
  let added = 0;
  let removed = 0;
  for (const key of currentKeys) if (!previousKeys.has(key)) added++;
  for (const key of previousKeys) if (!currentKeys.has(key)) removed++;
  return { added, removed };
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

    const currentFeatures = keyed(currentGroup?.features ?? [], feature => feature.summary);
    const previousFeatures = keyed(previousGroup?.features ?? [], feature => feature.summary);
    const summaries = [...new Set([...currentFeatures.keys(), ...previousFeatures.keys()])].sort();
    for (const summary of summaries) {
      const currentFeature = currentFeatures.get(summary);
      const previousFeature = previousFeatures.get(summary);
      const descriptionKind = compareText(currentFeature?.descriptionMarkdown, previousFeature?.descriptionMarkdown);
      appendEntity(rows, {
        key: `${aspectPath}/group:${title}/feature:${summary}`,
        section,
        label: `Feature · ${summary}`,
        depth: depth + 1,
        current: currentFeature ? summary : undefined,
        previous: previousFeature ? summary : undefined,
        kind: currentFeature && previousFeature && descriptionKind !== "unchanged" ? "modified" : undefined,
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
    appendField(rows, {
      key: `${aspectPath}/implemented-interfaces`,
      section,
      label: "实现的接口",
      depth: depth + 1,
      current: currentAspect?.implementedInterfaces?.slice().sort().join("\n"),
      previous: previousAspect?.implementedInterfaces?.slice().sort().join("\n"),
    });
    appendFeatureGroups(rows, section, aspectPath, currentAspect, previousAspect, depth + 1);
  }
}

function appendInterfaces(
  rows: DiffRow[],
  section: string,
  envName: string,
  domainName: string,
  current: EnvDomain | undefined,
  previous: EnvDomain | undefined,
  depth: number,
): void {
  const currentInterfaces = keyed(current?.interfaces ?? [], iface => iface.sig);
  const previousInterfaces = keyed(previous?.interfaces ?? [], iface => iface.sig);
  const signatures = [...new Set([...currentInterfaces.keys(), ...previousInterfaces.keys()])].sort();

  for (const sig of signatures) {
    const currentInterface = currentInterfaces.get(sig);
    const previousInterface = previousInterfaces.get(sig);
    const descriptionKind = compareText(currentInterface?.markdown, previousInterface?.markdown);
    appendEntity(rows, {
      key: `${envName}.${domainName}/interface:${sig}`,
      section,
      label: `接口 · ${sig}`,
      depth,
      current: currentInterface?.sig,
      previous: previousInterface?.sig,
      kind: currentInterface && previousInterface && descriptionKind !== "unchanged" ? "modified" : undefined,
    });
    appendField(rows, {
      key: `${envName}.${domainName}/interface:${sig}/readme`,
      section,
      label: "README",
      depth: depth + 1,
      current: currentInterface?.markdown,
      previous: previousInterface?.markdown,
    });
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
    appendInterfaces(rows, section, envName, name, currentDomain, previousDomain, 2);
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
    appendField(rows, {
      key: `environment:${name}/scope`,
      section,
      label: "范围",
      depth: 1,
      current: currentEnv?.scope,
      previous: previousEnv?.scope,
    });
    for (const field of ["dependencies", "communication", "startup"] as const) appendField(rows, {
      key: `environment:${name}/overview/${field}`,
      section,
      label: ({dependencies:"依赖",communication:"通信",startup:"启动"} as const)[field],
      depth: 1,
      current: currentEnv?.overview[field],
      previous: previousEnv?.overview[field],
    });
    appendDomains(rows, name, currentEnv, previousEnv);
  }

  const currentOwnership = current.sourceOwnership ?? {};
  const previousOwnership = previous.sourceOwnership ?? {};
  const paths = [...new Set([...Object.keys(currentOwnership), ...Object.keys(previousOwnership)])].sort();
  for (const path of paths) {
    const currentOwners = currentOwnership[path];
    const previousOwners = previousOwnership[path];
    const currentValue = currentOwners?.slice().sort().join("\n");
    const previousValue = previousOwners?.slice().sort().join("\n");
    appendEntity(rows, {
      key: `source:${path}`,
      section: "源码认领",
      label: path,
      depth: 0,
      current: currentOwners ? path : undefined,
      previous: previousOwners ? path : undefined,
    });
    appendField(rows, {
      key: `source:${path}/aspects`,
      section: "源码认领",
      label: "认领 Aspect",
      depth: 1,
      current: currentValue,
      previous: previousValue,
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
