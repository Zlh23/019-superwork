"use client";

import { useEffect, useMemo, useState } from "react";
import { DocTabs } from "@/components/DocTabs";
import { MarkdownView } from "@/components/MarkdownView";
import { MermaidView } from "@/components/MermaidView";
import {
  PhaseTestsTable,
  type PhaseTests,
} from "@/components/PhaseTestsTable";
import {
  TypeHoverProvider,
  TypeHoverScope,
  TypeRichText,
} from "@/components/TypeHover";
import type { TypesCatalog } from "@/lib/docs/typeRefs";

export type DomainInterface = {
  sig: string;
  desc: string;
  pseudo: string;
  mermaidSource: string;
  phases: PhaseTests[];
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

type Props = {
  environments: EnvironmentDoc[];
  /** 从图跳转：env + 可选 Domain + 可选方法签名 */
  focus?: {
    envName: string;
    domain?: string;
    ifaceSig?: string;
    rev: number;
  } | null;
};

const OVERVIEW_TAB = "__overview__";

function resolveIfaceSig(
  domain: EnvDomain | null | undefined,
  method: string,
): string {
  if (!domain || !method) return "";
  const bare = method.replace(/\(\)\s*$/, "").trim();
  const hit = domain.interfaces.find((i) => {
    const name = i.sig.replace(/\(.*$/, "");
    return (
      i.sig === method ||
      i.sig === bare ||
      i.sig === `${bare}()` ||
      name === bare
    );
  });
  return hit?.sig || (bare.includes("(") ? bare : `${bare}()`);
}

/** 右侧：Environment（概览 + 内嵌 Domain）；测试用表格 */
export function EnvironmentPanel({ environments, focus = null }: Props) {
  const [activeName, setActiveName] = useState("");
  const [sectionId, setSectionId] = useState(OVERVIEW_TAB);
  const [ifaceSig, setIfaceSig] = useState("");

  useEffect(() => {
    if (!environments.length) {
      setActiveName("");
      return;
    }
    if (!environments.some((e) => e.name === activeName)) {
      setActiveName(environments[0].name);
      setSectionId(OVERVIEW_TAB);
      setIfaceSig("");
    }
  }, [environments, activeName]);

  useEffect(() => {
    if (!focus?.envName) return;
    const env = environments.find((e) => e.name === focus.envName);
    if (!env) return;
    setActiveName(focus.envName);
    if (focus.domain && env.parts.domains.some((d) => d.name === focus.domain)) {
      setSectionId(focus.domain);
      const domain = env.parts.domains.find((d) => d.name === focus.domain);
      if (focus.ifaceSig) {
        setIfaceSig(resolveIfaceSig(domain, focus.ifaceSig));
      } else {
        setIfaceSig("");
      }
    } else {
      setSectionId(OVERVIEW_TAB);
      setIfaceSig("");
    }
  }, [focus, environments]);

  const env = useMemo(
    () => environments.find((e) => e.name === activeName) || null,
    [environments, activeName],
  );

  const domains = env?.parts?.domains || [];
  const phases = env?.parts?.phases || [];

  useEffect(() => {
    if (sectionId === OVERVIEW_TAB) return;
    if (!domains.some((d) => d.name === sectionId)) {
      setSectionId(OVERVIEW_TAB);
      setIfaceSig("");
    }
  }, [domains, sectionId]);

  const activeDomain = useMemo(
    () => domains.find((d) => d.name === sectionId) || null,
    [domains, sectionId],
  );

  const activeIface = useMemo(() => {
    if (!activeDomain?.interfaces.length) return null;
    if (
      ifaceSig &&
      activeDomain.interfaces.some((i) => i.sig === ifaceSig)
    ) {
      return activeDomain.interfaces.find((i) => i.sig === ifaceSig) || null;
    }
    return activeDomain.interfaces[0];
  }, [activeDomain, ifaceSig]);

  const sectionTabs = useMemo(
    () => [
      { id: OVERVIEW_TAB, label: "概览" },
      ...domains.map((d) => ({ id: d.name, label: d.name })),
    ],
    [domains],
  );

  return (
    <div className="env-panel flex min-h-0 flex-col overflow-hidden">
      <DocTabs
        className="env-tabbar flex-shrink-0"
        items={environments.map((e) => ({ id: e.name, label: e.name }))}
        activeId={activeName}
        onChange={(id) => {
          setActiveName(id);
          setSectionId(OVERVIEW_TAB);
          setIfaceSig("");
        }}
        emptyLabel="无 Environment"
      />

      {!env ? (
        <div className="env-scroll min-h-0 flex-1 overflow-auto px-3 py-3">
          <p className="text-xs text-zinc-500">选择 Environment</p>
        </div>
      ) : env.error ? (
        <div className="env-scroll min-h-0 flex-1 overflow-auto px-3 py-3">
          <p className="text-xs text-red-300">
            {env.name}：{env.error}
          </p>
        </div>
      ) : (
        <>
          <DocTabs
            className="env-section-tabs flex-shrink-0"
            items={sectionTabs}
            activeId={sectionId}
            onChange={(id) => {
              setSectionId(id);
              setIfaceSig("");
            }}
          />

          <TypeHoverProvider catalog={env.types || {}} envName={env.name}>
            <TypeHoverScope className="env-scroll min-h-0 flex-1 overflow-auto px-3 py-3">
              {sectionId === OVERVIEW_TAB ? (
                <>
                  <MarkdownView markdown={env.parts.intro} />
                  {env.parts.composition ? (
                    <section className="mt-3">
                      <h4 className="mb-1 text-xs font-semibold tracking-wide text-zinc-200">
                        组成
                      </h4>
                      <MarkdownView markdown={env.parts.composition} />
                    </section>
                  ) : null}
                  {env.parts.preTests ? (
                    <section className="mt-3">
                      <h4 className="mb-1 text-xs font-semibold tracking-wide text-zinc-200">
                        项目前测试
                      </h4>
                      <MarkdownView
                        className="check-list"
                        markdown={env.parts.preTests}
                      />
                    </section>
                  ) : null}
                  {phases.length ? (
                    <section className="mt-4">
                      <PhaseTestsTable phases={phases} />
                    </section>
                  ) : null}
                </>
              ) : activeDomain ? (
                <DomainSection
                  domain={activeDomain}
                  iface={activeIface}
                  onIfaceChange={setIfaceSig}
                />
              ) : (
                <p className="text-xs text-zinc-500">没有该 Domain</p>
              )}
            </TypeHoverScope>
          </TypeHoverProvider>
        </>
      )}
    </div>
  );
}

function DomainSection({
  domain,
  iface,
  onIfaceChange,
}: {
  domain: EnvDomain;
  iface: DomainInterface | null;
  onIfaceChange: (sig: string) => void;
}) {
  return (
    <div className="domain-section">
      {domain.desc ? (
        <MarkdownView markdown={domain.desc} />
      ) : domain.intro ? (
        <MarkdownView markdown={domain.intro} />
      ) : null}
      {(domain.fields && domain.fields.length) || domain.state ? (
        <section className="mt-3">
          <h4 className="mb-1 text-xs font-semibold tracking-wide text-zinc-200">
            字段
          </h4>
          {domain.fields && domain.fields.length ? (
            <div className="domain-fields overflow-x-auto">
              <table className="domain-fields-table">
                <thead>
                  <tr>
                    <th>字段</th>
                    <th>类型</th>
                    <th>含义</th>
                  </tr>
                </thead>
                <tbody>
                  {domain.fields.map((f) => (
                    <tr key={f.name}>
                      <td>
                        <code>{f.name}</code>
                      </td>
                      <td>
                        <code>
                          <TypeRichText text={f.typeRef} />
                        </code>
                      </td>
                      <td>
                        <TypeRichText text={f.meaning || ""} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <MarkdownView markdown={domain.state || ""} />
          )}
        </section>
      ) : null}

      {!domain.interfaces.length ? (
        <p className="mt-3 text-xs text-zinc-500">没有公开接口</p>
      ) : (
        <>
          <div className="mt-3">
            <DocTabs
              items={domain.interfaces.map((i) => ({
                id: i.sig,
                label: i.sig,
              }))}
              activeId={iface?.sig || ""}
              onChange={onIfaceChange}
            />
          </div>

          {iface ? (
            <div className="doc-tab-panel" role="tabpanel">
              {iface.desc ? (
                <p className="mb-2 text-[15px] text-zinc-300">
                  <TypeRichText text={iface.desc} />
                </p>
              ) : null}
              {iface.pseudo ? (
                <pre className="mb-3 overflow-auto rounded bg-zinc-900/80 p-2 text-[13px] leading-snug text-zinc-300">
                  <TypeRichText text={iface.pseudo} />
                </pre>
              ) : null}
              <MermaidView source={iface.mermaidSource} className="mb-3" />

              {iface.phases.length ? (
                <section className="mt-2">
                  <PhaseTestsTable phases={iface.phases} />
                </section>
              ) : (
                <p className="mt-2 text-xs text-zinc-500">
                  该接口没有测试
                </p>
              )}
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
