import { env } from "../config.js";
import { AppError } from "../errors.js";
import { approvedRegionalPolicy } from "./policy.js";
import { addressSearchAvailable, roadRoutingAvailable } from "./road-routing.js";
import { voiceAvailable } from "./voice-provider.js";

export function localAvailabilityEnabled() {
  return env.NODE_ENV !== "production" && !env.DRIVE_LIVE_ENABLED && env.DRIVE_LOCAL_AVAILABILITY_ENABLED &&
    ["localhost", "127.0.0.1", "[::1]"].includes(new URL(env.DATABASE_URL).hostname);
}

export async function driveReadiness() {
  const blockers: string[] = [];
  let policy: Awaited<ReturnType<typeof approvedRegionalPolicy>> | null = null;
  if (!env.DRIVE_LIVE_ENABLED) blockers.push("BOOKING_DISABLED");
  try {
    policy = await approvedRegionalPolicy();
  } catch (error) {
    if (!(error instanceof AppError) && !(error instanceof Error && error.name === "ZodError")) throw error;
    blockers.push("REGIONAL_POLICY_REQUIRED");
  }
  if (!env.DRIVE_PIN_ENCRYPTION_KEY) blockers.push("PIN_KEY_REQUIRED");
  if (!roadRoutingAvailable()) blockers.push("ROUTING_REQUIRED");
  if (!voiceAvailable()) blockers.push("PRIVATE_CALLING_REQUIRED");

  const bookingAvailable = Boolean(policy && !blockers.length);
  const availabilityMode = bookingAvailable ? "LIVE" : localAvailabilityEnabled() ? "LOCAL" : "CLOSED";
  return {
    region: env.REGION,
    bookingAvailable,
    availabilityMode,
    rideClasses: bookingAvailable && policy ? policy.config.enabledClasses : [],
    addressSearchAvailable: addressSearchAvailable(),
    blockers,
    message: bookingAvailable ? null : !env.DRIVE_LIVE_ENABLED
      ? "Ride booking has not been enabled in this market."
      : !policy ? "Ride booking is waiting for regional approval."
      : "Ride booking is temporarily unavailable while required services are offline.",
  };
}
