import type {WorkspaceEnvironmentNavigation,WorkspaceFocus} from "./model";

export type DocumentNavigation = {activeName:string;sectionId:string;interfaceId:string};

/** Reading defaults are projections, never a second Focus owner. */
export function resolveDocumentNavigation(environments:WorkspaceEnvironmentNavigation[],focus:WorkspaceFocus | null):DocumentNavigation {
 const env=environments.find(item=>item.name===focus?.envName) || environments[0];
 const domain=env?.domains.find(item=>item.name===focus?.domain) || env?.domains[0];
 const same=env?.name===focus?.envName && domain?.name===focus?.domain;
 const iface=same&&focus?.interface?domain?.interfaces.find(item=>item.id===focus.interface):null;
 return {activeName:env?.name || "",sectionId:domain?.name || "",interfaceId:iface?.id || ""};
}
