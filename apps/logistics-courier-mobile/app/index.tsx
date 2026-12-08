import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Linking, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Constants from "expo-constants";
import * as Location from "expo-location";
import MapView, { Marker, PROVIDER_GOOGLE, type LatLng } from "react-native-maps";
import { ApiError } from "@bazaara/api-client";
import { useSyncGuard, useSyncReload } from "../../../packages/platform-sync/src/native";
import { goApi } from "../src/lib/api";
import { isSignedIn, signInWithBazId, signOutNative } from "../src/lib/auth";
import { BAZID_BASE } from "../src/lib/config";

type Fix = { point: LatLng; recordedAt: number };
type Food = {
  id: string; orderNumber: string; status: string; currency: string;
  restaurant: { name: string }; pickup: LatLng | null; dropoff: LatLng | null;
  pickupDistanceMeters: number | null; pickupEtaSeconds: number | null;
  deliveryPinVerified: boolean; economics: { courierPayoutMinor: number } | null;
};
type Parcel = {
  id: string; publicCode: string; status: string; currency: string;
  pickup: (LatLng & { label?: string }) | null; dropoff: (LatLng & { label?: string }) | null;
  pickupDistanceMeters: number | null; etaMinutes: number | null;
  serviceLevel: string; weightGrams: number; economics: { courierPayoutMinor: number };
};
type Job = { kind: "food"; value: Food } | { kind: "parcel"; value: Parcel };
type History<T> = { deliveries: T[]; summary: { deliveredCount: number; todayPayoutMinor: number; recentPayoutMinor: number } };
type Workspace = { active: Job[]; offers: Job[]; history: Job[]; hasActiveAssignment: boolean; today: number; recent: number };
type Tab = "Home" | "Jobs" | "Earnings" | "Account";
type JobView = "Available" | "Active" | "Completed";

const tabs: Tab[] = ["Home", "Jobs", "Earnings", "Account"];
const jobViews: JobView[] = ["Available", "Active", "Completed"];
const color = { navy: "#091630", blue: "#084FEA", ink: "#122348", muted: "#475879", white: "#fff", pale: "#E9EFFE", danger: "#A32334" };
const mapsEnabled = Boolean(Constants.expoConfig?.extra?.courierGoogleMaps?.[Platform.OS]);
const formatMoney = (minor: number, currency = "NGN") => new Intl.NumberFormat("en-NG", { style: "currency", currency }).format(minor / 100);
const human = (value: string) => value.toLowerCase().replaceAll("_", " ").replace(/^./, (letter) => letter.toUpperCase());
const errorText = (cause: unknown, fallback: string) => cause instanceof Error ? cause.message : fallback;
const lastFixMaxAge = 60_000;
const walletUrl = process.env.EXPO_PUBLIC_WALLET_BASE_URL ?? "https://wallet.bazaara.com";
const supportUrl = process.env.EXPO_PUBLIC_LOGISTICS_SUPPORT_URL ?? "https://logistics.bazaara.com";

function jobs(food: Food[], parcels: Parcel[]): Job[] {
  return [...food.map(value => ({ kind: "food" as const, value })), ...parcels.map(value => ({ kind: "parcel" as const, value }))];
}

function actions(job: Job): { label: string; status?: string; pinLength?: number }[] {
  const value = job.value;
  if (job.kind === "food") {
    switch (job.value.status) {
      case "READY": return [{ label: "Confirm pickup", status: "PICKED_UP" }];
      case "PICKED_UP": return [{ label: "Start delivery", status: "ON_THE_WAY" }];
      case "ON_THE_WAY": return job.value.deliveryPinVerified
        ? [{ label: "Complete delivery", status: "DELIVERED" }]
        : [{ label: "Verify delivery PIN", pinLength: 4 }];
      default: return [];
    }
  }
  switch (value.status) {
    case "ASSIGNED": return [{ label: "Verify pickup", status: "PICKED_UP", pinLength: 6 }];
    case "PICKED_UP": return [{ label: "Start transit", status: "IN_TRANSIT" }];
    case "IN_TRANSIT": return [{ label: "Verify delivery", status: "DELIVERED", pinLength: 6 }, { label: "Report failed handoff", status: "FAILED" }];
    case "FAILED": return [{ label: "Return to sender", status: "RETURNING" }];
    case "RETURNING": return [{ label: "Confirm return", status: "RETURNED" }];
    default: return [];
  }
}

export default function LogisticsCourier() {
  const guard = useSyncGuard();
  const map = useRef<MapView>(null);
  const fixRef = useRef<Fix | null>(null);
  const session = useRef(0);
  const workInProgress = useRef(false);
  const incomingRead = useRef<AbortController | null>(null);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [tab, setTab] = useState<Tab>("Home");
  const [jobView, setJobView] = useState<JobView>("Available");
  const [online, setOnline] = useState(false);
  const [foreground, setForeground] = useState(!AppState.currentState || AppState.currentState === "active");
  const [fix, setFix] = useState<Fix | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const clearSession = useCallback(() => {
    session.current += 1;
    incomingRead.current?.abort();
    guard();
    fixRef.current = null;
    setFix(null);
    setWorkspace(null);
    setOnline(false);
    setSignedIn(false);
    setTab("Home");
    setJobView("Available");
  }, [guard]);

  useEffect(() => {
    const version = session.current;
    void isSignedIn().then(value => {
      if (session.current === version) setSignedIn(value);
    }).catch(cause => {
      if (session.current !== version) return;
      setSignedIn(false);
      setError(errorText(cause, "Could not read your BazID session."));
    });
    const listener = AppState.addEventListener("change", state => setForeground(state === "active"));
    return () => {
      session.current += 1;
      incomingRead.current?.abort();
      listener.remove();
    };
  }, []);

  const locate = useCallback(async (ask: boolean) => {
    const version = session.current;
    let permission = await Location.getForegroundPermissionsAsync();
    if (!permission.granted && ask) permission = await Location.requestForegroundPermissionsAsync();
    if (!permission.granted) throw new Error("Allow location access to find deliveries and share your position during a job.");
    const current = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
    if (current.mocked || Date.now() - current.timestamp > lastFixMaxAge) throw new Error("A fresh device location is required.");
    if (session.current !== version) throw new Error("Your session changed. Sign in to continue.");
    const next = { point: { latitude: current.coords.latitude, longitude: current.coords.longitude }, recordedAt: current.timestamp };
    fixRef.current = next;
    setFix(next);
    return next;
  }, []);

  const load = useCallback(async (withOffers: boolean) => {
    incomingRead.current?.abort();
    const request = new AbortController();
    incomingRead.current = request;
    const current = guard();
    const options = { cache: "no-store" as const, signal: request.signal };
    try {
      const [food, parcel, foodHistory, parcelHistory, workload] = await Promise.all([
        goApi.get<{ deliveries: Food[] }>("/v1/go/food/deliveries", options),
        goApi.get<{ deliveries: Parcel[] }>("/v1/logistics/courier/deliveries", options),
        goApi.get<History<Food>>("/v1/go/food/history", options),
        goApi.get<History<Parcel>>("/v1/logistics/courier/history", options),
        goApi.get<{ hasActiveAssignment: boolean }>("/v1/logistics/courier/workload", options),
      ]);
      const active = jobs(food.deliveries, parcel.deliveries);
      const history = jobs(foodHistory.deliveries, parcelHistory.deliveries).filter(({ value }) =>
        value.status === "DELIVERED" || value.status === "RETURNED");
      const position = fixRef.current;
      let offers: Job[] = [];
      if (withOffers && !workload.hasActiveAssignment && position && Date.now() - position.recordedAt <= lastFixMaxAge) {
        const [mealOffers, packageOffers] = await Promise.all([
          goApi.get<{ offers: Food[] }>("/v1/go/food/offers", { ...options, query: position.point }),
          goApi.get<{ offers: Parcel[] }>("/v1/logistics/courier/offers", { ...options, query: position.point }),
        ]);
        offers = jobs(mealOffers.offers, packageOffers.offers);
      }
      if (!current() || request.signal.aborted) return;
      setWorkspace({ active, history, offers, ...workload, today: foodHistory.summary.todayPayoutMinor + parcelHistory.summary.todayPayoutMinor,
        recent: foodHistory.summary.recentPayoutMinor + parcelHistory.summary.recentPayoutMinor });
      setError("");
    } catch (cause) {
      if (!current() || request.signal.aborted) return;
      if (cause instanceof ApiError && (cause.status === 401 || cause.status === 403)) clearSession();
      setError(errorText(cause, "Could not update your Logistics workspace."));
    }
  }, [guard, clearSession]);

  useSyncReload(() => signedIn && load(online), ["logistics", "food.orders", "wallet", "drive.rides"], {
    ...goApi.syncOptions(),
    onAccessLost: clearSession,
  });
  useEffect(() => {
    if (signedIn && foreground) void load(online);
  }, [signedIn, online, foreground, load]);

  const active = workspace?.active[0];
  useEffect(() => {
    if (!signedIn || !online || !foreground) return;
    let cancelled = false;
    let updating = false;
    const timer = setInterval(() => {
      if (updating) return;
      updating = true;
      void (async () => {
        try {
          const position = await locate(false);
          if (cancelled) return;
          if (active) {
            const id = encodeURIComponent(active.value.id);
            const path = active.kind === "food" ? "/v1/go/food/deliveries/" + id : "/v1/logistics/courier/bookings/" + id;
            await goApi.post(path + "/location", position.point);
          }
          if (!cancelled) await load(true);
        } catch (cause) {
          if (!cancelled) setError(errorText(cause, "Could not share your live location."));
        } finally {
          updating = false;
        }
      })();
    }, 15_000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [signedIn, online, foreground, active?.kind, active?.value.id, load, locate]);

  async function run(action: () => Promise<void>) {
    if (workInProgress.current) return;
    workInProgress.current = true;
    setBusy(true);
    setError("");
    try { await action(); }
    catch (cause) { setError(errorText(cause, "Could not complete this action.")); }
    finally { workInProgress.current = false; setBusy(false); }
  }

  const toggleOnline = () => run(async () => {
    if (online) {
      incomingRead.current?.abort();
      setOnline(false);
      return;
    }
    await locate(true);
    setOnline(true);
  });

  const recenter = () => run(async () => {
    const next = await locate(true);
    map.current?.animateToRegion({ ...next.point, latitudeDelta: 0.018, longitudeDelta: 0.018 }, 0);
  });

  const refresh = async () => {
    setRefreshing(true);
    await load(online);
    setRefreshing(false);
  };

  const accept = (job: Job) => run(async () => {
    if (!online || workspace?.hasActiveAssignment) throw new Error("Go online with no active assignment to accept a delivery.");
    const position = await locate(false);
    const id = encodeURIComponent(job.value.id);
    const path = job.kind === "food" ? "/v1/go/food/offers/" : "/v1/logistics/courier/offers/";
    await goApi.post(path + id + "/accept", position.point);
    setJobView("Active");
    await load(online);
  });

  const advance = (job: Job, action: ReturnType<typeof actions>[number], pin: string) => run(async () => {
    const id = encodeURIComponent(job.value.id);
    if (job.kind === "food") {
      const path = "/v1/go/food/deliveries/" + id;
      if (action.pinLength) await goApi.post(path + "/verify-pin", { pin });
      else {
        const position = await locate(true);
        await goApi.patch(path + "/status", { status: action.status, ...position.point });
      }
    } else {
      await goApi.patch("/v1/logistics/bookings/" + id + "/status", {
        status: action.status,
        verificationCode: action.pinLength ? pin : undefined,
        reason: action.status === "FAILED" ? "Courier delivery attempt failed" : undefined,
      });
    }
    await load(online);
  });

  const open = (url: string) => void run(async () => { await Linking.openURL(url); });
  const cards = (entries: Job[], kind: JobView) => entries.map(job => (
    <JobCard key={job.kind + ":" + job.value.id + ":" + job.value.status + (job.kind === "food" && job.value.deliveryPinVerified ? ":verified" : "")} job={job} kind={kind} busy={busy}
      onAccept={() => void accept(job)} onAdvance={(action, pin) => advance(job, action, pin)}
      onNavigate={point => open("https://www.google.com/maps/dir/?api=1&destination=" + point.latitude + "," + point.longitude)} />
  ));

  if (signedIn === null) return <SafeAreaView style={styles.page}><ActivityIndicator style={styles.center} color={color.white} /></SafeAreaView>;
  if (!signedIn) return <SafeAreaView style={styles.page}>
    <View style={styles.auth}>
      <Text style={styles.title}>Bazaara Logistics</Text>
      <Text style={styles.onDark}>Sign in to manage deliveries and courier earnings.</Text>
      <Issue value={error} />
      <Action label={busy ? "Connecting…" : "Continue with BazID"} disabled={busy} onPress={() => void run(async () => {
        const result = await signInWithBazId("/");
        if (result.ok) setSignedIn(true);
      })} />
    </View>
  </SafeAreaView>;

  const routes = active ? [active.value.pickup, active.value.dropoff] : [null, null];
  const showMap = mapsEnabled && fix;
  const jobItems = jobView === "Active" ? workspace?.active : jobView === "Completed" ? workspace?.history : online ? workspace?.offers : [];
  return <SafeAreaView style={styles.page}>
    {tab === "Home" && <View style={styles.mapArea}>
      {showMap ? <MapView ref={map} style={StyleSheet.absoluteFill} provider={PROVIDER_GOOGLE}
        accessibilityLabel="Courier map" initialRegion={{ ...fix.point, latitudeDelta: 0.018, longitudeDelta: 0.018 }}>
        <Marker coordinate={fix.point} title="Your last location" pinColor={color.blue} />
        {routes[0] && <Marker coordinate={routes[0]} title="Pickup" />}
        {routes[1] && <Marker coordinate={routes[1]} title="Drop-off" />}
      </MapView> : <View style={styles.mapEmpty}>
        <Text style={styles.onDark}>{mapsEnabled ? "Find your location to open the map." : "Maps are unavailable on this build."}</Text>
      </View>}
      <View style={styles.mapControls}>
        {fix && <Text style={styles.mapTimestamp}>Location updated {new Date(fix.recordedAt).toLocaleTimeString()}</Text>}
        <Action label={fix ? "Recenter" : "Find my location"} disabled={busy} onPress={() => void recenter()} />
      </View>
    </View>}
    <ScrollView style={tab === "Home" ? styles.homeSheet : styles.content} contentContainerStyle={styles.contentInner}
      keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}>
      <Issue value={error} />
      {tab === "Home" && <>
        <View style={styles.row}>
          <Text style={styles.section}>{online ? "Online" : "Offline"}</Text>
          <Action label={online ? "Go offline" : "Go online"} disabled={busy} onPress={() => void toggleOnline()} />
        </View>
        {workspace?.hasActiveAssignment && !active && <Text style={styles.muted}>Finish your other transport assignment before accepting a delivery.</Text>}
        {active ? cards([active], "Active") : online && workspace?.offers.length
          ? cards(workspace.offers.slice(0, 1), "Available")
          : <Text style={styles.muted}>{online ? "No available delivery offers." : "Go online to check for nearby deliveries."}</Text>}
      </>}
      {tab === "Jobs" && <>
        <Text style={styles.section}>Jobs</Text>
        <View style={styles.row}>{jobViews.map(view => (
          <Action key={view} label={view} secondary={jobView !== view} selected={jobView === view} onPress={() => setJobView(view)} />
        ))}</View>
        {jobItems?.length ? cards(jobItems, jobView) : <Text style={styles.muted}>
          {jobView === "Available" && !online ? "Go online from Home to see delivery offers." : "No " + jobView.toLowerCase() + " deliveries to show."}
        </Text>}
      </>}
      {tab === "Earnings" && <>
        <Text style={styles.section}>Earnings</Text>
        <View style={styles.card}><Text style={styles.muted}>Today’s completed deliveries</Text>
          <Text style={styles.amount}>{workspace ? formatMoney(workspace.today) : "—"}</Text>
          <Text style={styles.muted}>Recent delivery earnings {workspace ? formatMoney(workspace.recent) : "—"}</Text>
        </View>
        <Action label="Open Wallet" onPress={() => open(walletUrl)} />
      </>}
      {tab === "Account" && <>
        <Text style={styles.section}>Courier account</Text>
        <Action label="Manage BazID" secondary onPress={() => open(BAZID_BASE + "/account")} />
        <Action label="Open Wallet" secondary onPress={() => open(walletUrl)} />
        <Action label="Help and support" secondary onPress={() => open(supportUrl)} />
        <Action label="Sign out" secondary onPress={() => void run(async () => {
          await signOutNative();
          clearSession();
        })} />
      </>}
    </ScrollView>
    <View style={styles.navigation} accessibilityRole="tablist">{tabs.map(item => (
      <Pressable key={item} accessibilityRole="tab" accessibilityState={{ selected: tab === item }} onPress={() => setTab(item)}
        style={[styles.tab, tab === item && styles.tabSelected]}>
        <Text style={styles.onDark}>{item}</Text>
      </Pressable>
    ))}</View>
  </SafeAreaView>;
}

function JobCard({ job, kind, busy, onAccept, onAdvance, onNavigate }: {
  job: Job; kind: JobView; busy: boolean; onAccept: () => void;
  onAdvance: (action: ReturnType<typeof actions>[number], pin: string) => Promise<void>;
  onNavigate: (point: LatLng) => void;
}) {
  const [pin, setPin] = useState("");
  const { value } = job;
  const title = job.kind === "food" ? job.value.restaurant.name : job.value.publicCode;
  const pickup = job.kind === "food" ? job.value.restaurant.name : job.value.pickup?.label;
  const dropoff = job.kind === "parcel" ? job.value.dropoff?.label : null;
  const available = kind === "Available";
  const next = kind === "Active" ? actions(job) : [];
  const pinAction = next.find(action => action.pinLength);
  const estimate = job.kind === "food" ? (job.value.pickupEtaSeconds ? Math.ceil(job.value.pickupEtaSeconds / 60) : null) : job.value.etaMinutes;
  return <View style={styles.card}>
    <View style={styles.row}>
      <Text style={styles.jobTitle}>{title}</Text>
      <Text style={styles.muted}>{available ? (job.kind === "food" ? "Food" : human(job.value.serviceLevel)) : human(value.status)}</Text>
    </View>
    {pickup && <Text style={styles.muted}>Pickup · {pickup}</Text>}
    {dropoff && <Text style={styles.muted}>Drop-off · {dropoff}</Text>}
    {value.pickupDistanceMeters != null && <Text style={styles.muted}>{(value.pickupDistanceMeters / 1000).toFixed(1)} km to pickup
      {job.kind === "food" && estimate != null ? " · " + estimate + " min to pickup" : ""}</Text>}
    {job.kind === "parcel" && estimate != null && <Text style={styles.muted}>Estimated delivery · {estimate} min</Text>}
    {value.economics && <Text style={styles.amount}>{formatMoney(value.economics.courierPayoutMinor, value.currency)}</Text>}
    {available && <Action label="Accept delivery" disabled={busy} onPress={onAccept} />}
    {kind === "Active" && <View style={styles.actions}>
      {value.pickup && <Action label="Pickup directions" secondary onPress={() => onNavigate(value.pickup!)} />}
      {value.dropoff && <Action label="Drop-off directions" secondary onPress={() => onNavigate(value.dropoff!)} />}
    </View>}
    {pinAction && <TextInput accessibilityLabel={pinAction.label + " code"} placeholder={pinAction.pinLength + "-digit code"}
      placeholderTextColor={color.muted} style={styles.input} keyboardType="number-pad" secureTextEntry value={pin}
      maxLength={pinAction.pinLength} onChangeText={text => setPin(text.replace(/\D/g, ""))} />}
    {next.map(action => <Action key={action.label} label={action.label} disabled={busy || (!!action.pinLength && pin.length !== action.pinLength)}
      onPress={() => { void onAdvance(action, pin); }} />)}
  </View>;
}

function Action({ label, onPress, disabled, secondary, selected }: {
  label: string; onPress: () => void; disabled?: boolean; secondary?: boolean; selected?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled, selected }} disabled={disabled}
    style={[styles.button, secondary && styles.secondary, disabled && styles.disabled]} onPress={onPress}>
    <Text style={[styles.onDark, secondary && styles.muted]}>{label}</Text>
  </Pressable>;
}

function Issue({ value }: { value: string }) {
  return value ? <Text accessibilityRole="alert" style={styles.error}>{value}</Text> : null;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: color.navy },
  center: { flex: 1 },
  auth: { flex: 1, justifyContent: "center", padding: 25, gap: 16 },
  title: { color: color.white, fontSize: 31, fontWeight: "800" },
  onDark: { color: color.white, fontWeight: "700", textAlign: "center" },
  mapArea: { flex: 5, minHeight: 158 },
  mapEmpty: { flex: 1, alignItems: "center", justifyContent: "center", paddingBottom: 40 },
  mapControls: { position: "absolute", right: 12, bottom: 14, alignItems: "flex-end", gap: 5 },
  mapTimestamp: { backgroundColor: color.white, color: color.ink, borderRadius: 8, padding: 6, fontSize: 12 },
  homeSheet: { flex: 4, backgroundColor: color.white, borderTopLeftRadius: 22, borderTopRightRadius: 22 },
  content: { flex: 1, backgroundColor: color.pale },
  contentInner: { padding: 16, gap: 12 },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  card: { backgroundColor: color.white, borderColor: "#D2DDF8", borderWidth: 1, borderRadius: 15, padding: 13, gap: 9 },
  section: { color: color.ink, fontSize: 22, fontWeight: "800" },
  jobTitle: { color: color.ink, fontSize: 17, fontWeight: "800" },
  muted: { color: color.muted, fontSize: 14 },
  amount: { color: color.ink, fontSize: 22, fontWeight: "800" },
  input: { color: color.ink, backgroundColor: color.pale, padding: 12, borderRadius: 10, fontSize: 16, minHeight: 44 },
  error: { color: color.danger, backgroundColor: "#FFE3E7", padding: 12, borderRadius: 10 },
  navigation: { flexDirection: "row", paddingHorizontal: 8, paddingTop: 7 },
  tab: { flex: 1, alignItems: "center", justifyContent: "center", minHeight: 46, padding: 5, borderRadius: 10 },
  tabSelected: { backgroundColor: color.blue },
  button: { backgroundColor: color.blue, borderRadius: 10, paddingVertical: 11, paddingHorizontal: 12, minHeight: 44, justifyContent: "center" },
  secondary: { backgroundColor: color.pale },
  disabled: { opacity: 0.55 },
});
