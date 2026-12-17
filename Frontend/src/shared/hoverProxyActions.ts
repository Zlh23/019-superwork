const actions = new Map<string, () => void>();

function actionKey(domainId: string, path: string) {
  return `${domainId}\u0000${path}`;
}

export function registerHoverProxyAction(domainId: string, path: string, action: () => void) {
  const key = actionKey(domainId, path);
  actions.set(key, action);
  return () => {
    if (actions.get(key) === action) actions.delete(key);
  };
}

export function runHoverProxyAction(domainId: string, path: string) {
  const action = actions.get(actionKey(domainId, path));
  if (!action) return false;
  action();
  return true;
}
