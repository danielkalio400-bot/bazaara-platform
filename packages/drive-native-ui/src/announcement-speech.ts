import type * as ExpoSpeech from 'expo-speech';
import {requireOptionalNativeModule} from 'expo';
import {AppState,Platform} from 'react-native';
import {createOptionalSpeechController} from './speech-controller';

// An older installed development client can open Drive without ExpoSpeech.
// The JavaScript wrapper is required only after the native capability is present.
const speech=createOptionalSpeechController({
 hasNativeSpeech:()=>Platform.OS==='web'||Boolean(requireOptionalNativeModule('ExpoSpeech')),
 loadSpeech:()=>require('expo-speech') as typeof ExpoSpeech,
 getAppState:()=>AppState.currentState ?? null,
});
export async function stopAnnouncementSpeech(){await speech.stop();}
export async function speakAnnouncement(text:string,volume:number){await speech.speak(text,volume);}
export function announcementSpeechAvailable(){return speech.isAvailable();}
