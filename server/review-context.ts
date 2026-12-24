import { AsyncLocalStorage } from "node:async_hooks";
import type { PoolClient } from "pg";
export type ReviewDatabase = { connect(): Promise<PoolClient> };
export const reviewContext = new AsyncLocalStorage<ReviewDatabase>();
export const isReviewRequest = () => !!reviewContext.getStore();
