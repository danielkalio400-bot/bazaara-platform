import type { CaseStatus, Result, SupportActor, SupportCase } from "../contracts/interfaces.ts";
import { guard, invalid } from "./staging.ts";
export function intakeCase(actor: SupportActor | null, input: { id: string; summary: string; priority: "normal" | "high" }, now: number): Result<SupportCase> {
 const check = guard(actor, "support:cases:write", "demo-studio", now); if (!check.ok) return check;
 if (!input.id.trim() || !input.summary.trim() || input.summary.length > 180 || !["normal", "high"].includes(input.priority)) return invalid("Use a short synthetic summary and a valid priority.");
 return { ok: true, value: { ...input, summary: input.summary.trim(), organizationId: actor!.organizationId, customerSubject: actor!.subject, status: "open", audit: [{ sequence: 1, actorSubject: actor!.subject, action: "local-intake", at: now }] } };
}
export function readCase(actor: SupportActor | null, item: SupportCase, now: number): Result<SupportCase> {
 const check = guard(actor, "support:cases:read", item.organizationId, now); if (!check.ok) return check;
 if (actor!.role !== "support-agent" && actor!.subject !== item.customerSubject) return { ok: false, code: "forbidden", message: "Customers can view only their own cases." };
 return { ok: true, value: item };
}
const transitions: Record<CaseStatus, readonly CaseStatus[]> = { open: ["triaged"], triaged: ["in-progress"], "in-progress": ["resolved"], resolved: ["in-progress", "closed"], closed: [] };
export function transitionCase(actor: SupportActor | null, item: SupportCase, next: CaseStatus, now: number): Result<SupportCase> {
 const read = readCase(actor, item, now); if (!read.ok) return read;
 const check = guard(actor, "support:cases:write", item.organizationId, now); if (!check.ok) return check;
 if (actor!.role !== "support-agent") return { ok: false, code: "forbidden", message: "An authorized agent must manage case status." };
 if (!transitions[item.status]?.includes(next)) return invalid("This status transition is not allowed.");
 return { ok: true, value: { ...item, status: next, audit: [...item.audit, { sequence: item.audit.length + 1, actorSubject: actor!.subject, action: `local-status:${next}`, at: now }] } };
}
