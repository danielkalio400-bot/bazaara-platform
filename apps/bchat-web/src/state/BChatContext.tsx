'use client';
import {createContext,useContext} from 'react';
import type {SocialUser} from '@bazaara/social-ui';
import type {Preferences,Contact,Conversation,Update,Channel,Community,Call,ChatPreferences} from "../../../../packages/bchat-core/src/index";
export type Tab='chats'|'updates'|'communities'|'calls'|'settings';
export type UserState={prefs:Preferences;contacts:Contact[];chats:Record<string,ChatPreferences>;statusMuted:string[];channelMuted:string[];callHidden:string[]};
export type Route={tab:Tab;chat?:string;section?:string;channel?:string;community?:string;invite?:string;activity?:'games';message?:string};
export type Context={
 user:SocialUser;data:UserState;conversations:Conversation[];statuses:Update[];channels:Channel[];communities:Community[];calls:Call[];
 route:Route;go:(route:Route)=>void;refresh:()=>Promise<void>;run:(fn:()=>Promise<unknown>,success?:string)=>Promise<boolean>;
 savePrefs:(prefs:Partial<Preferences>)=>Promise<void>;notice:(text:string)=>void;busy:boolean;
 openPeople:(mode:'chat'|'group'|'broadcast'|'contacts')=>void;startCall:(conversation:Conversation,mode:'audio'|'video')=>void;
};
export const BChatContext=createContext<Context|null>(null);
export function useBChat(){const c=useContext(BChatContext);if(!c)throw Error('BChat context missing');return c;}
