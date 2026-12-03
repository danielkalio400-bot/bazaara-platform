import { z } from "zod";
import { handlePolicyError, normalizeHandle, parsePrivateBirthday } from "./identifier-policy.js";

export const registerSchema = z.object({
  email: z.string().trim().email().max(320),
  password: z.string().min(12).max(256),
  displayName: z.string().trim().min(1).max(100).optional(),
  firstName: z.string().trim().min(1).max(80).optional(),
  lastName: z.string().trim().min(1).max(80).optional(),
  birthDate: z.string().refine((value) => Boolean(parsePrivateBirthday(value)), "Enter a valid birthday in YYYY-MM-DD format.").optional(),
  region: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/).optional(),
  handle: z.string().transform(normalizeHandle).refine((value) => !handlePolicyError(value), "Choose an available, non-reserved handle using 3–30 letters, digits, dots or underscores.").optional(),
});
export const loginSchema = z.object({
  email: z.string().trim().email().max(320),
  password: z.string().min(1).max(256),
  totpCode: z.string().regex(/^\d{6}$/).optional(),
});

export const identifierLoginSchema = z.object({
  identifier: z.string().trim().min(1).max(320),
  password: z.string().min(1).max(256),
  totpCode: z.string().regex(/^\d{6}$/).optional(),
});
