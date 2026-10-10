"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { DocTabs } from "@/Layout/components/DocTabs";
import { MarkdownView } from "@/Layout/components/MarkdownView";
import { OverviewSectionsView } from "@/Layout/components/OverviewSectionsView";
import { parseOverviewSections } from "@backend/Compiler/docs/overviewSections";
import {
  PhaseTestsTable,
  type PhaseTests,
  type TestRow,
  type TestStatus,
} from "@/Layout/components/PhaseTestsTable";
import {
  TypeHoverProvider,
  TypeHoverScope,
  TypeRichText,
} from "@/Layout/components/TypeHover";
import { DomainColorProvider } from "@/Layout/components/TypeRichText";
import type { TypesCatalog } from "@backend/Compiler/docs/typeRefs";
import { displayEnvName } from "@/Diagram/scene/envDisplay";
import { colorsForDomains } from "@/Diagram/scene/layout/extract/colors";
import { useDocsPanelLayout } from "@/Layout/workspace/useDocsPanelLayout";
import {
  DESIGN_SPLIT_MAX,
  DESIGN_SPLIT_MIN,
  DOMAIN_SPLIT_MAX,
  DOMAIN_SPLIT_MIN,
  ENV_SPLIT_MAX,
  ENV_SPLIT_MIN,
} from "@/Layout/workspace/persistWorkspace";
import { buildSourceTree, SourceTree } from "@/Layout/components/SourceTree";
import { DomainDesignDistribution, INTERNAL_DOCUMENT_COLORS } from "@/Layout/components/DomainDesignDistribution";
import { InterfaceExplanation } from "@/Layout/components/InterfaceExplanation";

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
    implementedInterfaces: string[];
    implementationFiles: string[];
    resolvedImplementationFiles?: string[];
    resolvedImplementationFileStats?: Array<{ path: string; lineCount: number }>;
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

function firstDomainName(env: EnvironmentDoc | null | undefined): string {
  return env?.parts?.domains?.[0]?.name || "";
}

function withoutDesignMetadata(markdown: string): string {
  return String(markdown || "")
    .replace(/^(?:(?:实现|认领)\s*Interface|实现文件|实现\s*Skill)\s*[：:].*(?:\r?\n)?/gim, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** 设计上半区：只留描述，去掉元数据行与「## 伪代码」块。 */
function designDescriptionMarkdown(markdown: string): string {
  const bare = withoutDesignMetadata(markdown);
  const lines = bare.split(/\r?\n/);
  const out: string[] = [];
  let skipPseudo = false;
  for (const line of lines) {
    const heading = line.match(/^##\s+(.+)$/)?.[1]?.trim();
    if (heading) {
      skipPseudo = heading === "伪代码";
      if (skipPseudo) continue;
    }
    if (skipPseudo) continue;
    out.push(line);
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

const EMPTY_DOMAINS: EnvDomain[] = [];

function resolveIfaceSig(
  domain: EnvDomain | null | undefined,
  iface: string,
): string {
  if (!domain || !iface) return "";
  const bare = iface.replace(/\(\)\s*$/, "").trim();
  const hit = domain.interfaces.find((i) => {
    const name = i.sig.replace(/\(.*$/, "");
    return (
      i.sig === iface ||
      i.sig === bare ||
      i.sig === `${bare}()` ||
      name === bare
    );
  });
  return hit?.sig || (bare.includes("(") ? bare : `${bare}()`);
}

function matchIfaceSig(a: string, b: string): boolean {
  const name = (value: string) => String(value || "")
    .replace(/^(?:interface|method)\s+/i, "")
    .replace(/\s*·\s*.*$/, "")
    .split("(")[0]
    .trim();
  const bareA = name(a);
  const bareB = name(b);
  return Boolean(bareA) && bareA === bareB;
}

/** 右侧：Environment 顶层页签 → 固定概览框 / Domain 框（中间可拖分割） */
export function EnvironmentPanel({
  environments,
  focus = null,
  onDocsFocus,
  onInterfaceActivate,
}: Props) {
  const [activeName, setActiveName] = useState("");
  const [sectionId, setSectionId] = useState("");
  const [ifaceSig, setIfaceSig] = useState("");
  const [designTab, setDesignTab] = useState("");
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
  /** 同步最新页签，避免同帧内 iface/design 回调互相用陈旧闭包清空对方 */
  const navRef = useRef({
    activeName: "",
    sectionId: "",
    ifaceSig: "",
    designTab: "",
  });
  navRef.current = { activeName, sectionId, ifaceSig, designTab };
  const reportFocus = (
    next: {
      envName: string;
      domain?: string;
      interface?: string;
      internalFile?: string;
    },
  ) => {
    const payload = {
      envName: next.envName,
      domain: next.domain || "",
      ifaceSig: next.interface || "",
      designTab: next.internalFile || "",
    };
    navRef.current = {
      activeName: payload.envName,
      sectionId: payload.domain,
      ifaceSig: payload.ifaceSig,
      designTab: payload.designTab,
    };
    onDocsFocus?.({
      envName: payload.envName,
      domain: payload.domain,
      interface: payload.ifaceSig,
      internalFile: payload.designTab,
    });
  };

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

  const envNamesKey = environments.map((e) => e.name).join("\0");
  const focusKey = focus
    ? `${focus.rev}|${focus.envName}|${focus.domain || ""}|${focus.interface || ""}|${focus.internalFile || ""}`
    : "";
  const appliedFocusKey = useRef("");
  const didInitEnv = useRef(false);

  useEffect(() => {
    if (!environments.length) {
      setActiveName("");
      didInitEnv.current = false;
      return;
    }
    // 有持久化/外部焦点时勿抢先落到第一个 ENV
    if (focus?.envName && environments.some((e) => e.name === focus.envName)) {
      didInitEnv.current = true;
      return;
    }
    if (didInitEnv.current && environments.some((e) => e.name === activeName)) {
      return;
    }
    const nextEnv =
      environments.find((e) => e.name === activeName) || environments[0];
    const domain = firstDomainName(nextEnv);
    didInitEnv.current = true;
    setActiveName(nextEnv.name);
    setSectionId(domain);
    setIfaceSig("");
    setDesignTab("");
    reportFocus({
      envName: nextEnv.name,
      domain: "",
      interface: "",
      internalFile: "",
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [envNamesKey, focus?.envName]);

  // 每个 focusKey 只灌入一次本地页签，避免与子组件默认选中互相刷 rev
  useEffect(() => {
    if (!focus?.envName) return;
    if (appliedFocusKey.current === focusKey) return;
    const env = environments.find((e) => e.name === focus.envName);
    if (!env) return;
    appliedFocusKey.current = focusKey;
    const domain =
      focus.domain && env.parts.domains.some((d) => d.name === focus.domain)
        ? focus.domain
        : firstDomainName(env);
    const domainDoc = env.parts.domains.find((d) => d.name === domain);
    const nextIface = focus.interface
      ? resolveIfaceSig(domainDoc, focus.interface)
      : "";
    const nextDesign = focus.internalFile || "";
    setActiveName(focus.envName);
    setSectionId(domain);
    setIfaceSig(nextIface);
    setDesignTab(nextDesign);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusKey, envNamesKey]);

  const env = useMemo(
    () => environments.find((e) => e.name === activeName) || null,
    [environments, activeName],
  );

  const domains = env?.parts?.domains ?? EMPTY_DOMAINS;
  const domainsKey = domains.map((d) => d.name).join("\0");

  const domainColors = useMemo(() => {
    const names = environments.flatMap((e) =>
      (e.parts?.domains || []).map((d) => d.name),
    );
    return colorsForDomains(names);
  }, [environments]);

  useEffect(() => {
    if (!domains.length) {
      setSectionId((s) => (s ? "" : s));
      return;
    }
    if (!domains.some((d) => d.name === sectionId)) {
      setSectionId(domains[0].name);
      setIfaceSig("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [domainsKey, sectionId]);

  const activeDomain = useMemo(
    () => domains.find((d) => d.name === sectionId) || null,
    [domains, sectionId],
  );

  const activeIface = useMemo(() => {
    if (!activeDomain?.interfaces.length || !ifaceSig) return null;
    if (ifaceSig.startsWith(DOMAIN_DOC_TAB_PREFIX)) return null;
    return activeDomain.interfaces.find((i) => i.sig === ifaceSig) || null;
  }, [activeDomain, ifaceSig]);

  const sectionTabs = useMemo(
    () =>
      domains.map((d) => ({
        id: d.name,
        label: d.name,
        envName: env?.name,
        domain: d.name,
        color: domainColors[d.name],
        status: aggregateStatus(domainTestRows(d)),
      })),
    [domains, domainColors, env?.name],
  );

  const domainAccent = sectionId ? domainColors[sectionId] : undefined;

  return (
    <div className="env-panel doc-tabbed flex min-h-0 flex-col overflow-hidden">
      <DocTabs
          className="env-tabbar flex-shrink-0"
          items={environments.map((e) => {
            const domainNames = (e.parts?.domains || []).map((d) => d.name);
            const gradientColors = domainNames
              .map((n) => domainColors[n])
              .filter(Boolean);
            return {
              id: e.name,
              label: displayEnvName(e.name),
              envName: e.name,
              status: aggregateStatus(envTestRows(e)),
              gradientColors,
            };
          })}
          activeId={activeName}
          onChange={(id) => {
            const nextEnv = environments.find((e) => e.name === id) || null;
            const domain = firstDomainName(nextEnv);
            setActiveName(id);
            setSectionId(domain);
            setIfaceSig("");
            setDesignTab("");
            reportFocus({
              envName: id,
              domain: "",
              interface: "",
              internalFile: "",
            });
          }}
          emptyLabel="无 Environment"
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
          <TypeHoverProvider catalog={env.types || {}} envName={env.name}>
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
                    <OverviewSectionsView
                      sections={(() => {
                        const fromDoc = parseOverviewSections(env.markdown || "");
                        if (fromDoc.structured) {
                          return {
                            intro: fromDoc.intro,
                            todo: fromDoc.todo,
                            history: fromDoc.history,
                            tests: fromDoc.tests,
                          };
                        }
                        // 未改成四段前：旧 intro/组成 先落在简介
                        const intro = [env.parts.intro, env.parts.composition]
                          .filter(Boolean)
                          .join("\n\n");
                        return { intro, todo: "", history: "", tests: "" };
                      })()}
                    />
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
                  {!sectionTabs.length ? (
                    <div className="doc-tabbed-panel">
                      <p className="domain-empty">没有 Domain</p>
                    </div>
                  ) : (
                    <>
                      <DocTabs
                        className="domain-tabbar"
                        items={sectionTabs}
                        activeId={sectionId}
                        onChange={(id) => {
                          setSectionId(id);
                          setIfaceSig("");
                          setDesignTab("");
                          reportFocus({
                            envName: activeName,
                            domain: id,
                            interface: "",
                            internalFile: "",
                          });
                        }}
                      />
                      <div className="doc-tabbed-panel env-domain-scroll">
                        {activeDomain ? (
                          <DomainSection
                            envName={env.name}
                            domain={activeDomain}
                            iface={activeIface}
                            activeTab={ifaceSig}
                            designTab={designTab}
                            focus={focus}
                            accentColor={domainAccent}
                            domainSplit={domainSplit}
                            designSplit={designSplit}
                            onDomainSplitChange={setDomainSplit}
                            onDesignSplitChange={setDesignSplit}
                            onIfaceChange={(sig) => {
                              const target = {
                                envName: navRef.current.activeName || activeName,
                                domain: navRef.current.sectionId || sectionId,
                                interface: sig,
                              };
                              onInterfaceActivate?.(target);
                              if (sig === navRef.current.ifaceSig) return;
                              setIfaceSig(sig);
                              reportFocus({
                                envName: target.envName,
                                domain: target.domain,
                                interface: sig,
                                internalFile: navRef.current.designTab,
                              });
                            }}
                            onDesignTabChange={(tab) => {
                              if (tab === navRef.current.designTab) return;
                              setDesignTab(tab);
                              setIfaceSig("");
                              reportFocus({
                                envName: navRef.current.activeName || activeName,
                                domain: navRef.current.sectionId || sectionId,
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

export function DomainSection({
  envName,
  domain,
  iface,
  activeTab,
  designTab,
  focus,
  accentColor,
  domainSplit,
  designSplit,
  onDomainSplitChange,
  onDesignSplitChange,
  onIfaceChange,
  onDesignTabChange,
}: {
  envName: string;
  domain: EnvDomain;
  iface: DomainInterface | null;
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
  const [expandedIfaceSig, setExpandedIfaceSig] = useState("");
  const stackRef = useRef<HTMLDivElement>(null);
  const designStackRef = useRef<HTMLDivElement>(null);
  const draggingSplit = useRef(false);
  const draggingDesignSplit = useRef(false);
  const designItems = (domain.documents || []).map((doc, index) => ({
      id: `${DOMAIN_DOC_TAB_PREFIX}${doc.id}`,
      label: doc.title,
      color: INTERNAL_DOCUMENT_COLORS[index % INTERNAL_DOCUMENT_COLORS.length],
      envName,
      domain: domain.name,
      internalFile: `${DOMAIN_DOC_TAB_PREFIX}${doc.id}`,
    }));
  const resolvedDesignTab =
    designTab && designItems.some((item) => item.id === designTab)
      ? designTab
      : designItems[0]?.id || "";
  const ownedKey = (domain.documents || [])
    .map((doc) => `${doc.id}:${(doc.implementedInterfaces || []).join(",")}`)
    .join("|");

  // 仅本地对齐展开方法；禁止在 effect 里 onIfaceChange/onDesignTabChange 回写 focus（会与父级灌入死循环）
  useEffect(() => {
    setExpandedIfaceSig("");
  }, [domain.name]);

  useEffect(() => {
    if (!iface?.sig) return;
    setExpandedIfaceSig((prev) =>
      matchIfaceSig(prev, iface.sig) ? prev : iface.sig,
    );
  }, [iface?.sig]);

  useEffect(() => {
    const owned =
      domain.documents?.find(
        (doc) => `${DOMAIN_DOC_TAB_PREFIX}${doc.id}` === resolvedDesignTab,
      )?.implementedInterfaces || [];
    if (!owned.length) {
      setExpandedIfaceSig((prev) => (prev ? "" : prev));
      return;
    }
    const pick = (sig: string) =>
      owned.find((item) => matchIfaceSig(item, sig)) || "";
    // 外部图点击带来的 activeTab 优先；否则旧本地选择会把导航拉回文档首方法。
    const next = pick(activeTab) || pick(expandedIfaceSig) || owned[0];
    if (next !== expandedIfaceSig) setExpandedIfaceSig(next);
  }, [resolvedDesignTab, ownedKey, domain.name, activeTab, expandedIfaceSig]);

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
  const activeDocument = domain.documents?.find(
    (doc) => `${DOMAIN_DOC_TAB_PREFIX}${doc.id}` === resolvedDesignTab,
  );
  const expandedIface =
    expandedIfaceSig
      ? domain.interfaces.find((i) => i.sig === expandedIfaceSig) || null
      : null;
  const selectImplementedInterface = (sig: string) => {
    setExpandedIfaceSig(sig);
    onIfaceChange(sig);
  };
  const ownedIfaces = activeDocument?.implementedInterfaces || [];
  const activeSourceFiles = activeDocument?.resolvedImplementationFiles || [];
  const activeSourceLineCounts = new Map(
    (activeDocument?.resolvedImplementationFileStats || []).map(({ path, lineCount }) => [path, lineCount]),
  );
  const activeSourceMaxLines = activeSourceFiles.reduce(
    (maximum, file) => Math.max(maximum, activeSourceLineCounts.get(file) || 0),
    0,
  );
  const activeSourceTree = buildSourceTree(activeSourceFiles, activeSourceLineCounts);

  return (
    <div
      className="domain-section"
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
          <OverviewSectionsView
            markdown={
              domain.overviewMarkdown ||
              (domain.intro ? `## 简介\n\n${domain.intro}` : "") ||
              (domain.desc ? `## 简介\n\n${domain.desc}` : "")
            }
            panelExtra={
              (domain.documents || []).length || (domain.resolvedImplementationFiles || []).length || hasFields ? (
                <>
                  {(domain.resolvedImplementationFiles || []).length ? (
                    <section className="domain-overview-fields">
                      <h4>Domain 源码</h4>
                      <div className="design-source-files" aria-label="该 Domain 认领的源码">
                        {(domain.resolvedImplementationFiles || []).map((file) => (
                          <code key={file}>
                            {file}
                            {domain.resolvedImplementationFileStats?.find((entry) => entry.path === file) ? (
                              <span className="source-line-count">
                                {domain.resolvedImplementationFileStats.find((entry) => entry.path === file)?.lineCount} 行
                              </span>
                            ) : null}
                          </code>
                        ))}
                      </div>
                    </section>
                  ) : null}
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

      {(domain.documents || []).length ? (
        <div className="domain-distribution-slot">
          <DomainDesignDistribution domain={domain} />
        </div>
      ) : null}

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
        {!designItems.length ? (
          <div className="doc-tabbed-panel">
            <p className="domain-empty">没有内部设计文档</p>
          </div>
        ) : (
          <>
            <DocTabs
              className="domain-kind-tabbar"
              items={designItems}
              activeId={resolvedDesignTab}
              onChange={(id) => {
                setExpandedIfaceSig("");
                onDesignTabChange(id);
              }}
            />
            <div
              className="doc-tabbed-panel domain-content-body domain-design-document"
              role="tabpanel"
              ref={designStackRef}
              data-env={envName}
              data-domain={domain.name}
              data-internal-file={resolvedDesignTab}
            >
                <div
                  className="domain-design-desc"
                  style={{ flex: `0 0 ${designSplit * 100}%` }}
                >
                  {activeDocument?.implementationSkills?.length ? (
                    <div className="design-source-files" aria-label="该设计使用的 Skill">
                      <span className="design-interface-links__label">Skill</span>
                      {(activeDocument.implementationSkills || []).map((skill) => (
                        <code key={skill}>{skill}</code>
                      ))}
                    </div>
                  ) : null}
                  <MarkdownView
                    markdown={designDescriptionMarkdown(activeDocument?.markdown || "")}
                  />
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
                    aria-label="该设计认领的源码"
                  >
                    <span className="domain-design-pane-label">源码</span>
                    {!activeSourceFiles.length ? (
                      <p className="domain-empty">没有认领源码</p>
                    ) : (
                      <SourceTree node={activeSourceTree} maxLines={activeSourceMaxLines} />
                    )}
                  </aside>
                  <div className="domain-design-interface-pane">
                    <nav
                      className="domain-design-interface-tabs"
                      aria-label="该设计的方法与阶段行为"
                      role="tablist"
                    >
                      {!ownedIfaces.length ? (
                        <span className="domain-design-pane-label">未认领方法或阶段行为</span>
                      ) : ownedIfaces.map((sig) => {
                          const selected = expandedIfaceSig === sig;
                          const status = aggregateStatus(
                            (domain.interfaces.find((i) => i.sig === sig)?.phases || [])
                              .flatMap((p) => p.rows || p.aiRows || []),
                          );
                          return (
                            <button
                              key={sig}
                              type="button"
                              role="tab"
                              className={`design-method-tab${selected ? " is-active" : ""}${status ? ` is-${status}` : ""}`}
                              aria-selected={selected}
                              onClick={() => selectImplementedInterface(sig)}
                              data-env={envName}
                              data-domain={domain.name}
                              data-internal-file={resolvedDesignTab}
                              data-interface={sig}
                            >
                              {domain.interfaces.find((i) => i.sig === sig)?.declarationKind === "stage-behavior" ? `阶段行为 · ${sig}` : sig}
                            </button>
                          );
                        })}
                    </nav>
                    <div className="domain-design-method-pseudo" role="tabpanel">
                      {expandedIface ? (
                        <InterfaceExplanation
                          iface={expandedIface}
                          sourceFiles={activeSourceFiles}
                        />
                      ) : (
                        <p className="domain-empty">选择上方接口查看伪代码</p>
                      )}
                    </div>
                  </div>
                </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
