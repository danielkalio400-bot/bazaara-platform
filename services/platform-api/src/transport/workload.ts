import { db, Prisma } from "@bazaara/db";
import { TERMINAL } from "../drive/domain.js";
import { AppError } from "../errors.js";

const activeParcelStatuses = ["ASSIGNED", "PICKED_UP", "IN_TRANSIT", "FAILED", "RETURNING"];
type Scope = "DRIVE" | "LOGISTICS_V2";
type WorkloadDatabase = Pick<Prisma.TransactionClient, "driveRide" | "foodOrder" | "logisticsBooking" | "$queryRaw">;

export async function hasActiveTransportAssignment(tx: WorkloadDatabase, userId: string, exclude?: Scope): Promise<boolean> {
  const [drive, food, parcel, commercial] = await Promise.all([
    exclude === "DRIVE" ? null : tx.driveRide.findFirst({
      where: { driverUserId: userId, status: { notIn: TERMINAL } },
      select: { id: true },
    }),
    tx.foodOrder.findFirst({
      where: { courierUserId: userId, fulfillmentType: "DELIVERY", status: { in: ["READY", "PICKED_UP", "ON_THE_WAY"] } },
      select: { id: true },
    }),
    tx.logisticsBooking.findFirst({
      where: { assignedCourierUserId: userId, status: { in: activeParcelStatuses } },
      select: { id: true },
    }),
    exclude === "LOGISTICS_V2" ? [] : tx.$queryRaw<{ active: number }[]>`
      SELECT 1 AS active FROM "LogisticsV2Record"
      WHERE kind = 'order' AND payload ->> 'courierId' = ${userId}
        AND payload ->> 'deliveredAt' IS NULL AND payload ->> 'status' <> 'CANCELLED'
      LIMIT 1
    `,
  ]);
  return Boolean(drive || food || parcel || commercial.length);
}

export async function assertTransportAvailable(tx: WorkloadDatabase, userId: string, exclude?: Scope) {
  if (await hasActiveTransportAssignment(tx, userId, exclude)) {
    throw new AppError("CONFLICT", "Finish your current ride or delivery before accepting another assignment.", 409);
  }
}

// Acceptance checks and assignment writes use the same Serializable transaction
// in every dispatch service. A concurrent claim is rechecked after a conflict.
export async function acceptCourierAssignment<T>(execute: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  for (let retries = 0; retries < 4; retries++) {
    try {
      return await db.$transaction(execute, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2034") throw error;
      if (retries === 3) throw new AppError("CONFLICT", "Transport availability changed. Refresh your offers and try again.", 409);
    }
  }
  throw new AppError("CONFLICT", "Transport availability changed. Refresh your offers and try again.", 409);
}
