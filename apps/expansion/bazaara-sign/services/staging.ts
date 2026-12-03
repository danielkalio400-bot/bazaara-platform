import type { Result, ScopedActor } from "../contracts/interfaces.ts";
/** A deterministic LOCAL DEMO guard; it must be replaced by server-side token verification. */
export function guard(actor: ScopedActor | null, scope: string, organizationId: string, now: number): Result<true> {
  if (!actor?.subject) return { ok: false, code: "unauthorized", message: "Scoped BazID authorization is required." };
  if (actor.revoked) return { ok: false, code: "revoked", message: "Permission was revoked." };
  if (!Number.isFinite(actor.expiresAt) || actor.expiresAt <= now) return { ok: false, code: "expired", message: "The session expired." };
  if (!organizationId || actor.organizationId !== organizationId || !actor.scopes.includes(scope)) return { ok: false, code: "forbidden", message: "This record is outside the authorized scope." };
  return { ok: true, value: true };
}
export function invalid<T>(message: string): Result<T> { return { ok: false, code: "invalid", message }; }
export function localActor(scopes: readonly string[]): ScopedActor {
  return { subject: "local-demo-owner", organizationId: "demo-studio", scopes, expiresAt: 4102444800000, revoked: false };
}
export function productionUnavailable(): Result<never> {
  return { ok: false, code: "configuration", message: "Production integration is disabled in this planning scaffold." };
}
