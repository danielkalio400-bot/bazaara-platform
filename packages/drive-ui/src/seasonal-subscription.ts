import { driveSeasonalPresentation, type DriveSeasonalRelease } from '../../contracts/src/drive-seasonal';

type Theme = ReturnType<typeof driveSeasonalPresentation>;
type Options = { cacheKey?: string; onError?: (error: unknown) => void };

/** A valid, same-origin cached publication is optional presentation, never eligibility. */
export function subscribeToDriveSeason(
  read: () => Promise<{ release: DriveSeasonalRelease | null }>,
  update: (theme: Theme) => void,
  options: Options = {},
) {
  let revision = 0;
  let stopped = false;
  let release: DriveSeasonalRelease | null = null;
  let expiry: ReturnType<typeof setTimeout> | undefined;
  let inFlight = false;
  let abortRead:(()=>void)|undefined;
  const cacheKey = 'bazaara:drive-season:v1:' + (options.cacheKey ?? 'public');
  const persistent=()=>typeof localStorage==='undefined'?sessionStorage:localStorage;
  function store() {
    try {
      if (release) persistent().setItem(cacheKey, JSON.stringify(release));
      else persistent().removeItem(cacheKey);
      if(typeof localStorage!=='undefined')sessionStorage.removeItem(cacheKey);
    } catch { /* Storage is optional; private browsing must still permit bookings. */ }
  }
  function present() {
    const theme = driveSeasonalPresentation(release);
    clearTimeout(expiry);
    if (!theme) {
      release = null;
      store();
    }
    update(theme);
    if (theme) expiry = setTimeout(present, Math.min(2_147_483_647, Math.max(1, theme.expiresAt - Date.now())));
  }
  function clear() {
    revision++;
    release = null;
    store();
    present();
  }
  async function refresh() {
    // Hidden clients still expire through the timer; foreground always reconciles.
    if (stopped || document.visibilityState !== 'visible' || (window as Window&{__DRIVE_FOREGROUND__?:boolean}).__DRIVE_FOREGROUND__===false || inFlight) return;
    inFlight = true;
    const request = ++revision;
    let timeout:ReturnType<typeof setTimeout>|undefined;const cancel=new Promise<never>((_resolve,reject)=>{abortRead=()=>reject(new Error('Seasonal request superseded'));timeout=setTimeout(()=>reject(new Error('Seasonal publication timed out')),5000);});
    const ownAbort=abortRead;
    try {
      const result = await Promise.race([read(),cancel]);
      if (stopped || revision !== request) return;
      release = result.release;
      // An authoritative null (including rollback) always evicts the cache.
      if (!driveSeasonalPresentation(release)) release = null;
      store();
      present();
    } catch (error) {
      if (!stopped && request === revision) {
        present();
        options.onError?.(error);
      }
    } finally {
      clearTimeout(timeout);if(abortRead===ownAbort){abortRead=undefined;inFlight=false;}
    }
  }
  const foreground = () => { present(); void refresh(); };
  const reconnect=()=>{revision++;abortRead?.();abortRead=undefined;inFlight=false;foreground();};
  const nativeForeground=(event:Event)=>{if((event as CustomEvent<{active:boolean}>).detail?.active)reconnect();else{revision++;abortRead?.();}};
  const offline = () => { revision++; present(); };
  const reset = () => { clear();reconnect(); };
  try {
    const cached = JSON.parse(persistent().getItem(cacheKey) ?? sessionStorage.getItem(cacheKey) ?? 'null');
    if (driveSeasonalPresentation(cached)) release = cached;
  } catch { release = null; }
  present();
  const cacheChanged=(event:StorageEvent)=>{if(event.key!==cacheKey)return;try{release=JSON.parse(event.newValue??'null');}catch{release=null;}present();void refresh();};
  const timer = setInterval(foreground, 30_000);
  document.addEventListener('visibilitychange', foreground);
  window.addEventListener('online', reconnect);
  window.addEventListener('bazaara-drive:audio-visibility',nativeForeground);
  window.addEventListener('offline', offline);
  window.addEventListener('storage',cacheChanged);
  window.addEventListener('bazaara:foreground', foreground);
  window.addEventListener('bazaara:auth-changed', reset);
  void refresh();
  return () => {
    stopped = true;abortRead?.();
    revision++;
    clearTimeout(expiry);
    clearInterval(timer);
    document.removeEventListener('visibilitychange', foreground);
    window.removeEventListener('online', reconnect);
    window.removeEventListener('bazaara-drive:audio-visibility',nativeForeground);
    window.removeEventListener('offline', offline);
    window.removeEventListener('storage',cacheChanged);
    window.removeEventListener('bazaara:foreground', foreground);
    window.removeEventListener('bazaara:auth-changed', reset);
  };
}
