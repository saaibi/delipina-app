import { randomBytes } from "node:crypto";
import { AsyncLocalStorage } from "node:async_hooks";
import type { PoolClient } from "pg";
export type ReviewDatabase = { connect(): Promise<PoolClient> };
export const reviewContext = new AsyncLocalStorage<ReviewDatabase>();
export const isReviewRequest = () => !!reviewContext.getStore();

// Keep the established 64-hex native session format. The reserved tag selects
// the isolated demo namespace; the remaining 192 bits are cryptographically random.
const reviewTag = "de10de10de10de10";
export const isReviewToken = (token: unknown) =>
  typeof token === "string" &&
  (token.startsWith(reviewTag) || token.startsWith("demo_"));
export function newSessionToken() {
  if (isReviewRequest()) return reviewTag + randomBytes(24).toString("hex");
  let token: string;
  do {
    token = randomBytes(32).toString("hex");
  } while (isReviewToken(token));
  return token;
}
