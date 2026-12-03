import { createCipheriv, createDecipheriv, createHash, randomBytes, randomInt, scryptSync, timingSafeEqual } from "node:crypto";
import { AppError } from "../errors.js";

export const DRIVE_RULE_VERSION = "drive-2.0-2026-10-21";
export const PLATFORM_BPS = 1500;
export const CUSTOMER_CANCEL_BPS = 2000;
export const DRIVER_CANCEL_BPS = 2000;
export const DRIVER_NO_SHOW_BPS = 3000;
export const DROPOFF_METERS = 20;
export type WaitingTerms = Readonly<{ freeMinutes: number; perMinuteMinor: number; capMinor: number }>;
export const CURRENT_WAITING_TERMS: WaitingTerms = Object.freeze({ freeMinutes: 5, perMinuteMinor: 5000, capMinor: 150000 });
export const LEGACY_WAITING_TERMS: WaitingTerms = Object.freeze({ freeMinutes: 5, perMinuteMinor: 10000, capMinor: 150000 });
export const BAZAARA_PASSENGER_SEATS = 4;
// Quotes issued before waiting terms were snapshotted retain their accepted terms.
export function snapshotWaitingTerms(snapshot: unknown): WaitingTerms {
  const value = snapshot && typeof snapshot === "object" ? (snapshot as Record<string, unknown>).waiting : undefined;
  if (value === undefined) return LEGACY_WAITING_TERMS;
  if (!value || typeof value !== "object") throw new AppError("CONFLICT", "The quote's waiting terms are invalid", 409);
  const terms = value as Record<string, unknown>;
  for (const key of ["freeMinutes", "perMinuteMinor", "capMinor"] as const) {
    const number = terms[key];
    if (typeof number !== "number" || !Number.isSafeInteger(number) || number < (key === "perMinuteMinor" ? 1 : 0))
      throw new AppError("CONFLICT", "The quote's waiting terms are invalid", 409);
  }
  return { freeMinutes: terms.freeMinutes as number, perMinuteMinor: terms.perMinuteMinor as number, capMinor: terms.capMinor as number };
}
export const PRE_TRIP = ["REQUESTED", "MATCHING", "DRIVER_ASSIGNED", "DRIVER_ARRIVING", "DRIVER_ARRIVED", "WAITING"];
export const TERMINAL = ["COMPLETED", "CANCELLED", "CUSTOMER_CANCELLED", "DRIVER_CANCELLED", "CUSTOMER_NO_SHOW", "DRIVER_NO_SHOW"];
export const CLASSES = ["GO", "COMFORT", "XL", "PREMIUM", "TRAVELLERS"] as const;
export type RideClass = typeof CLASSES[number];
export type GeoPoint = { latitude: number; longitude: number };
export type Telemetry = GeoPoint & { accuracyMeters: number; recordedAt: Date };

export function minorNumber(value: bigint): number {
  const n = Number(value);
  if (!Number.isSafeInteger(n)) throw new Error("Amount exceeds the supported transport range");
  return n;
}
export function basisPoints(amount: bigint, bps: number): bigint {
  if (amount < 0n || !Number.isInteger(bps) || bps < 0 || bps > 10000) throw new Error("Invalid money calculation");
  return (amount * BigInt(bps) + 5000n) / 10000n;
}
export function splitBooking(amount: bigint) {
  if (amount < 2n) throw new Error("Fare must be at least two minor units");
  const depositMinor = amount / 2n;
  return { depositMinor, reservedMinor: amount - depositMinor };
}
export function waitingFee(arrivedAt: Date | null, notifiedAt: Date | null, now: Date, rounding: "STARTED_MINUTE" | "COMPLETED_MINUTE", terms: WaitingTerms = CURRENT_WAITING_TERMS) {
  if (!arrivedAt || !notifiedAt) return 0n;
  const start = Math.max(arrivedAt.getTime(), notifiedAt.getTime());
  const extraMinutes = Math.max(0, (now.getTime() - start) / 60000 - terms.freeMinutes);
  const minutes = rounding === "STARTED_MINUTE" ? Math.ceil(extraMinutes) : Math.floor(extraMinutes);
  const amount = BigInt(minutes) * BigInt(terms.perMinuteMinor);
  return amount > BigInt(terms.capMinor) ? BigInt(terms.capMinor) : amount;
}
export function cancellationAmounts(fare: bigint, actor: "CUSTOMER" | "DRIVER" | "EXCEPTION", customerRateBps = CUSTOMER_CANCEL_BPS) {
  const chargeMinor = actor === "CUSTOMER" ? basisPoints(fare, customerRateBps) : 0n;
  return { chargeMinor, returnedMinor: fare - chargeMinor, platformCommissionMinor: 0n };
}
export function distanceMeters(a: GeoPoint, b: GeoPoint): number {
  const r = Math.PI / 180;
  const h = Math.sin((b.latitude - a.latitude) * r / 2) ** 2 + Math.cos(a.latitude * r) * Math.cos(b.latitude * r) * Math.sin((b.longitude - a.longitude) * r / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
}
export function validateTelemetry(target: GeoPoint, point: Telemetry | null, radius: number, maxAccuracy: number, now = new Date()) {
  if (!point || !Number.isFinite(point.accuracyMeters) || point.accuracyMeters < 0 || !Number.isFinite(point.latitude) || !Number.isFinite(point.longitude) || Math.abs(point.latitude) > 90 || Math.abs(point.longitude) > 180)
    throw new AppError("CONFLICT", "A current, accurate driver location is required", 409);
  const age = now.getTime() - point.recordedAt.getTime();
  if (age < -5000 || age > 30000 || point.accuracyMeters > maxAccuracy)
    throw new AppError("CONFLICT", "GPS is stale or inaccurate. Refresh location or request Operations verification.", 409);
  const distance = distanceMeters(target, point);
  if (distance > radius) throw new AppError("CONFLICT", `Incorrect location: ${Math.ceil(distance)} metres away. Move within ${radius} metres of the agreed safe stop or request verification.`, 409);
  return Math.ceil(distance);
}
export function hashPin(pin: string): string {
  const salt = randomBytes(16).toString("hex");
  return `scrypt:${salt}:${scryptSync(pin, salt, 32).toString("hex")}`;
}
export function matchesPin(pin: string, encoded: string | null): boolean {
  if (!encoded || !/^\d{4}$/.test(pin)) return false;
  const [format, salt, hash] = encoded.split(":");
  if (format !== "scrypt" || !salt || !hash || !/^[a-f0-9]{64}$/.test(hash)) return false;
  return timingSafeEqual(scryptSync(pin, salt, 32), Buffer.from(hash, "hex"));
}
function encryptionKey(secret: string) {
  if (secret.length < 32) throw new AppError("CONFIGURATION_REQUIRED", "Configure DRIVE_PIN_ENCRYPTION_KEY with a persistent secret of at least 32 characters", 503);
  return createHash("sha256").update(secret).digest();
}
export function sealPins(pins: { pickup: string; dropoff: string }, secret: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(secret), iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(pins)), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map(x => x.toString("base64url")).join(".");
}
export function openPins(envelope: string, secret: string): { pickup: string; dropoff: string } {
  const parts = envelope.split(".");
  if (parts.length !== 3) throw new Error("Invalid trip code envelope");
  const [iv, tag, encrypted] = parts.map(x => Buffer.from(x, "base64url"));
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(secret), iv!);
  decipher.setAuthTag(tag!);
  return JSON.parse(Buffer.concat([decipher.update(encrypted!), decipher.final()]).toString("utf8"));
}
export function createPins(secret: string) {
  const pickup = randomInt(1000, 10000).toString();
  let dropoff = randomInt(1000, 10000).toString();
  while (dropoff === pickup) dropoff = randomInt(1000, 10000).toString();
  return { riderPinHash: hashPin(pickup), dropoffPinHash: hashPin(dropoff), pinEnvelope: sealPins({ pickup, dropoff }, secret) };
}
