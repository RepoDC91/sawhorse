import { afterEach, describe, expect, it, vi } from "vitest";
import { configuredServiceUrl, RENDER_URL_KEY } from "../credits/gate";
import { helpLinks } from "./help";
import { defaultDisplayUnits, editorName, isScopeBuild } from "./scopeBuild";

afterEach(() => {
  vi.unstubAllEnvs();
  localStorage.removeItem(RENDER_URL_KEY);
});

describe("Scope Model browser variant", () => {
  it("keeps the upstream product and imperial default in the regular build", () => {
    vi.stubEnv("VITE_SCOPE_MODEL", "0");
    expect(isScopeBuild()).toBe(false);
    expect(editorName()).toBe("Sawhorse");
    expect(defaultDisplayUnits()).toBe("frac-in");
  });

  it("uses Scope branding and millimetres without changing the document format", () => {
    vi.stubEnv("VITE_SCOPE_MODEL", "1");
    expect(isScopeBuild()).toBe(true);
    expect(editorName()).toBe("Scope Model");
    expect(defaultDisplayUnits()).toBe("mm");
    expect(helpLinks(false)).toEqual([
      { label: "Modelling guide (Sawhorse)", url: "https://sawhorse3d.com/guide/" },
      { label: "Engine source and licences", url: "https://github.com/RepoDC91/sawhorse" },
    ]);
  });

  it("ignores a stored external render service in the Scope build", () => {
    localStorage.setItem(RENDER_URL_KEY, "https://example.invalid");
    vi.stubEnv("VITE_SCOPE_MODEL", "1");
    expect(configuredServiceUrl()).toBeNull();
    vi.stubEnv("VITE_SCOPE_MODEL", "0");
    expect(configuredServiceUrl()).toBe("https://example.invalid");
  });
});
