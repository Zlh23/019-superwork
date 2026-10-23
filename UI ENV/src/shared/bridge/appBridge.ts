/** App Bridge Alpha 1.10.000: project structure, state features, execution status, and document rendering. */
export type AppBridgeVersion = "Alpha 1.10.000";
export type FeatureState = {name:string;type:string;initialValue:string;persistence:string;writers:string;readers:string;lifecycle:string};
export type Feature = {summary: string; descriptionMarkdown: string; isFuture?: boolean; title?: string; implementation?: {path:string;line:number}|null; state?:FeatureState};
export type DesignReading = {featureGroups: Array<{title: string; features: Feature[]}>};
export type ProjectCatalogDTO = {projects:string[];root:string};
export type SourceOwner =
  | {kind:"feature";aspect:string;groupTitle:string;featureSummary:string}
  | {kind:"interface";aspect:string;signature:string};
export type SourcePseudocodeSegment = {range:[number,number];pseudocode:string};
export type SourceClaim = {owner:SourceOwner;ranges:Array<[number,number]>;pseudocodeSegments?:SourcePseudocodeSegment[]};
export type TestOwner = {kind:"feature";aspect:string;groupTitle:string;featureSummary:string};
export type TestCase = {name:string;ranges:Array<[number,number]>;title?:string;scenario?:string;input?:string;expectedOutput?:string;evidence?:string};
export type TestOwnershipClaim = {owner:TestOwner;tests:TestCase[]};
export type TestOwnershipRecord = {sha256:string;claims:TestOwnershipClaim[]};
export type LegacyDemoSourceClaim = {aspect:string;ranges:Array<[number,number]>};
export type DomainDocumentFile = {
  aspect:string;path:string;markdown:string;reading?:DesignReading;
  resolvedImplementationFiles?:string[];
  resolvedImplementationFileStats?:Array<{path:string;lineCount:number;fileLineCount:number;ranges:Array<[number,number]>;sha256?:string;currentSha256?:string;hashMatches?:boolean}>;
};
export type EnvDomain = {
  name:string;intro:string;
  documents?:DomainDocumentFile[];
};
export type EnvironmentOverview = {description:string;dependencies:string;communication:string;startup:string};
export type EnvironmentScript = {script:string;scriptHash?:string;timeoutMs?:number;readinessUrl?:string};
export type EnvironmentExecution = {build?:EnvironmentScript;install?:EnvironmentScript;start?:EnvironmentScript;versionCheck?:EnvironmentScript;devStart?:EnvironmentScript;installDirectory?:string};
export type EnvironmentDoc = {
  name:string;scope:"main"|"demo";file:string;overview:EnvironmentOverview;execution?:EnvironmentExecution;error?:string;
  parts:{overview:EnvironmentOverview;domains:EnvDomain[]};
};
export type ProjectDocView = {path:string;markdown:string;headText:string};
export type VersionHistoryEntry = {version:string;tag?:string;title:string;changes:string[];agentGuidance:string[]};
export type VersionHistoryDTO = {agentRules:string[];entries:VersionHistoryEntry[]};
export type ProjectSnapshotDTO = {
  version:AppBridgeVersion;projectVersionLabel:string;name:string;path:string;errors:string[];warnings:string[];
  diagnosticsByTarget?:Record<"main"|"demo",{errors:string[];warnings:string[]}>;
  projectDoc:ProjectDocView;demoDoc:ProjectDocView;environments:EnvironmentDoc[];
  versionHistory:VersionHistoryDTO;
  sourceOwnership:Record<string,{sha256:string;claims:Array<SourceClaim|LegacyDemoSourceClaim>}|string[]>;
  testOwnership:Record<string,TestOwnershipRecord>;
};
export type HistoricalProjectSnapshotDTO = ProjectSnapshotDTO & {tag:string};
export type ProjectTagCatalogDTO = {tags:string[]};
