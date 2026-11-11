import type { ParsedInterfaceContract } from "./interfaceContract";

export type SuperworkDomainSourceFile = { path: string; lineCount: number };
export type SuperworkDataField = { name: string; type: string; required: boolean; description: string };
export type SuperworkData = {
  id: string;
  title: string;
  subtitle: string;
  fields: SuperworkDataField[];
  descriptionMarkdown: string;
};
export type SuperworkFeature = {
  id: string;
  title: string;
  sections: Array<{ title: string; contentMarkdown: string }>;
};
export type TestCatalogTargetKind = "interface" | "domain" | "environment" | "project";
type TestCatalogEntryBase = {
  id: string;
  title: string;
  targets: Array<{ kind: TestCatalogTargetKind; id: string }>;
  verification: string;
  expectedOutput: string;
};
export type TestCatalogEntry = TestCatalogEntryBase & (
  | { files: string[]; command: string[]; workingDirectory: string; execution: "automated" }
  | { files: []; command?: never; workingDirectory?: never; execution: "manual" }
);
export type TestCatalog = {
  interfaces: TestCatalogEntry[];
  domains: TestCatalogEntry[];
  environments: TestCatalogEntry[];
  project: TestCatalogEntry[];
};
export type SuperworkInterfaceOperation = {
  name: string;
  input: string;
  output: string;
  description: string;
  inputExample: string;
  outputExample: string;
};
export type SuperworkInterface = {
  id: string;
  title: string;
  subtitle: string;
  descriptionMarkdown: string;
  parsedContract: ParsedInterfaceContract;
  operations?: SuperworkInterfaceOperation[];
  /** Derived from the interface graph: true when any caller is outside this Environment. */
  scope: "internal" | "external";
};
export type SuperworkVendorModuleReference = { name: string; descriptionMarkdown: string; usageMarkdown: string };
export type SuperworkVendorModule = SuperworkVendorModuleReference & { path: string; entryType: "file" | "directory" };
export type SuperworkDomain = {
  id: string;
  environmentId: string;
  name: string;
  intro: string;
  /** External modules used by this Domain, matched to direct children of Environment/vendor. */
  vendorModules?: SuperworkVendorModule[];
  sourceInventory: SuperworkDomainSourceFile[];
  data: SuperworkData[];
  features: SuperworkFeature[];
  interfaces: SuperworkInterface[];
  testCatalog?: TestCatalog;
};
export type ProjectGraphEnvironment = { id: string; name: string };
export type ProjectGraphExternalInterface = Omit<SuperworkInterface, "scope"> & {
  callers: Array<{ domainId: string }>;
  bidirectional?: boolean;
};
export type ProjectGraphExternalEnvironment = { id: string; name: string; interfaces: ProjectGraphExternalInterface[] };
export type ProjectGraphDomain = { id: string; environmentId: string; name: string; accent: string; vendorModules?: SuperworkVendorModule[] };
export type ProjectGraphInterfaceCaller = { domainId?: string; externalEnvironmentId?: string };
export type ProjectGraphInterface = {
  interfaceId: string;
  definitionDomainId?: string;
  callers: ProjectGraphInterfaceCaller[];
  /** Draw both arrowheads when the contract includes callbacks registered by its caller. */
  bidirectional?: boolean;
  /** Resolved from the Interface record in its definition Domain. */
  title: string;
  name: string;
};
export type ProjectGraphCommunication = {
  id: string;
  interfaceId: string;
  title: string;
  name: string;
  callerDomainId?: string;
  callerExternalEnvironmentId?: string;
  definitionDomainId?: string;
  interfaceOwnerExternalEnvironmentId?: string;
  bidirectional?: boolean;
};
export type ProjectGraphRelation = { fromDomainId: string; toDomainId: string; interfaceId: string; label: string };
/** Parent/child callback collaboration. These are intentionally Domain links, not Interface nodes. */
export type ProjectGraphCallbackRelation = { id: string; domainIds: [string, string]; callbacks: string[] };
export type ProjectGraph = {
  environments: ProjectGraphEnvironment[];
  externalEnvironments: ProjectGraphExternalEnvironment[];
  domains: ProjectGraphDomain[];
  interfaces: ProjectGraphInterface[];
  domainRelations: ProjectGraphRelation[];
  callbackRelations: ProjectGraphCallbackRelation[];
  /** Expanded graph links derived from the explicit Interface bindings above. */
  communications: ProjectGraphCommunication[];
};
export type SuperworkEnvironment = {
  id: string;
  name: string;
  file: string;
  introduction: string;
  dependencies: string[];
  domains: SuperworkDomain[];
};
export type SuperworkProjectData = {
  project: { id: string; name: string; purposeMarkdown: string; startupInstructionsMarkdown: string; projectGraph: ProjectGraph };
  environments: SuperworkEnvironment[];
  rootErrors: string[];
  rootWarnings: string[];
};

export type LocalProjectOption = { id: string; name: string };
