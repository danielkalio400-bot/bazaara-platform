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

export interface SignRequestDraft { id: string; organizationId: string; ownerSubject: string; documentLabel: string; recipientSubject: string; status: "draft" | "consent-preview"; consent: ConsentPreview | null; legalSignatureApplied: false; }
export interface ConsentPreview { signerSubject: string; explicitAction: true; at: number; purpose: "LOCAL_WORKFLOW_PREVIEW_ONLY"; }
export interface CompletedEvidenceRequirements { immutableDocumentDigest: "SERVER_REQUIRED"; auditVerification: "INDEPENDENT_REQUIRED"; jurisdictionReview: "REQUIRED"; enabled: false; }
