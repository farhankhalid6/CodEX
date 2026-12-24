export function normalizeBasePath(value: string | undefined): string {
  const trimmed = (value ?? "").trim();
  if (!trimmed || trimmed === "/") return "";
  return `/${trimmed.replace(/^\/+|\/+$/g, "")}`;
}

export const BASE_PATH = normalizeBasePath(process.env.NEXT_PUBLIC_BASE_PATH);

/**
 * Prefix an app-relative path with the deployment base path.
 * Next.js applies `basePath` to next/link and the router, but not to raw
 * fetch() calls or URLs built from window.location.origin.
 */
export function withBasePath(path: string): string {
  if (!BASE_PATH || !path.startsWith("/")) return path;
  if (
    path === BASE_PATH ||
    path.startsWith(`${BASE_PATH}/`) ||
    path.startsWith(`${BASE_PATH}?`) ||
    path.startsWith(`${BASE_PATH}#`)
  ) {
    return path;
  }
  return `${BASE_PATH}${path}`;
}
