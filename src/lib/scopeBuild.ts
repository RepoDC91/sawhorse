import type { UnitSystem } from "./units";

/** Scope's browser-only build variant. The upstream desktop and demo stay unchanged. */
export function isScopeBuild(): boolean {
  return import.meta.env.VITE_SCOPE_MODEL === "1";
}

export function editorName(): string {
  return isScopeBuild() ? "Scope Model" : "Sawhorse";
}

/** Only the fallback for a fresh viewer; saved settings and opened documents still win. */
export function defaultDisplayUnits(): UnitSystem {
  return isScopeBuild() ? "mm" : "frac-in";
}
