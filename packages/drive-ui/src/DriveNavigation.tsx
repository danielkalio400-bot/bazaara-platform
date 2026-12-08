'use client';

import { useEffect, useRef, useState } from 'react';
import {
  driveGlassNavigationAction, driveGlassNavigationPress, driveNavigationKeys,
  type DriveNavigationRole, type GlassNavigation,
} from '../../contracts/src/drive-glass-navigation';
import { useT } from './localization';
import { Icon } from './ui';

type NavigationViewport = {
  nativeGlassNavigationAvailable?: boolean;
  nativeGlassNavigationPresented?: boolean;
};

type Props = {
  role: DriveNavigationRole;
  tab: string;
  paused: boolean;
  onNavigate: (tab: string) => void;
};

export default function DriveNavigation({ role, tab, paused, onNavigate }: Props) {
  const nav = useRef<HTMLElement>(null);
  const [presented, setPresented] = useState(false);
  const t = useT();
  const home = t(role === 'RIDER' ? 'Home' : 'Drive');
  const activity = t(role === 'RIDER' ? 'Trips' : 'Earnings');
  const account = t('Account');
  const latest = useRef({ tab, paused, onNavigate, labels: [home, activity, account] });
  const scheduleUpdate = useRef<() => void>(() => {});

  useEffect(() => {
    latest.current = { tab, paused, onNavigate, labels: [home, activity, account] };
    scheduleUpdate.current();
  }, [tab, paused, onNavigate, home, activity, account]);

  useEffect(() => {
    const win = window as Window & { __DRIVE_VIEWPORT__?: NavigationViewport };
    if (!win.__DRIVE_NATIVE__ || !win.ReactNativeWebView || !nav.current) return;
    const element = nav.current;
    const keys = driveNavigationKeys(role);
    let lastPosted = 'null';
    let frame = 0;
    let watched = false;

    const snapshot = (): GlassNavigation | null => {
      const state = latest.current;
      if (!win.__DRIVE_VIEWPORT__?.nativeGlassNavigationAvailable || state.paused ||
          document.visibilityState === 'hidden' || document.querySelector('dialog[open], [aria-modal="true"]') ||
          Math.abs((win.visualViewport?.scale ?? 1) - 1) >= 0.02 || !element.getClientRects().length) return null;
      const { left, top, width, height } = element.getBoundingClientRect();
      if (width < 240 || height < 44 || top < 0) return null;
      return {
        bounds: { left, top, width, height },
        items: keys.map((key, index) => ({ key, label: state.labels[index]! })),
        selected: keys.find(key => key === state.tab) ?? null,
      };
    };
    const post = (menu: GlassNavigation | null) => {
      const payload = JSON.stringify(menu);
      if (payload === lastPosted) return;
      lastPosted = payload;
      win.ReactNativeWebView?.postMessage(JSON.stringify({ action: driveGlassNavigationAction, menu }));
    };
    const update = () => {
      frame = 0;
      const menu = snapshot();
      post(menu);
      setPresented(Boolean(menu && win.__DRIVE_VIEWPORT__?.nativeGlassNavigationPresented));
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    const resize = new ResizeObserver(schedule);
    const tree = new MutationObserver(records => {
      if (records.some(record => record.attributeName !== 'class' ||
          (record.target instanceof Element && record.target.matches('.d-app, .d-journey, .d-route-editor')))) schedule();
    });
    const viewport = () => {
      const capable = win.__DRIVE_VIEWPORT__?.nativeGlassNavigationAvailable === true;
      if (capable && !watched) {
        resize.observe(element);
        tree.observe(document.body, { childList: true, subtree: true, attributes: true,
          attributeFilter: ['open', 'aria-modal', 'hidden', 'class'] });
      } else if (!capable && watched) {
        resize.disconnect();
        tree.disconnect();
      }
      watched = capable;
      schedule();
    };
    const press = (event: Event) => {
      const item = snapshot()?.items.find(({ key }) => key === (event as CustomEvent<unknown>).detail);
      if (item && win.__DRIVE_VIEWPORT__?.nativeGlassNavigationPresented) latest.current.onNavigate(item.key);
    };

    scheduleUpdate.current = schedule;
    viewport();
    win.addEventListener('bazaara-drive:viewport', viewport);
    win.addEventListener(driveGlassNavigationPress, press);
    win.addEventListener('resize', schedule);
    win.visualViewport?.addEventListener('resize', schedule);
    document.addEventListener('visibilitychange', schedule);
    return () => {
      scheduleUpdate.current = () => {};
      cancelAnimationFrame(frame);
      resize.disconnect();
      tree.disconnect();
      win.removeEventListener('bazaara-drive:viewport', viewport);
      win.removeEventListener(driveGlassNavigationPress, press);
      win.removeEventListener('resize', schedule);
      win.visualViewport?.removeEventListener('resize', schedule);
      document.removeEventListener('visibilitychange', schedule);
      post(null);
    };
  }, [role]);

  const labels = [home, activity, account];
  const icons = role === 'RIDER' ? ['home', 'trip', 'user'] : ['car', 'chart', 'user'];
  return <nav ref={nav} className="d-bottom-nav" aria-label={role === 'RIDER' ? 'Rider navigation' : 'Driver navigation'}
    data-native-glass-presented={presented || undefined} inert={presented || undefined}>
    {driveNavigationKeys(role).map((key, index) => <button key={key} type="button"
      className={tab === key ? 'active' : ''} aria-current={tab === key ? 'page' : undefined}
      onClick={() => onNavigate(key)}>
      <Icon name={icons[index]!}/><span>{labels[index]}</span>
    </button>)}
  </nav>;
}
