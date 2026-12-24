import { AsyncLocalStorage } from "node:async_hooks";
import mongoose, { type ClientSession } from "mongoose";
import { logger } from "./logger.js";

type Job = () => Promise<unknown>;
/** Jobs that wait for the commit of the transaction the current code runs in. */
const waiting = new AsyncLocalStorage<Job[]>();

/** Runs fn in a MongoDB transaction (requires a replica set, e.g. Atlas). Retries transient errors. */
export async function withTransaction<T>(fn: (session: ClientSession) => Promise<T>): Promise<T> {
  const session = await mongoose.startSession();
  const jobs: Job[] = [];
  let out!: T;
  try {
    await session.withTransaction(async () => {
      jobs.length = 0; // a retried attempt starts over, and so do its jobs
      out = await waiting.run(jobs, () => fn(session));
    });
  } finally {
    await session.endSession();
  }
  // The change is saved: a job that fails now is logged, it doesn't turn a finished request into an error.
  for (const job of jobs) await job().catch((err: unknown) => logger.error({ err }, "job after commit failed"));
  return out;
}

/**
 * Inside a transaction: keeps `job` until the commit (a rollback drops it) and returns true. Outside one: returns false
 * and the caller goes on. For work outside the database, above all email: MongoDB ends a transaction after 60 s, so a slow
 * mail server must not hold one open, and nobody may get an email about a change that was rolled back.
 */
export function deferToCommit(job: Job): boolean {
  const jobs = waiting.getStore();
  if (!jobs) return false;
  jobs.push(job);
  return true;
}
