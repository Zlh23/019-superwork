"use client";
import {useCallback,useEffect,useState} from "react";
import {ENV_SPLIT_DEFAULT,clampEnvSplit,readPersistedLayout,writePersistedLayout} from "@/Layout/layoutSettings";
export function useDocsPanelLayout() {
  const [envSplit,setEnvSplitState]=useState(ENV_SPLIT_DEFAULT);
  useEffect(()=>{
    const saved=readPersistedLayout();
    // Restore external browser preferences after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if(saved)setEnvSplitState(saved.envSplit);
  },[]);
  const setEnvSplit=useCallback((value:number)=>{const next=clampEnvSplit(value);setEnvSplitState(next);writePersistedLayout({envSplit:next});},[]);
  return {envSplit,setEnvSplit};
}
