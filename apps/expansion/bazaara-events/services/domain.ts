import type { EventDraft, RegistrationPlan, Result, ScopedActor } from "../contracts/interfaces.ts";
import { guard, invalid } from "./staging.ts";
export function createEventDraft(actor: ScopedActor | null, input: { id: string; title: string; category: string; capacity: number; ticketType: "free" | "paid" }, now: number): Result<EventDraft> {
  const check = guard(actor, "events:organize", "demo-studio", now);
  if (!check.ok) return check;
  if (!input.id.trim() || !input.title.trim() || input.title.length > 120 || !input.category.trim() || !Number.isSafeInteger(input.capacity) || input.capacity < 1 || input.capacity > 100000 || !["free", "paid"].includes(input.ticketType)) return invalid("Use a title, category and whole-number capacity between 1 and 100,000.");
  return { ok: true, value: { ...input, title: input.title.trim(), organizationId: "demo-studio", organizerId: actor!.subject, registeredSubjects: [], status: "local-draft", cancellationResolution: "not-required" } };
}
export function reserveLocally(actor: ScopedActor | null, event: EventDraft, now: number): Result<RegistrationPlan> {
  const check = guard(actor, "events:read", event.organizationId, now);
  if (!check.ok) return check;
  if (event.status === "cancelled") return invalid("This event was cancelled. Admission planning is unavailable.");
  if (event.ticketType === "paid") return invalid("Paid admission requires trusted server-side Wallet confirmation. Client success cannot issue a ticket.");
  if (event.registeredSubjects.includes(actor!.subject)) return invalid("You already have a local reservation.");
  if (event.registeredSubjects.length >= event.capacity) return invalid("Capacity has been reached.");
  return { ok: true, value: { event: { ...event, registeredSubjects: [...event.registeredSubjects, actor!.subject] }, admissionStatus: "local-reservation-only", ticketIssued: false } };
}
export function cancelEvent(actor: ScopedActor | null, event: EventDraft, now: number): Result<EventDraft> {
  const check = guard(actor, "events:organize", event.organizationId, now);
  if (!check.ok) return check;
  if (event.organizerId !== actor!.subject) return { ok: false, code: "forbidden", message: "Only the event organizer can cancel this local draft." };
  return { ok: true, value: { ...event, status: "cancelled", cancellationResolution: "planning-required" } };
}
