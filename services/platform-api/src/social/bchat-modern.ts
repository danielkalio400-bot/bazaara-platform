
// BCHAT_MANUAL_20261020
import type {FastifyInstance} from 'fastify';
import {z} from 'zod';
import {randomBytes,timingSafeEqual,createHash} from 'node:crypto';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {requireSocialAuth,excludedUserIds} from './common.js';
import {
  db,bad,json,doc,changeDoc,createDoc,state,changeState,messageAccess
} from './bchat-store.js';
import {messageRequest} from './bchat-safety.js';
import {ownedReadyAsset,serializeAsset,mediaUrl} from './bchat-media.js';

const runFile=promisify(execFile);
const base='/v1/bchat/v2/modern';
const key=z.string().min(1).max(180);

type ModernProfile={
  username:string;
  contactCode:string;
  receiptMode:'all'|'none'|'only'|'except';
  receiptIds:string[];
};

const defaults:ModernProfile={
  username:'',contactCode:'',receiptMode:'all',receiptIds:[]
};

export async function modernProfile(userId:string):Promise<ModernProfile>{
  return {...defaults,...await doc<ModernProfile>('modern-profile:'+userId)};
}

export async function premiumAccess(userId:string){
  const allowed=(process.env.BCHAT_PREMIUM_USER_IDS??'')
    .split(',').map(x=>x.trim()).filter(Boolean);

  if(allowed.includes(userId))return true;

  const subscription=await doc<{
    active?:boolean;expiresAt?:string
  }>('bchat-premium:'+userId);

  return subscription?.active===true &&
    !!subscription.expiresAt &&
    Date.parse(subscription.expiresAt)>Date.now();
}

export async function receiptAllowed(
  owner:string,viewer:string,globalEnabled:boolean
){
  if(!globalEnabled)return false;
  const p=await modernProfile(owner);

  if(p.receiptMode==='none')return false;
  if(p.receiptMode==='all')return true;

  // Expired Premium must not unexpectedly expose restricted receipts.
  if(!await premiumAccess(owner))return false;

  const selected=p.receiptIds.includes(viewer);
  return p.receiptMode==='only'?selected:!selected;
}

export async function visibleAbout(userId:string){
  const p=await doc<{
    about?:string;aboutExpiresAt?:string|null
  }>('profile:'+userId);

  if(p?.aboutExpiresAt&&Date.parse(p.aboutExpiresAt)<=Date.now())return '';
  return p?.about??'';
}

function sameCode(a:string,b:string){
  const digest=(s:string)=>createHash('sha256').update(s).digest();
  return timingSafeEqual(digest(a),digest(b));
}

export async function validateStatusMedia(
  app:FastifyInstance,userId:string,assetId:string
){
  const asset=await ownedReadyAsset(userId,assetId,['image/','video/']);
  if(!asset.contentType.startsWith('video/'))return;

  const descriptor=serializeAsset(asset) as {byteSize?:number};
  if(Number(descriptor.byteSize??0)>200*1024*1024){
    throw bad('Choose a status video smaller than 200 MB.');
  }

  const target=new URL(mediaUrl(asset,60),'http://bchat.internal');
  const response=await app.inject({
    method:'GET',url:target.pathname+target.search
  });

  if(response.statusCode!==200){
    throw bad('The uploaded video could not be inspected.',503);
  }

  const directory=await mkdtemp(join(tmpdir(),'bchat-video-check-'));

  try{
    const filename=join(directory,'video');
    await writeFile(filename,response.rawPayload);

    let result;
    try{
      result=await runFile(
        process.env.BCHAT_FFPROBE_PATH||'ffprobe',
        [
          '-v','error',
          '-show_entries','format=duration:stream=width,height,codec_type',
          '-of','json',filename
        ],
        {timeout:30000,maxBuffer:1024*1024}
      );
    }catch{
      throw bad(
        'Video processing is unavailable. Text and photo statuses remain available.',
        503
      );
    }

    let information:any;
    try{information=JSON.parse(result.stdout);}
    catch{throw bad('The video could not be read.');}

    const duration=Number(information.format?.duration);
    if(!Number.isFinite(duration)||duration<=0||duration>300){
      throw bad('Status videos must be five minutes or shorter.');
    }

    const video=information.streams?.find(
      (s:any)=>s.codec_type==='video'
    );
    if(!video)throw bad('The file does not contain a video track.');

    const longest=Math.max(Number(video.width),Number(video.height));
    const maximum=await premiumAccess(userId)?3840:2560;
    if(!Number.isFinite(longest)||longest<=0||longest>maximum){
      throw bad(
        maximum===3840
          ?'Choose a status video up to 4K.'
          :'Basic supports status video up to 2K. Choose a smaller version.'
      );
    }
  }finally{
    await rm(directory,{recursive:true,force:true});
  }
}

async function appendContact(
  owner:string,target:string,name:string,username:string
){
  await changeState(owner,s=>{
    if(s.contacts.some(c=>c.userId===target))return s;
    if(s.contacts.length>=2000)throw bad('The contact limit has been reached.');
    return {
      ...s,
      contacts:[
        ...s.contacts,
        {
          id:globalThis.crypto.randomUUID(),
          userId:target,name,
          ...(username?{handle:username}:{})
        }
      ]
    };
  });
}

export async function bchatModernRoutes(app:FastifyInstance){
  app.get(base+'/access',async req=>{
    const {userId}=await requireSocialAuth(req);
    return {
      premium:await premiumAccess(userId),
      deleteForEveryoneHours:24,
      maximumStatusHours:48,
      maximumStatusVideoSeconds:300
    };
  });

  app.get(base+'/profile',async req=>{
    const {userId}=await requireSocialAuth(req);
    const blocked=await excludedUserIds(userId);

    const rows=await db.bChatRecord.findMany({
      where:{
        kind:{in:['MODERN_CONTACT_REQUEST','MODERN_PHONE_REQUEST']},
        memberIds:{has:userId},
        expiresAt:{gt:new Date()}
      },
      orderBy:{createdAt:'desc'},take:100
    });

    const requests=rows.filter(r=>{
      const d=r.data as any;
      return !blocked.includes(d.from)&&!blocked.includes(r.ownerUserId);
    }).map(r=>({
      id:r.id,ownerUserId:r.ownerUserId,kind:r.kind,...r.data as object
    }));

    return {
      profile:await modernProfile(userId),
      premium:await premiumAccess(userId),
      about:await visibleAbout(userId),
      requests
    };
  });

  app.patch(base+'/profile',async req=>{
    const {userId}=await requireSocialAuth(req);

    const p=z.object({
      username:z.string().trim().toLowerCase()
        .regex(/^[a-z][a-z0-9_]{2,23}$/).optional(),
      rotateCode:z.boolean().optional(),
      receiptMode:z.enum(['all','none','only','except']).optional(),
      receiptIds:z.array(key).max(2000).optional(),
      about:z.string().max(280).optional(),
      aboutHours:z.number().int().min(0).max(48).optional()
    }).strict().parse(req.body);

    if(
      p.receiptMode&&['only','except'].includes(p.receiptMode)&&
      !await premiumAccess(userId)
    )throw bad('Selective read receipts require Premium.',403);

    const current=await modernProfile(userId);

    if(p.username){
      if(['admin','support','bchat','bazaara','nova'].includes(p.username)){
        throw bad('Choose another username.');
      }

      try{
        await db.$transaction(async tx=>{
          const usernameId='bchat-username:'+p.username;
          const existing=await tx.bChatRecord.findUnique({
            where:{id:usernameId}
          });

          if(existing&&existing.ownerUserId!==userId){
            throw bad('That username is already in use.',409);
          }

          if(!existing){
            await tx.bChatRecord.create({
              data:{
                id:usernameId,kind:'MODERN_USERNAME',
                ownerUserId:userId,memberIds:[],data:{}
              }
            });
          }

          if(current.username&&current.username!==p.username){
            await tx.bChatRecord.deleteMany({
              where:{
                id:'bchat-username:'+current.username,
                ownerUserId:userId
              }
            });
          }

          const next={
            ...current,username:p.username,
            contactCode:
              p.rotateCode||!current.contactCode
                ?randomBytes(18).toString('base64url')
                :current.contactCode
          };

          await tx.bChatRecord.upsert({
            where:{id:'modern-profile:'+userId},
            create:{
              id:'modern-profile:'+userId,kind:'MODERN_PROFILE',
              ownerUserId:userId,memberIds:[],data:json(next)
            },
            update:{data:json(next),version:{increment:1}}
          });
        });
      }catch(e){
        if((e as {code?:string}).code==='P2002'){
          throw bad('That username has just been claimed. Choose another.',409);
        }
        throw e;
      }
    }

    if(p.receiptMode!==undefined||p.receiptIds!==undefined){
      await changeDoc<ModernProfile>(
        'modern-profile:'+userId,'MODERN_PROFILE',userId,
        ()=>({...defaults}),
        s=>({
          ...s,
          ...(p.receiptMode!==undefined?{receiptMode:p.receiptMode}:{}),
          ...(p.receiptIds!==undefined?{receiptIds:[...new Set(p.receiptIds)]}:{})
        })
      );
    }

    if(p.about!==undefined){
      const expires=p.aboutHours
        ?new Date(Date.now()+p.aboutHours*3600000).toISOString()
        :null;

      await changeDoc<any>(
        'profile:'+userId,'PROFILE',userId,()=>({}),
        s=>({...s,about:p.about,aboutExpiresAt:expires})
      );
    }

    return {profile:await modernProfile(userId)};
  });

  app.post(
    base+'/contacts/request',
    {config:{rateLimit:{max:10,timeWindow:'1 minute'}}},
    async req=>{
      const {userId}=await requireSocialAuth(req);
      const p=z.object({
        username:z.string().trim().toLowerCase().max(24),
        code:z.string().min(1).max(100)
      }).strict().parse(req.body);

      const registry=await db.bChatRecord.findUnique({
        where:{id:'bchat-username:'+p.username.replace(/^@/,'')}
      });

      if(
        !registry||registry.ownerUserId===userId||
        (await excludedUserIds(userId)).includes(registry.ownerUserId)
      )throw bad('The contact details could not be verified.',404);

      const target=await modernProfile(registry.ownerUserId);
      if(!target.contactCode||!sameCode(p.code,target.contactCode)){
        throw bad('The contact details could not be verified.',404);
      }

      const previous=await db.bChatRecord.findFirst({
        where:{
          kind:'MODERN_CONTACT_REQUEST',
          ownerUserId:registry.ownerUserId,scopeId:userId,
          expiresAt:{gt:new Date()}
        }
      });
      if(previous)return {requested:true};

      const from=await db.user.findUnique({
        where:{id:userId},select:{displayName:true}
      });

      await createDoc(
        'MODERN_CONTACT_REQUEST',registry.ownerUserId,
        {from:userId,fromName:from?.displayName??'BChat member',status:'pending'},
        userId,[userId,registry.ownerUserId],
        new Date(Date.now()+7*86400000)
      );

      return {requested:true};
    }
  );

  app.post(
    base+'/phone/request',
    {config:{rateLimit:{max:10,timeWindow:'1 minute'}}},
    async req=>{
      const {userId}=await requireSocialAuth(req);
      const {ownerId}=z.object({ownerId:key}).strict().parse(req.body);
      const s=await state(userId);

      if(
        !s.contacts.some(c=>c.userId===ownerId)||
        (await excludedUserIds(userId)).includes(ownerId)
      )throw bad('Choose an accepted contact.',403);

      const previous=await db.bChatRecord.findFirst({
        where:{
          kind:'MODERN_PHONE_REQUEST',ownerUserId:ownerId,scopeId:userId,
          expiresAt:{gt:new Date()}
        }
      });
      if(previous)return {requested:true};

      const from=await db.user.findUnique({
        where:{id:userId},select:{displayName:true}
      });

      await createDoc(
        'MODERN_PHONE_REQUEST',ownerId,
        {from:userId,fromName:from?.displayName??'BChat member',status:'pending'},
        userId,[userId,ownerId],
        new Date(Date.now()+7*86400000)
      );

      return {requested:true};
    }
  );

  app.post(base+'/requests/:requestId/respond',async req=>{
    const {userId}=await requireSocialAuth(req);
    const {requestId}=z.object({requestId:key}).parse(req.params);
    const p=z.object({
      approve:z.boolean(),
      phone:z.string().regex(/^\+[1-9][0-9]{5,14}$/).optional()
    }).strict().parse(req.body);

    const row=await db.bChatRecord.findUnique({where:{id:requestId}});
    if(
      !row||row.ownerUserId!==userId||
      !['MODERN_CONTACT_REQUEST','MODERN_PHONE_REQUEST'].includes(row.kind)||
      !row.expiresAt||row.expiresAt<=new Date()
    )throw bad('Request unavailable.',404);

    const data=row.data as any;
    if((await excludedUserIds(userId)).includes(data.from)){
      throw bad('Request unavailable.',404);
    }
    if(data.status!=='pending')return {updated:true};

    if(p.approve&&row.kind==='MODERN_CONTACT_REQUEST'){
      const [owner,requester,ownerProfile,requesterProfile]=await Promise.all([
        db.user.findUnique({where:{id:userId},select:{displayName:true}}),
        db.user.findUnique({where:{id:data.from},select:{displayName:true}}),
        modernProfile(userId),modernProfile(data.from)
      ]);

      if(!owner||!requester)throw bad('Account unavailable.',404);

      await appendContact(
        data.from,userId,
        owner.displayName??ownerProfile.username??'BChat member',
        ownerProfile.username
      );
      await appendContact(
        userId,data.from,
        requester.displayName??requesterProfile.username??'BChat member',
        requesterProfile.username
      );
    }

    if(p.approve&&row.kind==='MODERN_PHONE_REQUEST'&&!p.phone){
      throw bad('Enter the phone number you want to share.');
    }

    await changeDoc<any>(
      row.id,row.kind,row.ownerUserId,()=>data,
      value=>({
        ...value,status:p.approve?'approved':'declined',
        ...(p.approve&&row.kind==='MODERN_PHONE_REQUEST'?{phone:p.phone}:{})
      })
    );

    return {updated:true};
  });

  app.post(base+'/bulk',async req=>{
    const {userId}=await requireSocialAuth(req);
    const p=z.object({
      action:z.enum(['read','unread']),
      ids:z.array(key).max(2000).optional()
    }).strict().parse(req.body);

    if(p.action==='unread'&&!await premiumAccess(userId)){
      throw bad('Bulk Mark unread requires Premium.',403);
    }

    const memberships=await db.chatParticipant.findMany({
      where:{userId},select:{conversationId:true}
    });
    if(memberships.length>2000&&!p.ids){
      throw bad('Choose up to 2,000 conversations per action.');
    }

    const ids:string[]=[];
    for(const m of memberships){
      if(p.ids&&!p.ids.includes(m.conversationId))continue;
      if((await messageRequest(userId,m.conversationId))?.pending)continue;
      ids.push(m.conversationId);
    }

    if(p.action==='read'&&ids.length){
      const now=new Date();
      await db.chatParticipant.updateMany({
        where:{
          userId,conversationId:{in:ids},lastReadAt:{lt:now}
        },
        data:{lastReadAt:now}
      });
    }

    await changeState(userId,s=>{
      const chats={...s.chats};
      for(const id of ids){
        chats[id]={...chats[id],unread:p.action==='unread'};
      }
      return {...s,chats};
    });

    return {updated:ids.length};
  });

  app.get(base+'/message/:messageId',async req=>{
    const {userId}=await requireSocialAuth(req);
    const {messageId}=z.object({messageId:key}).parse(req.params);
    const row=await db.chatMessage.findUnique({
      where:{id:messageId},include:{replyTo:true}
    });
    if(!row)throw bad('Message unavailable.',404);
    await messageAccess(row.conversationId,row.id,userId);
    const {publicMessage}=await import('./bchat-messaging.js');
    return {message:await publicMessage(row,userId)};
  });

  app.get(base+'/collections',async req=>{
    const {userId}=await requireSocialAuth(req);
    return await doc<{labels:Record<string,string>}>(
      'modern-collections:'+userId
    )??{labels:{}};
  });

  app.post(base+'/collections',async req=>{
    const {userId}=await requireSocialAuth(req);
    if(!await premiumAccess(userId)){
      throw bad('Starred collections require Premium.',403);
    }

    const p=z.object({
      messageIds:z.array(key).min(1).max(100),
      collection:z.string().trim().max(60)
    }).strict().parse(req.body);

    for(const messageId of p.messageIds){
      const row=await db.chatMessage.findUnique({
        where:{id:messageId},select:{conversationId:true}
      });
      if(!row)throw bad('A selected message is unavailable.',404);
      await messageAccess(row.conversationId,messageId,userId);
    }

    const result=await changeDoc<{labels:Record<string,string>}>(
      'modern-collections:'+userId,'MODERN_COLLECTIONS',userId,
      ()=>({labels:{}}),
      value=>{
        const labels={...value.labels};
        for(const id of p.messageIds){
          if(p.collection)labels[id]=p.collection;
          else delete labels[id];
        }
        if(Object.keys(labels).length>1000){
          throw bad('The collection limit has been reached.');
        }
        return {labels};
      }
    );

    return result;
  });
}
