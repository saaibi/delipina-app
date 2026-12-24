import { createPublicKey, createPrivateKey, sign } from "node:crypto";
import { OAuth2Client } from "google-auth-library";

// Native iOS tokens are scoped to this app, never to a client-supplied audience.
export const appleAudience = "com.delipina.app";
let cached: { until: number; certs: Record<string, string> } | undefined;
async function appleCertificates() {
  if (cached && cached.until > Date.now()) return cached.certs;
  const response = await fetch("https://appleid.apple.com/auth/keys", {
    signal: AbortSignal.timeout(10000),
    redirect: "error",
  });
  if (!response.ok) throw Error("Apple no disponible");
  const data = (await response.json()) as { keys: any[] };
  const certs: Record<string, string> = {};
  for (const key of data.keys || []) {
    if (
      key.kty === "RSA" &&
      key.alg === "RS256" &&
      key.use === "sig" &&
      typeof key.kid === "string"
    ) {
      certs[key.kid] = createPublicKey({ key, format: "jwk" })
        .export({ type: "spki", format: "pem" })
        .toString();
    }
  }
  if (!Object.keys(certs).length) throw Error("Claves Apple no disponibles");
  cached = { certs, until: Date.now() + 3600000 };
  return certs;
}
export async function verifyAppleIdentity(
  credential: string,
  nonce: string,
  certificates = appleCertificates,
  audience = appleAudience,
) {
  if (
    typeof credential !== "string" ||
    credential.length > 12000 ||
    !/^[a-f0-9]{64}$/.test(nonce)
  )
    throw Error("Credencial no válida");
  const header = JSON.parse(
    Buffer.from(credential.split(".")[0], "base64url").toString(),
  );
  if (header.alg !== "RS256" || typeof header.kid !== "string")
    throw Error("Credencial no válida");
  const ticket = await new OAuth2Client().verifySignedJwtWithCertsAsync(
    credential,
    await certificates(),
    audience,
    ["https://appleid.apple.com"],
    86400,
  );
  const p = ticket.getPayload() as any;
  if (
    !p?.sub ||
    typeof p.sub !== "string" ||
    p.nonce !== nonce ||
    !Number.isFinite(p.exp) ||
    p.exp <= Date.now() / 1000
  )
    throw Error("Credencial no válida");
  if (
    typeof p.email !== "string" ||
    !(p.email_verified === true || p.email_verified === "true")
  )
    throw Error("Correo Apple no verificado");
  return { sub: p.sub, email: p.email.toLowerCase() };
}

export function appleWebConfig() {
  const clientId = process.env.APPLE_WEB_CLIENT_ID;
  const origin = process.env.APP_ORIGIN;
  if (
    !clientId ||
    !origin?.startsWith("https://") ||
    !process.env.APPLE_TEAM_ID ||
    !process.env.APPLE_KEY_ID ||
    !process.env.APPLE_PRIVATE_KEY
  )
    return null;
  return {
    clientId,
    redirectURI: new URL("/auth/apple/callback", origin).href,
  };
}
export async function exchangeAppleCode(code: string, clientId: string) {
  const config = appleWebConfig();
  if (!config || typeof code !== "string" || !code || code.length > 4096)
    throw Error("Acceso web de Apple no disponible");
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(
    JSON.stringify({ alg: "ES256", kid: process.env.APPLE_KEY_ID }),
  ).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      iss: process.env.APPLE_TEAM_ID,
      iat: now,
      exp: now + 300,
      aud: "https://appleid.apple.com",
      sub: clientId,
    }),
  ).toString("base64url");
  const message = header + "." + payload;
  const signature = sign("sha256", Buffer.from(message), {
    key: createPrivateKey(process.env.APPLE_PRIVATE_KEY.replace(/\\n/g, "\n")),
    dsaEncoding: "ieee-p1363",
  }).toString("base64url");
  const response = await fetch("https://appleid.apple.com/auth/token", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(10000),
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: message + "." + signature,
      code,
      grant_type: "authorization_code",
      ...(clientId === config.clientId
        ? { redirect_uri: config.redirectURI }
        : {}),
    }),
  });
  if (!response.ok) throw Error("Apple no pudo validar el acceso");
  const result = (await response.json()) as { id_token?: string };
  if (!result.id_token) throw Error("Apple no devolvió una identidad");
  return result as {
    id_token: string;
    access_token?: string;
    refresh_token?: string;
  };
}
export async function exchangeAppleWebCode(code: string) {
  return (await exchangeAppleCode(code, appleWebConfig()?.clientId)).id_token;
}
export async function revokeAppleToken(token: string, clientId: string) {
  if (!token) throw Error("Apple no devolvió un token revocable");
  const now = Math.floor(Date.now() / 1000);
  const h = Buffer.from(
    JSON.stringify({ alg: "ES256", kid: process.env.APPLE_KEY_ID }),
  ).toString("base64url");
  const p = Buffer.from(
    JSON.stringify({
      iss: process.env.APPLE_TEAM_ID,
      iat: now,
      exp: now + 300,
      aud: "https://appleid.apple.com",
      sub: clientId,
    }),
  ).toString("base64url");
  const data = h + "." + p;
  const signature = sign("sha256", Buffer.from(data), {
    key: createPrivateKey(process.env.APPLE_PRIVATE_KEY.replace(/\\n/g, "\n")),
    dsaEncoding: "ieee-p1363",
  }).toString("base64url");
  const response = await fetch("https://appleid.apple.com/auth/revoke", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(10000),
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: data + "." + signature,
      token,
      token_type_hint: "access_token",
    }),
  });
  if (!response.ok)
    throw Error("Apple no pudo revocar el acceso. Intenta nuevamente.");
}
