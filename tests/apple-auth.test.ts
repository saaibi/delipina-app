import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { verifyAppleIdentity } from "../server/apple-auth.js";
const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
});
const certs = async () => ({
  test: publicKey.export({ type: "spki", format: "pem" }).toString(),
});
const nonce = "a".repeat(64);
function token(
  changes: any = {},
  headerChanges: any = {},
  signingKey = privateKey,
) {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(
    JSON.stringify({ alg: "RS256", kid: "test", ...headerChanges }),
  ).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      iss: "https://appleid.apple.com",
      aud: "com.delipina.app",
      sub: "apple-user",
      email: "USER@privaterelay.appleid.com",
      email_verified: "true",
      nonce,
      iat: now,
      exp: now + 600,
      ...changes,
    }),
  ).toString("base64url");
  const data = header + "." + payload;
  return (
    data +
    "." +
    sign("RSA-SHA256", Buffer.from(data), signingKey).toString("base64url")
  );
}
test("Apple: verifies signature, app audience and nonce, accepts private relay", async () => {
  assert.deepEqual(await verifyAppleIdentity(token(), nonce, certs), {
    sub: "apple-user",
    email: "user@privaterelay.appleid.com",
  });
});
test("Apple: rejects wrong issuer, audience, nonce, expiry, unverified email and algorithm", async () => {
  for (const changes of [
    { iss: "https://evil.test" },
    { aud: "another.app" },
    { nonce: "b".repeat(64) },
    { exp: 0 },
    { email_verified: false },
    { sub: "" },
  ]) {
    await assert.rejects(verifyAppleIdentity(token(changes), nonce, certs));
  }
  await assert.rejects(
    verifyAppleIdentity(token({}, { alg: "none" }), nonce, certs),
  );
  const other = generateKeyPairSync("rsa", { modulusLength: 2048 });
  await assert.rejects(
    verifyAppleIdentity(token({}, {}, other.privateKey), nonce, certs),
  );
  await assert.rejects(verifyAppleIdentity("broken", nonce, certs));
});

test("Apple: web audience is explicit and never accepted as native", async () => {
  const web = token({ aud: "com.delipina.web" });
  await assert.rejects(verifyAppleIdentity(web, nonce, certs));
  assert.equal(
    (await verifyAppleIdentity(web, nonce, certs, "com.delipina.web")).sub,
    "apple-user",
  );
  await assert.rejects(
    verifyAppleIdentity(token(), nonce, certs, "com.delipina.web"),
  );
});
