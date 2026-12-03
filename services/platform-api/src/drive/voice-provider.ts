import twilio from 'twilio';
import { z } from 'zod';
import { env } from '../config.js';
import { AppError } from '../errors.js';
import { providerJSON, providerURL } from './provider-http.js';
const e164 = z.string().regex(/^\+[1-9]\d{7,14}$/);
export const VOICE_TERMINAL = ['completed', 'busy', 'failed', 'no-answer', 'canceled'];
const callResult = z.object({ sid: z.string().regex(/^CA[a-f0-9]{32}$/i), status: z.enum(['queued', 'initiated', 'ringing', 'in-progress', 'completed', 'busy', 'failed', 'no-answer', 'canceled']) });
function settings() {
  if (env.DRIVE_VOICE_PROVIDER !== 'TWILIO' || !env.DRIVE_VOICE_ACCOUNT_SID || !env.DRIVE_VOICE_AUTH_TOKEN || !env.DRIVE_VOICE_CALLER_ID) throw new AppError('CONFIGURATION_REQUIRED', 'Masked calling is not configured', 503);
  const url = providerURL(env.DRIVE_VOICE_PUBLIC_BASE_URL, true);
  if (url.port || url.pathname !== '/' || url.search) throw new AppError('CONFIGURATION_REQUIRED', 'Configure the canonical HTTPS API origin for voice callbacks', 503);
  return { account: env.DRIVE_VOICE_ACCOUNT_SID, token: env.DRIVE_VOICE_AUTH_TOKEN, caller: env.DRIVE_VOICE_CALLER_ID, origin: url.origin };
}
export function voiceAvailable() { try { settings(); return true; } catch { return false; } }
function headers(account: string, token: string) { return { authorization: `Basic ${Buffer.from(`${account}:${token}`).toString('base64')}`, 'content-type': 'application/x-www-form-urlencoded' }; }
export function callbackURL(id: string) { return `${settings().origin}/v1/drive/voice/callback/${encodeURIComponent(id)}`; }
export async function placeMaskedCall(id: string, initiator: string, recipient: string) {
  const cfg = settings();
  if (!e164.safeParse(initiator).success || !e164.safeParse(recipient).success || initiator === recipient || [initiator, recipient].includes(cfg.caller)) throw new AppError('CONFLICT', 'Two distinct verified phones are required for calling', 409);
  const xml = new twilio.twiml.VoiceResponse();
  xml.dial({ callerId: cfg.caller, timeout: 25, timeLimit: 1800, record: 'do-not-record' }).number(recipient);
  const form = new URLSearchParams({ To: initiator, From: cfg.caller, Twiml: xml.toString(), Timeout: '25', TimeLimit: '1800', Record: 'false', StatusCallback: callbackURL(id), StatusCallbackMethod: 'POST' });
  for (const event of ['initiated', 'ringing', 'answered', 'completed']) form.append('StatusCallbackEvent', event);
  const value = callResult.safeParse(await providerJSON(`https://api.twilio.com/2010-04-01/Accounts/${cfg.account}/Calls.json`, { method: 'POST', headers: headers(cfg.account, cfg.token), body: form.toString() }, 100000));
  if (!value.success) throw new AppError('PROVIDER_UNAVAILABLE', 'The call provider has not confirmed call status', 503);
  return value.data;
}
export async function terminateMaskedCall(sid: string) {
  const cfg = settings(); if (!/^CA[a-f0-9]{32}$/i.test(sid)) throw new AppError('CONFLICT', 'Invalid call reference', 409);
  const parsed = callResult.safeParse(await providerJSON(`https://api.twilio.com/2010-04-01/Accounts/${cfg.account}/Calls/${sid}.json`, { method: 'POST', headers: headers(cfg.account, cfg.token), body: 'Status=completed' }, 100000));
  if (!parsed.success || parsed.data.sid !== sid || !VOICE_TERMINAL.includes(parsed.data.status)) throw new AppError('PROVIDER_UNAVAILABLE', 'The provider has not confirmed that the call ended', 503);
  return parsed.data;
}
export function validVoiceWebhook(id: string, signature: string, fields: Record<string, string>) {
  try { return fields.AccountSid === settings().account && twilio.validateRequest(settings().token, signature, callbackURL(id), fields); } catch { return false; }
}
