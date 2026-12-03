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

export interface EnrollmentPlan { id: string; ownerSubject: string; organizationId: string; issuerLabel: string; accountAlias: string; state: "metadata-only" | "revoked-plan"; secretStored: false; }
export interface DeviceLockPreview { locked: boolean; authentication: "LOCAL_SIMULATION_ONLY"; }
export interface SecureDeviceAdapterRequirements { secretStorage: "ANDROID_KEYSTORE_OR_IOS_KEYCHAIN_REQUIRED"; crypto: "VETTED_RFC6238_LIBRARY_POST_REVIEW"; provisioningUriLogging: false; sharedAiSearchAccess: false; enabled: false; }
