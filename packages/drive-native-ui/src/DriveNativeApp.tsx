import {createCampaignNotificationQueue} from '../../contracts/src/drive-campaign-notifications';
import {driveDialURL} from '../../contracts/src/drive-assistance';
import {shouldTrackDriverLocation} from './driver-tracking-policy';
import {driverVerificationBridge} from './driver-verification-bridge';
import {useTripRecorder} from './trip-recorder';
import {deviceSettings} from './device-settings';
import {createSupportNotificationQueue,supportNotice} from './support-notifications';
import {driverRegistrationUrl,logisticsRegistrationUrl,accountShareText,decodeDriveMessage} from './account-links';
import React, {useEffect, useRef, useState} from 'react';
import {speakAnnouncement,stopAnnouncementSpeech} from './announcement-speech';
import {AccessibilityInfo, AppState, Keyboard, useWindowDimensions, Appearance, StatusBar, Linking, Platform, PermissionsAndroid, Share, StyleSheet, Text, Pressable, View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {WebView, type WebViewMessageEvent} from 'react-native-webview';
import * as Location from 'expo-location';
import * as Haptics from 'expo-haptics';
import {GlassView,isGlassEffectAPIAvailable,isLiquidGlassAvailable} from 'expo-glass-effect';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import Constants from 'expo-constants';
import type {ApiClient, ApiRequestOptions} from '@bazaara/api-client';
import {allowedDriveRequest, trustedDrivePage, type DriveRole} from './drive-bridge-policy';
import {driveWebsiteDestination, driveWebsiteEntries} from '../../contracts/src/drive-website-links';
import {driveGlassNavigationAction, driveGlassNavigationPress, parseGlassNavigation, type GlassNavigation} from '../../contracts/src/drive-glass-navigation';
import DriveGlassNavigation from './DriveGlassNavigation';
type Props = {role:DriveRole; url:string; bazid:string; wallet:string; api:ApiClient; signIn:()=>Promise<unknown>; signOut:()=>Promise<unknown>; isSignedIn:()=>Promise<boolean>; tracking?:(enabled:boolean)=>Promise<unknown>; speak?:(text:string)=>Promise<unknown>; uploadDocument?:(type:string,expiresAt:string)=>Promise<unknown>};
Notifications.setNotificationHandler({handleNotification:async notification=>({shouldShowBanner:!['DriveCancellation','DriveCampaign'].includes(String(notification.request.content.data?.resourceType)),shouldShowList:true,shouldPlaySound:false,shouldSetBadge:false})});
const serial=(v:unknown)=>JSON.stringify(v).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
export default function DriveNativeApp(p:Props) {
  const dimensions=useWindowDimensions(),[keyboard,setKeyboard]=useState(false);
  const [reduceMotion,setReduceMotion]=useState(true),[reduceTransparency,setReduceTransparency]=useState(Platform.OS==='ios');
  useEffect(()=>{
    let mounted=true,motionChanged=false,transparencyChanged=false;
    const motion=AccessibilityInfo.addEventListener('reduceMotionChanged',value=>{motionChanged=true;setReduceMotion(value);});
    void AccessibilityInfo.isReduceMotionEnabled().then(value=>{if(mounted&&!motionChanged)setReduceMotion(value);}).catch(()=>{});
    const transparency=Platform.OS==='ios'?AccessibilityInfo.addEventListener('reduceTransparencyChanged',value=>{transparencyChanged=true;setReduceTransparency(value);}):null;
    if(Platform.OS==='ios')void AccessibilityInfo.isReduceTransparencyEnabled().then(value=>{if(mounted&&!transparencyChanged)setReduceTransparency(value);}).catch(()=>{});
    return()=>{mounted=false;motion.remove();transparency?.remove();};
  },[]);
  const [glassMenu,setGlassMenu]=useState<GlassNavigation|null>(null);
  const glassAvailable=Platform.OS==='ios'&&!reduceTransparency&&isGlassEffectAPIAvailable()&&isLiquidGlassAvailable();
  const nativeGlassNavigationAvailable=glassAvailable&&!keyboard&&dimensions.fontScale<=1.35;
  const nativeGlassNavigationPresented=nativeGlassNavigationAvailable&&glassMenu!==null;
  const viewport={fontScale:dimensions.fontScale,keyboard,reduceMotion,reduceTransparency,nativeGlassNavigationAvailable,nativeGlassNavigationPresented};
  const viewportScript='window.__DRIVE_VIEWPORT__='+serial(viewport)+';window.dispatchEvent(new Event("bazaara-drive:viewport"));true;';
  const [surface,setSurface]=useState(()=>{try{return SecureStore.getItem('drive-surface:'+p.role)|| (Appearance.getColorScheme()==='dark'?'#000000':'#ffffff');}catch{return Appearance.getColorScheme()==='dark'?'#000000':'#ffffff';}});
  const ref=useRef<WebView<object>>(null), mounted=useRef(true), active=useRef(new Set<string>());
  const syncReads=useRef(new Map<string,AbortController>());
  useEffect(()=>()=>{for(const c of syncReads.current.values())c.abort();syncReads.current.clear();},[]);
  const tripAudio=useTripRecorder(p.api,p.role,p.isSignedIn);
  const supportNavigation=useRef(createSupportNotificationQueue());
  const campaignNavigation=useRef(createCampaignNotificationQueue(p.role));
  const [failed,setFailed]=useState(false); const key='drive-push-registration-'+p.role;
  async function registerPush(request:boolean) {
    if (!await p.isSignedIn()) throw Error('Sign in before enabling notifications.');
    if(Platform.OS==='android'){await Notifications.setNotificationChannelAsync('drive-trips',{name:'Drive trips',importance:Notifications.AndroidImportance.HIGH});await Notifications.setNotificationChannelAsync('drive-promotions',{name:'Drive celebration updates',importance:Notifications.AndroidImportance.DEFAULT,sound:null});}
    let perm=await Notifications.getPermissionsAsync(); if(perm.status!=='granted'&&request)perm=await Notifications.requestPermissionsAsync();
    if(perm.status!=='granted') {if(request)throw Error('Allow notifications in device settings.');return;}
    const projectId=Constants.easConfig?.projectId??Constants.expoConfig?.extra?.eas?.projectId;
    if(typeof projectId!=='string') {if(request)throw Error('Notifications require a configured signed app build.');return;}
    const token=(await Notifications.getExpoPushTokenAsync({projectId})).data;
    const result=await p.api.post<{token:{id:string}}>('/v1/notifications/push-tokens',{token,platform:Platform.OS,deviceId:'drive:'+p.role});
    await SecureStore.setItemAsync(key,result.token.id); return {enabled:true};
  }
  useEffect(()=>{
    mounted.current=true;
    const open=(caseId:string)=>ref.current?.injectJavaScript(`window.dispatchEvent(new CustomEvent('bazaara-drive:support-open',{detail:${serial({kind:'case',caseId})}}));true;`);
    const response=(value:Notifications.NotificationResponse,initial=false)=>{
      if(value.actionIdentifier!==Notifications.DEFAULT_ACTION_IDENTIFIER)return;
      const campaign=campaignNavigation.current.accept(value.notification.request.content.data,value.notification.request.identifier,initial);
      if(campaign){if(campaign.ready)ref.current?.injectJavaScript(`window.dispatchEvent(new CustomEvent('bazaara-drive:campaign-open',{detail:${serial(campaign.target)}}));true;`);void Notifications.clearLastNotificationResponseAsync().catch(()=>undefined);return;}
      const accepted=supportNavigation.current.accept(value.notification.request.content.data,value.notification.request.identifier,initial);
      if(!accepted)return;if(accepted.ready)open(accepted.target.caseId);
      void Notifications.clearLastNotificationResponseAsync().catch(()=>undefined);
    };
    const subscription=Notifications.addNotificationReceivedListener(notification=>{
      if(notification.request.content.data?.resourceType==='DriveCancellation')ref.current?.injectJavaScript("window.dispatchEvent(new Event('bazaara-drive:notification-refresh'));true;");
      if(supportNotice(notification.request.content.data))ref.current?.injectJavaScript("window.dispatchEvent(new Event('bazaara-drive:support-refresh'));true;");
    });
    const taps=Notifications.addNotificationResponseReceivedListener(value=>response(value));
    void Notifications.getLastNotificationResponseAsync().then(value=>{if(value&&mounted.current)response(value,true);}).catch(()=>undefined);
    void registerPush(false).catch(()=>undefined);
    return()=>{mounted.current=false;supportNavigation.current.pause();campaignNavigation.current.pause();subscription.remove();taps.remove();};
  },[]);
  useEffect(()=>{const sub=AppState.addEventListener('change',state=>{if(state!=='active')void stopAnnouncementSpeech();ref.current?.injectJavaScript("window.__DRIVE_FOREGROUND__="+(state==='active')+";window.dispatchEvent(new CustomEvent('bazaara-drive:audio-visibility',{detail:{active:"+(state==='active'?'true':'false')+"}}));true;");});return()=>{sub.remove();void stopAnnouncementSpeech();};},[]);
  useEffect(()=>{ref.current?.injectJavaScript(viewportScript);},[viewportScript,dimensions.width,dimensions.height]);
  useEffect(()=>{const show=Keyboard.addListener('keyboardDidShow',()=>setKeyboard(true)),hide=Keyboard.addListener('keyboardDidHide',()=>setKeyboard(false));return()=>{show.remove();hide.remove();};},[]);
  async function handle(e:WebViewMessageEvent) {
    if(!trustedDrivePage(e.nativeEvent.url,p.url))return;
    const m=decodeDriveMessage(e.nativeEvent.data);
    if(m?.action===driveGlassNavigationAction){
      setGlassMenu(nativeGlassNavigationAvailable?parseGlassNavigation(m.menu,p.role):null);
      return;
    }
    if(!m||typeof m.id!=='string'||m.id.length>100||active.current.has(m.id))return;
    const id=m.id;active.current.add(id);
    try {
      let data:unknown;
      const device=await deviceSettings(m,async()=>{if(!await p.isSignedIn())throw Error('Sign in to connect device data.');const me=await p.api.get<{user:{id:string}}>('/v1/drive/account');return p.role+':'+me.user.id;},p.api,p.role);
      if(device.handled){if(m.action==='permissionRequest'&&m.permission==='notifications')await registerPush(false);if(mounted.current)ref.current?.injectJavaScript(`window.__driveReply?.(${serial({id,data:device.data})});true;`);return;}
      const verification=await driverVerificationBridge(m,p,Linking.openURL);
      if(verification.handled)data=verification.data;
      else switch(m.action) {case 'syncCancel': {if(typeof m.requestId==='string')syncReads.current.get(m.requestId)?.abort();data={cancelled:true};break;}case 'syncPoll': {const topics=Array.isArray(m.topics)?m.topics:[];if(!topics.length||topics.length>24||topics.some((t:unknown)=>typeof t!=='string'||!/^[-a-z.]{1,80}$/.test(t)))throw Error('Invalid update topics.');const syncController=new AbortController();syncReads.current.set(m.id,syncController);try{data=await p.api.get('/v1/sync/changes',{query:{topics:topics.join(','),after:typeof m.after==='string'?m.after.slice(0,160):'',wait:8000},maxRetries:0,signal:syncController.signal});}finally{syncReads.current.delete(m.id);}break;}
        case 'api': {
          if(!allowedDriveRequest(m.path,m.method,p.role))throw Error('This Drive request is not permitted.');
          if(m.key!==undefined&&(typeof m.key!=='string'||m.key.length>160))throw Error('Invalid request key.');
          const isRead=m.method==='GET';
          const controller=isRead?new AbortController():undefined;
          if(controller)syncReads.current.set(m.id,controller);
          try {
            data=await p.api.request(m.path,{method:m.method as ApiRequestOptions['method'],body:m.body,idempotencyKey:m.key as string|undefined,cache:'no-store',signal:controller?.signal});
          } finally {
            if(controller)syncReads.current.delete(m.id);
          }
          break;
        }
        case 'themeHaptic': {
          if(!reduceMotion&&AppState.currentState==='active')await Haptics.selectionAsync();
          data={handled:true};break;
        }
        case 'themeSurface':if(!['#000000','#101919','#ffffff'].includes(String(m.color)))throw Error('Invalid theme surface.');setSurface(String(m.color));StatusBar.setBarStyle(m.color==='#ffffff'?'dark-content':'light-content');await SecureStore.setItemAsync('drive-surface:'+p.role,String(m.color));data={saved:true};break;
        case 'tripAudioStatus':data={recording:tripAudio.recording,status:tripAudio.status,rideId:tripAudio.rideId,pending:tripAudio.pending};break;
        case 'tripAudioStart':if(typeof m.rideId!=='string'||m.rideId.length>120)throw Error('Invalid trip.');await tripAudio.start(m.rideId);data={started:true};break;
        case 'tripAudioStop':await tripAudio.stop();data={stopped:true};break;
        case 'cameraPermission': {
          if(Platform.OS==='android'&&await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.CAMERA)!==PermissionsAndroid.RESULTS.GRANTED)throw Error('Allow camera access in phone settings to take your selfie. If the permission is missing from this development APK, rebuild it with the updated app configuration.');
          data={granted:true};break;
        }
        case 'location': {
          if((await Location.requestForegroundPermissionsAsync()).status!=='granted')throw Error(p.role==='DRIVER'?'Location required.':'Allow location access or choose a point on the map.');
          const loc=await Location.getCurrentPositionAsync({accuracy:Location.Accuracy.High});
          if(loc.coords.accuracy==null)throw Error('A precise GPS location is required.');
          data={label:'Current location',latitude:loc.coords.latitude,longitude:loc.coords.longitude,accuracyMeters:loc.coords.accuracy,recordedAt:new Date(loc.timestamp).toISOString(),mocked:loc.mocked??false};break;
        }
        case 'signin': data=await p.signIn();break;
        case 'signout': {
          supportNavigation.current.reset();campaignNavigation.current.reset();await tripAudio.stop();await p.tracking?.(false);const tokenId=await SecureStore.getItemAsync(key);
          if(tokenId)await p.api.delete('/v1/notifications/push-tokens/'+encodeURIComponent(tokenId)).catch(()=>undefined);
          await SecureStore.deleteItemAsync(key);data=await p.signOut();break;
        }
        case 'tracking': {
          if(p.role!=='DRIVER'||!p.tracking||typeof m.enabled!=='boolean')throw Error('Driver tracking is unavailable.');
          if(m.enabled){const d=await p.api.get<{profile:null|{userId:string;approvalStatus:string;availability:string}}>('/v1/drive/driver/profile');const current=d.profile?.approvalStatus==='APPROVED'&&d.profile.availability==='ONLINE'?null:await p.api.get<{ride:null|{driverUserId:string|null;status:string}}>('/v1/drive/driver/rides/current');if(!shouldTrackDriverLocation(d.profile,current?.ride??null))throw Error('Tracking requires approved online availability or your current active trip.');}
          data=await p.tracking(m.enabled);break;
        }
        case 'assistanceDial': {const url=driveDialURL(m.number);if(!url)throw Error('Invalid assistance phone number.');await Linking.openURL(url);data={dialerOpened:true};break;}
        case 'announcementSpeak': {
          if(typeof m.text!=='string'||!m.text.trim()||m.text.length>350||typeof m.volume!=='number'||!Number.isFinite(m.volume)||m.volume<0||m.volume>1)throw Error('Invalid Drive announcement.');
          data=await speakAnnouncement(m.text,m.volume);break;
        }
        case 'announcementStop':data=await stopAnnouncementSpeech();break;
        case 'speak':if(p.role!=='DRIVER'||!p.speak||typeof m.text!=='string'||m.text.length>300)throw Error('Invalid navigation instruction.');data=await p.speak(m.text);break;
        case 'website': {
          if (typeof m.document !== 'string' || !driveWebsiteEntries(p.role).some(([id]) => id === m.document))
            throw Error('Invalid Drive website destination.');
          const response = await p.api.get<{ links: Record<string, string | null> }>('/v1/drive/website-links', {
            query: { role: p.role }, cache: 'no-store',
          });
          const target = driveWebsiteDestination(response.links[m.document], __DEV__);
          if (!target) throw Error('This Drive website destination is unavailable.');
          const url = new URL(target);
          if (__DEV__ && ['localhost','127.0.0.1'].includes(url.hostname) && new URL(p.url).hostname === '10.0.2.2')
            url.hostname = '10.0.2.2';
          await Linking.openURL(url.href);
          data = { opened: true };
          break;
        }
        case 'external': {
          if(!['BAZID','WALLET','DRIVER','LOGISTICS'].includes(String(m.service))||typeof m.path!=='string'||!m.path.startsWith('/')||m.path.startsWith('//')||/\\|\.\.|%2f|%5c|%2e/i.test(m.path))throw Error('Invalid service link.');
          if(['DRIVER','LOGISTICS'].includes(String(m.service))&&m.path!=='/')throw Error('Invalid Driver link.');
          if(m.service==='DRIVER'||m.service==='LOGISTICS'){try{await Linking.openURL(m.service==='DRIVER'?'bazaara-drive-driver://':'bazaara-courier://');data={opened:true};break;}catch{}}
          if(m.service==='DRIVER'||m.service==='LOGISTICS'){const links=await p.api.get<{links:Record<string,string|null>}>('/v1/drive/website-links');const target=links.links[m.service==='DRIVER'?'driver':'logistics'];if(target){const parsed=new URL(target);if(parsed.protocol!=='https:'||parsed.username||parsed.password)throw Error('Invalid application download website.');data=await Linking.openURL(target);break;}}
          const base=m.service==='LOGISTICS'?logisticsRegistrationUrl(p.url,process.env.EXPO_PUBLIC_LOGISTICS_COURIER_WEB_BASE_URL):m.service==='DRIVER'?driverRegistrationUrl(p.url,process.env.EXPO_PUBLIC_DRIVE_DRIVER_WEB_BASE_URL):m.service==='BAZID'?p.bazid:p.wallet,u=new URL(m.path,base);if(u.origin!==new URL(base).origin)throw Error('Invalid service origin.');data=await Linking.openURL(u.href);break;
        }
        case 'accountShareText':data=await Share.share({title:'Drive ride records',message:accountShareText(m.text)});break;
        case 'share': {
          if(typeof m.url!=='string')throw Error('Invalid trip link.');const u=new URL(m.url);if(u.origin!==new URL(p.url).origin||u.pathname!=='/share'||!u.hash)throw Error('Invalid trip link.');
          data=await Share.share({title:'Bazaara Drive trip',message:u.href,url:u.href});break;
        }
        case 'navigate': {
          if(p.role!=='DRIVER'||typeof m.latitude!=='number'||typeof m.longitude!=='number'||!Number.isFinite(m.latitude)||!Number.isFinite(m.longitude)||Math.abs(m.latitude)>90||Math.abs(m.longitude)>180)throw Error('Invalid navigation target.');
          const q=`${m.latitude},${m.longitude}`;const target=m.app==='GOOGLE_MAPS'?`https://www.google.com/maps/dir/?api=1&destination=${q}&travelmode=driving`:Platform.OS==='ios'?`https://maps.apple.com/?daddr=${q}&dirflg=d`:`geo:0,0?q=${q}`;
          data=await Linking.openURL(target);break;
        }
        case 'uploadDocument': {
          if(p.role!=='DRIVER'||!p.uploadDocument||!['DRIVER_LICENCE','VEHICLE_INSURANCE','VEHICLE_INSPECTION'].includes(String(m.type))||typeof m.expiresAt!=='string'||!Number.isFinite(Date.parse(m.expiresAt))||Date.parse(m.expiresAt)<=Date.now())throw Error('Invalid document submission.');
          data=await p.uploadDocument(String(m.type),m.expiresAt);break;
        }
        case 'supportReady': {
          if(typeof m.accountId!=='string'||!await p.isSignedIn())throw Error('Sign in to open Drive support.');
          const current=await p.api.get<{user:{id:string}}>('/v1/drive/account');
          if(current.user.id!==m.accountId){supportNavigation.current.pause();throw Error('The Drive account has changed. Reload the app.');}
          data={targets:supportNavigation.current.ready(m.accountId)};break;
        }
        case 'campaignReady': {
          if(typeof m.accountId!=='string'||!await p.isSignedIn())throw Error('Sign in to read Drive updates.');
          const current=await p.api.get<{user:{id:string}}>('/v1/drive/account');
          if(current.user.id!==m.accountId){campaignNavigation.current.pause();throw Error('The Drive account has changed.');}
          data={targets:campaignNavigation.current.ready(m.accountId)};break;
        }
        case 'campaignOpened':campaignNavigation.current.opened(m.notificationId);data={opened:true};break;
        case 'supportOpened':supportNavigation.current.opened(m.caseId);data={opened:true};break;
        case 'notificationPermission':data=await registerPush(true);break;
        default:throw Error('Unknown Drive action.');
      }
      if(mounted.current)ref.current?.injectJavaScript(`window.__driveReply?.(${serial({id,data})});true;`);
    } catch(error) {
      const err=error as Error&{status?:number};if(mounted.current)ref.current?.injectJavaScript(`window.__driveReply?.(${serial({id,error:err.message||'Unable to complete the request.',status:err.status})});true;`);
    } finally {active.current.delete(id);}
  }
  const dark=surface!=='#ffffff';
  const navigateFromGlass=(key:GlassNavigation['items'][number]['key'])=>{
    ref.current?.injectJavaScript(`window.dispatchEvent(new CustomEvent(${serial(driveGlassNavigationPress)},{detail:${serial(key)}}));true;`);
  };
  const retry=<Pressable accessibilityRole="button" onPress={()=>setFailed(false)} style={styles.button}><Text style={styles.white}>Try again</Text></Pressable>;
  const recovery=<><Text style={[styles.title,dark&&styles.white]}>Cannot reach Drive</Text><Text style={dark&&styles.white}>Check your connection and try again.</Text>{retry}</>;
  return <SafeAreaView style={[styles.root,{backgroundColor:surface}]}>{failed?<View style={styles.error}>{glassAvailable
    ? <GlassView style={styles.recovery} colorScheme={dark?'dark':'light'} glassEffectStyle="regular">{recovery}</GlassView>
    : <View style={styles.recovery}>{recovery}</View>}</View>:<View style={styles.web}><WebView<object> ref={ref} webviewDebuggingEnabled={__DEV__} source={{uri:p.url}} style={[styles.web,{backgroundColor:surface}]} textZoom={100} contentInsetAdjustmentBehavior="never" automaticallyAdjustContentInsets={false} onLoadEnd={()=>ref.current?.injectJavaScript(viewportScript)} onLoadStart={()=>{setGlassMenu(null);supportNavigation.current.pause();campaignNavigation.current.pause();}} onMessage={e=>void handle(e)} onShouldStartLoadWithRequest={r=>trustedDrivePage(r.url,p.url)} injectedJavaScriptBeforeContentLoaded={viewportScript+'window.__DRIVE_NATIVE__=true;window.__DRIVE_FOREGROUND__='+(AppState.currentState==='active')+';true;'} onError={()=>setFailed(true)} onHttpError={e=>{if(e.nativeEvent.statusCode>=400)setFailed(true);}} allowFileAccess={false} mixedContentMode="never" thirdPartyCookiesEnabled={false} cacheEnabled={false} allowsInlineMediaPlayback mediaCapturePermissionGrantType="grantIfSameHostElsePrompt" mediaPlaybackRequiresUserAction={false} javaScriptCanOpenWindowsAutomatically={false} setSupportMultipleWindows={false}/>
    {nativeGlassNavigationPresented&&glassMenu&&<DriveGlassNavigation menu={glassMenu} role={p.role} dark={dark} reduceMotion={reduceMotion} onNavigate={navigateFromGlass}/>}
  </View>}</SafeAreaView>;
}
const styles=StyleSheet.create({root:{flex:1,backgroundColor:'#fff'},web:{flex:1},error:{flex:1,justifyContent:'center',alignItems:'center',padding:16},recovery:{gap:16,padding:24,alignItems:'center',borderRadius:28,maxWidth:400},title:{fontSize:24,fontWeight:'700',color:'#08163a'},button:{padding:16,borderRadius:14,backgroundColor:'#075bff'},white:{color:'#fff',fontWeight:'700'}});
