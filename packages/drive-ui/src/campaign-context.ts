import {api} from './client';
// Ephemeral selected pickup only. Never prompts for location or persists coordinates.
let selected:{latitude:number;longitude:number;at:number}|null=null;
export function setCampaignPickup(point:{latitude:number;longitude:number}|null){selected=point?{latitude:point.latitude,longitude:point.longitude,at:Date.now()}:null;}
export function campaignPickup(){return selected&&Date.now()-selected.at<300000?{latitude:selected.latitude,longitude:selected.longitude}:undefined;}
export function readCampaigns<T>(role:string,popup=false):Promise<T>{return api<T>('/v1/drive/campaigns/eligible','POST',{role,surface:popup?'POPUP':'INBOX',point:role==='RIDER'?campaignPickup():undefined});}
