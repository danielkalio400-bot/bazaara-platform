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

export interface EventDraft {
  id: string; organizationId: string; organizerId: string; title: string; category: string;
  capacity: number; ticketType: "free" | "paid"; registeredSubjects: readonly string[];
  status: "local-draft" | "cancelled"; cancellationResolution: "not-required" | "planning-required";
}
export interface RegistrationPlan { event: EventDraft; admissionStatus: "local-reservation-only"; ticketIssued: false; }
export interface TrustedPaymentConfirmationContract {
  eventId: string; registrationId: string; walletServerEventId: string;
  verification: "SERVER_VERIFIED_REQUIRED"; clientPaymentSuccessAccepted: false;
}
