import { z } from 'zod';
import { DRIVE_CELEBRATIONS } from '@bazaara/contracts';

export const costumeCentreInput = z.object({
  name: z.string().trim().min(2).max(120),
  contactPhone: z.string().regex(/^\+[1-9]\d{6,14}$/),
  openingHours: z.string().trim().min(5).max(300),
  address: z.string().trim().min(5).max(400),
  market: z.enum(['NG', 'GH']),
}).strict();
export const costumePackageInput = z.object({
  name: z.string().trim().min(2).max(120),
  contents: z.array(z.string().trim().min(2).max(120)).min(1).max(30),
  terms: z.string().trim().min(30).max(5000),
  tier: z.enum(['BASIC', 'STANDARD', 'PREMIUM']),
  event: z.enum(DRIVE_CELEBRATIONS),
  totalMinor: z.number().int().min(400000).max(1000000).refine(value => value % 2 === 0),
  currency: z.literal('NGN'),
  vehicleClasses: z.array(z.enum(['GO', 'COMFORT', 'XL', 'PREMIUM', 'TRAVELLERS'])).min(1).max(5),
  requiresVehicleFitment: z.boolean().default(true),
  safetyApproved: z.literal(true),
  supplierValidated: z.literal(true),
}).strict();
export const costumeBookingInput = z.object({
  stockId: z.string().min(1).max(100),
  slotId: z.string().min(1).max(100),
  vehicleId: z.string().min(1).max(100),
  packageVersion: z.number().int().positive(),
  totalMinor: z.number().int().min(400000).max(1000000),
  consent: z.literal(true),
}).strict();
export const costumeTransitions: Record<string, readonly string[]> = {
  PAID_RESERVED: ['CHECKED_IN', 'REFUNDED'],
  CHECKED_IN: ['KIT_ISSUED', 'REFUNDED'],
  KIT_ISSUED: ['INSTALLED', 'DEFECT_REVIEW'],
  INSTALLED: ['INSPECTED', 'DEFECT_REVIEW'],
  INSPECTED: ['REMOVAL_DUE', 'DEFECT_REVIEW'],
  DEFECT_REVIEW: ['INSTALLED', 'REFUNDED'],
  REMOVAL_DUE: ['CLOSED'],
};
export function costumeCanTransition(before: string, after: string) {
  return costumeTransitions[before]?.includes(after) ?? false;
}
