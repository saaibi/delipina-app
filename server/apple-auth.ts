import { createPublicKey } from "node:crypto";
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
    appleAudience,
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
