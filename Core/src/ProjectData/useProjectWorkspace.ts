"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { LocalProjectOption, SuperworkProjectData } from "./localWorkspaceContract";

function validateProjectResponse(data: unknown): data is SuperworkProjectData {
  return Boolean(data && typeof data === "object" && "project" in data && "environments" in data
    && typeof (data as SuperworkProjectData).project?.descriptionMarkdown === "string"
    && Array.isArray((data as SuperworkProjectData).environments));
}

function validateProjectList(data: unknown): data is { projects: LocalProjectOption[]; error?: string } {
  return Boolean(data && typeof data === "object" && "projects" in data
    && Array.isArray((data as { projects: unknown }).projects)
    && (data as { projects: unknown[] }).projects.every(item => Boolean(item && typeof item === "object"
      && typeof (item as LocalProjectOption).id === "string" && typeof (item as LocalProjectOption).name === "string")));
}

function isLocalDataUnavailableError(error: string) {
  return /本地项目数据|fetch failed|failed to fetch|ECONNREFUSED|ECONNRESET/i.test(error);
}

export function useProjectWorkspace(initialProjects: LocalProjectOption[], initialListError = "") {
  const [projects, setProjects] = useState(initialProjects);
  const [projectListError, setProjectListError] = useState(initialListError);
  const [refreshingProjects, setRefreshingProjects] = useState(false);
  const [selected, setSelected] = useState("");
  const [loading, setLoading] = useState(false);
  const [project, setProject] = useState<SuperworkProjectData | null>(null);
  const [error, setError] = useState("");
  const [liveRevision, setLiveRevision] = useState(0);
  const generation = useRef(0);
  const projectRefreshTimer = useRef<number | null>(null);
  const refreshingProjectsRef = useRef(false);
  const selectedRef = useRef("");
  const initialized = useRef(false);
  const projectListKey = projects.map(item => item.id).join("\0");
  const stableProjects = useMemo(() => projectListKey ? projectListKey.split("\0") : [], [projectListKey]);

  const loadProject = useCallback(async (name: string) => {
    const response = await fetch(`/api/project?${new URLSearchParams({ name })}`, { cache: "no-store" });
    const data: unknown = await response.json();
    if (!response.ok) throw new Error(data && typeof data === "object" && "error" in data && typeof data.error === "string" ? data.error : "读取失败");
    if (!validateProjectResponse(data)) throw new Error("Superwork 项目数据格式无效");
    return data;
  }, []);

  const requestProjectSnapshot = useCallback(async (name: string) => {
    const request = ++generation.current;
    const url = new URL(window.location.href);
    const previousProject = url.searchParams.get("project");
    selectedRef.current = name;
    setSelected(name);
    setLoading(Boolean(name));
    setError("");
    setProject(null);
    if (name) url.searchParams.set("project", name); else url.searchParams.delete("project");
    if (previousProject !== name) url.searchParams.delete("focus");
    url.searchParams.delete("view");
    window.history.replaceState(null, "", url.pathname + url.search);
    if (!name) { setLoading(false); return; }
    try {
      const data = await loadProject(name);
      if (request !== generation.current) return;
      setProject(data);
    } catch (caught) {
      if (request === generation.current) setError(caught instanceof Error ? caught.message : "读取失败");
    } finally {
      if (request === generation.current) setLoading(false);
    }
  }, [loadProject]);

  const refreshProjectSnapshot = useCallback(async (name = selectedRef.current) => {
    if (!name || name !== selectedRef.current) return;
    const request = ++generation.current;
    try {
      const data = await loadProject(name);
      if (request !== generation.current || name !== selectedRef.current) return;
      setProject(data);
      setError("");
      setLoading(false);
    } catch (caught) {
      if (request === generation.current && name === selectedRef.current) {
        setError(caught instanceof Error ? caught.message : "读取失败");
        setLoading(false);
      }
    }
  }, [loadProject]);

  const readProjectList = useCallback(async () => {
    const response = await fetch("/api/projects", { cache: "no-store" });
    const data: unknown = await response.json();
    if (!response.ok) throw new Error(data && typeof data === "object" && "error" in data && typeof data.error === "string" ? data.error : "项目目录读取失败");
    if (!validateProjectList(data)) throw new Error("项目目录响应格式无效");
    return data.projects;
  }, []);

  const refreshProjectDirectory = useCallback(async () => {
    if (refreshingProjectsRef.current) return;
    refreshingProjectsRef.current = true;
    setRefreshingProjects(true);
    setProjectListError("");
    try {
      const nextProjects = await readProjectList();
      setProjects(nextProjects);
      if (selectedRef.current && nextProjects.some(item => item.id === selectedRef.current)) {
        await requestProjectSnapshot(selectedRef.current);
      } else if (selectedRef.current) {
        await requestProjectSnapshot("");
      } else {
        const requestedProject = new URL(window.location.href).searchParams.get("project") || "";
        if (requestedProject && nextProjects.some(item => item.id === requestedProject)) await requestProjectSnapshot(requestedProject);
      }
    } catch (caught) {
      setProjectListError(caught instanceof Error ? caught.message : "项目目录读取失败");
    } finally {
      refreshingProjectsRef.current = false;
      setRefreshingProjects(false);
    }
  }, [readProjectList, requestProjectSnapshot]);

  const refreshProjectCatalog = useCallback(async () => {
    try {
      const nextProjects = await readProjectList();
      setProjects(nextProjects);
      setProjectListError("");
      if (selectedRef.current && !nextProjects.some(item => item.id === selectedRef.current)) await requestProjectSnapshot("");
    } catch (caught) {
      setProjectListError(caught instanceof Error ? caught.message : "项目目录读取失败");
    }
  }, [readProjectList, requestProjectSnapshot]);

  useEffect(() => {
    if (initialized.current) return;
    const requested = new URLSearchParams(window.location.search).get("project");
    if (requested && stableProjects.includes(requested)) {
      initialized.current = true;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Initialization turns the external URL project into the active fetched snapshot.
      void requestProjectSnapshot(requested);
    } else if (stableProjects[0]) {
      initialized.current = true;
      void requestProjectSnapshot(stableProjects[0]);
    }
  }, [stableProjects, requestProjectSnapshot]);

  useEffect(() => {
    const name = selected;
    if (!name || typeof EventSource === "undefined") return;
    const stream = new EventSource(`/api/project/events?${new URLSearchParams({ name })}`);
    const handle = (raw: Event) => {
      let event: { type?: string; project?: string };
      try { event = JSON.parse((raw as MessageEvent<string>).data); } catch { return; }
      if (event.project !== name) return;
      if (event.type === "catalog-changed") { void refreshProjectCatalog(); return; }
      if (event.type !== "snapshot" && event.type !== "project-changed") return;
      if (projectRefreshTimer.current !== null) window.clearTimeout(projectRefreshTimer.current);
      projectRefreshTimer.current = window.setTimeout(() => {
        projectRefreshTimer.current = null;
        if (selectedRef.current !== name) return;
        setLiveRevision(current => current + 1);
        void refreshProjectSnapshot(name);
      }, 120);
    };
    stream.addEventListener("snapshot", handle);
    stream.addEventListener("project-changed", handle);
    stream.addEventListener("catalog-changed", handle);
    return () => {
      stream.close();
      if (projectRefreshTimer.current !== null) {
        window.clearTimeout(projectRefreshTimer.current);
        projectRefreshTimer.current = null;
      }
    };
  }, [selected, refreshProjectCatalog, refreshProjectSnapshot]);

  useEffect(() => () => {
    generation.current += 1;
    selectedRef.current = "";
    // React Strict Mode replays effect setup/cleanup in development. Treat that
    // cleanup like a fresh mount so the replayed initializer can issue a request
    // that is not rejected as stale by the generation increment above.
    initialized.current = false;
    if (projectRefreshTimer.current !== null) window.clearTimeout(projectRefreshTimer.current);
  }, []);

  const retryable = isLocalDataUnavailableError(error);
  return {
    projects, projectListError, refreshingProjects, selected, loading, project, error, liveRevision, retryable,
    requestProjectSnapshot, refreshProjectSnapshot, refreshProjectDirectory,
  };
}
