/** App Bridge Alpha 1.6: project structure, interface Markdown and source files. */
export type AppBridgeVersion = "Alpha 1.6";
export type Feature = {summary: string; descriptionMarkdown: string; isFuture?: boolean};
export type DesignReading = {featureGroups: Array<{title: string; features: Feature[]}>};
export type ProjectCatalogDTO = {projects:string[];root:string};
export type DomainInterface = {sig:string;markdown:string;implementation:{path:string;line:number}|null};
export type SourceOwner =
  | {kind:"feature";aspect:string;groupTitle:string;featureSummary:string}
  | {kind:"interface";aspect:string;signature:string};
export type SourceClaim = {owner:SourceOwner;ranges:Array<[number,number]>};
export type LegacyDemoSourceClaim = {aspect:string;ranges:Array<[number,number]>};
export type DomainDocumentFile = {
  aspect:string;path:string;markdown:string;reading?:DesignReading;
  implementedInterfaces:string[];
  resolvedImplementationFiles?:string[];
  resolvedImplementationFileStats?:Array<{path:string;lineCount:number;fileLineCount:number;ranges:Array<[number,number]>;sha256?:string;currentSha256?:string;hashMatches?:boolean}>;
};
export type EnvDomain = {
  name:string;intro:string;
  interfaces:DomainInterface[];documents?:DomainDocumentFile[];
};
export type EnvironmentOverview = {description:string;dependencies:string;communication:string;startup:string};
export type EnvironmentDoc = {
  name:string;scope:"main"|"demo";file:string;overview:EnvironmentOverview;error?:string;
  parts:{overview:EnvironmentOverview;domains:EnvDomain[]};
};
export type ProjectDocView = {path:string;markdown:string;headText:string};
export type VersionHistoryEntry = {version:string;tag?:string;title:string;changes:string[];agentGuidance:string[]};
export type VersionHistoryDTO = {agentRules:string[];entries:VersionHistoryEntry[]};
export type ProjectSnapshotDTO = {
  version:AppBridgeVersion;projectVersionLabel:string;name:string;path:string;errors:string[];warnings:string[];
  projectDoc:ProjectDocView;demoDoc:ProjectDocView;environments:EnvironmentDoc[];
  versionHistory:VersionHistoryDTO;
  sourceOwnership:Record<string,{sha256:string;claims:Array<SourceClaim|LegacyDemoSourceClaim>}|string[]>;
};
export type HistoricalProjectSnapshotDTO = ProjectSnapshotDTO & {tag:string};
export type ProjectTagCatalogDTO = {tags:string[]};
