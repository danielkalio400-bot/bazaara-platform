import {z} from 'zod';
export const id=z.string().min(5).max(100);
const audience=z.enum(['everyone','contacts','nobody']);
export const preferencesSchema=z.object({
 lastSeen:audience,online:z.enum(['everyone','same']),photo:audience,about:audience,
 groups:z.enum(['everyone','contacts']),readReceipts:z.boolean(),statusAudience:z.enum(['contacts','except','only']),statusContacts:z.array(id).max(2000),
 spamFiltering:z.boolean().default(true),silenceUnknown:z.boolean(),strict:z.boolean(),disableLinkPreviews:z.boolean(),protectIP:z.boolean(),
 defaultTimer:z.union([z.literal(0),z.literal(86400),z.literal(604800),z.literal(7776000)]),
 theme:z.enum(['system','light','dark']),accent:z.enum(['bazaara','classic']),fontSize:z.enum(['small','medium','large']),
 enterSend:z.boolean(),spellcheck:z.boolean(),animations:z.boolean(),keepArchived:z.boolean(),
 desktopNotifications:z.boolean(),notificationPreview:z.boolean(),sounds:z.boolean(),groupNotifications:z.enum(['all','highlights']),callSounds:z.boolean(),
 autoImages:z.boolean(),autoVideo:z.boolean(),autoAudio:z.boolean(),autoDocuments:z.boolean(),uploadQuality:z.enum(['standard','original']),lessCallData:z.boolean(),
 dateLocale:z.enum(['en-NG','en-US','en-GB','fr-FR','es-ES','ar','ha-NG','yo-NG','ig-NG']),wallpaper:z.enum(['doodle','plain','mint','violet','blue','sand']),
}).strict().partial();
export const contactSchema=z.object({id:id.optional(),userId:id.optional(),name:z.string().trim().min(1).max(100),handle:z.string().max(40).optional(),phone:z.string().max(40).optional(),email:z.string().email().max(200).optional(),notes:z.string().max(1000).optional(),favorite:z.boolean().optional()}).strict();
export const chatPrefsSchema=z.object({archived:z.boolean(),pinned:z.boolean(),favorite:z.boolean(),unread:z.boolean(),muteUntil:z.number().min(0).max(4102444800000),wallpaper:z.enum(['doodle','plain','mint','violet','blue','sand']),folder:z.string().max(60),draft:z.string().max(4000),notify:z.enum(['all','highlights']),mentionAll:z.boolean()}).strict().partial();
export const pollSchema=z.object({question:z.string().trim().min(1).max(300),options:z.array(z.string().trim().min(1).max(150)).min(2).max(12),multiple:z.boolean().default(false),anonymous:z.boolean().default(false),endsAt:z.string().datetime().optional()}).strict().refine(x=>new Set(x.options.map(o=>o.toLowerCase())).size===x.options.length,'Poll options must differ');
export const eventSchema=z.object({title:z.string().trim().min(1).max(200),start:z.string().datetime(),end:z.string().datetime().optional(),location:z.string().max(200).optional(),description:z.string().max(2000).optional(),reminderMinutes:z.array(z.number().int().min(1).max(10080)).max(3).default([15])}).strict().refine(e=>!e.end||e.end>e.start,'End must follow start');
export const locationSchema=z.object({latitude:z.number().min(-90).max(90),longitude:z.number().min(-180).max(180),label:z.string().max(200).optional(),liveMinutes:z.union([z.literal(0),z.literal(15),z.literal(60),z.literal(480)]).default(0)}).strict();
export const sendSchema=z.object({body:z.string().trim().max(4000).default(''),clientNonce:z.string().uuid(),assetId:id.optional(),attachmentName:z.string().trim().min(1).max(240).optional(),replyToMessageId:id.optional(),poll:pollSchema.optional(),event:eventSchema.optional(),contact:contactSchema.optional(),location:locationSchema.optional(),viewOnce:z.boolean().default(false),voice:z.boolean().default(false),videoNote:z.boolean().default(false),sticker:z.boolean().default(false),mentions:z.array(id).max(256).optional(),mentionAll:z.boolean().optional()}).strict().refine(v=>Boolean(v.body||v.assetId||v.poll||v.event||v.contact||v.location),'Write a message or choose an attachment');
export const groupSchema=z.object({name:z.string().trim().min(1).max(100),description:z.string().max(1000).default(''),memberIds:z.array(id).min(1).max(255),type:z.enum(['group','announcement']).default('group')}).strict();
