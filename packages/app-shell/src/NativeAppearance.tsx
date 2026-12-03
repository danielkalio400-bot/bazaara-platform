import { createContext, useCallback, useContext, type PropsWithChildren } from "react";
import { Alert, Linking, Platform } from "react-native";
import { AndroidLauncherAppearance } from "./AndroidLauncherAppearance";
import type { LaunchApp } from "../../contracts/src/ecosystem";
import { currentAppearance, loadAppProfile, safeDriveLink, useAppProfile } from "./profile";

const Context = createContext<{ accent: string | null; driveLink: string | null }>({ accent: null, driveLink: null });

export function useNativeAppearance() {
  return useContext(Context);
}

export function useOpenDrive() {
  const { driveLink } = useNativeAppearance();
  return useCallback(async () => {
    const target = driveLink ?? "bazaara-drive://";
    try {
      await Linking.openURL(target);
    } catch {
      const fallback = process.env.EXPO_PUBLIC_DRIVE_WEB_BASE_URL;
      if (fallback && fallback !== target) {
        try {
          await Linking.openURL(fallback);
          return;
        } catch {
          // Offer a practical recovery when no link can be opened.
        }
      }
      Alert.alert("Open Bazaara Drive", "Install Bazaara Drive or open it from your phone’s app list.");
    }
  }, [driveLink]);
}

export function NativeAppearance({ app, base, children }: PropsWithChildren<{ app: LaunchApp; base?: string }>) {
  const load = useCallback(() => loadAppProfile(base ?? process.env.EXPO_PUBLIC_API_BASE_URL ?? (Platform.OS==="android" ? "http://10.0.2.2:4000" : "http://localhost:4000"), app), [app, base]);
  const profile = useAppProfile(load, true);
  const value = { accent: currentAppearance(profile?.appearance), driveLink: safeDriveLink(profile?.drive?.rider) };
  return <Context.Provider value={value}><AndroidLauncherAppearance appearance={profile?.appearance}/>{children}</Context.Provider>;
}
