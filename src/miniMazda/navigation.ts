import { WorkspaceTab } from './types';

export type WorkspaceSubView = 'main' | 'list' | 'wizard' | 'preview';

export interface WorkspaceRoute {
  tab: WorkspaceTab;
  subView: WorkspaceSubView;
}

export const ROOT_WORKSPACE_ROUTE: WorkspaceRoute = {
  tab: 'dashboard',
  subView: 'main',
};

const MAX_WORKSPACE_HISTORY_LENGTH = 30;

export function isSameWorkspaceRoute(a: WorkspaceRoute, b: WorkspaceRoute): boolean {
  return a.tab === b.tab && a.subView === b.subView;
}

function normalizeWorkspaceHistory(stack: WorkspaceRoute[]): WorkspaceRoute[] {
  const working =
    stack.length > 0
      ? stack.map((item) => ({ ...item }))
      : [{ ...ROOT_WORKSPACE_ROUTE }];
  if (!isSameWorkspaceRoute(working[0], ROOT_WORKSPACE_ROUTE)) {
    working.unshift({ ...ROOT_WORKSPACE_ROUTE });
  }
  return working;
}

/**
 * Pushes a visited Mini Mazda route onto the workspace history stack.
 * - Navigating to Dashboard root resets history to [ROOT_WORKSPACE_ROUTE].
 * - Avoids pushing consecutive duplicate routes.
 */
export function pushWorkspaceRoute(
  stack: WorkspaceRoute[],
  nextRoute: WorkspaceRoute
): WorkspaceRoute[] {
  if (isSameWorkspaceRoute(nextRoute, ROOT_WORKSPACE_ROUTE)) {
    return [{ ...ROOT_WORKSPACE_ROUTE }];
  }
  const normalized = normalizeWorkspaceHistory(stack);
  const top = normalized[normalized.length - 1];
  if (isSameWorkspaceRoute(top, nextRoute)) {
    return normalized;
  }
  normalized.push({ ...nextRoute });
  if (normalized.length > MAX_WORKSPACE_HISTORY_LENGTH) {
    return [
      { ...ROOT_WORKSPACE_ROUTE },
      ...normalized.slice(-(MAX_WORKSPACE_HISTORY_LENGTH - 1)),
    ];
  }
  return normalized;
}

/**
 * Replaces the top route in the workspace history stack (e.g. saved wizard -> preview).
 */
export function replaceTopWorkspaceRoute(
  stack: WorkspaceRoute[],
  nextRoute: WorkspaceRoute
): WorkspaceRoute[] {
  if (isSameWorkspaceRoute(nextRoute, ROOT_WORKSPACE_ROUTE)) {
    return [{ ...ROOT_WORKSPACE_ROUTE }];
  }
  const normalized = normalizeWorkspaceHistory(stack);
  if (normalized.length <= 1) {
    return [{ ...ROOT_WORKSPACE_ROUTE }, { ...nextRoute }];
  }
  normalized[normalized.length - 1] = { ...nextRoute };
  if (
    normalized.length >= 2 &&
    isSameWorkspaceRoute(
      normalized[normalized.length - 1],
      normalized[normalized.length - 2]
    )
  ) {
    normalized.pop();
  }
  return normalized;
}

/**
 * Pops one route back in the workspace history stack.
 * When already at ROOT_WORKSPACE_ROUTE, returns didStepBack: false so App-level
 * Back handling can step back to Driver Dost Home (or previous app tab).
 */
export function popWorkspaceRoute(stack: WorkspaceRoute[]): {
  didStepBack: boolean;
  nextRoute: WorkspaceRoute;
  nextStack: WorkspaceRoute[];
} {
  const normalized = normalizeWorkspaceHistory(stack);
  if (normalized.length <= 1) {
    return {
      didStepBack: false,
      nextRoute: { ...ROOT_WORKSPACE_ROUTE },
      nextStack: [{ ...ROOT_WORKSPACE_ROUTE }],
    };
  }
  normalized.pop();
  const nextRoute = normalized[normalized.length - 1] || { ...ROOT_WORKSPACE_ROUTE };
  return {
    didStepBack: true,
    nextRoute: { ...nextRoute },
    nextStack: normalized,
  };
}
