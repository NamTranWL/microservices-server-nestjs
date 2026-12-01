import type { ClientSession, Connection } from 'mongoose';

export interface TransactionRetryOptions {
  /** Stop retrying transient errors after this long (like the driver's 120s). */
  maxDurationMs?: number;
  /** Base for exponential backoff with full jitter. */
  baseDelayMs?: number;
  /** Upper bound for a single backoff sleep. */
  maxDelayMs?: number;
}

function hasErrorLabel(error: unknown, label: string): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'hasErrorLabel' in error &&
    typeof error.hasErrorLabel === 'function' &&
    (error as { hasErrorLabel: (l: string) => boolean }).hasErrorLabel(label)
  );
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Runs `work` in a MongoDB transaction, retrying transient failures
 * (e.g. WriteConflict) with exponential backoff and full jitter.
 *
 * The driver's withTransaction retries immediately, so many writers on one
 * hot document keep colliding; spreading retries out lets them finish.
 */
export async function runInTransaction<T>(
  connection: Connection,
  work: (session: ClientSession) => Promise<T>,
  {
    maxDurationMs = 60_000,
    baseDelayMs = 2,
    maxDelayMs = 100,
  }: TransactionRetryOptions = {},
): Promise<T> {
  const deadline = Date.now() + maxDurationMs;
  for (let attempt = 1; ; attempt++) {
    const session = await connection.startSession();
    try {
      session.startTransaction();
      const result = await work(session);
      await commitWithRetry(session);
      return result;
    } catch (error) {
      if (session.inTransaction()) {
        await session.abortTransaction().catch(() => undefined);
      }
      if (
        hasErrorLabel(error, 'TransientTransactionError') &&
        Date.now() < deadline
      ) {
        const cap = Math.min(maxDelayMs, baseDelayMs * 2 ** attempt);
        await sleep(Math.random() * cap);
        continue;
      }
      throw error;
    } finally {
      await session.endSession();
    }
  }
}

async function commitWithRetry(session: ClientSession): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      await session.commitTransaction();
      return;
    } catch (error) {
      if (
        hasErrorLabel(error, 'UnknownTransactionCommitResult') &&
        attempt < 5
      ) {
        continue;
      }
      throw error;
    }
  }
}
