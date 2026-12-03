import {z} from 'zod';
export const roleSchema=z.enum(['RIDER','DRIVER']);
const fields={
 appearance:z.enum(['LIGHT','DARK','SYSTEM']),language:z.string().regex(/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,2}$/).max(24),
 rideRequests:z.boolean(),navigationVoice:z.boolean(),waitingAlerts:z.boolean(),earningsUpdates:z.boolean(),documentReminders:z.boolean(),productNews:z.boolean(),promotions:z.boolean(),shareTripReminders:z.boolean(),largeText:z.boolean(),reducedMotion:z.boolean(),
 accentColor:z.enum(['blue','green','teal','purple','pink','rose','amber','slate']),amoled:z.boolean(),textScale:z.number().min(.85).max(1.4),
 themeSchedule:z.object({mode:z.enum(['OFF','CUSTOM','SUNSET']),darkAt:z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),lightAt:z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),latitude:z.number().min(-90).max(90).optional(),longitude:z.number().min(-180).max(180).optional(),locationLabel:z.string().max(80).optional()}).strict(),
 communication:z.record(z.enum(['tips','products','travel','partners','suggestions']),z.object({email:z.boolean(),push:z.boolean(),sms:z.boolean()}).strict()).refine(v=>!v.suggestions||!v.suggestions.email&&!v.suggestions.sms,'Suggestions supports push only.'),
 workDetails:z.object({taxId:z.string().trim().max(80),billingAddress:z.string().trim().max(300),receiptLabel:z.string().trim().max(100)}).strict(),
 workProfile:z.object({companyName:z.string().trim().max(160),workEmail:z.union([z.literal(''),z.string().trim().email().max(254)])}).strict(),
 pickupNoteMode:z.enum(['ASK','DEFAULT','NONE']),navigationApp:z.enum(['SYSTEM','GOOGLE_MAPS']),pickupNotes:z.string().trim().max(500),
};
// A patch must not materialize defaults for omitted fields: doing so resets a
// user's other preferences when they change just one switch.
export const settingsChangesSchema=z.object(fields).partial().strict();
const storedSettingsSchema=z.object({
 accentColor:fields.accentColor.default('blue'),amoled:fields.amoled.default(false),textScale:fields.textScale.default(1),themeSchedule:fields.themeSchedule.default({mode:'OFF',darkAt:'19:00',lightAt:'07:00'}),communication:fields.communication.default({tips:{email:false,push:false,sms:false},products:{email:false,push:false,sms:false},travel:{email:false,push:false,sms:false},partners:{email:false,push:false,sms:false},suggestions:{email:false,push:false,sms:false}}),workDetails:fields.workDetails.default({taxId:'',billingAddress:'',receiptLabel:''}),
 appearance:fields.appearance.default('LIGHT'),language:fields.language.default('en-NG'),
 rideRequests:fields.rideRequests.default(true),navigationVoice:fields.navigationVoice.default(true),waitingAlerts:fields.waitingAlerts.default(true),earningsUpdates:fields.earningsUpdates.default(true),documentReminders:fields.documentReminders.default(true),
 productNews:fields.productNews.default(false),promotions:fields.promotions.default(false),shareTripReminders:fields.shareTripReminders.default(true),largeText:fields.largeText.default(false),reducedMotion:fields.reducedMotion.default(false),
 workProfile:fields.workProfile.default({companyName:'',workEmail:''}),
 pickupNoteMode:fields.pickupNoteMode.default('ASK'),navigationApp:fields.navigationApp.default('SYSTEM'),pickupNotes:fields.pickupNotes.default(''),
}).strict();
export const settingsSchema=z.preprocess(value=>{if(value&&typeof value==='object'&&!Array.isArray(value)){const row=value as Record<string,unknown>;if(row.pickupNoteMode===undefined&&typeof row.pickupNotes==='string'&&row.pickupNotes.trim())return{...row,pickupNoteMode:'DEFAULT'};}return value;},storedSettingsSchema);
export const categories={rideRequests:'DRIVE_OFFERS',waitingAlerts:'DRIVE_WAITING',earningsUpdates:'DRIVE_EARNINGS',documentReminders:'DRIVE_DOCUMENTS',productNews:'DRIVE_NEWS',promotions:'DRIVE_PROMOTIONS'} as const;

export const notificationCategory=(role:'RIDER'|'DRIVER',category:string)=>['DRIVE_WAITING','DRIVE_EARNINGS','DRIVE_NEWS','DRIVE_PROMOTIONS'].includes(category)?category+'_'+role:category;
