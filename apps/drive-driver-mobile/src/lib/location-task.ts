import {createTrackingControl,shouldTrackDriverLocation} from './tracking-control';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import * as SecureStore from 'expo-secure-store';
import { appApi } from './api';
import { isSignedIn } from './auth';
const TASK = 'bazaara-drive-driver-location-v1', ENABLED = 'drive-background-location-enabled';
TaskManager.defineTask<{ locations: Location.LocationObject[] }>(TASK, async ({ data, error }) => {
  if (error || !data) return;
  try {
    if (await SecureStore.getItemAsync(ENABLED) !== 'true' || !await isSignedIn()) { await stopDriverTracking(); return; }
    const result = await appApi.get<{ profile: null | { userId:string; approvalStatus: string; availability: string } }>('/v1/drive/driver/profile');
    const current=result.profile?.approvalStatus==='APPROVED'&&result.profile.availability==='ONLINE'?null:await appApi.get<{ride:null|{driverUserId:string|null;status:string}}>('/v1/drive/driver/rides/current');
    if(!shouldTrackDriverLocation(result.profile,current?.ride??null)){await stopDriverTracking();return;}
    const sample = data.locations.filter(l => Date.now() - l.timestamp <= 30000 && l.timestamp <= Date.now() + 5000).sort((a, b) => b.timestamp - a.timestamp)[0];
    if (!sample) return;
    if(await SecureStore.getItemAsync(ENABLED)!=='true'||!await isSignedIn())return;
    await appApi.post('/v1/drive/driver/location', { latitude: sample.coords.latitude, longitude: sample.coords.longitude, accuracyMeters: sample.coords.accuracy ?? undefined, recordedAt: new Date(sample.timestamp).toISOString(), mocked: sample.mocked ?? false });
  } catch { /* A later fresh sample retries; never replay cached coordinates. */ }
});
const control=createTrackingControl({
 permissions:async()=>await TaskManager.isAvailableAsync()&&(await Location.requestForegroundPermissionsAsync()).status==='granted'&&(await Location.requestBackgroundPermissionsAsync()).status==='granted',
 disable:async()=>{await SecureStore.deleteItemAsync(ENABLED);if(await Location.hasStartedLocationUpdatesAsync(TASK))await Location.stopLocationUpdatesAsync(TASK);},
 enable:async()=>{await SecureStore.setItemAsync(ENABLED,'true');if(!await Location.hasStartedLocationUpdatesAsync(TASK))await Location.startLocationUpdatesAsync(TASK,{accuracy:Location.Accuracy.High,timeInterval:15000,distanceInterval:20,pausesUpdatesAutomatically:false,showsBackgroundLocationIndicator:true,foregroundService:{notificationTitle:'Drive Driver location is active',notificationBody:'Location supports online availability and your active trip. Use Drive to manage availability.',killServiceOnDestroy:false}});},
});
export async function stopDriverTracking(){await control.stop();}
export async function startDriverTracking():Promise<'BACKGROUND'|'FOREGROUND_ONLY'>{return control.start();}
