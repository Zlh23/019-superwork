"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { resolveDocumentNavigation } from "./documentNavigation";
import { type FocusInput, type WorkspaceEnvironmentNavigation, type WorkspaceFocus } from "./model";
import { readPersistedFocus, writePersistedFocus } from "./persistFocus";
import { focusToken } from "./focusToken";

const focusParam = "focus";

function readFocusIdFromUrl(url: URL, project: string): string | null {
  if (url.searchParams.get("project") !== project) return null;
  const id = url.searchParams.get(focusParam);
  return id && /^f[a-f0-9]{16}$/.test(id) ? id : null;
}

function focusCode(focus: WorkspaceFocus): string {
  return focusToken("f", JSON.stringify([focus.envName, focus.domain || "", focus.interface || ""]));
}

function resolveFocusCode(environments: WorkspaceEnvironmentNavigation[], id: string): WorkspaceFocus | null {
  for (const env of environments) {
    const envFocus: WorkspaceFocus = { envName: env.name, rev: 0 };
    if (focusCode(envFocus) === id) return envFocus;
    for (const domain of env.domains) {
      const domainFocus: WorkspaceFocus = { envName: env.name, domain: domain.name, rev: 0 };
      if (focusCode(domainFocus) === id) return domainFocus;
      for (const iface of domain.interfaces) {
        const interfaceFocus: WorkspaceFocus = { ...domainFocus, interface: iface.id };
        if (focusCode(interfaceFocus) === id) return interfaceFocus;
      }
    }
  }
  return null;
}

function writeFocusToUrl(url: URL, focus: WorkspaceFocus | null) {
  url.searchParams.delete(focusParam);
  if (focus) url.searchParams.set(focusParam, focusCode(focus));
}

function validateFocus(environments: WorkspaceEnvironmentNavigation[], focus: WorkspaceFocus | null): WorkspaceFocus | null {
  if (!focus) return null;
  const env = environments.find(item => item.name === focus.envName) || environments[0];
  if (!env) return null;
  const domain = env.domains.find(item => item.name === focus.domain) || env.domains[0];
  if (!domain) return { ...focus, envName: env.name, domain: undefined, interface: undefined };
  const iface = focus.interface && domain.interfaces.some(item => item.id === focus.interface) ? focus.interface : undefined;
  return { ...focus, envName: env.name, domain: domain.name, interface: iface };
}

function firstFocus(environments: WorkspaceEnvironmentNavigation[]): WorkspaceFocus | null {
  const first = environments[0];
  return first ? { envName: first.name, rev: 0 } : null;
}

/** Owns only the selected document focus, URL state, and its per-project persistence. */
export function useDocumentFocus(projectKey: string, environments: WorkspaceEnvironmentNavigation[], projectReady: boolean) {
  const [focus, setFocus] = useState<WorkspaceFocus | null>(null);
  const selectedRef = useRef(projectKey);
  const focusRef = useRef<WorkspaceFocus | null>(null);
  const initializedProject = useRef("");
  const projectRef = useRef(projectKey);
  const environmentsRef = useRef(environments);
  useEffect(() => {
    projectRef.current = projectKey;
    environmentsRef.current = environments;
  }, [projectKey, environments]);

  useEffect(() => {
    if (selectedRef.current !== projectKey) {
      selectedRef.current = projectKey;
      initializedProject.current = "";
      focusRef.current = null;
      setFocus(null);
    }
    if (!projectKey) {
      initializedProject.current = "";
      focusRef.current = null;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Project selection is external route state; clear the prior project's focus.
      setFocus(null);
      return;
    }
    if (!projectReady || initializedProject.current === projectKey) {
      if (!projectReady) return;
      // A refreshed snapshot may remove the focused Environment, Domain, or Interface.
      const validated = validateFocus(environments, focusRef.current || firstFocus(environments));
      if (JSON.stringify(validated) !== JSON.stringify(focusRef.current)) {
        focusRef.current = validated;
        setFocus(validated);
        if (validated) writePersistedFocus(projectKey, validated);
        const url = new URL(window.location.href);
        writeFocusToUrl(url, validated);
        window.history.replaceState(null, "", url.pathname + url.search);
      }
      return;
    }
    initializedProject.current = projectKey;
    const url = new URL(window.location.href);
    const requestedFocusId = readFocusIdFromUrl(url, projectKey);
    const requestedFocus = requestedFocusId ? resolveFocusCode(environments, requestedFocusId) : null;
    const target = requestedFocus || readPersistedFocus(projectKey) || firstFocus(environments);
    const validated = validateFocus(environments, target);
    focusRef.current = validated;
    setFocus(validated);
    writeFocusToUrl(url, validated);
    window.history.replaceState(null, "", url.pathname + url.search);
    writePersistedFocus(projectKey, validated);
  }, [projectKey, environments, projectReady]);

  useEffect(() => () => {
    focusRef.current = null;
    selectedRef.current = "";
  }, []);

  const setDocsFocus = useCallback((target: FocusInput) => {
    const project = projectRef.current;
    const env = environmentsRef.current.find(item => item.name === target.envName);
    if (!project || !env) return;
    const next = validateFocus([env], {
      envName: env.name,
      domain: target.domain,
      interface: target.interface,
      rev: (focusRef.current?.rev || 0) + 1,
    });
    if (!next) return;
    focusRef.current = next;
    setFocus(next);
    writePersistedFocus(project, next);
    const url = new URL(window.location.href);
    url.searchParams.set("project", project);
    url.searchParams.delete("view");
    writeFocusToUrl(url, next);
    window.history.replaceState(null, "", url.pathname + url.search);
  }, []);

  const documentView = useMemo(() => resolveDocumentNavigation(environments, focus), [environments, focus]);
  return { focus, documentView, setDocsFocus };
}
