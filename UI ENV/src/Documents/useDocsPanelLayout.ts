"use client";

import { useCallback, useEffect, useState } from "react";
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

/**
 * Layout 左栏三条横分割：ENV 概览|Domain、Domain 概览|内容、设计描述|方法区。
 * 与工作台 chrome 同键持久化；换 Domain 不重置。
 */
export function useDocsPanelLayout() {
  const [envSplit, setEnvSplitState] = useState(ENV_SPLIT_DEFAULT);
  const [domainSplit, setDomainSplitState] = useState(DOMAIN_SPLIT_DEFAULT);
  const [designSplit, setDesignSplitState] = useState(DESIGN_SPLIT_DEFAULT);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const persisted = readPersistedLayout();
    if (persisted) {
      setEnvSplitState(clampEnvSplit(persisted.envSplit));
      setDomainSplitState(clampDomainSplit(persisted.domainSplit));
      setDesignSplitState(clampDesignSplit(persisted.designSplit));
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    writePersistedLayout({ envSplit, domainSplit, designSplit });
  }, [hydrated, envSplit, domainSplit, designSplit]);

  const setEnvSplit = useCallback((value: number | ((prev: number) => number)) => {
    setEnvSplitState((prev) =>
      clampEnvSplit(typeof value === "function" ? value(prev) : value),
    );
  }, []);

  const setDomainSplit = useCallback((value: number | ((prev: number) => number)) => {
    setDomainSplitState((prev) =>
      clampDomainSplit(typeof value === "function" ? value(prev) : value),
    );
  }, []);

  const setDesignSplit = useCallback((value: number | ((prev: number) => number)) => {
    setDesignSplitState((prev) =>
      clampDesignSplit(typeof value === "function" ? value(prev) : value),
    );
  }, []);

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
