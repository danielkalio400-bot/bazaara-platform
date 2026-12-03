export type Audience = 'everyone' | 'contacts' | 'nobody';
export type ChatPreferences = {
  archived?: boolean; pinned?: boolean; favorite?: boolean; unread?: boolean;
  muteUntil?: number; wallpaper?: string; folder?: string; clearedBefore?: string;
  hiddenMessages?: string[]; stars?: string[]; draft?: string; notify?: 'all' | 'highlights'; mentionAll?: boolean;
};
export type Preferences = {
  lastSeen: Audience; online: 'everyone' | 'same'; photo: Audience; about: Audience;
  groups: 'everyone' | 'contacts'; readReceipts: boolean;
  statusAudience: 'contacts' | 'except' | 'only'; statusContacts: string[];
  spamFiltering:boolean; silenceUnknown: boolean; strict: boolean; disableLinkPreviews: boolean; protectIP: boolean;
  defaultTimer: 0 | 86400 | 604800 | 7776000;
  theme: 'system' | 'light' | 'dark'; accent: 'bazaara' | 'classic'; fontSize: 'small' | 'medium' | 'large';
  enterSend: boolean; spellcheck: boolean; animations: boolean; keepArchived: boolean;
  desktopNotifications: boolean; notificationPreview: boolean; sounds: boolean;
  groupNotifications: 'all' | 'highlights'; callSounds: boolean;
  autoImages: boolean; autoVideo: boolean; autoAudio: boolean; autoDocuments: boolean;
  uploadQuality: 'standard' | 'original'; lessCallData: boolean;
  dateLocale: string; wallpaper: string;
};
export const DEFAULT_PREFS: Preferences = {
  lastSeen:'contacts', online:'same', photo:'contacts', about:'contacts', groups:'contacts',
  readReceipts:true, statusAudience:'contacts', statusContacts:[], silenceUnknown:false,
  spamFiltering:true, strict:false, disableLinkPreviews:false, protectIP:false, defaultTimer:0,
  theme:'dark', accent:'bazaara', fontSize:'medium', enterSend:true, spellcheck:true,
  animations:true, keepArchived:true, desktopNotifications:false, notificationPreview:false,
  sounds:true, groupNotifications:'all', callSounds:true,
  autoImages:true, autoVideo:false, autoAudio:false, autoDocuments:false,
  uploadQuality:'original', lessCallData:false, dateLocale:'en-NG', wallpaper:'doodle',
};
export type Contact = { id:string; userId?:string; name:string; handle?:string; phone?:string; email?:string; notes?:string; favorite?:boolean };
export type Member = { id:string; displayName:string|null; socialProfile?:{handle:string}|null; avatar?:string|null; about?:string; online?:boolean; lastSeen?:string|null };
export type GroupInfo = {
  type:'direct'|'group'|'announcement'; name:string; description:string; creatorId:string;
  admins:string[]; editInfo:'all'|'admins'; sendMessages:'all'|'admins';
  approveMembers:boolean; inviteToken:string|null; disappearing:number;
  advancedPrivacy:boolean; communityId?:string; memberTags?:Record<string,string>; avatarAssetId?:string; avatar?:string|null;
};
export type Conversation = {
  id:string; participants:Member[]; updatedAt:string; createdAt?:string;
  latestMessage?:{id:string;body:string|null;senderUserId:string;createdAt:string;attachmentName?:string|null;mentions?:string[];mentionAll?:boolean}|null;
  request?:{pending:boolean;senderUserId:string;signals:string[]}; unread:number; info:GroupInfo|null; prefs:ChatPreferences; lastReadAt?:string;
};
export type Attachment = {id:string;name:string;contentType:string;byteSize:number;url:string};
export type Poll = { question:string; options:{id:string;label:string}[]; multiple:boolean; votes:Record<string,string[]>; endsAt?:string; anonymous?:boolean; counts?:Record<string,number>; totalVoters?:number; myVotes?:string[]; editedAt?:string };
export type ChatEvent = { title:string; start:string; end?:string; location?:string; description?:string; responses:Record<string,'yes'|'maybe'|'no'>; reminderMinutes?:number[] };
export type Location = { latitude:number;longitude:number;label?:string;liveUntil?:string;updatedAt?:string };
export type MessageMeta = {
  game?: { id: string; type: import('./games.js').GameKind };
  editedAt?:string; forwarded?:boolean; expiresAt?:string; reactions?:Record<string,string>;
  pinnedUntil?:string; poll?:Poll; event?:ChatEvent; contact?:Contact; location?:Location;
  viewOnce?:boolean; openedBy?:string[]; voice?:boolean; videoNote?:boolean; sticker?:boolean; mentions?:string[]; mentionAll?:boolean;
};
export type Message = {
  id:string;conversationId:string;senderUserId:string;body:string|null;createdAt:string;deletedAt?:string|null;
  attachment?:Attachment|null;replyToMessageId?:string|null;
  replyTo?:{id:string;body:string|null;senderUserId:string;deletedAt?:string|null}|null;
  meta:MessageMeta; receipts?:{userId:string;readAt?:string|null}[]; delivery?:'queued'|'sending'|'failed'; deliveryError?:string;
  queuedAttachment?:Pick<Attachment,'name'|'contentType'|'byteSize'>;
};
export type Update = {id:string;ownerUserId:string;author:Member;body:string;asset?:Attachment|null;createdAt:string;expiresAt:string;views:number;viewed:boolean;reactions:Record<string,string>;background:string};
export type Channel = {id:string;ownerUserId:string;name:string;description:string;avatar?:string|null;followers:number;following:boolean;muted:boolean;admins:string[];createdAt:string};
export type ChannelPost = {id:string;ownerUserId:string;body:string;asset?:Attachment|null;createdAt:string;reactions:Record<string,string>;poll?:Poll;editedAt?:string};
export type Community = {id:string;ownerUserId:string;name:string;description:string;groupIds:string[];admins:string[];member:boolean;members:number;inviteToken?:string};
export type Call = {id:string;conversationId:string;callerUserId:string;recipientUserId:string;memberIds:string[];joined:string[];declined:string[];mode:'audio'|'video';status:'RINGING'|'ACTIVE'|'DECLINED'|'ENDED'|'MISSED';createdAt:string;updatedAt:string;endedAt?:string;connectedAt?:string};
export const DAY = 86400000;
export function visibleMessage(m:Message,p:ChatPreferences,now=Date.now()):boolean {
  return !p.hiddenMessages?.includes(m.id) && (!p.clearedBefore || m.createdAt>p.clearedBefore) && (!m.meta.expiresAt || Date.parse(m.meta.expiresAt)>now);
}
export function chatName(c:Conversation,userId:string,contacts:Contact[]=[]):string {
  if(c.info?.type && c.info.type!=='direct') return c.info.name;
  const peer=c.participants.find(p=>p.id!==userId);
  return contacts.find(p=>p.userId===peer?.id)?.name || peer?.displayName || peer?.socialProfile?.handle || 'Conversation';
}
export function initials(name:string):string {return name.trim().split(/\s+/).slice(0,2).map(x=>x[0]??'').join('').toUpperCase()||'B';}
export function bytes(n:number):string {if(!n)return '0 B';const i=Math.min(3,Math.floor(Math.log(n)/Math.log(1024)));return `${(n/1024**i).toFixed(i?1:0)} ${['B','KB','MB','GB'][i]}`;}
export function safeUrl(input:string):string|null {try{const u=new URL(input);return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password?u.href:null;}catch{return null;}}
export function recipientCanSee(audience:Audience,owner:string,viewer:string,contacts:Contact[]):boolean {return owner===viewer || audience==='everyone' || audience==='contacts'&&contacts.some(c=>c.userId===viewer);}
export function statusVisible(owner:string,viewer:string,p:Preferences,contacts:Contact[]):boolean {
  if(owner===viewer)return true;
  const included=p.statusContacts.includes(viewer);
  return p.statusAudience==='only'?included:contacts.some(c=>c.userId===viewer)&&(p.statusAudience!=='except'||!included);
}
export function sortConversations(rows:Conversation[]):Conversation[] {return [...rows].sort((a,b)=>Number(!!b.prefs.pinned)-Number(!!a.prefs.pinned)||b.updatedAt.localeCompare(a.updatedAt));}
export function downloadText(name:string,text:string,type='text/plain'):void {const u=URL.createObjectURL(new Blob([text],{type}));const a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),10000);}
