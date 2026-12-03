import type { Result, ScopedActor, SignRequestDraft } from "../contracts/interfaces.ts";
import { guard, invalid } from "./staging.ts";
export function createSignDraft(actor: ScopedActor | null, input: { id: string; documentLabel: string; recipientSubject: string }, now: number): Result<SignRequestDraft> {
 const check = guard(actor, "sign:requests:write", "demo-studio", now); if (!check.ok) return check;
 if (!input.id.trim() || !input.documentLabel.trim() || input.documentLabel.length > 120 || !input.recipientSubject.trim()) return invalid("Provide a synthetic document label and a planned recipient identifier.");
 return { ok: true, value: { ...input, documentLabel: input.documentLabel.trim(), organizationId: actor!.organizationId, ownerSubject: actor!.subject, status: "draft", consent: null, legalSignatureApplied: false } };
}
export function readSignDraft(actor: ScopedActor | null, draft: SignRequestDraft, now: number): Result<SignRequestDraft> {
 const check = guard(actor, "sign:requests:read", draft.organizationId, now); if (!check.ok) return check;
 if (actor!.subject !== draft.ownerSubject && actor!.subject !== draft.recipientSubject) return { ok: false, code: "forbidden", message: "Only the request owner or authorized recipient can view this draft." };
 return { ok: true, value: draft };
}
export function recordConsentPreview(actor: ScopedActor | null, draft: SignRequestDraft, explicitAction: boolean, now: number): Result<SignRequestDraft> {
 const read = readSignDraft(actor, draft, now); if (!read.ok) return read;
 const check = guard(actor, "sign:consent", draft.organizationId, now); if (!check.ok) return check;
 if (actor!.subject !== draft.recipientSubject) return { ok: false, code: "forbidden", message: "An editable recipient label is not signer authorization." };
 if (!explicitAction || draft.status !== "draft") return invalid("A fresh explicit recipient action is required for the local consent preview.");
 return { ok: true, value: { ...draft, status: "consent-preview", consent: { signerSubject: actor!.subject, explicitAction: true, at: now, purpose: "LOCAL_WORKFLOW_PREVIEW_ONLY" }, legalSignatureApplied: false } };
}
export function updateDocumentLabel(actor: ScopedActor | null, draft: SignRequestDraft, label: string, now: number): Result<SignRequestDraft> {
 const check = guard(actor, "sign:requests:write", draft.organizationId, now); if (!check.ok) return check;
 if (actor!.subject !== draft.ownerSubject) return { ok: false, code: "forbidden", message: "Only the owner can edit a draft." };
 if (draft.status !== "draft" || !label.trim() || label.length > 120) return invalid("Consent previews and completed documents cannot be edited through this draft operation.");
 return { ok: true, value: { ...draft, documentLabel: label.trim() } };
}
