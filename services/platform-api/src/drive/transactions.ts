import { db, Prisma } from '@bazaara/db';
import { AppError } from '../errors.js';

// Only database conflicts are retried. External provider calls belong after the
// transaction's commit, and unknown connection failures are not replayed here.
export async function retryDriveTransaction<T>(run: () => Promise<T>): Promise<T> {
  for (let attempt = 0; attempt < 4; attempt++) {
    try { return await run(); }
    catch (error) {
      const conflict = error instanceof Prisma.PrismaClientKnownRequestError && ['P2034', 'P2002'].includes(error.code);
      if (!conflict) throw error;
      if (attempt === 3) throw new AppError('CONFLICT', 'Drive changed concurrently. Retry using the same request key.', 409);
    }
  }
  throw new AppError('CONFLICT', 'Drive changed concurrently. Retry using the same request key.', 409);
}

export function driveTransaction<T>(execute: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  return retryDriveTransaction(() => db.$transaction(execute, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 20000 }));
}
