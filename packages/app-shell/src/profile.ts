import { useEffect, useState } from "react";
import { APP_PROFILE_REFRESH_MS, NATIVE_ICON_VARIANTS, type NativeIconVariant, type AppAppearance, type AppBootstrap, type LaunchApp } from "../../contracts/src/ecosystem";

export function profilePath(app: LaunchApp) {
  return "/v1/ecosystem/apps/" + app;
}

export async function loadAppProfile(base: string, app: LaunchApp): Promise<AppBootstrap> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch(base.replace(/\/$/, "") + profilePath(app), {
      cache: "no-store", credentials: "omit", signal: controller.signal,
    });
    if (!response.ok) throw new Error("App configuration unavailable");
    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}

export function currentAppearance(value: AppAppearance | undefined, now = Date.now()) {
  if (!value?.accent || !/^#[0-9A-F]{6}$/i.test(value.accent)) return null;
  if (value.expiresAt !== null && !(Date.parse(value.expiresAt) > now)) return null;
  return value.accent;
}

export function currentLauncherVariant(value: AppAppearance, now = Date.now()): NativeIconVariant {
  if (!value || (value.expiresAt !== null && !(Date.parse(value.expiresAt) > now))) return "standard";
  return NATIVE_ICON_VARIANTS.find(variant => variant === value.nativeIconVariant) ?? "standard";
}

export function safeDriveLink(value: string | undefined) {
  if (value === "bazaara-drive://") return value;
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export function useAppProfile(load: () => Promise<AppBootstrap>, keepOnFailure = false) {
  const [profile, setProfile] = useState<AppBootstrap | null>(null);
  useEffect(() => {
    let disposed = false;
    let loading = false;
    async function refresh() {
      if (loading) return;
      loading = true;
      try {
        const data = await load();
        if (!disposed) setProfile(data);
      } catch {
        if (!disposed && !keepOnFailure) setProfile(null);
      } finally {
        loading = false;
      }
    }
    void refresh();
    const timer = setInterval(refresh, APP_PROFILE_REFRESH_MS);
    return () => {
      disposed = true;
      clearInterval(timer);
    };
  }, [load, keepOnFailure]);
  return profile;
}
