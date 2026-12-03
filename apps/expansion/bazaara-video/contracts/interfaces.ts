/** Planning contracts only. These types do not implement BazID or a production API. */
export type FailureCode = "unauthorized" | "forbidden" | "expired" | "revoked" | "invalid" | "configuration";
export type Result<T> = { ok: true; value: T } | { ok: false; code: FailureCode; message: string };
export interface ScopedActor {
  subject: string;
  organizationId: string;
  scopes: readonly string[];
  expiresAt: number;
  revoked: boolean;
}
export interface PlannedBazIdIntegration {
  protocol: "OIDC_AUTHORIZATION_CODE_PKCE";
  issuerConfigured: false;
  enabled: false;
  requestedScopes: readonly string[];
}
export type ScreenState = "configuration" | "ready" | "loading" | "empty" | "error" | "offline" | "unauthorized" | "rate-limited";

export interface VideoDraft { id: string; organizationId: string; ownerSubject: string; title: string; description: string; visibility: "private" | "unlisted" | "public"; state: "metadata-draft" | "ready-for-review"; rightsReviewed: boolean; moderationReviewed: boolean; creatorConsent: boolean; mediaUploaded: false; published: false; }
export interface LivePreparation { parent: "bazaara-video"; videoId: string; startsAt: string; privacyReviewed: boolean; ageProtectionReviewed: boolean; musicRightsReviewed: boolean; moderatorAssigned: boolean; reportingReady: boolean; recordingConsent: boolean; state: "scheduled-preparation"; broadcastingEnabled: false; }
export interface MediaProviderRequirements { secureUpload: "SERVER_AUTHORIZATION_REQUIRED"; encoding: "NOT_CONFIGURED"; captions: "NOT_CONFIGURED"; cdn: "NOT_CONFIGURED"; moderation: "REQUIRED_BEFORE_PUBLIC_LAUNCH"; enabled: false; }
