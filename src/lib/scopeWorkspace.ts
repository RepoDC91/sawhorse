import { isScopeBuild } from "./scopeBuild";

// Only the direct, explicitly authorised Scope host can synchronise UI presentation.
// This protocol never carries credentials, project IDs, document content or commands.
const PARENTS = new Set([
  "https://model.scope.cloud",
  "https://preview--6a940df76067c2b7ce3dd2cb--b-27d671b.base44.app",
]);
export const SCOPE_THEME = "scope.model.workspace.theme.v1";
export const SCOPE_READY = "scope.model.workspace.ready.v1";

export function isScopeWorkspace(): boolean {
  return isScopeBuild() && typeof window !== "undefined" &&
    window.parent !== window && new URLSearchParams(window.location.search).get("embed") === "scope";
}

export function installScopeWorkspace(): void {
  if (!isScopeWorkspace()) return;
  document.documentElement.dataset.scopeWorkspace = "true";
  window.addEventListener("message", (event: MessageEvent) => {
    if (event.source !== window.parent || !PARENTS.has(event.origin)) return;
    const data = event.data;
    if (!data || typeof data !== "object" || data.type !== SCOPE_THEME ||
        (data.theme !== "light" && data.theme !== "dark")) return;
    document.documentElement.dataset.theme = data.theme;
    window.parent.postMessage({ type: SCOPE_READY }, event.origin);
  });
}
