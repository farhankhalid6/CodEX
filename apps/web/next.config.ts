import type { NextConfig } from "next";
import { config as loadEnv } from "dotenv";
import path from "node:path";

// The repo has a single .env at its root; the app lives two levels down.
loadEnv({ path: path.resolve(process.cwd(), "../../.env") });

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: path.join(process.cwd(), "../../"),
  reactStrictMode: true,
  poweredByHeader: false,
  experimental: {
    optimizePackageImports: ["@codeshare/shared"],
  },
  turbopack: {
    resolveAlias: {
      // monaco-editor 0.56 moved its ESM entry points behind an exports map.
      // y-monaco still imports the pre-0.56 path, so point it at the new one.
      "monaco-editor/esm/vs/editor/editor.api.js": "monaco-editor/editor/editor.api.js",
      "monaco-editor/esm/vs/editor/editor.api": "monaco-editor/editor/editor.api.js",
    },
  },
};

export default nextConfig;
