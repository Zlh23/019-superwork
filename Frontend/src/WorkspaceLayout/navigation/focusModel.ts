export type FocusInput = { envName: string; domain?: string; interface?: string };
export type WorkspaceFocus = FocusInput & { rev: number };
export type WorkspaceEnvironmentNavigation = { name: string; domains: Array<{ name: string; interfaces: Array<{ id: string }> }> };
export type DocumentNavigation = { activeName: string; sectionId: string; interfaceId: string };
export type FeatureFocus = string;

export function focusToken(prefix: string, value: string): string {
  let first = 0x811c9dc5, second = 0x9e3779b9;
  for (let index = 0; index < value.length; index++) {
    const codeUnit = value.charCodeAt(index);
    first = Math.imul(first ^ codeUnit, 0x01000193);
    second = Math.imul(second ^ codeUnit, 0x85ebca6b);
  }
  return `${prefix}${(first >>> 0).toString(16).padStart(8, "0")}${(second >>> 0).toString(16).padStart(8, "0")}`;
}

/** Resolve the current focus into the Environment, Domain and Interface shown by the reader. */
export function resolveDocumentNavigation(environments: WorkspaceEnvironmentNavigation[], focus: WorkspaceFocus | null): DocumentNavigation {
  const environment = environments.find(item => item.name === focus?.envName) || environments[0];
  const domain = environment?.domains.find(item => item.name === focus?.domain) || environment?.domains[0];
  const sameLocation = environment?.name === focus?.envName && domain?.name === focus?.domain;
  const selectedInterface = sameLocation && focus?.interface
    ? domain?.interfaces.find(item => item.id === focus.interface)
    : null;
  return {
    activeName: environment?.name || "",
    sectionId: domain?.name || "",
    interfaceId: selectedInterface?.id || "",
  };
}

const focusKey = (project: string) => `superwork:focus:v1:${project}`;

function isFocusShape(value: unknown): value is Omit<WorkspaceFocus, "rev"> {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return typeof record.envName === "string" && ["domain", "interface"].every(field => record[field] === undefined || typeof record[field] === "string");
}

export function readPersistedFocus(project: string): WorkspaceFocus | null {
  try {
    const raw = localStorage.getItem(focusKey(project));
    if (!raw) return null;
    const value = JSON.parse(raw) as unknown;
    return isFocusShape(value) ? { ...value, rev: 0 } : null;
  } catch {
    return null;
  }
}

export function writePersistedFocus(project: string, focus: WorkspaceFocus | null) {
  try {
    localStorage.setItem(focusKey(project), JSON.stringify(focus));
  } catch { /* Storage is optional. */ }
}

const featureParameter = "featureId";
const isStableFeatureId = (value: string) => value.length <= 200 && value.trim() === value && !/[\u0000-\u001f\u007f]/.test(value);

export function readFeatureFocus(search: string): FeatureFocus[] {
  const params = new URLSearchParams(search);
  let lastValid: FeatureFocus | undefined;
  for (const value of params.getAll(featureParameter)) {
    if (isStableFeatureId(value)) lastValid = value;
  }
  return lastValid ? [lastValid] : [];
}

export function writeFeatureFocus(url: URL, features: FeatureFocus[]): void {
  url.searchParams.delete(featureParameter);
  const feature = features[features.length - 1];
  if (feature) url.searchParams.set(featureParameter, feature);
}
