import type { S3 } from "ibm-cos-sdk";

const COS_ENV_KEYS = [
  "COS_BUCKET",
  "COS_REGION",
  "COS_ENDPOINT",
  "COS_SERVICE_INSTANCE_ID",
  "COS_API_KEY",
] as const;

export interface SnapshotPayload {
  id: string;
  room: string;
  label: string | null;
  contentText: string;
  stateBase64: string;
  createdAt: string;
}

interface CosConfig {
  bucket: string;
  endpoint: string;
  serviceInstanceId: string;
  apiKeyId: string;
}

let clientPromise: Promise<S3> | null = null;

function configuredValue(name: (typeof COS_ENV_KEYS)[number]): string | null {
  const value = process.env[name]?.trim();
  return value ? value : null;
}

export function isCosConfigured(): boolean {
  return COS_ENV_KEYS.every((name) => configuredValue(name) !== null);
}

function cosConfig(): CosConfig | null {
  if (!isCosConfigured()) return null;

  return {
    bucket: configuredValue("COS_BUCKET")!,
    endpoint: configuredValue("COS_ENDPOINT")!,
    serviceInstanceId: configuredValue("COS_SERVICE_INSTANCE_ID")!,
    apiKeyId: configuredValue("COS_API_KEY")!,
  };
}

async function getClient(config: CosConfig): Promise<S3> {
  if (!clientPromise) {
    clientPromise = import("ibm-cos-sdk").then(({ S3: S3Client }) => {
      return new S3Client({
        endpoint: config.endpoint,
        apiKeyId: config.apiKeyId,
        serviceInstanceId: config.serviceInstanceId,
      });
    });
  }
  return clientPromise;
}

export function snapshotObjectKey(roomSlug: string, snapshotId: string): string {
  return `rooms/${encodeURIComponent(roomSlug)}/${encodeURIComponent(snapshotId)}.json`;
}

function isMissingObject(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const candidate = error as { code?: string; name?: string; statusCode?: number };
  return (
    candidate.statusCode === 404 ||
    candidate.code === "NoSuchKey" ||
    candidate.code === "NotFound" ||
    candidate.name === "NotFound"
  );
}

export async function uploadSnapshotToCos(
  roomSlug: string,
  payload: SnapshotPayload,
): Promise<string | null> {
  const config = cosConfig();
  if (!config) return null;

  const key = snapshotObjectKey(roomSlug, payload.id);
  const client = await getClient(config);
  await client
    .putObject({
      Bucket: config.bucket,
      Key: key,
      Body: JSON.stringify(payload),
      ContentType: "application/json",
    })
    .promise();

  return key;
}

export async function fetchSnapshotFromCos(
  roomSlug: string,
  snapshotId: string,
): Promise<string | null> {
  const config = cosConfig();
  if (!config) return null;

  const client = await getClient(config);
  try {
    const result = await client
      .getObject({ Bucket: config.bucket, Key: snapshotObjectKey(roomSlug, snapshotId) })
      .promise();
    const body = result.Body;
    if (body === undefined || body === null) return null;
    if (typeof body === "string") return body;
    if (body instanceof Uint8Array) return Buffer.from(body).toString("utf8");
    return null;
  } catch (error) {
    if (isMissingObject(error)) return null;
    throw error;
  }
}
