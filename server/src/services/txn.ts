/**
 * Multi-document transactions when MongoDB supports them (replica set / Atlas).
 * On a standalone server (local dev) writes run without a transaction; every critical
 * transition is additionally guarded by an atomic conditional update (version check),
 * so concurrent admins still cannot both win.
 */
import mongoose, { type ClientSession } from "mongoose";

let supported: boolean | null = null;

export async function transactionsSupported() {
  if (supported !== null) return supported;
  try {
    const hello = (await mongoose.connection.db!.admin().command({ hello: 1 })) as { setName?: string; msg?: string };
    supported = Boolean(hello.setName || hello.msg === "isdbgrid");
  } catch {
    supported = false;
  }
  return supported;
}

export async function withTransaction<T>(fn: (session?: ClientSession) => Promise<T>): Promise<T> {
  if (!(await transactionsSupported())) return fn(undefined);
  const session = await mongoose.startSession();
  try {
    let result: T | undefined;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result as T;
  } finally {
    await session.endSession();
  }
}

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
    public details?: unknown,
  ) {
    super(message);
  }
}
