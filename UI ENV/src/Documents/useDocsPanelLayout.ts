"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  clampDesignSplit,
  clampDomainSplit,
  clampEnvSplit,
  DESIGN_SPLIT_DEFAULT,
  DOMAIN_SPLIT_DEFAULT,
  ENV_SPLIT_DEFAULT,
  readPersistedLayout,
  writePersistedLayout,
} from "../Layout/layoutSettings";

const subscribeToBrowserStorage = (callback: () => void) => {
  if (typeof window === "undefined") return () => undefined;
  window.addEventListener("storage", callback);
  return () => window.removeEventListener("storage", callback);
};

function getLayoutStorageSnapshot(): string {
  try {
    return JSON.stringify([
      window.localStorage.getItem("my-ai-workspace:layout"),
      window.localStorage.getItem("my-ai-workspace:drawers"),
    ]);
  } catch {
    return "";
  }
}

const getServerLayoutStorageSnapshot = () => "";

/**
 * Layout 左栏三条横分割：ENV 概览|Domain、Domain 概览|内容、设计描述|方法区。
 * 与工作台 chrome 同键持久化；换 Domain 不重置。
 */
export function useDocsPanelLayout() {
  const storageSnapshot = useSyncExternalStore(
    subscribeToBrowserStorage,
    getLayoutStorageSnapshot,
    getServerLayoutStorageSnapshot,
  );
  const persisted = useMemo(
    () => storageSnapshot ? readPersistedLayout() : null,
    [storageSnapshot],
  );
  const hydrated = storageSnapshot !== "";
  const [overrides, setOverrides] = useState<{
    envSplit?: number;
    domainSplit?: number;
    designSplit?: number;
  }>({});
  const envSplit = overrides.envSplit ?? persisted?.envSplit ?? ENV_SPLIT_DEFAULT;
  const domainSplit = overrides.domainSplit ?? persisted?.domainSplit ?? DOMAIN_SPLIT_DEFAULT;
  const designSplit = overrides.designSplit ?? persisted?.designSplit ?? DESIGN_SPLIT_DEFAULT;

  useEffect(() => {
    if (!hydrated) return;
    writePersistedLayout({ envSplit, domainSplit, designSplit });
  }, [hydrated, envSplit, domainSplit, designSplit]);

  const setEnvSplit = useCallback((value: number | ((prev: number) => number)) => {
    setOverrides((current) => {
      const previous = current.envSplit ?? persisted?.envSplit ?? ENV_SPLIT_DEFAULT;
      return { ...current, envSplit: clampEnvSplit(typeof value === "function" ? value(previous) : value) };
    });
  }, [persisted?.envSplit]);

  const setDomainSplit = useCallback((value: number | ((prev: number) => number)) => {
    setOverrides((current) => {
      const previous = current.domainSplit ?? persisted?.domainSplit ?? DOMAIN_SPLIT_DEFAULT;
      return { ...current, domainSplit: clampDomainSplit(typeof value === "function" ? value(previous) : value) };
    });
  }, [persisted?.domainSplit]);

  const setDesignSplit = useCallback((value: number | ((prev: number) => number)) => {
    setOverrides((current) => {
      const previous = current.designSplit ?? persisted?.designSplit ?? DESIGN_SPLIT_DEFAULT;
      return { ...current, designSplit: clampDesignSplit(typeof value === "function" ? value(previous) : value) };
    });
  }, [persisted?.designSplit]);

  return {
    envSplit,
    domainSplit,
    designSplit,
    setEnvSplit,
    setDomainSplit,
    setDesignSplit,
    hydrated,
  };
}
