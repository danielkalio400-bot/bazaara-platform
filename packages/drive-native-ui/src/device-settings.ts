import {File,Paths} from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type {ApiClient} from '@bazaara/api-client';
import {AccessibilityInfo,Linking,PermissionsAndroid,Platform} from 'react-native';
import * as Calendar from 'expo-calendar/legacy';
import * as Contacts from 'expo-contacts/legacy';
import {Camera} from 'expo-camera';
import {AudioModule} from 'expo-audio';
import * as Haptics from 'expo-haptics';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
export type DeviceMessage=Record<string,unknown>;
const status=(v:{status:string;canAskAgain?:boolean})=>({status:v.status,canAskAgain:v.canAskAgain});
export function calendarIds(value:unknown){if(!Array.isArray(value)||value.length>100||value.some(id=>typeof id!=='string'||id.length>200))throw Error('Choose valid calendars.');return [...new Set(value)] as string[];}
export async function deviceSettings(message:DeviceMessage,scope:()=>Promise<string>,api:ApiClient,role:'RIDER'|'DRIVER'){
 const action=message.action;
 if(action==='themeHaptic'){if(!await AccessibilityInfo.isReduceMotionEnabled())await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);return{handled:true,data:{played:true}};}
 if(action==='openPermissionSettings'){await Linking.openSettings();return{handled:true,data:{opened:true}};}
 if(action==='website'){
  if(!['terms','privacy','accessibility','acknowledgements','driver','logistics'].includes(String(message.document)))throw Error('Invalid website document.');
  const value=await api.get<{links:Record<string,string|null>}>('/v1/drive/website-links'),raw=value.links[String(message.document)];if(!raw)throw Error('The Bazaara website link is not configured.');const url=new URL(raw);if(url.protocol!=='https:'&&!(url.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(url.hostname))||url.username||url.password)throw Error('Invalid Bazaara website link.');await Linking.openURL(url.href);return{handled:true,data:{opened:true}};
 }
 if(action==='exportDriveData'){
  await scope();if(!await Sharing.isAvailableAsync())throw Error('File sharing is unavailable on this device.');const parts:any[]=[];let cursor:string|undefined,before:string|undefined;
  do{const params=new URLSearchParams({role,...(cursor?{cursor}:{}),...(before?{before}:{})});const result=await api.get<any>('/v1/drive/privacy/export?'+params.toString());parts.push(result);cursor=result.nextCursor??undefined;before=result.before;if(parts.length>1000)throw Error('Request an assisted data export through Support.');}while(cursor);
  const content={...parts[0],exportedAt:new Date().toISOString(),rides:parts.flatMap(p=>p.rides)};delete content.nextCursor;const file=new File(Paths.cache,'Bazaara-Drive-data-'+Date.now()+'.json');file.create();try{await file.write(JSON.stringify(content,null,2));await Sharing.shareAsync(file.uri,{mimeType:'application/json',UTI:'public.json',dialogTitle:'Save your Bazaara Drive data'});}finally{try{file.delete();}catch{}}return{handled:true,data:{shared:true}};
 }
 if(action==='permissionsStatus'){
  const [location,camera,microphone,contacts,calendar,notifications]=await Promise.all([Location.getForegroundPermissionsAsync(),Camera.getCameraPermissionsAsync(),AudioModule.getRecordingPermissionsAsync(),Contacts.getPermissionsAsync(),Calendar.getCalendarPermissionsAsync(),Notifications.getPermissionsAsync()]);
  let detail='While using the app';if(Platform.OS==='android'&&location.status==='granted')detail=await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION)?'Precise · while using the app':'Approximate · while using the app';
  return{handled:true,data:{location:{...status(location),detail},camera:status(camera),microphone:status(microphone),contacts:status(contacts),calendar:status(calendar),notifications:status(notifications)}};
 }
 if(action==='permissionRequest'){
  const functions:Record<string,()=>Promise<unknown>>={location:Location.requestForegroundPermissionsAsync,camera:Camera.requestCameraPermissionsAsync,microphone:AudioModule.requestRecordingPermissionsAsync,contacts:Contacts.requestPermissionsAsync,calendar:Calendar.requestCalendarPermissionsAsync,notifications:Notifications.requestPermissionsAsync};
  if(typeof message.permission!=='string'||!functions[message.permission])throw Error('Unknown permission.');return{handled:true,data:await functions[message.permission]!()};
 }
 if(action==='contactPick'){
  await scope();const selected=await Contacts.presentContactPickerAsync();
  return{handled:true,data:selected?{firstName:selected.firstName??selected.name??'',lastName:selected.lastName??'',phones:(selected.phoneNumbers??[]).map(p=>p.number).filter(Boolean)}:null};
 }
 if(['calendarConnection','calendarSelect','calendarEvents'].includes(String(action))){
  const key='drive-calendars:'+await scope();
  let permission=await Calendar.getCalendarPermissionsAsync();
  if(action==='calendarConnection'&&message.request===true&&permission.status!=='granted')permission=await Calendar.requestCalendarPermissionsAsync();
  if(permission.status!=='granted'){
   if(action==='calendarSelect'&&Array.isArray(message.ids)&&!message.ids.length)await SecureStore.deleteItemAsync(key);
   return{handled:true,data:action==='calendarEvents'?{events:[]}:{connected:false,permission:permission.status,calendars:[]}};
  }
  const calendars=await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
  let selected:string[]=[];try{selected=calendarIds(JSON.parse(await SecureStore.getItemAsync(key)||'[]')).filter(id=>calendars.some(c=>c.id===id));}catch{}
  if(action==='calendarSelect'){selected=calendarIds(message.ids);if(selected.some(id=>!calendars.some(c=>c.id===id)))throw Error('A selected calendar is no longer on this phone.');if(selected.length)await SecureStore.setItemAsync(key,JSON.stringify(selected));else await SecureStore.deleteItemAsync(key);}
  if(action==='calendarEvents'){
   const now=new Date(),end=new Date(+now+30*86400000);const rows=selected.length?await Calendar.getEventsAsync(selected,now,end):[];
   return{handled:true,data:{events:rows.filter(e=>e.location?.trim()&&new Date(e.startDate).getTime()>=+now).sort((a,b)=>+new Date(a.startDate)-+new Date(b.startDate)).slice(0,100).map(e=>({id:e.id+':'+String(e.startDate),title:(e.title||'Calendar event').slice(0,200),startsAt:new Date(e.startDate).toISOString(),location:e.location!.slice(0,500)}))}};
  }
  return{handled:true,data:{connected:selected.length>0,permission:permission.status,calendars:calendars.map(c=>({id:c.id,title:c.title,color:c.color,selected:selected.includes(c.id)}))}};
 }
 return{handled:false};
}
