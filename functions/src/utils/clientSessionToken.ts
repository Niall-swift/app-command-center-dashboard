import * as crypto from "crypto";

const TOKEN_TTL_SECONDS = 24 * 60 * 60;

export interface VerifiedClientSession {
  uid: string;
  clientId: string;
  cpfHash: string;
  iat: number;
  exp: number;
}

interface SignedOnuGrantPayload {
  t: "onu";
  clientId: string;
  externalId: string;
  iat: number;
  exp: number;
}

function getSigningKey(): Buffer {
  const explicit = process.env.CLIENT_SESSION_SECRET?.trim();
  const ispfy = process.env.ISPFY_TOKEN?.trim() || "";
  const smartOlt = process.env.SMARTOLT_TOKEN?.trim() || "";
  const seed = explicit || [ispfy, smartOlt].filter(Boolean).join(":");
  if (!seed) {
    throw new Error("Server signing secret unavailable.");
  }
  return crypto.createHash("sha256").update(`avl-client-session:${seed}`).digest();
}

function signEncodedPayload(encodedBody: string): string {
  return crypto
    .createHmac("sha256", getSigningKey())
    .update(encodedBody)
    .digest("base64url");
}

function verifySignature(encodedBody: string, signature: string): boolean {
  if (!encodedBody || !signature) return false;
  const expected = signEncodedPayload(encodedBody);
  const a = Buffer.from(signature, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function signClientSessionToken(input: {
  uid: string;
  clientId: string;
  cpf: string;
}): string {
  const iat = Math.floor(Date.now() / 1000);
  const payload: VerifiedClientSession = {
    uid: String(input.uid),
    clientId: String(input.clientId),
    cpfHash: crypto
      .createHash("sha256")
      .update(String(input.cpf).replace(/\D/g, ""))
      .digest("hex")
      .slice(0, 16),
    iat,
    exp: iat + TOKEN_TTL_SECONDS,
  };
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = signEncodedPayload(body);
  return `v1.${body}.${sig}`;
}

export function verifyClientSessionToken(rawToken?: string | null): VerifiedClientSession | null {
  try {
    const clean = String(rawToken || "").trim();
    const parts = clean.split(".");
    if (parts.length !== 3 || parts[0] !== "v1") return null;
    const [, body, sig] = parts;
    if (!verifySignature(body, sig)) return null;
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as VerifiedClientSession;
    const now = Math.floor(Date.now() / 1000);
    if (!parsed?.clientId || !parsed?.exp || parsed.exp <= now) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function signOnuAccessGrant(clientId: string, externalId: string): string {
  const iat = Math.floor(Date.now() / 1000);
  const payload: SignedOnuGrantPayload = {
    t: "onu",
    clientId: String(clientId),
    externalId: String(externalId),
    iat,
    exp: iat + TOKEN_TTL_SECONDS,
  };
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = signEncodedPayload(body);
  return `g1.${body}.${sig}`;
}

export function verifyOnuAccessGrant(
  rawGrant: string | null | undefined,
  clientId: string,
  externalId: string
): boolean {
  try {
    const clean = String(rawGrant || "").trim();
    const parts = clean.split(".");
    if (parts.length !== 3 || parts[0] !== "g1") return false;
    const [, body, sig] = parts;
    if (!verifySignature(body, sig)) return false;
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as SignedOnuGrantPayload;
    const now = Math.floor(Date.now() / 1000);
    return (
      parsed?.t === "onu" &&
      Boolean(parsed.exp && parsed.exp > now) &&
      String(parsed.clientId) === String(clientId) &&
      String(parsed.externalId) === String(externalId)
    );
  } catch {
    return false;
  }
}
