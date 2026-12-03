import {requireNativeScope} from '../auth.js';
type Auth = Parameters<typeof requireNativeScope>[0];
// Browser requests use their authenticated BazID session. Native access tokens
// remain limited to the driver client scope. Each route checks ownership and
// driver approval independently; a browser session never grants Operations access.
export function requireDriveDriverScope(auth:Auth) {
  if(auth.channel==='NATIVE')requireNativeScope(auth,'drive.driver');
}
