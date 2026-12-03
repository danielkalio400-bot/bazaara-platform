import { DRIVE_CELEBRATIONS, type DriveCelebration } from './drive-seasonal';

/** Reference-derived, contrast-adjusted event colour directions; visual sign-off is separate. Semantic trip and money colours stay separate. */
export const DRIVE_SEASONAL_DESIGN: Record<DriveCelebration, {
  accent: string; onAccent: string; background: string; secondary: string; ornament: string;
}> = {
  'new-year': { accent: '#806000', onAccent: '#ffffff', background: '#fff8df', secondary: '#173b79', ornament: '✦' },
  valentines: { accent: '#a91d47', onAccent: '#ffffff', background: '#fff1f4', secondary: '#7b2744', ornament: '♡' },
  'womens-day': { accent: '#7134a1', onAccent: '#ffffff', background: '#f7efff', secondary: '#ad4c9d', ornament: '✿' },
  'mothers-day': { accent: '#a52b64', onAccent: '#ffffff', background: '#fff1f7', secondary: '#81374f', ornament: '❀' },
  'april-fools': { accent: '#725000', onAccent: '#ffffff', background: '#fff7d3', secondary: '#6132a0', ornament: '✦' },
  'palm-sunday': { accent: '#23633a', onAccent: '#ffffff', background: '#edf8ee', secondary: '#6c641b', ornament: '❧' },
  'good-friday': { accent: '#514172', onAccent: '#ffffff', background: '#f3f0f7', secondary: '#555f79', ornament: '·' },
  'easter-sunday': { accent: '#8b3b78', onAccent: '#ffffff', background: '#fff3f7', secondary: '#3f6f52', ornament: '❀' },
  'easter-monday': { accent: '#16696c', onAccent: '#ffffff', background: '#edfaf7', secondary: '#456d41', ornament: '❧' },
  'workers-day': { accent: '#1d5086', onAccent: '#ffffff', background: '#eff6ff', secondary: '#836000', ornament: '✦' },
  'africa-day': { accent: '#8b401d', onAccent: '#ffffff', background: '#fff4e8', secondary: '#28683e', ornament: '◆' },
  'childrens-day': { accent: '#125b98', onAccent: '#ffffff', background: '#edf9ff', secondary: '#9d306e', ornament: '✦' },
  'fathers-day': { accent: '#234f87', onAccent: '#ffffff', background: '#eff5ff', secondary: '#4d6282', ornament: '◆' },
  'democracy-day': { accent: '#14653c', onAccent: '#ffffff', background: '#edf9f0', secondary: '#286b49', ornament: '❧' },
  'friendship-day': { accent: '#84286d', onAccent: '#ffffff', background: '#fff0fb', secondary: '#6e39a0', ornament: '♡' },
  'youth-day': { accent: '#2554a2', onAccent: '#ffffff', background: '#f0f4ff', secondary: '#833eab', ornament: '✦' },
  'independence-day': { accent: '#12643b', onAccent: '#ffffff', background: '#eef9f0', secondary: '#286b49', ornament: '❧' },
  'teachers-day': { accent: '#795100', onAccent: '#ffffff', background: '#fff8e8', secondary: '#744787', ornament: '✦' },
  halloween: { accent: '#9b4300', onAccent: '#ffffff', background: '#fff2e5', secondary: '#6a00ff', ornament: '✦' },
  'christmas-eve': { accent: '#a22232', onAccent: '#ffffff', background: '#fff1ed', secondary: '#20613c', ornament: '❄' },
  'christmas-day': { accent: '#1a6339', onAccent: '#ffffff', background: '#edf8f0', secondary: '#a22232', ornament: '❄' },
  'boxing-day': { accent: '#a22232', onAccent: '#ffffff', background: '#fff3ef', secondary: '#795100', ornament: '✦' },
  'new-years-eve': { accent: '#65418e', onAccent: '#ffffff', background: '#f7f1ff', secondary: '#806000', ornament: '✦' },
  'drivers-day': { accent: '#1757a4', onAccent: '#ffffff', background: '#eff5ff', secondary: '#806000', ornament: '✦' },
};

/** CSS values are catalogued locally; a remote response cannot inject arbitrary CSS. */
export function driveSeasonalVariables(event: DriveCelebration): Record<string, string> {
  if (!DRIVE_CELEBRATIONS.includes(event)) return {};
  const design = DRIVE_SEASONAL_DESIGN[event];
  return {
    '--drive-seasonal-accent': design.accent,
    '--drive-seasonal-on-accent': design.onAccent,
    '--drive-seasonal-background': design.background,
    '--drive-seasonal-secondary': design.secondary,
  };
}
