import { describe, expect, it } from "vitest";
import {
  ecosystemsForLanguage,
  packagesFromManifest,
  renderManifest,
  resolvePackageRequest,
  selectPackages,
} from "./allowlist.js";
import type { RunnerFile } from "./types.js";

describe("ecosystemsForLanguage", () => {
  it("maps JavaScript and TypeScript to npm", () => {
    expect(ecosystemsForLanguage("javascript")).toEqual(["npm"]);
    expect(ecosystemsForLanguage("TS")).toEqual(["npm"]);
  });

  it("maps Python to pip and leaves other languages without installs", () => {
    expect(ecosystemsForLanguage("python3")).toEqual(["pip"]);
    expect(ecosystemsForLanguage("java")).toEqual([]);
  });
});

describe("selectPackages", () => {
  it("accepts pinned allowlisted ids", () => {
    const result = selectPackages(["npm:lodash", "pip:requests"], ["npm", "pip"]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.ids).toEqual(["npm:lodash", "pip:requests"]);
    expect(result.value.npm[0]?.version).toBe("4.17.21");
    expect(result.value.pip[0]?.version).toBe("2.32.3");
  });

  it("returns an empty selection when nothing was requested", () => {
    expect(selectPackages(undefined, ["npm"])).toEqual({
      ok: true,
      value: { npm: [], pip: [], ids: [] },
    });
  });

  it("rejects unknown, duplicate, oversized and disallowed packages", () => {
    expect(selectPackages(["npm:not-real"], ["npm"]).ok).toBe(false);
    expect(selectPackages(["npm:lodash", "npm:lodash"], ["npm"]).ok).toBe(false);
    expect(selectPackages(Array(13).fill("npm:lodash"), ["npm"]).ok).toBe(false);
    expect(selectPackages(["pip:requests"], ["npm"]).ok).toBe(false);
    expect(selectPackages("npm:lodash", ["npm"]).ok).toBe(false);
  });
});

describe("packagesFromManifest", () => {
  const packageJson: RunnerFile = {
    name: "package.json",
    content: `${JSON.stringify(
      { name: "codeshare-run", private: true, dependencies: { lodash: "4.17.21" } },
      null,
      2,
    )}\n`,
  };
  const requirements: RunnerFile = {
    name: "requirements.txt",
    content: "requests==2.32.3\nnumpy==2.1.1\n",
  };

  it("reads pinned npm and pip manifests", () => {
    expect(packagesFromManifest([packageJson])).toEqual({ ok: true, value: ["npm:lodash"] });
    expect(packagesFromManifest([requirements])).toEqual({
      ok: true,
      value: ["pip:requests", "pip:numpy"],
    });
  });

  it("rejects unapproved pins, manifest scripts and comments", () => {
    const wrongVersion: RunnerFile = {
      name: "package.json",
      content: JSON.stringify({
        name: "codeshare-run",
        private: true,
        dependencies: { lodash: "3.0.0" },
      }),
    };
    const withScripts: RunnerFile = {
      name: "package.json",
      content: JSON.stringify({
        name: "codeshare-run",
        private: true,
        dependencies: { lodash: "4.17.21" },
        scripts: { install: "echo nope" },
      }),
    };
    const withComment: RunnerFile = {
      name: "requirements.txt",
      content: "# comment\nrequests==2.32.3\n",
    };

    expect(packagesFromManifest([wrongVersion]).ok).toBe(false);
    expect(packagesFromManifest([withScripts]).ok).toBe(false);
    expect(packagesFromManifest([withComment]).ok).toBe(false);
  });

  it("rejects manifests for ecosystems the runner does not install", () => {
    const pom: RunnerFile = { name: "pom.xml", content: "<project />" };
    const result = packagesFromManifest([pom]);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("only installs npm and pip");
  });
});

describe("resolvePackageRequest", () => {
  const manifest: RunnerFile = {
    name: "package.json",
    content: JSON.stringify({
      name: "codeshare-run",
      private: true,
      dependencies: { lodash: "4.17.21" },
    }),
  };

  it("accepts matching explicit ids and manifests", () => {
    const result = resolvePackageRequest(["npm:lodash"], [manifest], ["npm"]);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.ids).toEqual(["npm:lodash"]);
  });

  it("accepts explicit ids without a manifest", () => {
    const result = resolvePackageRequest(["npm:lodash"], [], ["npm"]);
    expect(result.ok).toBe(true);
  });

  it("rejects a mismatch between ids and manifests", () => {
    const result = resolvePackageRequest(["npm:axios"], [manifest], ["npm"]);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("does not match");
  });
});

describe("renderManifest", () => {
  it("regenerates pinned manifests from validated packages", () => {
    const selected = selectPackages(["npm:lodash", "pip:requests"], ["npm", "pip"]);
    expect(selected.ok).toBe(true);
    if (!selected.ok) return;

    const npm = renderManifest(selected.value, "npm");
    const pip = renderManifest(selected.value, "pip");
    expect(npm?.name).toBe("package.json");
    expect(npm?.content).toContain('"lodash": "4.17.21"');
    expect(pip?.name).toBe("requirements.txt");
    expect(pip?.content).toBe("requests==2.32.3\n");
  });

  it("returns null when an ecosystem has no packages", () => {
    const empty = selectPackages(undefined, ["npm"]);
    expect(empty.ok).toBe(true);
    if (!empty.ok) return;
    expect(renderManifest(empty.value, "npm")).toBeNull();
    expect(renderManifest(empty.value, "pip")).toBeNull();
  });
});
