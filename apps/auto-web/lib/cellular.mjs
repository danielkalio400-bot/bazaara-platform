// Device-reported cellular state is distinct from browser Internet connectivity.
const text = (value) => typeof value === 'string' ? value.slice(0, 80).trim() : undefined;
export function normalizeCellularStatus(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const data = {};
  for (const key of ['networkType', 'carrier', 'profileName']) {
    const value = text(raw[key]);
    if (value) data[key] = value;
  }
  for (const key of ['roaming', 'dataEnabled']) if (typeof raw[key] === 'boolean') data[key] = raw[key];
  if (Number.isInteger(raw.signalBars) && raw.signalBars >= 0 && raw.signalBars <= 5) data.signalBars = raw.signalBars;
  return Object.keys(data).length ? data : null;
}
export function cellularConnectionState({ browserOnline, adapterReady, status }) {
  if (browserOnline === false) return 'offline';
  if (!adapterReady || !status) return 'device-required';
  return status.dataEnabled === true ? 'active' : 'not-reported';
}
