import {dutyEligibleUsers} from './duty-service.js';
import { db } from "@bazaara/db";
import { categoryPassengers } from "@bazaara/contracts";
import { CLASSES, distanceMeters, TERMINAL, type RideClass } from "./domain.js";
import { vehicleModelYearWhere } from "./vehicle-eligibility.js";
import { env } from "../config.js";
import { areaAvailability, readServiceAreas } from "./service-areas.js";
import { currentDriverDocumentsWhere } from "./driver-compliance.js";

type Point = { latitude: number; longitude: number };
const radius = 4_000;
export async function nearbyDriverCars(point: Point, riderUserId: string, allowedClasses: RideClass[], now = new Date()) {
  const areas = await readServiceAreas(db, env.REGION);
  const classes = (allowedClasses.length ? allowedClasses : CLASSES).filter(category => areaAvailability(areas, env.REGION, point, category, now).allowed);
  if (!classes.length) return [];
  const latitudeSpan = radius / 110_000;
  const longitudeSpan = Math.min(180, latitudeSpan / Math.cos(point.latitude * Math.PI / 180));
  const west = point.longitude - longitudeSpan;
  const east = point.longitude + longitudeSpan;
  const longitudeFilters = west < -180
    ? [{ currentLongitude: { gte: west + 360 } }, { currentLongitude: { lte: east } }]
    : east > 180
      ? [{ currentLongitude: { gte: west } }, { currentLongitude: { lte: east - 360 } }]
      : [{ currentLongitude: { gte: west, lte: east } }];
  const eligibleVehicle = {
    active: true, status: "APPROVED",
    OR: classes.map(rideClass => ({
      rideClass, capacity: { gte: categoryPassengers(rideClass) }, ...vehicleModelYearWhere(rideClass),
    })),
    AND: [
      { OR: [{ insuranceDueAt: null }, { insuranceDueAt: { gt: now } }] },
      { OR: [{ inspectionDueAt: null }, { inspectionDueAt: { gt: now } }] },
    ],
  };
  const profiles = await db.driveDriverProfile.findMany({
    where: {
      userId: { not: riderUserId },
      approvalStatus: "APPROVED", availability: "ONLINE", locationMocked: false,
      locationAccuracyMeters: { lte: 100 },
      currentLatitude: { gte: point.latitude - latitudeSpan, lte: point.latitude + latitudeSpan },
      OR: longitudeFilters,
      lastLocationAt: { gte: new Date(+now - 45_000), lte: new Date(+now + 5_000) },
      serviceClasses: { hasSome: [...classes] },
      vehicles: { some: eligibleVehicle },
      AND: currentDriverDocumentsWhere(now),
    },
    select: {
      userId: true, currentLatitude: true, currentLongitude: true, serviceClasses: true,
      vehicles: { where: eligibleVehicle, select: { rideClass: true } },
    },
    orderBy: { lastLocationAt: "desc" },
    take: 100,
  });
  if (!profiles.length) return [];
  const trips = await db.driveRide.findMany({
    where: { driverUserId: { in: profiles.map(profile => profile.userId) }, status: { notIn: TERMINAL } },
    select: { driverUserId: true },
  });
  const busy = new Set(trips.map(trip => trip.driverUserId));
  const dutyUsers=await dutyEligibleUsers(db,profiles.map(p=>p.userId),now);
  const cells = new Map<string, Point & { rideClass: string }>();
  for (const profile of profiles) {
    if (!dutyUsers.has(profile.userId) || busy.has(profile.userId) || profile.currentLatitude == null || profile.currentLongitude == null) continue;
    const location = { latitude: profile.currentLatitude, longitude: profile.currentLongitude };
    const vehicle = profile.vehicles.find(vehicle => profile.serviceClasses.includes(vehicle.rideClass)
      && areaAvailability(areas, env.REGION, location, vehicle.rideClass, now).allowed);
    if (!vehicle || distanceMeters(point, { latitude: profile.currentLatitude, longitude: profile.currentLongitude }) > radius) continue;
    // One car symbol per coarse cell. Exact GPS and driver details are reserved for the assigned trip.
    const latitude = Math.round(profile.currentLatitude * 200) / 200;
    const longitude = Math.round(profile.currentLongitude * 200) / 200;
    const key = latitude + "," + longitude;
    if (!cells.has(key)) cells.set(key, { latitude, longitude, rideClass: vehicle.rideClass });
    if (cells.size === 12) break;
  }
  return [...cells.values()];
}
