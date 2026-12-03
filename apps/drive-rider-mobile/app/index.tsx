import { NativeAppearance } from "../../../packages/app-shell/src/NativeAppearance";
import DriveNativeApp from '@bazaara/drive-native-ui';
import {appApi} from '../src/lib/api';
import {signInWithBazId,signOutNative,isSignedIn} from '../src/lib/auth';
import {BAZID_BASE} from '../src/lib/config';

export default function Drive(){return <NativeAppearance app="drive"><DriveNativeApp role="RIDER" url={process.env.EXPO_PUBLIC_DRIVE_WEB_BASE_URL||'http://10.0.2.2:3009'} bazid={BAZID_BASE} wallet={process.env.EXPO_PUBLIC_PAY_WEB_BASE_URL||'http://10.0.2.2:3010'} api={appApi} signIn={signInWithBazId} signOut={signOutNative} isSignedIn={isSignedIn} /></NativeAppearance>;}
