"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { FlowIR } from "../shared/bridge/Compiler/flow";
import type { ProjectSnapshotDTO, ProjectUpdateDTO, SourceAnnotationViewDTO } from "../shared/bridge/appBridge";
import {resolveDocumentNavigation} from "./documentNavigation";
import { mergeTypeCatalogs } from "../shared/bridge/ProjectDocuments/typeRefs";
import {
  type FocusInput,
  type AnnotationNavigationTarget,
  type AnyAnnotationNavigationTarget,
  type WorkspaceFocus,
  type InterfaceSelection,
  type WorkspaceProject,
  type WorkspaceViewState,
  resolveAnnotationNavigation,
  matchAnnotation,
  revealAnnotation,
} from "./model";
import type { SourceAnnotationNavigationTarget } from "./model";
import {
  usesStageDirectory,
  resolveViewOnAccept,
  writePersistedView,
} from "./persistContext";

function emptyFailure(name: string, error: unknown): WorkspaceProject {
  return {
    name,
    source: "",
    hasFlow: false,
    errors: [String(error instanceof Error ? error.message : error)],
    warnings: [],
    ir: null,
    projectDoc: null,
    environments: [],
  };
}

export function useContextController(projects: string[]) {
  const requestGeneration = useRef(0);
  useEffect(() => () => { requestGeneration.current += 1; }, []);
  const [selected, setSelected] = useState("");
  const [loading, setLoading] = useState(false);
  const [project, setProject] = useState<WorkspaceProject | null>(null);
  const [openStages, setOpenStages] = useState<string[]>([]);
  const [activeTabs, setActiveTabs] = useState<string[]>([]);
  const [collapsedEnvs, setCollapsedEnvs] = useState<string[]>([]);
  const [focus, setFocus] = useState<WorkspaceFocus | null>(null);
  const [visibleInterfaces, setVisibleInterfacesState] = useState<InterfaceSelection[]>([]);
  const [persistReady, setPersistReady] = useState(false);
  const loadingView = useRef(false);
  const selectedRef = useRef("");
  const viewRef = useRef<WorkspaceViewState>({
    openStages: [],
    activeTabs: [],
    collapsedEnvs: [],
    focus: null,
  });

  useLayoutEffect(() => {
    selectedRef.current = selected;
    viewRef.current = { openStages, activeTabs, collapsedEnvs, focus };
  }, [selected, openStages, activeTabs, collapsedEnvs, focus]);

  const clearView = useCallback(() => {
    setOpenStages([]);
    setActiveTabs([]);
    setCollapsedEnvs([]);
    setFocus(null);
  }, []);

  const requestProjectSnapshot = useCallback(async (name: string): Promise<WorkspaceProject | null> => {
    const generation = ++requestGeneration.current;
    const previousName = selectedRef.current;
    const memory = { ...viewRef.current };
    loadingView.current = true;
    setPersistReady(false);
    setSelected(name);
    const url = new URL(window.location.href);
    if (name) url.searchParams.set("project", name);
    else url.searchParams.delete("project");
    window.history.replaceState(null, "", url.pathname + url.search);

    if (!name) {
      setLoading(false);
      setProject(null);
      clearView();
      loadingView.current = false;
      return null;
    }

    setLoading(true);
    try {
      const response = await fetch(`/api/project?${new URLSearchParams({ name })}`);
      const data = await response.json() as Partial<ProjectSnapshotDTO> & { error?: string };
      const ir = (data.ir || null) as FlowIR | null;
      const next: WorkspaceProject = {
        name,
        path: data.path,
        source: data.source || "",
        hasFlow: Boolean(ir?.hasFlow),
        errors: data.errors || (response.ok ? [] : [data.error || "读取失败"]),
        warnings: data.warnings || ir?.warnings || [],
        ir,
        error: data.error,
        testTree: data.testTree,
        projectDoc: data.projectDoc || null,
        environments: data.environments || [],
      };
      if (generation !== requestGeneration.current) return null;
      const view = resolveViewOnAccept({
        projectName: name,
        ir,
        previousProjectName: previousName,
        memory: previousName === name ? memory : null,
      });
      setProject(next);
      setOpenStages(view.openStages);
      setActiveTabs(view.activeTabs);
      setCollapsedEnvs(view.collapsedEnvs);
      setFocus(view.focus);
      writePersistedView(name, view);
      loadingView.current = false;
      setPersistReady(true);
      return next;
    } catch (error) {
      if (generation !== requestGeneration.current) return null;
      setProject(emptyFailure(name, error));
      clearView();
      loadingView.current = false;
      setPersistReady(false);
      return null;
    } finally {
      if (generation === requestGeneration.current) {
        setLoading(false);
        loadingView.current = false;
      }
    }
  }, [clearView]);

  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get("project");
    // Bootstrap app state from the browser URL after the available project list is known.
    // This external navigation sync must request the snapshot from an effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (requested && projects.includes(requested)) void requestProjectSnapshot(requested);
  }, [requestProjectSnapshot, projects]);

  useEffect(() => {
    if (!selected) return;
    const updates = new EventSource("/api/project/updates");
    const onUpdate = (event: MessageEvent<string>) => {
      try {
        const payload = JSON.parse(event.data) as Partial<ProjectUpdateDTO>;
        if (payload.project === selected) void requestProjectSnapshot(selected);
      } catch { /* ignore malformed update events */ }
    };
    updates.addEventListener("project-update", onUpdate as EventListener);
    return () => updates.close();
  }, [requestProjectSnapshot, selected]);

  useEffect(() => {
    if (!persistReady || !selected || loadingView.current) return;
    writePersistedView(selected, {
      openStages,
      activeTabs,
      collapsedEnvs,
      focus,
    });
  }, [
    persistReady,
    selected,
    openStages,
    activeTabs,
    collapsedEnvs,
    focus,
  ]);

  const selectStage = useCallback((label: string, eventTabId?: string) => {
    setOpenStages([label]);
    const group = project?.ir?.tabGroups?.find((item) => item.stage === label && item.tabs.length);
    if (!group) return;
    const tabId = eventTabId && group.tabs.some((tab) => tab.id === eventTabId)
      ? eventTabId
      : group.tabs[0]?.id;
    if (!tabId) return;
    setActiveTabs((current) => [
      ...current.filter((id) => !group.tabs.some((tab) => tab.id === id)),
      tabId,
    ]);
  }, [project?.ir]);


  const openStageDocument = useCallback((label: string, eventTabId?: string, target?: {domain:string;interface:string}) => {
    selectStage(label, eventTabId);
    const ir = project?.ir;
    const group = ir?.tabGroups?.find((item) => item.stage === label);
    const tab = (eventTabId && group?.tabs.find((item) => item.id === eventTabId)) || group?.tabs[0];
    const domain = target?.domain || tab?.anchorDomain || tab?.domains?.[0] || "";
    const envName = domain ? ir?.moduleEnv?.[domain] || "" : "";
    if (!domain || !envName) {
      return;
    }
    const env = project?.environments?.find((item) => item.name === envName);
    const domainDoc = env?.parts?.domains?.find((item) => item.name === domain);
    const interfaceName = target?.interface || String(tab?.label || "").split("(")[0].trim();
    const owningDoc = domainDoc?.documents?.find((doc) =>
      (doc.implementedInterfaces || []).some((sig) => sig.split("(")[0].trim() === interfaceName),
    );
    setFocus((current) => ({
      envName,
      domain,
      internalFile: owningDoc ? `__document__:${owningDoc.id}` : "",
      interface: target?.interface || tab?.label || "",
      rev: (current?.rev || 0) + 1,
    }));
  }, [project?.environments, project?.ir, selectStage]);

  const selectRuntimeEvent = useCallback((id: string) => {
    const group = project?.ir?.handlerGroups?.find((item) => item.tabs.some((tab) => tab.id === id));
    if (!group) return;
    setActiveTabs((current) => [...current.filter((tabId) => !group.tabs.some((tab) => tab.id === tabId)), id]);
  }, [project?.ir]);

  const toggleEnvironment = useCallback((envName: string) => {
    setCollapsedEnvs((current) => current.includes(envName)
      ? current.filter((name) => name !== envName)
      : [...current, envName]);
  }, []);

  const setDocsFocus = useCallback((target: FocusInput) => {
    const resolved = { ...target };
    if (!resolved.interface && resolved.internalFile && target.testId !== "") {
      const domain = project?.environments.find(env=>env.name === resolved.envName)?.parts.domains.find(domain=>domain.name === resolved.domain);
      const document = domain?.documents?.find(doc=>`__document__:${doc.id}` === resolved.internalFile);
      const first = document?.implementedInterfaces[0];
      const bare = (sig:string)=>sig.replace(/\(.*$/, "").trim();
      if (first) resolved.interface = domain?.interfaces.find(iface=>bare(iface.sig) === bare(first))?.sig || first;
    }
    setFocus((current) => {
      const next = {
        testId: target.testId,
        envName: resolved.envName,
        domain: resolved.domain || "",
        interface: resolved.interface || "",
        internalFile: resolved.internalFile || "",
      };
      if (
        current &&
        current.testId === next.testId &&
        current.envName === next.envName &&
        current.domain === next.domain &&
        current.interface === next.interface &&
        (current.internalFile || "") === next.internalFile
      ) {
        return current;
      }
      return {
        ...next,
        rev: (current?.rev || 0) + 1,
      };
    });
  }, [project]);

  const revealAnnotationTarget = useCallback(async (target: AnyAnnotationNavigationTarget) => {
    // Runtime guard: only accept source-identity targets
    if (!("project" in target) || !("sourceRevision" in target) || !("sourceFile" in target) || !("annotationKey" in target)) {
      return;
    }
    const sourceTarget = target as SourceAnnotationNavigationTarget;

    // Verify project name matches
    if (!project?.name || project.name !== sourceTarget.project) {
      return;
    }

    try {
      const navigation = await revealAnnotation(sourceTarget, {
        readAnnotationView: async (proj) => {
          const response = await fetch(`/api/annotations?${new URLSearchParams({ project: proj })}`);
          const annotationView = await response.json() as SourceAnnotationViewDTO & { error?: string };
          if (annotationView.error || !annotationView.annotations) {
            throw new Error(annotationView.error || "No annotations");
          }
          return { sourceRevision: annotationView.sourceRevision, annotations: annotationView.annotations };
        },
        refreshProjectSnapshot: requestProjectSnapshot,
        getGeneration: () => requestGeneration.current,
        isSelectedProject: (proj) => selectedRef.current === proj,
        currentProject: project,
      });

      if (navigation?.stage) selectStage(navigation.stage, navigation.stageTabId);
      if (navigation?.focus) {
        setFocus((current) => ({
          ...navigation.focus!,
          rev: (current?.rev || 0) + 1,
        }));
      }
    } catch {
      // Network error or failed navigation; cannot resolve annotation
    }
  }, [project, selectStage, requestProjectSnapshot, requestGeneration, selectedRef]);

  const selectDomain = useCallback((target: { envName: string; domain: string }) => {
    setFocus((current) => ({
      envName: target.envName,
      domain: target.domain,
      interface: "",
      internalFile: "",
      rev: (current?.rev || 0) + 1,
    }));
  }, []);

  const selectEnvironment = useCallback((envName: string) => {
    setFocus((current) => ({
      envName,
      domain: "",
      interface: "",
      internalFile: "",
      rev: (current?.rev || 0) + 1,
    }));
  }, []);

  const selectInterface = useCallback((target: InterfaceSelection) => {
    const interfaceName = (value: string) => String(value || "")
      .replace(/^(?:interface|method)\s+/i, "")
      .replace(/\s*·\s*.*$/, "")
      .split("(")[0]
      .trim();
    const bare = interfaceName(target.interface);
    const env = project?.environments?.find((e) => e.name === target.envName);
    const domain = env?.parts?.domains?.find((d) => d.name === target.domain);
    const matchSig = (sig: string) => {
      return interfaceName(sig) === bare;
    };
    const iface =
      domain?.interfaces?.find((i) => matchSig(i.sig))?.sig || target.interface;
    const owningDoc = domain?.documents?.find((doc) =>
      (doc.implementedInterfaces || []).some(matchSig),
    );
    const designTab = owningDoc ? `__document__:${owningDoc.id}` : "";
    setFocus((current) => {
      const next = {
        testId: undefined,
        envName: target.envName,
        domain: target.domain,
        interface: iface,
        internalFile: designTab || current?.internalFile || "",
      };
      if (
        current &&
        current.testId === next.testId &&
        current.envName === next.envName &&
        current.domain === next.domain &&
        current.interface === next.interface &&
        (current.internalFile || "") === next.internalFile
      ) {
        return {
          envName: next.envName,
          domain: next.domain,
          internalFile: next.internalFile,
          interface: "",
          rev: current.rev + 1,
        };
      }
      return {
        ...next,
        rev: (current?.rev || 0) + 1,
      };
    });
  }, [project?.environments]);

  const setVisibleInterfaces = useCallback((targets: InterfaceSelection[]) => {
    const key = (items: InterfaceSelection[]) => items
      .map((item) => `${item.envName}|${item.domain}|${item.interface}`)
      .sort()
      .join("\n");
    setVisibleInterfacesState((current) => key(current) === key(targets) ? current : targets);
  }, []);

  const activateVisibleInterface = useCallback((target: InterfaceSelection) => {
    const name = (value: string) => String(value || "")
      .replace(/^(?:interface|method)\s+/i, "")
      .split("(")[0]
      .trim();
    const visible = visibleInterfaces.find((item) =>
      item.envName === target.envName &&
      item.domain === target.domain &&
      name(item.interface) === name(target.interface),
    );
    if (visible) selectInterface(visible);
  }, [visibleInterfaces, selectInterface]);

  const handleEnvToggle = useCallback((envName: string) => {
    toggleEnvironment(envName);
    selectEnvironment(envName);
  }, [toggleEnvironment, selectEnvironment]);



  const activeStage = openStages[0] || null;
  const expandedInterface = useMemo(() => {
    if (!focus?.domain || !focus.interface) return null;
    const bare = (value: string) => String(value || "").replace(/^(?:interface|method)\s+/i, "").split("(")[0].trim();
    return visibleInterfaces.find((item) =>
      item.envName === focus.envName &&
      item.domain === focus.domain &&
      bare(item.interface) === bare(focus.interface || ""),
    ) || null;
  }, [focus, visibleInterfaces]);
  const activeEventLabel = useMemo(() => {
    const group = project?.ir?.tabGroups?.find((item) => item.stage === activeStage);
    if (!group?.tabs.length) return null;
    return (group.tabs.find((tab) => activeTabs.includes(tab.id)) || group.tabs[0])?.label || null;
  }, [project?.ir, activeStage, activeTabs]);

  const [stageMapLocation, setStageMapLocation] = useState<{
    projectName: string;
    activeStage: string | null;
    parent: string | null;
  } | null>(null);
  const ir = project?.ir;
  const stageParents = ir?.stageParents || {};
  const hierarchicalStages = usesStageDirectory(ir);
  const activeStageParent = ir?.stageParents?.[activeStage || ""] || null;
  const stageMapParent = stageMapLocation !== null &&
    stageMapLocation.projectName === project?.name &&
    stageMapLocation.activeStage === activeStage
    ? stageMapLocation.parent
    : activeStageParent;
  const setStageMapParent = useCallback((parent: string | null) => {
    setStageMapLocation({
      projectName: project?.name || "",
      activeStage,
      parent,
    });
  }, [project?.name, activeStage]);
  const layerStages = useMemo(
    () => hierarchicalStages
      ? (ir?.stages || []).filter((stage) => (ir?.stageParents?.[stage] || null) === stageMapParent)
      : ir?.stages || [],
    [hierarchicalStages, stageMapParent, ir?.stages, ir?.stageParents],
  );
  const stageAncestors: string[] = [];
  for (let stage = stageMapParent; stage && !stageAncestors.includes(stage); stage = stageParents[stage] || null) stageAncestors.unshift(stage);
  const openStageChildren = (stage: string) => {
    setStageMapLocation({ projectName: project?.name || "", activeStage: stage, parent: stage });
    openStageDocument(stage);
  };


  const documentView = useMemo(() => resolveDocumentNavigation(project?.environments || [], focus), [project?.environments, focus]);

  const types = useMemo(
    () => mergeTypeCatalogs(...(project?.environments || []).map((environment) => environment.types)),
    [project?.environments],
  );
  return {
    selected, loading, project, openStages, activeTabs, collapsedEnvs,
    stageMapParent, setStageMapParent, hierarchicalStages, layerStages, stageAncestors, openStageChildren,
    expandedInterface, focus, activeStage, documentView,
    activeEventLabel, types,
    requestProjectSnapshot, selectStage, selectRuntimeEvent, openStageDocument, toggleEnvironment, selectEnvironment, selectDomain,
    selectInterface, setDocsFocus, revealAnnotationTarget, handleEnvToggle,
    setVisibleInterfaces, activateVisibleInterface,
  };
}

export type ContextController = ReturnType<typeof useContextController>;
