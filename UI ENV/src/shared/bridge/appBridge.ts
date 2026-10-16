/** App Bridge Alpha 1.1: document structure and source ownership only. */
import type { TypesCatalog } from "./ProjectDocuments/typeRefs";
import type { DesignReading } from "./ProjectDocuments/parseDocParts";
export type AppBridgeVersion = "Alpha 1.1";
export type ProjectCatalogDTO = {projects:string[];root:string};
export type DomainInterface = {sig:string;desc:string;pseudo:string};
export type DomainDocumentFile = {
  id:string;title:string;path:string;markdown:string;reading?:DesignReading;
  implementedInterfaces:string[];implementationFiles:string[];
  resolvedImplementationFiles?:string[];
  resolvedImplementationFileStats?:Array<{path:string;lineCount:number}>;
};
export type EnvDomain = {
  name:string;intro:string;overviewMarkdown?:string;implMarkdown?:string;
  implementationFiles?:string[];interfaces:DomainInterface[];documents?:DomainDocumentFile[];
};
export type EnvironmentDoc = {
  name:string;file:string;markdown:string;error?:string;types?:TypesCatalog;
  parts:{intro:string;composition:string;domains:EnvDomain[]};
};
export type ProjectDocView = {path:string;markdown:string;headText:string};
export type ProjectSnapshotDTO = {
  version:"Alpha 1.1";name:string;path:string;errors:string[];warnings:string[];
  projectDoc:ProjectDocView;environments:EnvironmentDoc[];
};
