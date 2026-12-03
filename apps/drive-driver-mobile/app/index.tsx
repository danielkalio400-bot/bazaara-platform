import { NativeAppearance } from "../../../packages/app-shell/src/NativeAppearance";
import DriveNativeApp from '@bazaara/drive-native-ui';
import {appApi} from '../src/lib/api';
import {signInWithBazId,signOutNative,isSignedIn} from '../src/lib/auth';
import {BAZID_BASE} from '../src/lib/config';
import {speakAnnouncement} from '../../../packages/drive-native-ui/src/announcement-speech';
import * as DocumentPicker from 'expo-document-picker';
import {startDriverTracking,stopDriverTracking} from '../src/lib/location-task';
async function uploadDocument(type:string,expiresAt:string){
 const result=await DocumentPicker.getDocumentAsync({type:['application/pdf','image/jpeg','image/png','image/webp'],copyToCacheDirectory:true,multiple:false});
 if(result.canceled)throw Error('Document selection cancelled.');const file=result.assets[0];if(!file||!file.size||file.size>10485760)throw Error('Choose a document no larger than 10 MB.');
 const contentType=file.mimeType??'application/pdf';if(!['application/pdf','image/jpeg','image/png','image/webp'].includes(contentType))throw Error('Choose a PDF or supported image.');
 const u=await appApi.post<{asset:{id:string};upload:{url:string;headers?:Record<string,string>}}>('/v1/media/uploads',{contentType,byteSize:file.size,visibility:'PRIVATE'});
 const blob=await (await fetch(file.uri)).blob();if(!(await fetch(u.upload.url,{method:'PUT',headers:u.upload.headers,body:blob})).ok)throw Error('Upload failed.');
 await appApi.post('/v1/media/'+u.asset.id+'/complete',{});return appApi.post('/v1/drive/driver/documents',{type,assetId:u.asset.id,expiresAt});
}

export default function Drive(){return <NativeAppearance app="drive-driver"><DriveNativeApp role="DRIVER" url={process.env.EXPO_PUBLIC_DRIVE_DRIVER_WEB_BASE_URL||'http://10.0.2.2:3057'} bazid={BAZID_BASE} wallet={process.env.EXPO_PUBLIC_PAY_WEB_BASE_URL||'http://10.0.2.2:3010'} api={appApi} signIn={signInWithBazId} signOut={signOutNative} isSignedIn={isSignedIn} tracking={enabled=>enabled?startDriverTracking():stopDriverTracking()} speak={text=>speakAnnouncement(text,1)} uploadDocument={uploadDocument}/></NativeAppearance>;}
