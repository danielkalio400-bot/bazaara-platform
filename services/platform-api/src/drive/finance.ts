import {pauseAfterDutyTrip} from './duty-service.js';
import {splitEntitlement} from "./program-policy.js";
import {finishPrograms,authorizeFamilyWaiting} from "./program-service.js";
import { createHash } from "node:crypto";
import { db, Prisma } from "@bazaara/db";
import { postJournal, type JournalLine } from "@bazaara/ledger";
import { AppError } from "../errors.js";
import type { DriveFareCaptureTiming } from "@bazaara/contracts";
import { appendOutboxEvent } from "../outbox.js";
import { basisPoints, cancellationAmounts, minorNumber, splitBooking } from "./domain.js";
import { driveTransaction } from "./transactions.js";
import { jsonValue } from "./policy.js";

export {walletAccount,ledgerBalance} from "./wallet-ledger.js";
import {walletAccount,ledgerBalance} from "./wallet-ledger.js";
async function move(tx: Prisma.TransactionClient, reference: string, kind: string, currency: string, amount: bigint, source: string, destination: string, description: string) {
  if (amount <= 0n) return;
  return postJournal(tx, { reference, kind, currency, description, lines: [{ accountId: source, direction: "DEBIT", amountMinor: amount }, { accountId: destination, direction: "CREDIT", amountMinor: amount }] });
}
export async function reserveRideFare(tx: Prisma.TransactionClient, input: { rideId: string; riderUserId: string; payerUserId?: string; amountMinor: bigint; currency: string; captureTiming: DriveFareCaptureTiming }) {
  const rider = await walletAccount(tx, `user:${input.payerUserId??input.riderUserId}`, input.currency, input.payerUserId??input.riderUserId);
  await tx.$queryRaw`SELECT id FROM "Wallet" WHERE id = ${rider.wallet.id} FOR UPDATE`;
  const available = await ledgerBalance(tx, rider.account.id);
  if (available < input.amountMinor) throw new AppError("CONFLICT", "Fund your Wallet with the entire quoted fare before booking. Reserved funds cannot be spent elsewhere.", 409);
  const reserve = await walletAccount(tx, "system:drive-reservations", input.currency);
  const split = splitBooking(input.amountMinor);
  const captureAtBooking = input.captureTiming === "BOOKING";
  const firstCapturedAt = captureAtBooking ? new Date() : null;
  if (captureAtBooking) {
    const escrow = await walletAccount(tx, "system:drive-escrow", input.currency);
    await move(tx, `drive-deposit:${input.rideId}`, "DRIVE_DEPOSIT", input.currency, split.depositMinor, rider.account.id, escrow.account.id, "Drive: first half captured under the accepted booking terms");
  }
  const reserved = captureAtBooking ? split.reservedMinor : input.amountMinor;
  const journal = await move(tx, `drive-reserve:${input.rideId}`, "DRIVE_RESERVATION", input.currency, reserved, rider.account.id, reserve.account.id, "Drive fare reservation unavailable for other spending");
  await tx.driveFareHold.create({ data: { rideId: input.rideId, riderUserId: input.riderUserId, payerUserId: input.payerUserId??input.riderUserId, amountMinor: input.amountMinor, ...split, currency: input.currency, captureTiming: input.captureTiming, firstCapturedAt, reservationReference: journal!.reference } });
  await appendOutboxEvent(tx, { aggregateType: "DriveRide", aggregateId: input.rideId, eventType: "wallet.reservation.created", payload: { rideId: input.rideId, reference: journal!.reference, amountMinor: reserved.toString(), currency: input.currency } });
}

export function fareHoldAmounts(hold: { amountMinor: bigint; depositMinor: bigint; captureTiming: string; firstCapturedAt: Date | null; capturedAt: Date | null }) {
  // Existing holds were captured at booking and have no first-stage timestamp.
  const firstCaptured = hold.captureTiming === "BOOKING" || hold.firstCapturedAt !== null;
  const captured = hold.capturedAt ? hold.amountMinor : firstCaptured ? hold.depositMinor : 0n;
  return { captured, reserved: hold.amountMinor - captured };
}

export async function captureAcceptedFare(tx: Prisma.TransactionClient, rideId: string, acceptedAt: Date) {
  const hold = await tx.driveFareHold.findUniqueOrThrow({ where: { rideId } });
  if (hold.status !== "HELD") throw new AppError("CONFLICT", "Fare is not available for capture", 409);
  if (hold.captureTiming === "BOOKING" || hold.firstCapturedAt) return;
  const reserve = await walletAccount(tx, "system:drive-reservations", hold.currency);
  const escrow = await walletAccount(tx, "system:drive-escrow", hold.currency);
  const reference = `drive-deposit:${rideId}`;
  await move(tx, reference, "DRIVE_DEPOSIT", hold.currency, hold.depositMinor, reserve.account.id, escrow.account.id, "Driver accepted: capture the first half");
  await tx.driveFareHold.update({ where: { rideId }, data: { firstCapturedAt: acceptedAt } });
  await tx.driveRide.update({ where: { id: rideId }, data: { fareFundingStatus: "DEPOSIT_AND_RESERVED" } });
  await tx.driveRideEvent.create({ data: { rideId, type: "FIRST_FARE_CAPTURED", payload: { reference, amountMinor: hold.depositMinor.toString() } } });
  await appendOutboxEvent(tx, { aggregateType: "DriveRide", aggregateId: rideId, eventType: "wallet.capture.confirmed", payload: { rideId, stage: "DRIVER_ACCEPTANCE", reference, amountMinor: hold.depositMinor.toString(), currency: hold.currency } });
}
export async function captureReservedFare(tx: Prisma.TransactionClient, rideId: string) {
  const hold = await tx.driveFareHold.findUniqueOrThrow({ where: { rideId } });
  if (hold.status !== "HELD") throw new AppError("CONFLICT", "Fare is not available for capture", 409);
  if (hold.capturedAt) return;
  if (hold.captureTiming === "DRIVER_ACCEPTANCE" && !hold.firstCapturedAt)
    throw new AppError("CONFLICT", "The driver acceptance capture must be confirmed first", 409);
  const reserve = await walletAccount(tx, "system:drive-reservations", hold.currency);
  const escrow = await walletAccount(tx, "system:drive-escrow", hold.currency);
  const reference = `drive-capture:${rideId}`;
  await move(tx, reference, "DRIVE_CAPTURE", hold.currency, hold.reservedMinor, reserve.account.id, escrow.account.id, "Pickup PIN verified: capture reserved half once");
  await tx.driveFareHold.update({ where: { rideId }, data: { capturedAt: new Date() } });
  await appendOutboxEvent(tx, { aggregateType: "DriveRide", aggregateId: rideId, eventType: "wallet.capture.confirmed", payload: { rideId, stage: "PICKUP_PIN", reference, amountMinor: hold.reservedMinor.toString(), currency: hold.currency } });
}
// Full driver entitlement is credited after the pickup PIN, in a trip-secured
// Wallet account. It becomes withdrawable only after drop-off verification.
export async function creditSecuredDriverFare(tx: Prisma.TransactionClient, rideId: string, driverUserId: string) {
  const hold = await tx.driveFareHold.findUniqueOrThrow({ where: { rideId } });
  if (hold.status !== "HELD" || !hold.capturedAt) throw new AppError("CONFLICT", "Both fare halves must be collected before driver credit", 409);
  const before = hold.settlement as Record<string, unknown> | null;
  if (before?.driverCreditStage === "PICKUP_PIN") return;
  const escrow = await walletAccount(tx, "system:drive-escrow", hold.currency);
  const driver = await walletAccount(tx, `drive-driver-pending:${driverUserId}`, hold.currency);
  const platform = await walletAccount(tx, "system:drive-platform-pending", hold.currency);
  const ride=await tx.driveRide.findUniqueOrThrow({where:{id:rideId}});
  const {commission:platformMinor,driver:payoutMinor}=splitEntitlement(hold.amountMinor,ride.platformFeeBps);
  await postJournal(tx, { reference: `drive-driver-credit:${rideId}`, kind: "DRIVE_SECURED_DRIVER_CREDIT", currency: hold.currency, description: "Pickup PIN verified: driver entitlement and accepted-plan commission secured", lines: [
    { accountId: escrow.account.id, direction: "DEBIT", amountMinor: hold.amountMinor },
    { accountId: driver.account.id, direction: "CREDIT", amountMinor: payoutMinor },
    { accountId: platform.account.id, direction: "CREDIT", amountMinor: platformMinor },
  ].filter(line=>line.amountMinor>0n) as JournalLine[] });
  await tx.driveFareHold.update({ where: { rideId }, data: { settlement: { driverCreditStage: "PICKUP_PIN", pendingDriverUserId: driverUserId, driverPayoutMinor: payoutMinor.toString(), platformCommissionMinor: platformMinor.toString(), pending: true } } });
  await tx.driveRide.update({ where: { id: rideId }, data: { platformChargeMinor: platformMinor, platformChargeSecuredAt: new Date(), driverEarningsMinor: payoutMinor } });
}

async function returnSecuredDriverFare(tx: Prisma.TransactionClient, hold: { rideId: string; amountMinor: bigint; currency: string; settlement: unknown }) {
  const credit = hold.settlement as Record<string, unknown> | null;
  if (credit?.driverCreditStage !== "PICKUP_PIN") return;
  if (typeof credit.pendingDriverUserId !== "string") throw new AppError("CONFLICT", "Trip credit requires review", 409);
  const driver = await walletAccount(tx, `drive-driver-pending:${credit.pendingDriverUserId}`, hold.currency);
  const platform = await walletAccount(tx, "system:drive-platform-pending", hold.currency);
  const escrow = await walletAccount(tx, "system:drive-escrow", hold.currency);
  const platformMinor=BigInt(String(credit.platformCommissionMinor)),payoutMinor=BigInt(String(credit.driverPayoutMinor));
  if(platformMinor<0n||payoutMinor<0n||platformMinor+payoutMinor!==hold.amountMinor)throw new AppError("CONFLICT","Secured trip amounts require review",409);
  await postJournal(tx, { reference: `drive-driver-credit-release:${hold.rideId}`, kind: "DRIVE_SECURED_CREDIT_RELEASE", currency: hold.currency, description: "Reverse secured entitlement before cancellation refund; no completed-trip commission", lines: [
    { accountId: driver.account.id, direction: "DEBIT", amountMinor: payoutMinor },
    { accountId: platform.account.id, direction: "DEBIT", amountMinor: platformMinor },
    { accountId: escrow.account.id, direction: "CREDIT", amountMinor: hold.amountMinor },
  ].filter(line=>line.amountMinor>0n) as JournalLine[] });
}

export async function releaseRideFare(tx: Prisma.TransactionClient, input: { rideId: string; reason: string; actor?: "CUSTOMER" | "DRIVER" | "EXCEPTION"; customerRateBps?: number }) {
  const hold = await tx.driveFareHold.findUnique({ where: { rideId: input.rideId } });
  if (!hold || hold.status !== "HELD") throw new AppError("CONFLICT", "Fare has already been released or settled", 409);
  const { chargeMinor, returnedMinor } = cancellationAmounts(hold.amountMinor, input.actor ?? "EXCEPTION", input.customerRateBps);
  await returnSecuredDriverFare(tx, hold);
  const escrow = await walletAccount(tx, "system:drive-escrow", hold.currency);
  const reserve = await walletAccount(tx, "system:drive-reservations", hold.currency);
  const rider = await walletAccount(tx, `user:${hold.payerUserId??hold.riderUserId}`, hold.currency, hold.payerUserId??hold.riderUserId);
  // Penalty proceeds remain a liability until an approved distribution decision.
  const suspense = await walletAccount(tx, "system:drive-charge-suspense", hold.currency);
  const { captured, reserved } = fareHoldAmounts(hold);
  if (chargeMinor > captured) throw new AppError("CONFLICT", "Cancellation charge exceeds captured funds", 409);
  await move(tx, `drive-cancellation-charge:${input.rideId}`, "DRIVE_CANCELLATION_CHARGE", hold.currency, chargeMinor, escrow.account.id, suspense.account.id, input.reason);
  const refund = await move(tx, `drive-refund:${input.rideId}`, "DRIVE_DEPOSIT_REFUND", hold.currency, captured - chargeMinor, escrow.account.id, rider.account.id, input.reason);
  await move(tx, `drive-release:${input.rideId}`, "DRIVE_RESERVATION_RELEASE", hold.currency, reserved, reserve.account.id, rider.account.id, input.reason);
  if (refund) await appendOutboxEvent(tx, { aggregateType: "DriveRide", aggregateId: input.rideId, eventType: "wallet.refund.completed", payload: { rideId: input.rideId, reference: refund.reference, amountMinor: (captured - chargeMinor).toString(), currency: hold.currency } });
  const ride = await tx.driveRide.findUniqueOrThrow({ where: { id: input.rideId } });
  if (ride.waitingReservedMinor > 0n) {
    const waiting = await walletAccount(tx, "system:drive-waiting-reservations", hold.currency);
    await move(tx, `drive-wait-release:${input.rideId}`, "DRIVE_WAIT_RELEASE", hold.currency, ride.waitingReservedMinor, waiting.account.id, rider.account.id, "Release extra waiting authorization; no stacking with cancellation/no-show");
    await tx.driveRide.update({ where: { id: ride.id }, data: { waitingReservedMinor: 0n } });
  }
  await tx.driveFareHold.update({ where: { rideId: input.rideId }, data: { status: "RELEASED", releasedAt: new Date(), settlement: { reason: input.reason, chargeMinor: chargeMinor.toString(), returnedMinor: returnedMinor.toString(), platformCommissionMinor: "0" } } });
  await finishPrograms(tx,{rideId:input.rideId,completed:false,chargedMinor:chargeMinor});
  return { chargeMinor, returnedMinor };
}
export async function authorizeWaiting(tx: Prisma.TransactionClient, rideId: string, ceilingMinor: bigint) {
  const ride = await tx.driveRide.findUniqueOrThrow({ where: { id: rideId }, include: { quote: true } });
  if (ceilingMinor <= ride.waitingReservedMinor) return;
  const hold=await tx.driveFareHold.findUniqueOrThrow({where:{rideId}});
  const payer=hold.payerUserId??ride.riderUserId;
  const rider = await walletAccount(tx, `user:${payer}`, ride.quote.currency, payer);
  await tx.$queryRaw`SELECT id FROM "Wallet" WHERE id = ${rider.wallet.id} FOR UPDATE`;
  const extra = ceilingMinor - ride.waitingReservedMinor;
  await authorizeFamilyWaiting(tx,rideId,extra);
  if (await ledgerBalance(tx, rider.account.id) < extra) throw new AppError("CONFLICT", "Insufficient available Wallet funds for this waiting authorization", 409);
  const waiting = await walletAccount(tx, "system:drive-waiting-reservations", ride.quote.currency);
  await move(tx, `drive-wait-authorize:${rideId}:${ceilingMinor}`, "DRIVE_WAIT_AUTHORIZATION", ride.quote.currency, extra, rider.account.id, waiting.account.id, "Rider authorized an additional, capped waiting reservation");
  await tx.driveRide.update({ where: { id: rideId }, data: { waitingReservedMinor: ceilingMinor } });
}
export async function settleRideFare(tx: Prisma.TransactionClient, input: { rideId: string; driverUserId: string; currency: string; waitingMinor: bigint }) {
  const ride = await tx.driveRide.findUniqueOrThrow({ where: { id: input.rideId }, include: { quote: true, fareHold: true } });
  const hold = ride.fareHold;
  if (!hold || hold.status !== "HELD" || !hold.capturedAt) throw new AppError("CONFLICT", "Both fare halves must be captured before settlement", 409);
  if (input.waitingMinor > ride.waitingReservedMinor) throw new AppError("CONFLICT", "Waiting charge exceeds the rider's explicit authorization", 409);
  const escrow = await walletAccount(tx, "system:drive-escrow", input.currency);
  const platform = await walletAccount(tx, "system:drive-platform", input.currency);
  const driver = await walletAccount(tx, `drive-driver:${input.driverUserId}`, input.currency, input.driverUserId);
  const {commission:platformMinor,driver:payoutMinor}=splitEntitlement(hold.amountMinor,ride.platformFeeBps);
  const credit = hold.settlement as Record<string, unknown> | null;
  const lines: JournalLine[] = [{ accountId: driver.account.id, direction: "CREDIT", amountMinor: payoutMinor }, { accountId: platform.account.id, direction: "CREDIT", amountMinor: platformMinor }];
  if (credit?.driverCreditStage === "PICKUP_PIN") {
    if (credit.pendingDriverUserId !== input.driverUserId) throw new AppError("CONFLICT", "Secured earnings belong to another driver", 409);
    if(BigInt(String(credit.driverPayoutMinor))!==payoutMinor||BigInt(String(credit.platformCommissionMinor))!==platformMinor)throw new AppError("CONFLICT","Secured earnings do not match the accepted plan",409);
    const pendingDriver = await walletAccount(tx, `drive-driver-pending:${input.driverUserId}`, input.currency);
    const pendingPlatform = await walletAccount(tx, "system:drive-platform-pending", input.currency);
    lines.push({ accountId: pendingDriver.account.id, direction: "DEBIT", amountMinor: payoutMinor }, { accountId: pendingPlatform.account.id, direction: "DEBIT", amountMinor: platformMinor });
  } else lines.push({ accountId: escrow.account.id, direction: "DEBIT", amountMinor: hold.amountMinor });
  await postJournal(tx, { reference: `drive-settlement:${input.rideId}`, kind: "DRIVE_RIDE_SETTLEMENT", currency: input.currency, description: "Verified completed ride: accepted-plan driver / platform settlement", lines:lines.filter(line=>line.amountMinor>0n) });
  const currentDriver = await tx.driveDriverProfile.findUniqueOrThrow({ where: { userId: input.driverUserId } });
  const dutyPaused=await pauseAfterDutyTrip(tx,input.driverUserId,new Date(),currentDriver.approvalStatus!=="APPROVED");
  const profile = await tx.driveDriverProfile.update({ where: { userId: input.driverUserId }, data: { walletBalanceMinor: { increment: payoutMinor }, availability: currentDriver.approvalStatus === "APPROVED"&&!dutyPaused ? "ONLINE" : "OFFLINE" } });
  await tx.driveDriverLedgerEntry.create({ data: { driverUserId: input.driverUserId, rideId: input.rideId, type: "RIDE_EARNINGS", amountMinor: payoutMinor, balanceAfterMinor: profile.walletBalanceMinor } });
  if (ride.waitingReservedMinor > 0n) {
    const waiting = await walletAccount(tx, "system:drive-waiting-reservations", input.currency);
    const suspense = await walletAccount(tx, "system:drive-waiting-suspense", input.currency);
    const rider = await walletAccount(tx, `user:${hold.payerUserId??ride.riderUserId}`, input.currency, hold.payerUserId??ride.riderUserId);
    await move(tx, `drive-wait-charge:${input.rideId}`, "DRIVE_WAIT_CHARGE", input.currency, input.waitingMinor, waiting.account.id, suspense.account.id, "Authorized waiting charge; distribution pending approved policy");
    await move(tx, `drive-wait-release:${input.rideId}`, "DRIVE_WAIT_RELEASE", input.currency, ride.waitingReservedMinor - input.waitingMinor, waiting.account.id, rider.account.id, "Unused waiting authorization returned");
  }
  await tx.driveFareHold.update({ where: { rideId: input.rideId }, data: { status: "SETTLED", releasedAt: new Date(), settlement: { driverPayoutMinor: payoutMinor.toString(), platformCommissionMinor: platformMinor.toString(), waitingMinor: input.waitingMinor.toString(), waitingDistribution: "PENDING_POLICY" } } });
  await finishPrograms(tx,{rideId:input.rideId,completed:true,chargedMinor:hold.amountMinor+input.waitingMinor});
  return { payoutMinor, platformMinor };
}

// A response and all trip mutations share one database commit. Failed commands
// leave no stuck idempotency record; a crash after commit is safely replayable.
export async function driveCommand<T>(input: { actorId: string; scope: string; key: string; payload: unknown; execute: (tx: Prisma.TransactionClient) => Promise<T> }): Promise<T> {
  if (!input.key || input.key.length < 8 || input.key.length > 160) throw new AppError("BAD_REQUEST", "Idempotency-Key (8 to 160 characters) is required", 400);
  const requestHash = createHash("sha256").update(JSON.stringify(input.payload)).digest("hex");
  return driveTransaction(async tx => {
        const where = { actorId_scope_key: { actorId: input.actorId, scope: input.scope, key: input.key } };
        const previous = await tx.driveCommand.findUnique({ where });
        if (previous) {
          if (previous.requestHash !== requestHash) throw new AppError("IDEMPOTENCY_CONFLICT", "Idempotency key was already used with different data", 409);
          return previous.response as unknown as T;
        }
        const response = jsonValue(await input.execute(tx));
        await tx.driveCommand.create({ data: { actorId: input.actorId, scope: input.scope, key: input.key, requestHash, response } });
        return response as unknown as T;

  });
}
