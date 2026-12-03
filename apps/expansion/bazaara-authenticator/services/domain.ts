import type { DeviceLockPreview, EnrollmentPlan, Result, ScopedActor } from "../contracts/interfaces.ts";
import { guard, invalid, productionUnavailable } from "./staging.ts";
export function planEnrollment(actor: ScopedActor | null, input: { id: string; issuerLabel: string; accountAlias: string }, now: number): Result<EnrollmentPlan> {
 const check = guard(actor, "authenticator:devices:manage", "demo-studio", now); if (!check.ok) return check;
 const allowed = new Set(["id", "issuerLabel", "accountAlias"]);
 if (Object.keys(input).some(key => !allowed.has(key))) return invalid("Only planning labels are accepted. Secrets and provisioning data are prohibited.");
 if (!input.id.trim() || !input.issuerLabel.trim() || !input.accountAlias.trim() || input.issuerLabel.length > 80 || input.accountAlias.length > 80 || /otpauth:\/\/|secret=|BEGIN (?:RSA |EC )?PRIVATE KEY/i.test(input.issuerLabel + input.accountAlias)) return invalid("Use short synthetic issuer/account labels; never enter a secret or provisioning URI.");
 return { ok: true, value: { ...input, issuerLabel: input.issuerLabel.trim(), accountAlias: input.accountAlias.trim(), ownerSubject: actor!.subject, organizationId: actor!.organizationId, state: "metadata-only", secretStored: false } };
}
export function inspectEnrollment(actor: ScopedActor | null, plan: EnrollmentPlan, lock: DeviceLockPreview, now: number): Result<EnrollmentPlan> {
 const check = guard(actor, "authenticator:devices:read", plan.organizationId, now); if (!check.ok) return check;
 if (actor!.subject !== plan.ownerSubject || lock.locked) return { ok: false, code: "forbidden", message: "The owner must unlock the local device preview before viewing labels." };
 return { ok: true, value: plan };
}
export function revokeEnrollmentPlan(actor: ScopedActor | null, plan: EnrollmentPlan, lock: DeviceLockPreview, now: number): Result<EnrollmentPlan> {
 const read = inspectEnrollment(actor, plan, lock, now); if (!read.ok) return read;
 const check = guard(actor, "authenticator:devices:manage", plan.organizationId, now); if (!check.ok) return check;
 return { ok: true, value: { ...plan, state: "revoked-plan" } };
}
export function requestOneTimeCode(): Result<never> { return productionUnavailable(); }
