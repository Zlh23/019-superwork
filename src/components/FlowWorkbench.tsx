"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { FlowDiagram } from "@/components/FlowDiagram";
import {
  EnvironmentPanel,
  type EnvironmentDoc,
} from "@/components/EnvironmentPanel";
import {
  ProjectOverviewCard,
  type ProjectDocView,
} from "@/components/ProjectOverviewCard";
import { TypeHoverProvider, TypeHoverScope } from "@/components/TypeHover";
import type { FlowIR } from "@/lib/flow";
import { mergeTypeCatalogs } from "@/lib/docs/typeRefs";

type ProjectPayload = {
  name: string;
  path?: string;
  source?: string;
  hasFlow: boolean;
  warnings: string[];
  ir: FlowIR | null;
  error?: string;
  projectDoc: ProjectDocView | null;
  environments: EnvironmentDoc[];
};

type Props = {
  initialProjects: string[];
  initialListError?: string;
};

export function FlowWorkbench({ initialProjects, initialListError = "" }: Props) {
  const [projects] = useState<string[]>(initialProjects);
  const [selected, setSelected] = useState("");
  const [loadingProject, setLoadingProject] = useState(false);
  const [listError] = useState(initialListError);
  const [payload, setPayload] = useState<ProjectPayload | null>(null);
  const [openStages, setOpenStages] = useState<string[]>([]);
  const [activeTabs, setActiveTabs] = useState<string[]>([]);
  const [collapsedEnvs, setCollapsedEnvs] = useState<string[]>([]);
  const [envFocus, setEnvFocus] = useState<{
    envName: string;
    domain?: string;
    ifaceSig?: string;
    rev: number;
  } | null>(null);

  useEffect(() => {
    const want = new URLSearchParams(window.location.search).get("project");
    if (want && projects.includes(want)) void loadProject(want);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadProject = useCallback(async (name: string) => {
    setSelected(name);
    const url = new URL(window.location.href);
    if (name) url.searchParams.set("project", name);
    else url.searchParams.delete("project");
    window.history.replaceState(null, "", url.pathname + url.search);

    if (!name) {
      setPayload(null);
      setOpenStages([]);
      setActiveTabs([]);
      setCollapsedEnvs([]);
      setEnvFocus(null);
      return;
    }
    setLoadingProject(true);
    try {
      const res = await fetch(`/api/project?${new URLSearchParams({ name })}`);
      const data = await res.json();
      if (!res.ok && !data.ir?.hasFlow) {
        setPayload({
          name,
          hasFlow: false,
          warnings: [data.error || "读取失败"],
          ir: null,
          error: data.error,
          projectDoc: data.projectDoc || null,
          environments: data.environments || [],
        });
        return;
      }
      const ir = data.ir as FlowIR;
      setPayload({
        name,
        path: data.path,
        source: data.source || "",
        hasFlow: !!ir?.hasFlow,
        warnings: data.warnings || ir?.warnings || [],
        ir,
        projectDoc: data.projectDoc || null,
        environments: data.environments || [],
      });
      setOpenStages(ir?.stages ? [...ir.stages] : []);
      const defaults = (ir?.tabGroups || [])
        .map((g) => g.tabs[0]?.id)
        .filter(Boolean) as string[];
      setActiveTabs(defaults);
      setCollapsedEnvs([]);
      setEnvFocus(null);
    } catch (err) {
      setPayload({
        name,
        hasFlow: false,
        warnings: [String((err as Error).message || err)],
        ir: null,
        projectDoc: null,
        environments: [],
      });
    } finally {
      setLoadingProject(false);
    }
  }, []);

  const onStageToggle = useCallback((label: string) => {
    setOpenStages((prev) => {
      const next = new Set(prev);
      if (next.has(label)) next.delete(label);
      else next.add(label);
      return [...next];
    });
  }, []);

  const onTabSelect = useCallback(
    (tabId: string) => {
      const ir = payload?.ir;
      if (!ir) return;
      const seedGroup = (ir.tabGroups || []).find((g) =>
        g.tabs.some((t) => t.id === tabId),
      );
      if (!seedGroup) return;
      setActiveTabs((prev) => {
        if (prev.includes(tabId)) return prev;
        const without = prev.filter(
          (id) => !seedGroup.tabs.some((t) => t.id === id),
        );
        return [...without, tabId];
      });
    },
    [payload],
  );

  const onEnvToggle = useCallback((envName: string) => {
    setCollapsedEnvs((prev) => {
      const next = new Set(prev);
      if (next.has(envName)) next.delete(envName);
      else next.add(envName);
      return [...next];
    });
  }, []);

  const onDomainSelect = useCallback(
    (target: { envName: string; domain: string }) => {
      setEnvFocus((prev) => ({
        envName: target.envName,
        domain: target.domain,
        ifaceSig: "",
        rev: (prev?.rev || 0) + 1,
      }));
    },
    [],
  );

  const onMethodSelect = useCallback(
    (target: { envName: string; domain: string; method: string }) => {
      setEnvFocus((prev) => ({
        envName: target.envName,
        domain: target.domain,
        ifaceSig: target.method,
        rev: (prev?.rev || 0) + 1,
      }));
    },
    [],
  );

  const ir = payload?.ir;

  const projectTypes = useMemo(
    () =>
      mergeTypeCatalogs(
        ...(payload?.environments || []).map((e) => e.types),
      ),
    [payload?.environments],
  );

  return (
    <div className="workbench-root gap-2 p-3 text-zinc-100">
      <div className="flow-workbench-toolbar flex flex-shrink-0 flex-wrap items-center gap-3">
        <label className="text-sm text-zinc-400">
          项目
          <select
            className="ml-2 rounded border border-zinc-600 bg-zinc-900 px-2 py-1 text-sm"
            value={selected}
            onChange={(e) => void loadProject(e.target.value)}
          >
            <option value="">选择 projects 下的目录</option>
            {projects.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
        {loadingProject ? (
          <span className="flow-loading-dot text-xs text-zinc-500">加载中…</span>
        ) : null}
        {listError ? <span className="text-xs text-red-300">{listError}</span> : null}
      </div>

      {payload ? (
        <>
          {payload.warnings?.length ? (
            <ul className="workspace-warnings list-inside list-disc text-xs text-amber-300/90">
              {payload.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          ) : null}
          <div
            key={payload.name || "empty"}
            className="flow-workbench-panel workspace-grid"
          >
            <section className="diagram-pane">
              <ProjectOverviewCard
                doc={payload.projectDoc}
                types={projectTypes}
              />
              <div className="diagram-card">
                {payload.hasFlow && ir ? (
                  <TypeHoverProvider catalog={projectTypes}>
                    <TypeHoverScope className="h-full min-h-0">
                      <FlowDiagram
                        ir={ir}
                        source={payload.source || ""}
                        viewState={{ openStages, activeTabs, collapsedEnvs }}
                        onStageToggle={onStageToggle}
                        onTabSelect={onTabSelect}
                        onEnvToggle={onEnvToggle}
                        onDomainSelect={onDomainSelect}
                        onMethodSelect={onMethodSelect}
                      />
                    </TypeHoverScope>
                  </TypeHoverProvider>
                ) : (
                  <p className="p-3 text-sm text-zinc-500">
                    {payload.error || "没有 controlled-flow"}
                  </p>
                )}
              </div>
            </section>

            <section className="side-pane">
              <EnvironmentPanel
                environments={payload.environments || []}
                focus={envFocus}
              />
            </section>
          </div>
        </>
      ) : (
        <p className="flow-workbench-panel text-sm text-zinc-500">
          选择一个项目查看流程
        </p>
      )}
    </div>
  );
}
