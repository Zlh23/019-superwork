"use client";
import {useCallback,useEffect,useState} from "react";
import {ENV_SPLIT_DEFAULT,DESIGN_SPLIT_DEFAULT,clampEnvSplit,clampDesignSplit,readPersistedLayout,writePersistedLayout} from "@/Layout/layoutSettings";
export function useDocsPanelLayout() {
  const [ratios,setRatios]=useState({envSplit:ENV_SPLIT_DEFAULT,designSplit:DESIGN_SPLIT_DEFAULT});
  useEffect(()=>{
    const saved=readPersistedLayout();
    // Restore external browser preferences after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if(saved)setRatios({envSplit:saved.envSplit,designSplit:saved.designSplit});
  },[]);
  const setEnvSplit=useCallback((value:number)=>{const envSplit=clampEnvSplit(value);setRatios(current=>({...current,envSplit}));writePersistedLayout({envSplit});},[]);
  const setDesignSplit=useCallback((value:number)=>{const designSplit=clampDesignSplit(value);setRatios(current=>({...current,designSplit}));writePersistedLayout({designSplit});},[]);
  return {...ratios,setEnvSplit,setDesignSplit};
}
