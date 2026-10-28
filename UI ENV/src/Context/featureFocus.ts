export type FeatureFocus = string;

const parameter = "featureId";

/** Feature focus is its persisted UUID, never a hash of display text. */
export function getFeatureId(id: string): FeatureFocus { return id; }

export function readFeatureFocus(search: string): FeatureFocus[] {
  const params = new URLSearchParams(search);
  let lastValid: FeatureFocus | undefined;
  for (const value of params.getAll(parameter)) {
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) lastValid = value;
  }
  return lastValid ? [lastValid] : [];
}

export function writeFeatureFocus(url: URL, features: FeatureFocus[]): void {
  url.searchParams.delete(parameter);
  const feature = features[features.length - 1];
  if (feature) url.searchParams.set(parameter, feature);
}
