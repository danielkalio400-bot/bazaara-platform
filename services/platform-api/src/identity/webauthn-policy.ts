import { AppError } from "../errors.js";

export function relyingParty(config: Record<string, string | undefined> = process.env) {
  const configuredRP = config.BAZID_WEBAUTHN_RP_ID;
  const configuredOrigin = config.BAZID_WEBAUTHN_ORIGIN;
  const production = config.NODE_ENV === "production";
  const invalid = () => new AppError("CONFIGURATION_REQUIRED", "Passkeys require an explicitly configured HTTPS origin and matching relying-party domain in production.", 503);
  if (production && (!configuredRP || !configuredOrigin)) throw invalid();
  const rpID = configuredRP || "localhost";
  const origin = configuredOrigin || "http://localhost:3004";
  let url: URL;
  try { url = new URL(origin); } catch { throw invalid(); }
  const validDomain = /^(?:localhost|(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*)$/.test(rpID);
  const matchingHost = url.hostname === rpID || url.hostname.endsWith("." + rpID);
  const secure = url.protocol === "https:" || (!production && rpID === "localhost" && url.protocol === "http:");
  if (!validDomain || !matchingHost || !secure || (production && rpID === "localhost") || url.username || url.password || url.search || url.hash || url.pathname !== "/") throw invalid();
  return { rpID, origin: url.origin };
}

export function webauthnConfigured(config: Record<string, string | undefined> = process.env) {
  try { relyingParty(config); return true; } catch { return false; }
}
