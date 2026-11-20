import { SignJWT, jwtVerify, type JWTPayload } from "jose";

export type RoomRole = "owner" | "editor" | "viewer";

export interface RoomTokenClaims {
  /** Stable identifier for this participant (auth uid or random guest id). */
  sub: string;
  room: string;
  role: RoomRole;
  name?: string;
}

export interface VerifiedRoomToken extends RoomTokenClaims {
  exp: number;
  iat: number;
}

function secretKey(secret: string): Uint8Array {
  if (secret.length < 32) {
    throw new Error("ROOM_TOKEN_SECRET must be at least 32 characters");
  }
  return new TextEncoder().encode(secret);
}

export async function signRoomToken(
  secret: string,
  claims: RoomTokenClaims,
  ttlSeconds: number,
): Promise<string> {
  const payload: JWTPayload = {
    typ: "room",
    room: claims.room,
    role: claims.role,
    name: claims.name,
  };
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(claims.sub)
    .setIssuedAt()
    .setExpirationTime(`${ttlSeconds}s`)
    .sign(secretKey(secret));
}

export async function verifyRoomToken(secret: string, token: string): Promise<VerifiedRoomToken> {
  const { payload } = await jwtVerify(token, secretKey(secret), {
    algorithms: ["HS256"],
  });

  if (payload.typ !== "room") throw new Error("not a room token");
  if (typeof payload.room !== "string" || typeof payload.sub !== "string") {
    throw new Error("malformed room token");
  }
  if (payload.role !== "owner" && payload.role !== "editor" && payload.role !== "viewer") {
    throw new Error("malformed room token role");
  }

  return {
    sub: payload.sub,
    room: payload.room,
    role: payload.role,
    name: typeof payload.name === "string" ? payload.name : undefined,
    exp: payload.exp ?? 0,
    iat: payload.iat ?? 0,
  };
}
