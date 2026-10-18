export type FeatureFocus = string;

const parameter = "featureId";

/** A short, stable identifier for a Feature's user-facing title. */
export function getFeatureId(summary: string): FeatureFocus {
  let first = 0x811c9dc5;
  let second = 0x9e3779b9;
  for (let index = 0; index < summary.length; index++) {
    const codeUnit = summary.charCodeAt(index);
    first = Math.imul(first ^ codeUnit, 0x01000193);
    second = Math.imul(second ^ codeUnit, 0x85ebca6b);
  }
  return `f${(first >>> 0).toString(16).padStart(8, "0")}${(second >>> 0).toString(16).padStart(8, "0")}`;
}

export function readFeatureFocus(search: string): FeatureFocus[] {
  const params = new URLSearchParams(search);
  const result: FeatureFocus[] = [];
  for (const value of params.getAll(parameter)) {
    if (/^f[a-f0-9]{16}$/.test(value) && !result.includes(value)) result.push(value);
  }
  return result;
}

export function writeFeatureFocus(url: URL, features: FeatureFocus[]): void {
  url.searchParams.delete(parameter);
  for (const feature of features) url.searchParams.append(parameter, feature);
}
