"use client";

import type { SourceClaimDTO, SourceChangeDTO } from "@/shared/bridge/appBridge";

import {
  useCallback,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { DesignDescription } from "./DesignDescription";
import type { DesignReading } from "../../shared/bridge/ProjectDocuments/parseDocParts";
import { EnvironmentIntro, DomainOverview } from "@/Documents/components/OverviewSectionsView";
import {
  type PhaseTests,
  type TestRow,
  type TestStatus,
} from "@/Documents/components/PhaseTestsTable";
import {
  TypeHoverProvider,
  TypeHoverScope,
  TypeRichText,
} from "@/Documents/components/TypeHover";
import { DomainColorProvider } from "@/Documents/components/TypeRichText";
import type { TypesCatalog } from "../../shared/bridge/ProjectDocuments/typeRefs";
import { displayEnvName } from "@/shared/environmentDisplay";
import { colorsForDomains } from "@/shared/domainColors";
import { useDocsPanelLayout } from "@/Documents/useDocsPanelLayout";
import {
  DESIGN_SPLIT_MAX,
  DESIGN_SPLIT_MIN,
  DOMAIN_SPLIT_MAX,
  DOMAIN_SPLIT_MIN,
  ENV_SPLIT_MAX,
  ENV_SPLIT_MIN,
} from "@/Layout/layoutSettings";
import { buildSourceTree, SourceTree, SourceChangeList } from "@/Documents/components/SourceTree";
import { DesignDistribution, aspectDistributionGroups, environmentDistributionGroups, projectDistributionGroups, ASPECT_COLORS } from "@/Documents/components/DomainDesignDistribution";

function resolveRowStatus(r: TestRow): TestStatus {
  if (r.status === "pass" || r.status === "fail" || r.status === "pending") {
    return r.status;
  }
  return r.pass ? "pass" : "pending";
}

/** 汇总底下全部用例：有失败→红；全成功→绿；否则灰 */
function aggregateStatus(rows: TestRow[]): TestStatus | undefined {
  if (!rows.length) return undefined;
  let anyPass = false;
  let anyPending = false;
  for (const r of rows) {
    const s = resolveRowStatus(r);
    if (s === "fail") return "fail";
    if (s === "pass") anyPass = true;
    else anyPending = true;
  }
  if (anyPending) return "pending";
  return anyPass ? "pass" : "pending";
}

function domainTestRows(domain: EnvDomain): TestRow[] {
  return domain.interfaces.flatMap((iface) =>
    (iface.phases || []).flatMap((p) => p.rows || p.aiRows || []),
  );
}

function phaseTestRows(phases: PhaseTests[]): TestRow[] {
  return (phases || []).flatMap((p) => p.rows || p.aiRows || []);
}

function envTestRows(env: EnvironmentDoc): TestRow[] {
  const parts = env.parts;
  if (!parts) return [];
  return [
    ...phaseTestRows(parts.phases || []),
    ...(parts.domains || []).flatMap(domainTestRows),
  ];
}

export type InterfaceBodyStep = {
  kind: "pseudo" | "call" | "note";
  text: string;
  depth?: number;
  sourceFile?: string;
  stepId?: string;
};

export type DomainInterface = {
  segmentation?: import("../../shared/bridge/Compiler/flow/types").NoteSegmentation;
  sig: string;
  declarationKind?: "interface" | "stage-behavior";
  desc: string;
  pseudo: string;
  /** 接口体步骤（$ / 调用）；时序展开内联用 */
  steps?: InterfaceBodyStep[];
  /** 触发本接口的入口 event（如 App.In.Question）；无则空 */
  event?: string;
  phases: PhaseTests[];
  /** CallStructure 投影：本接口调用的子接口树 */
  callTree?: {
    domain: string;
    interface: string;
    children: Array<{
      domain: string;
      interface: string;
      children: unknown[];
    }>;
  } | null;
};

export type EnvDomain = {
  name: string;
  intro: string;
  desc?: string;
  /** Domain 内部要维护的字段表（markdown）；标题用「字段」而非「状态」 */
  state?: string;
  fields?: Array<{
    name: string;
    typeName: string;
    typeRef: string;
    meaning: string;
  }>;
  interfaces: DomainInterface[];
  /** `_ENV/<Domain>.md` 内部实现契约（图契约等） */
  implMarkdown?: string;
  /** Domain 主文件概览：简介 / to do / 历史。 */
  overviewMarkdown?: string;
  implementationFiles?: string[];
  resolvedImplementationFiles?: string[];
  resolvedImplementationFileStats?: Array<{ path: string; lineCount: number }>;
  sourceClaims?: SourceClaimDTO[];
  sourceChanges?: SourceChangeDTO[];
  sourceChangeErrors?: string[];
  implementationSkills?: string[];
  /** Domain 级内部设计；约束方法但不等于方法清单。 */
  implementationContract?: {
    markdown: string;
    sections: Record<string, string>;
  };
  /** Domain 目录内除主文件与 types.md 外、可直接阅读的内部文档。 */
  documents?: Array<{
    id: string;
    title: string;
    path: string;
    markdown: string;
    reading?: DesignReading;
    implementedInterfaces: string[];
    implementationFiles: string[];
    resolvedImplementationFiles?: string[];
    resolvedImplementationFileStats?: Array<{ path: string; lineCount: number }>;
    sourceClaims?: SourceClaimDTO[];
    sourceChanges?: SourceChangeDTO[];
    sourceChangeErrors?: string[];
    implementationSkills: string[];
  }>;
};

export type EnvDocParts = {
  intro: string;
  composition: string;
  preTests: string;
  phases: PhaseTests[];
  domains: EnvDomain[];
};

export type EnvironmentDoc = {
  name: string;
  file: string;
  markdown: string;
  parts: EnvDocParts;
  /** ENV 的 types.md：name → 描述+表格 markdown */
  types?: TypesCatalog;
  error?: string;
};

type DocsFocus = {
  envName: string;
  domain?: string;
  interface?: string;
  internalFile?: string;
  rev: number;
};

type Props = {
  view: import("@/Context/documentNavigation").DocumentNavigation;
  environments: EnvironmentDoc[];
  /** Workspace 持久化的文档阅读位置；用户改页签必须写回 */
  focus?: DocsFocus | null;
  onDocsFocus?: (focus: {
    envName: string;
    domain?: string;
    interface?: string;
    internalFile?: string;
  }) => void;
  onInterfaceActivate?: (target: {
    envName: string;
    domain: string;
    interface: string;
  }) => void;
};

const DOMAIN_DOC_TAB_PREFIX = "__document__:";

const EMPTY_DOMAINS: EnvDomain[] = [];

/** Left pane: the original Environment and Domain selector/content arrangement. */
export function EnvironmentPanel({
  environments,
  view,
  focus = null,
  onDocsFocus,
  onInterfaceActivate,
}: Props) {
  const {activeName,sectionId,ifaceSig,designTab} = view;
  const {
    envSplit,
    domainSplit,
    designSplit,
    setEnvSplit,
    setDomainSplit,
    setDesignSplit,
  } = useDocsPanelLayout();
  const stackRef = useRef<HTMLDivElement>(null);
  const draggingSplit = useRef(false);
  const reportFocus = onDocsFocus || (() => {});
  const onSplitPointerDown = useCallback((event: ReactPointerEvent) => {
    event.preventDefault();
    draggingSplit.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
  }, []);
  const onSplitPointerMove = useCallback((event: ReactPointerEvent) => {
    if (!draggingSplit.current) return;
    const box = stackRef.current?.getBoundingClientRect();
    if (!box || box.height < 80) return;
    const ratio = (event.clientY - box.top) / box.height;
    setEnvSplit(ratio);
  }, [setEnvSplit]);
  const onSplitPointerUp = useCallback((event: ReactPointerEvent) => {
    draggingSplit.current = false;
    try { event.currentTarget.releasePointerCapture(event.pointerId); } catch { /* already released */ }
  }, []);

  const env = useMemo(
    () => environments.find((e) => e.name === activeName) || null,
    [environments, activeName],
  );

  const domains = env?.parts?.domains ?? EMPTY_DOMAINS;

  const domainColors = useMemo(() => {
    const names = environments.flatMap((e) =>
      (e.parts?.domains || []).map((d) => d.name),
    );
    return colorsForDomains(names);
  }, [environments]);

  const activeDomain = useMemo(
    () => domains.find((d) => d.name === sectionId) || null,
    [domains, sectionId],
  );

  const sectionTabs = useMemo(
    () => domains.map((domain) => ({
      id: domain.name,
      envName: env?.name,
      domain: domain.name,
      color: domainColors[domain.name],
      status: aggregateStatus(domainTestRows(domain)),
    })),
    [domains, domainColors, env?.name],
  );

  const domainAccent = sectionId ? domainColors[sectionId] : undefined;

  return (
    <div className="env-panel doc-tabbed flex min-h-0 flex-col overflow-hidden">
      <DesignDistribution
        label="Environment"
        groups={projectDistributionGroups(environments).map((group, index) => ({
          ...group,
          title: displayEnvName(group.title),
          envName: group.id,
          status: aggregateStatus(envTestRows(environments[index])),
        }))}
        activeId={activeName}
        onChange={(id) => reportFocus({ envName: id, domain: "", interface: "", internalFile: "" })}
      />

      {!env ? (
        <div className="doc-tabbed-panel env-scroll min-h-0 flex-1 overflow-auto">
          <p className="text-xs text-zinc-500">选择 Environment</p>
        </div>
      ) : env.error ? (
        <div className="doc-tabbed-panel env-scroll min-h-0 flex-1 overflow-auto">
          <p className="text-xs text-red-300">
            {env.name}：{env.error}
          </p>
        </div>
      ) : (
        <DomainColorProvider colors={domainColors}>
          <TypeHoverProvider catalog={Object.assign({},...environments.map(item=>item.types || {}),env.types || {})} envName={env.name}>
            <div
              className={`doc-tabbed-panel panel-content-grid is-document env-body${domainAccent ? " has-domain-accent" : ""}`}
              data-env={env.name}
              style={
                domainAccent
                  ? ({ ["--domain-accent"]: domainAccent } as CSSProperties)
                  : undefined
              }
            >
              <TypeHoverScope className="env-body-stack panel-main-scroll">
                <div className="env-split-stack" ref={stackRef}>
                <div
                  className="env-overview-slot"
                  style={{ flexBasis: `${envSplit * 100}%` }}
                >
                  <div className="env-overview-scroll">
                    <EnvironmentIntro key={env.name} markdown={[env.parts.intro, env.parts.composition].filter(Boolean).join("\n\n")} />
                  </div>
                </div>

                <div
                  className="env-layer-splitter"
                  role="separator"
                  aria-orientation="horizontal"
                  aria-valuemin={Math.round(ENV_SPLIT_MIN * 100)}
                  aria-valuemax={Math.round(ENV_SPLIT_MAX * 100)}
                  aria-valuenow={Math.round(envSplit * 100)}
                  aria-label="拖动调整概览与 Domain 高度占比"
                  onPointerDown={onSplitPointerDown}
                  onPointerMove={onSplitPointerMove}
                  onPointerUp={onSplitPointerUp}
                  onPointerCancel={onSplitPointerUp}
                />

                <div className="env-domains-slot doc-tabbed">
                  {!domains.length ? (
                    <div className="doc-tabbed-panel">
                      <p className="domain-empty">没有 Domain</p>
                    </div>
                  ) : (
                    <>
                      <DesignDistribution
                        label="Domain"
                        groups={environmentDistributionGroups(domains).map((group) => ({
                          ...group,
                          ...sectionTabs.find((tab) => tab.id === group.id),
                        }))}
                        activeId={sectionId}
                        onChange={(id) => reportFocus({ envName: activeName, domain: id, interface: "", internalFile: "" })}
                      />
                      <div className="doc-tabbed-panel env-domain-scroll">
                        {activeDomain ? (
                          <DomainSection
                            mode="overview"
                            envName={env.name}
                            domain={activeDomain}
                            activeTab={ifaceSig}
                            designTab={designTab}
                            focus={focus}
                            accentColor={domainAccent}
                            domainSplit={domainSplit}
                            designSplit={designSplit}
                            onDomainSplitChange={setDomainSplit}
                            onDesignSplitChange={setDesignSplit}
                            onIfaceChange={(sig) => {
                              if (sig === ifaceSig) return;
                              const target = {
                                envName: activeName,
                                domain: sectionId,
                                interface: sig,
                              };
                              onInterfaceActivate?.(target);

                              reportFocus({
                                envName: target.envName,
                                domain: target.domain,
                                interface: sig,
                                internalFile: designTab,
                              });
                            }}
                            onDesignTabChange={(tab) => {
                              if (tab === designTab) return;

                              reportFocus({
                                envName: activeName,
                                domain: sectionId,
                                interface: "",
                                internalFile: tab,
                              });
                            }}
                          />
                        ) : (
                          <p className="text-xs text-zinc-500">没有该 Domain</p>
                        )}
                      </div>
                    </>
                  )}
                </div>
                </div>
              </TypeHoverScope>
            </div>
          </TypeHoverProvider>
        </DomainColorProvider>
      )}
    </div>
  );
}

type AspectPanelProps = Pick<Props, "environments" | "view" | "focus" | "onDocsFocus" | "onInterfaceActivate">;

/** Aspect navigation and the selected document's original Feature reading surface. */
export function AspectPanel({ environments, view, focus = null, onDocsFocus, onInterfaceActivate }: AspectPanelProps) {
  const env = environments.find((item) => item.name === view.activeName) || null;
  const domain = env?.parts.domains.find((item) => item.name === view.sectionId) || null;
  const domainColors = useMemo(() => colorsForDomains(environments.flatMap((item) => (item.parts?.domains || []).map((entry) => entry.name))), [environments]);
  const { domainSplit, designSplit, setDomainSplit, setDesignSplit } = useDocsPanelLayout();
  if (!env || !domain) return <div className="aspect-panel" />;

  return (
    <div className="aspect-panel" aria-label="Aspect 内容">
      <DomainColorProvider colors={domainColors}>
        <TypeHoverProvider catalog={Object.assign({}, ...environments.map((item) => item.types || {}), env.types || {})} envName={env.name}>
          <TypeHoverScope className="aspect-panel__scope">
            <DomainSection
              mode="aspect"
              envName={env.name}
              domain={domain}
              activeTab={view.ifaceSig}
              designTab={view.designTab}
              focus={focus}
              accentColor={domainColors[domain.name]}
              domainSplit={domainSplit}
              designSplit={designSplit}
              onDomainSplitChange={setDomainSplit}
              onDesignSplitChange={setDesignSplit}
              onIfaceChange={(sig) => {
                const target = { envName: env.name, domain: domain.name, interface: sig };
                onInterfaceActivate?.(target);
                onDocsFocus?.({ ...target, internalFile: view.designTab });
              }}
              onDesignTabChange={(tab) => onDocsFocus?.({ envName: env.name, domain: domain.name, interface: "", internalFile: tab })}
            />
          </TypeHoverScope>
        </TypeHoverProvider>
      </DomainColorProvider>
    </div>
  );
}

export function DomainSection({
  mode = "all",
  envName,
  domain,
  activeTab,
  designTab,
  accentColor,
  domainSplit,
  designSplit,
  onDomainSplitChange,
  onDesignSplitChange,
  onIfaceChange,
  onDesignTabChange,
}: {
  mode?: "all" | "overview" | "aspect";
  envName: string;
  domain: EnvDomain;
  activeTab: string;
  designTab: string;
  focus?: DocsFocus | null;
  accentColor?: string;
  domainSplit: number;
  designSplit: number;
  onDomainSplitChange: (value: number) => void;
  onDesignSplitChange: (value: number) => void;
  onIfaceChange: (sig: string) => void;
  onDesignTabChange: (tab: string) => void;
}) {
  const [expandedSelection, setExpandedSelection] = useState<{ scope: string; sig: string }>({ scope: "", sig: "" });
  const stackRef = useRef<HTMLDivElement>(null);
  const designStackRef = useRef<HTMLDivElement>(null);
  const draggingSplit = useRef(false);
  const draggingDesignSplit = useRef(false);
  const aspectItems = (domain.documents || []).map((doc, index) => ({
      id: `${DOMAIN_DOC_TAB_PREFIX}${doc.id}`,
      label: doc.title,
      color: ASPECT_COLORS[index % ASPECT_COLORS.length],
      envName,
      domain: domain.name,
      internalFile: `${DOMAIN_DOC_TAB_PREFIX}${doc.id}`,
    }));
  const resolvedAspectId =
    designTab && aspectItems.some((item) => item.id === designTab)
      ? designTab
      : aspectItems[0]?.id || "";
  const activeAspectDoc = domain.documents?.find(
    (doc) => `${DOMAIN_DOC_TAB_PREFIX}${doc.id}` === resolvedAspectId,
  );
  const ownedIfaces = activeAspectDoc?.implementedInterfaces || [];
  const selectionScope = `${envName}|${domain.name}`;
  const localSelection = expandedSelection.scope === selectionScope ? expandedSelection.sig : "";
  // Context-selected methods win; otherwise keep a valid local choice, then use the first owned method.
  const expandedIfaceSig = ownedIfaces.includes(activeTab)
    ? activeTab
    : ownedIfaces.includes(localSelection)
      ? localSelection
      : ownedIfaces[0] || "";

  const onSplitPointerDown = useCallback((event: ReactPointerEvent) => {
    event.preventDefault();
    draggingSplit.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
  }, []);
  const onSplitPointerMove = useCallback((event: ReactPointerEvent) => {
    if (!draggingSplit.current) return;
    const box = stackRef.current?.getBoundingClientRect();
    if (!box || box.height < 80) return;
    const ratio = (event.clientY - box.top) / box.height;
    onDomainSplitChange(ratio);
  }, [onDomainSplitChange]);
  const onSplitPointerUp = useCallback((event: ReactPointerEvent) => {
    draggingSplit.current = false;
    try { event.currentTarget.releasePointerCapture(event.pointerId); } catch { /* already released */ }
  }, []);

  const onDesignSplitPointerDown = useCallback((event: ReactPointerEvent) => {
    event.preventDefault();
    draggingDesignSplit.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
  }, []);
  const onDesignSplitPointerMove = useCallback((event: ReactPointerEvent) => {
    if (!draggingDesignSplit.current) return;
    const box = designStackRef.current?.getBoundingClientRect();
    if (!box || box.height < 80) return;
    const ratio = (event.clientY - box.top) / box.height;
    onDesignSplitChange(ratio);
  }, [onDesignSplitChange]);
  const onDesignSplitPointerUp = useCallback((event: ReactPointerEvent) => {
    draggingDesignSplit.current = false;
    try { event.currentTarget.releasePointerCapture(event.pointerId); } catch { /* already released */ }
  }, []);

  const hasFields = Boolean(domain.fields?.length);
  const fields = domain.fields || [];
  const selectImplementedInterface = (sig: string) => {
    setExpandedSelection({ scope: selectionScope, sig });
    onIfaceChange(sig);
  };
  const activeSourceFiles = activeAspectDoc?.sourceClaims
    ? activeAspectDoc.sourceClaims.map(claim => claim.path)
    : [...new Set([...(activeAspectDoc?.resolvedImplementationFiles || []), ...(activeAspectDoc?.implementationFiles || [])])];
  const activeSourceLineCounts = new Map(
    (activeAspectDoc?.resolvedImplementationFileStats || []).map(({ path, lineCount }) => [path, lineCount]),
  );
  const activeSourceMaxLines = activeSourceFiles.reduce(
    (maximum, file) => Math.max(maximum, activeSourceLineCounts.get(file) || 0),
    0,
  );
  const activeSourceTree = buildSourceTree(activeSourceFiles, activeSourceLineCounts, activeAspectDoc?.sourceClaims || [], activeAspectDoc?.sourceChanges || []);

  return (
    <div
      className={`domain-section${mode === "all" ? "" : ` domain-section--${mode}`}`}
      data-env={envName}
      data-domain={domain.name}
      style={
        accentColor
          ? ({ ["--domain-accent"]: accentColor } as CSSProperties)
          : undefined
      }
      ref={stackRef}
    >
      <div
        className="domain-overview-slot"
        style={{ flexBasis: `${domainSplit * 100}%` }}
      >
        <div className="domain-overview-scroll">
          <DomainOverview key={`${envName}:${domain.name}`} stateMarkdown={domain.implMarkdown || ""}
            markdown={
              domain.overviewMarkdown ||
              (domain.intro ? `## 简介\n\n${domain.intro}` : "") ||
              (domain.desc ? `## 简介\n\n${domain.desc}` : "")
            }
            panelExtra={
              (domain.documents || []).length || hasFields ? (
                <>
                  {hasFields ? (
                <section className="domain-overview-fields">
                  <h4>字段</h4>
                  <div className="domain-fields overflow-x-auto">
                    <table className="domain-fields-table">
                      <thead><tr><th>字段</th><th>类型</th><th>含义</th></tr></thead>
                      <tbody>
                        {fields.map((f) => (
                          <tr key={f.name}>
                            <td><code>{f.name}</code></td>
                            <td><code><TypeRichText text={f.typeRef} /></code></td>
                            <td><TypeRichText text={f.meaning || ""} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
                  ) : null}
                </>
              ) : null
            }
          />
        </div>
      </div>

      <div
        className="env-layer-splitter"
        role="separator"
        aria-orientation="horizontal"
        aria-valuemin={Math.round(DOMAIN_SPLIT_MIN * 100)}
        aria-valuemax={Math.round(DOMAIN_SPLIT_MAX * 100)}
        aria-valuenow={Math.round(domainSplit * 100)}
        aria-label="拖动调整 Domain 概览与内容高度占比"
        onPointerDown={onSplitPointerDown}
        onPointerMove={onSplitPointerMove}
        onPointerUp={onSplitPointerUp}
        onPointerCancel={onSplitPointerUp}
      />

      <div className="domain-content-slot doc-tabbed">
        {!aspectItems.length ? (
          <div className="doc-tabbed-panel">
          <p className="domain-empty">当前 Aspect 没有内容</p>
          </div>
        ) : (
          <>
            <DesignDistribution label="Aspect" groups={aspectDistributionGroups(domain).map((group,index)=>({...group,...aspectItems[index],title:group.title}))}
              activeId={resolvedAspectId} onChange={id=>{setExpandedSelection({ scope: selectionScope, sig: "" });onDesignTabChange(id);}} />
            <div
              className="doc-tabbed-panel domain-content-body domain-design-document"
              role="tabpanel"
              ref={designStackRef}
              data-env={envName}
              data-domain={domain.name}
              data-entity-type="Aspect"
              data-internal-file={resolvedAspectId}
            >
                <div
                  className="domain-design-desc"
                  style={{ flex: `0 0 ${designSplit * 100}%` }}
                >
                  {activeAspectDoc?.implementationSkills?.length ? (
                    <div className="design-source-files" aria-label="该 Aspect 使用的 Skill">
                      <span className="design-interface-links__label">Skill</span>
                      {(activeAspectDoc.implementationSkills || []).map((skill) => (
                        <code key={skill}>{skill}</code>
                      ))}
                    </div>
                  ) : null}
                  <DesignDescription key={activeAspectDoc?.path} reading={activeAspectDoc?.reading} />
                </div>

                <div
                  className="env-layer-splitter design-inner-splitter"
                  role="separator"
                  aria-orientation="horizontal"
                  aria-valuemin={Math.round(DESIGN_SPLIT_MIN * 100)}
                  aria-valuemax={Math.round(DESIGN_SPLIT_MAX * 100)}
                  aria-valuenow={Math.round(designSplit * 100)}
                  aria-label="拖动调整描述与方法区高度"
                  onPointerDown={onDesignSplitPointerDown}
                  onPointerMove={onDesignSplitPointerMove}
                  onPointerUp={onDesignSplitPointerUp}
                  onPointerCancel={onDesignSplitPointerUp}
                />

                <div className="domain-design-methods">
                  <aside
                    className="domain-design-source-list"
                    aria-label="该 Aspect 认领的源码"
                  >
                    <span className="domain-design-pane-label">源码</span>
                    {!activeSourceFiles.length ? (
                      <p className="domain-empty">没有认领源码</p>
                    ) : (
                      <SourceTree node={activeSourceTree} maxLines={activeSourceMaxLines} />
                    )}
                    <SourceChangeList changes={activeAspectDoc?.sourceChanges || []} errors={activeAspectDoc?.sourceChangeErrors || []} />
                  </aside>
                  <div className="domain-design-interface-pane">
                    <nav className="domain-design-interface-list" aria-label="该 Aspect 的方法与阶段行为">
                      <span className="domain-design-pane-label">接口</span>
                      {!ownedIfaces.length ? (
                        <p className="domain-empty">未认领方法或阶段行为</p>
                      ) : <ul className="domain-design-interface-list__items">{ownedIfaces.map((sig) => {
                          const selected = expandedIfaceSig === sig;
                          const status = aggregateStatus(
                            (domain.interfaces.find((i) => i.sig === sig)?.phases || [])
                              .flatMap((p) => p.rows || p.aiRows || []),
                          );
                          return (
                            <li key={sig}>
                              <button
                                type="button"
                                className={`design-method-list-item${selected ? " is-active" : ""}${status ? ` is-${status}` : ""}`}
                                aria-current={selected ? "true" : undefined}
                                onClick={() => selectImplementedInterface(sig)}
                                data-env={envName}
                                data-domain={domain.name}
                                data-internal-file={resolvedAspectId}
                                data-interface={sig}
                              >
                                {domain.interfaces.find((i) => i.sig === sig)?.declarationKind === "stage-behavior" ? `阶段行为 · ${sig}` : sig}
                              </button>
                            </li>
                          );
                        })}</ul>}
                    </nav>
                  </div>
                </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
