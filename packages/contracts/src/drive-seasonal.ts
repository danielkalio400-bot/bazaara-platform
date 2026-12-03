import {DRIVE_SEASONAL_ART_VERSION} from './drive-seasonal-version';
export const DRIVE_CELEBRATIONS = [
  'new-year', 'valentines', 'womens-day', 'mothers-day', 'april-fools',
  'palm-sunday', 'good-friday', 'easter-sunday', 'easter-monday', 'workers-day',
  'africa-day', 'childrens-day', 'fathers-day', 'democracy-day', 'friendship-day',
  'youth-day', 'independence-day', 'teachers-day', 'halloween', 'christmas-eve',
  'christmas-day', 'boxing-day', 'new-years-eve', 'drivers-day',
] as const;
export type DriveCelebration = typeof DRIVE_CELEBRATIONS[number];
export const DRIVE_SEASONAL_ZONES = { NG: 'Africa/Lagos', GH: 'Africa/Accra' } as const;
export type DriveSeasonalMarket = keyof typeof DRIVE_SEASONAL_ZONES;

export const DRIVE_SEASONAL_PRESENTATION = {
  'new-year': { label: 'New Year’s Day', accent: '#b68125' },
  valentines: { label: 'Valentine’s Day', accent: '#b52b54' },
  'womens-day': { label: 'International Women’s Day', accent: '#773e9f' },
  'mothers-day': { label: 'Mother’s Day', accent: '#bf5b68' },
  'april-fools': { label: 'April Fools’ Day', accent: '#ad7c00' },
  'palm-sunday': { label: 'Palm Sunday', accent: '#3c824e' },
  'good-friday': { label: 'Good Friday', accent: '#485c86' },
  'easter-sunday': { label: 'Easter Sunday', accent: '#aa5286' },
  'easter-monday': { label: 'Easter Monday', accent: '#33888a' },
  'workers-day': { label: 'Workers’ Day', accent: '#167f81' },
  'africa-day': { label: 'Africa Day', accent: '#a45632' },
  'childrens-day': { label: 'Children’s Day', accent: '#bd5952' },
  'fathers-day': { label: 'Father’s Day', accent: '#4e6f9d' },
  'democracy-day': { label: 'Democracy Day', accent: '#16804f' },
  'friendship-day': { label: 'International Friendship Day', accent: '#9353aa' },
  'youth-day': { label: 'International Youth Day', accent: '#137eae' },
  'independence-day': { label: 'Nigeria Independence Day', accent: '#16804f' },
  'teachers-day': { label: 'World Teachers’ Day', accent: '#a46b14' },
  halloween: { label: 'Halloween', accent: '#c85c22' },
  'christmas-eve': { label: 'Christmas Eve', accent: '#a5293c' },
  'christmas-day': { label: 'Christmas Day', accent: '#257057' },
  'boxing-day': { label: 'Boxing Day', accent: '#4454a0' },
  'new-years-eve': { label: 'New Year’s Eve', accent: '#ad7c2d' },
  'drivers-day': { label: 'Bazaara Drivers’ Day', accent: '#ac7828' },
} satisfies Record<DriveCelebration, { label: string; accent: string }>;

const fixedDates: Partial<Record<DriveCelebration, string>> = {
  'new-year': '01-01', valentines: '02-14', 'womens-day': '03-08', 'april-fools': '04-01',
  'workers-day': '05-01', 'africa-day': '05-25', 'childrens-day': '05-27',
  'democracy-day': '06-12', 'friendship-day': '07-30', 'youth-day': '08-12',
  'independence-day': '10-01', 'teachers-day': '10-05', halloween: '10-31',
  'christmas-eve': '12-24', 'boxing-day': '12-26', 'new-years-eve': '12-31', 'drivers-day': '09-30',
};
const nigeriaOnly = new Set<DriveCelebration>(['childrens-day', 'fathers-day', 'democracy-day', 'independence-day']);
const easterOffsets = new Map<DriveCelebration, number>([
  ['palm-sunday', -7], ['good-friday', -2], ['easter-sunday', 0], ['easter-monday', 1],
]);

function reviewedDate(value: string | undefined, year: number): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value) || !value.startsWith(year + '-')) return null;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value ? date : null;
}

export function driveCelebrationDate(event: DriveCelebration, market: DriveSeasonalMarket, year: number, reviewed: {
  mothersDay?: string;
  easterSunday?: string;
  christmasDay?: string;
} = {}): string | null {
  if (!Number.isInteger(year) || year < 2000 || year > 9998 || (market !== 'NG' && market !== 'GH')) return null;
  if (nigeriaOnly.has(event) && market !== 'NG') return null;
  if (event === 'mothers-day') return reviewedDate(reviewed.mothersDay, year)?.toISOString().slice(0, 10) ?? null;
  if (event === 'christmas-day') return reviewed.christmasDay&&reviewed.christmasDay!==year+'-12-25'?null:year+'-12-25';
  const offset = easterOffsets.get(event);
  if (offset !== undefined) {
    const date = reviewedDate(reviewed.easterSunday??gregorianEaster(year)??undefined, year);
    if (date?.getUTCDay() !== 0) return null;
    date.setUTCDate(date.getUTCDate() + offset);
    return date.toISOString().slice(0, 10);
  }
  if (event === 'fathers-day') {
    const weekday = new Date(Date.UTC(year, 5, 1)).getUTCDay();
    return year + '-06-' + String(15 + (7 - weekday) % 7);
  }
  return fixedDates[event] ? year + '-' + fixedDates[event] : null;
}

/** Gregorian ecclesiastical computus (Oudin), US Naval Observatory reference. */
export function gregorianEaster(year:number):string|null{
 if(!Number.isInteger(year)||year<2000||year>9998)return null;
 const div=(a:number,b:number)=>Math.floor(a/b),c=div(year,100),n=year-19*div(year,19),k=div(c-17,25);
 let i=c-div(c,4)-div(c-k,3)+19*n+15;i-=30*div(i,30);i-=div(i,28)*(1-div(i,28)*div(29,i+1)*div(21-n,11));
 let j=year+div(year,4)+i+2-c+div(c,4);j-=7*div(j,7);const l=i-j,m=3+div(l+40,44),d=l+28-31*div(m,4);
 return `${year}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
}
export function driveSeasonalLocalDate(at: Date, market: DriveSeasonalMarket): string {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: DRIVE_SEASONAL_ZONES[market], year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(at);
  return ['year', 'month', 'day'].map(type => parts.find(part => part.type === type)?.value).join('-');
}

export type DriveSeasonalRelease = {
  id: string;
  version: number;
  event: DriveCelebration;
  market: DriveSeasonalMarket;
  localDate: string;
  priority: number;
  assetVersion?: string;
  state: 'DRAFT' | 'APPROVED' | 'WITHDRAWN';
};

export function driveSeasonalPresentation(release: DriveSeasonalRelease | null, now = new Date()) {
  if (!release || release.assetVersion!==undefined&&release.assetVersion!==DRIVE_SEASONAL_ART_VERSION || typeof release.id !== 'string' || release.id.length < 1 || release.id.length > 100 || !Number.isSafeInteger(release.priority) || !Number.isFinite(+now) || (release.market !== 'NG' && release.market !== 'GH') ||
      !DRIVE_CELEBRATIONS.includes(release.event) || release.state !== 'APPROVED' ||
      (nigeriaOnly.has(release.event) && release.market !== 'NG') ||
      !Number.isSafeInteger(release.version) || release.version < 1 ||
      driveSeasonalLocalDate(now, release.market) !== release.localDate) return null;
  const expiresAt = Date.parse(release.localDate + 'T00:00:00Z') + (release.market === 'NG' ? 23 : 24) * 3_600_000;
  return { ...DRIVE_SEASONAL_PRESENTATION[release.event], event: release.event, market: release.market, version: release.version, expiresAt };
}

/** Select only approved releases for the authoritative market and local date. */
export function activeDriveSeasonalRelease(
  releases: readonly DriveSeasonalRelease[],
  market: DriveSeasonalMarket,
  now: Date,
  suspended: boolean,
): DriveSeasonalRelease | null {
  if (suspended || !Number.isFinite(+now) || (market !== 'NG' && market !== 'GH')) return null;
  const today = driveSeasonalLocalDate(now, market);
  const latest = new Map<string, DriveSeasonalRelease>();
  for (const release of releases) {
    if (release.market !== market || !Number.isSafeInteger(release.version) || release.version < 1) continue;
    const previous = latest.get(release.id);
    if (!previous || release.version > previous.version || release.version === previous.version && release.state === 'WITHDRAWN') {
      latest.set(release.id, release);
    }
  }
  return [...latest.values()]
    .filter(release => release.state === 'APPROVED' && release.localDate === today &&
      Number.isSafeInteger(release.priority) && DRIVE_CELEBRATIONS.includes(release.event) &&
      (!nigeriaOnly.has(release.event) || market === 'NG'))
    .sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id))[0] ?? null;
}
