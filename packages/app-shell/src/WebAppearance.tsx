"use client";

import { contentOrigin } from "./content";
import ServiceAnnouncements from "./ServiceAnnouncements";
import { useCallback, useEffect } from "react";
import type { AppBootstrap, LaunchApp } from "../../contracts/src/ecosystem";
import { currentAppearance, loadAppProfile, profilePath, safeDriveLink, useAppProfile } from "./profile";

type Props = {
  app: LaunchApp;
  request?: (path: string) => Promise<AppBootstrap>;
};

export default function WebAppearance({ app, request }: Props) {
  const load = useCallback(() => {
    if (request) return request(profilePath(app));
    const host = window.location.hostname;
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(host);
    const base = process.env.NEXT_PUBLIC_API_BASE_URL || (local ? "http://" + host + ":4000" : "");
    if (!base) throw new Error("App configuration unavailable");
    return loadAppProfile(base, app);
  }, [app, request]);
  const profile = useAppProfile(load);
  useEffect(() => {
    const root = document.documentElement;
    const accent = currentAppearance(profile?.appearance);
    if (accent) {
      root.style.setProperty("--bazaara-appearance-accent", accent);
      root.dataset.bazaaraAppearance = "active";
    }
    const link = safeDriveLink(profile?.drive?.rider);
    if (link) root.dataset.bazaaraDriveLink = link;
    const until = profile?.appearance?.expiresAt;
    const id = profile?.appearance?.iconAssetId;
    const icon = id && /^[a-f0-9-]{36}$/i.test(id) && (!until || Date.parse(until)>Date.now()) ? document.createElement("link") : null;
    if (icon) {
      icon.rel = "icon";
      icon.href = contentOrigin(window.location.hostname) + "/v1/ecosystem/media/" + id;
      icon.dataset.bazaaraAppearance = "active";
      document.head.append(icon);
    }
    const resetAppearance = () => {
      icon?.remove();
      root.style.removeProperty("--bazaara-appearance-accent");
      delete root.dataset.bazaaraAppearance;
    };
    const expiry = until && (accent || icon)
      ? setTimeout(resetAppearance, Math.min(2_147_483_647, Math.max(0, Date.parse(until) - Date.now())))
      : undefined;
    return () => {
      clearTimeout(expiry);
      resetAppearance();
      delete root.dataset.bazaaraDriveLink;
    };
  }, [profile]);
  return ["admin", "operations"].includes(app) ? null : <ServiceAnnouncements app={app}/>;
}
