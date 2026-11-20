import { afterEach, describe, expect, it, vi } from "vitest";
import { isCosConfigured, snapshotObjectKey } from "./cos";

const COS_KEYS = [
  "COS_BUCKET",
  "COS_REGION",
  "COS_ENDPOINT",
  "COS_SERVICE_INSTANCE_ID",
  "COS_API_KEY",
] as const;

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("isCosConfigured", () => {
  it("is false when a required variable is missing", () => {
    for (const key of COS_KEYS) vi.stubEnv(key, "value");
    vi.stubEnv("COS_API_KEY", "");
    expect(isCosConfigured()).toBe(false);
  });

  it("is true when all required variables are non-empty", () => {
    for (const key of COS_KEYS) vi.stubEnv(key, "value");
    expect(isCosConfigured()).toBe(true);
  });
});

describe("snapshotObjectKey", () => {
  it("uses the rooms/<slug>/<snapshotId>.json layout", () => {
    expect(snapshotObjectKey("my-room", "11111111-2222-3333-4444-555555555555")).toBe(
      "rooms/my-room/11111111-2222-3333-4444-555555555555.json",
    );
  });

  it("escapes path separators in the slug", () => {
    expect(snapshotObjectKey("../room", "abc")).toBe("rooms/..%2Froom/abc.json");
  });
});
