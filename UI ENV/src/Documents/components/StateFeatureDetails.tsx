import {useState} from "react";
import type { FeatureState } from "@/shared/bridge/appBridge";

const fields: Array<[keyof FeatureState,string]> = [
  ["name","状态名"],
  ["type","类型"],
  ["initialValue","初始值"],
  ["persistence","持久化"],
  ["writers","写入方"],
  ["readers","读取方"],
  ["lifecycle","生命周期"],
];
const definitionFields=fields.slice(0,3);
type StateDetailField=keyof FeatureState|"definition";

export function StateFeatureDetails({state,previousState,comparisonActive=false}:{state?:FeatureState;previousState?:FeatureState;comparisonActive?:boolean}) {
  const current=state||previousState;
  const [selectedField,setSelectedField]=useState<StateDetailField>("definition");
  if(!current)return null;
  const selectedLabel=selectedField==="definition"?"状态定义":fields.find(([key])=>key===selectedField)?.[1]||"";
  const value=selectedField==="definition"?"":state?.[selectedField]||"";
  const previous=selectedField==="definition"?"":previousState?.[selectedField]||"";
  const changed=comparisonActive&&!!state&&!!previousState&&selectedField!=="definition"&&value!==previous;
  const renderFieldButton=([key,label]:[keyof FeatureState,string])=>{
    const fieldChanged=comparisonActive&&!!state&&!!previousState&&state[key]!==previousState[key];
    return <button type="button" className={`state-feature-details__field-button${selectedField===key?" is-active":""}`} key={key} aria-pressed={selectedField===key} onClick={()=>setSelectedField(key)}>
      <span>{label}</span>{fieldChanged?<span className="state-feature-details__change-mark" aria-label="有修改">~</span>:null}
    </button>;
  };
  const definitionChanged=comparisonActive&&!!state&&!!previousState&&definitionFields.some(([key])=>state[key]!==previousState[key]);
  return <section className="state-feature-details" aria-label="State Feature 状态数据" data-state-feature-details="true">
    <nav className="state-feature-details__sidebar" aria-label="状态字段">
      <button type="button" className={`state-feature-details__field-button${selectedField==="definition"?" is-active":""}`} aria-pressed={selectedField==="definition"} onClick={()=>setSelectedField("definition")}>
        <span>状态定义</span>{definitionChanged?<span className="state-feature-details__change-mark" aria-label="有修改">~</span>:null}
      </button>
      {fields.slice(3).map(renderFieldButton)}
    </nav>
    <div className={`state-feature-details__value${changed?" is-changed":""}`} data-state-field={selectedField}>
      {selectedField==="definition"?<div className="state-feature-details__definition" aria-label="状态定义">
        {definitionFields.map(([key,label])=>{
          const currentValue=state?.[key]??"";
          const previousValue=previousState?.[key]??"";
          const fieldChanged=comparisonActive&&!!state&&!!previousState&&currentValue!==previousValue;
          return <div className="state-feature-details__definition-item" key={key}>
            <h3>{label}</h3>
            {fieldChanged?<div className="state-feature-details__comparison"><del>{previousValue}</del><span className="diff-modified">{currentValue}</span></div>:<p>{currentValue||previousValue}</p>}
          </div>;
        })}
      </div>:<><h3>{selectedLabel}</h3>{changed?<div className="state-feature-details__comparison"><del>{previous}</del><span className="diff-modified">{value}</span></div>:<p>{value||previous}</p>}</>}
    </div>
  </section>;
}
