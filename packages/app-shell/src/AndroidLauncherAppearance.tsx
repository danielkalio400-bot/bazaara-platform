import { useEffect, useState } from "react";
import { AppState, Platform } from "react-native";
import { requireOptionalNativeModule } from "expo";
import type { AppAppearance, NativeIconVariant } from "../../contracts/src/ecosystem";
import { currentLauncherVariant } from "./profile";

const launcher = Platform.OS === "android"
  ? requireOptionalNativeModule<{ applyVariant(variant: NativeIconVariant): Promise<void> }>("BazaaraLauncherAppearance")
  : null;

export function AndroidLauncherAppearance({ appearance }: { appearance: AppAppearance | undefined }) {
  const [foreground, setForeground] = useState(AppState.currentState === "active");
  useEffect(() => {
    if (!launcher) return;
    const subscription = AppState.addEventListener("change", state => setForeground(state === "active"));
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!launcher || !foreground || appearance === undefined) return;
    const bridge = launcher;
    const sync = () => void bridge.applyVariant(currentLauncherVariant(appearance)).catch(error => {
      if (__DEV__) console.warn("Launcher appearance unavailable", error);
    });
    sync();
    const until = appearance?.expiresAt ? Date.parse(appearance.expiresAt) : 0;
    const remaining = until - Date.now();
    if (remaining > 0 && remaining <= 2_147_483_647) {
      const reset = setTimeout(sync, remaining);
      return () => clearTimeout(reset);
    }
  }, [foreground, appearance]);

  return null;
}
