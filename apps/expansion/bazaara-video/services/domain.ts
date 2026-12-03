import type { LivePreparation, Result, ScopedActor, VideoDraft } from "../contracts/interfaces.ts";
import { guard, invalid } from "./staging.ts";
export function createVideoDraft(actor: ScopedActor | null, input: { id: string; title: string; description: string; visibility: VideoDraft["visibility"] }, now: number): Result<VideoDraft> {
 const check = guard(actor, "video:manage", "demo-studio", now); if (!check.ok) return check;
 if (!input.id.trim() || !input.title.trim() || input.title.length > 120 || input.description.length > 300 || !["private", "unlisted", "public"].includes(input.visibility)) return invalid("Provide a short synthetic title, description and valid audience setting.");
 return { ok: true, value: { ...input, title: input.title.trim(), organizationId: actor!.organizationId, ownerSubject: actor!.subject, state: "metadata-draft", rightsReviewed: false, moderationReviewed: false, creatorConsent: false, mediaUploaded: false, published: false } };
}
export function readVideoDraft(actor: ScopedActor | null, draft: VideoDraft, now: number): Result<VideoDraft> {
 const check = guard(actor, "video:read", draft.organizationId, now); if (!check.ok) return check;
 if (actor!.subject !== draft.ownerSubject) return { ok: false, code: "forbidden", message: "Unpublished creator metadata requires owner authorization." };
 return { ok: true, value: draft };
}
export function prepareVideoReview(actor: ScopedActor | null, draft: VideoDraft, checks: { rightsReviewed: boolean; moderationReviewed: boolean; creatorConsent: boolean }, now: number): Result<VideoDraft> {
 const read = readVideoDraft(actor, draft, now); if (!read.ok) return read;
 const check = guard(actor, "video:manage", draft.organizationId, now); if (!check.ok) return check;
 if (Object.values(checks).some(v => v !== true) || checks.rightsReviewed !== true || checks.moderationReviewed !== true || checks.creatorConsent !== true) return invalid("Explicit creator consent, rights and moderation preparation are required.");
 return { ok: true, value: { ...draft, ...checks, state: "ready-for-review", mediaUploaded: false, published: false } };
}
/** Livestreaming belongs to Video and never becomes a separate app. */
export function scheduleLivePreparation(actor: ScopedActor | null, draft: VideoDraft, input: Omit<LivePreparation, "parent" | "videoId" | "state" | "broadcastingEnabled">, now: number): Result<LivePreparation> {
 const read = readVideoDraft(actor, draft, now); if (!read.ok) return read;
 const check = guard(actor, "video:live:plan", draft.organizationId, now); if (!check.ok) return check;
 if (draft.state !== "ready-for-review" || !Number.isFinite(Date.parse(input.startsAt)) || Date.parse(input.startsAt) <= now) return invalid("Prepare the creator review and choose a future broadcast planning time.");
 if ([input.privacyReviewed, input.ageProtectionReviewed, input.musicRightsReviewed, input.moderatorAssigned, input.reportingReady, input.recordingConsent].some(v => v !== true)) return invalid("Review privacy, age protection, rights, moderation, reporting and recording consent before scheduling preparation.");
 return { ok: true, value: { ...input, parent: "bazaara-video", videoId: draft.id, state: "scheduled-preparation", broadcastingEnabled: false } };
}
