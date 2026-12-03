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

export type CaseStatus = "open" | "triaged" | "in-progress" | "resolved" | "closed";
export interface CaseAudit { sequence: number; actorSubject: string; action: string; at: number; }
export interface SupportCase { id: string; organizationId: string; customerSubject: string; summary: string; priority: "normal" | "high"; status: CaseStatus; audit: readonly CaseAudit[]; }
export interface SupportActor extends ScopedActor { role: "customer" | "support-agent"; }
export interface DedicatedSensitiveActionApproval { caseId: string; action: "account-recovery" | "payment-dispute"; approvalServiceRequired: true; enabled: false; }
