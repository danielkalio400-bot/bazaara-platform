import assert from 'node:assert/strict';
import {after,before,test} from 'node:test';
import {randomUUID} from 'node:crypto';
import Fastify,{type FastifyInstance} from 'fastify';
import cookie from '@fastify/cookie';
import {changeGame,move,newRound,type GameSession} from '../../../../packages/bchat-core/src/games.js';

type Row=Record<string,any>;
const records=new Map<string,Row>(),messages=new Map<string,Row>();
const members=new Set(['player-host','player-guest','group-spectator']);
const conversationId='test-conversation';let blocked=false;
const copy=<T>(v:T):T=>structuredClone(v);
const database:any={
 bChatRecord:{
  findUnique:async({where}:Row)=>copy(records.get(where.id)??null),
  findFirst:async({where}:Row)=>copy([...records.values()].find(r=>r.kind===where.kind&&r.scopeId===where.scopeId&&r.ownerUserId===where.ownerUserId&&r.data.messageId===where.data?.equals)??null),
  findMany:async({where,take}:Row)=>copy([...records.values()].filter(r=>r.kind===where.kind&&r.scopeId===where.scopeId&&(!where.id?.in||where.id.in.includes(r.id))).slice(0,take)),
  create:async({data}:Row)=>{assert(!records.has(data.id));const row={version:0,createdAt:new Date(),updatedAt:new Date(),...data};records.set(row.id,copy(row));return copy(row);},
  updateMany:async({where,data}:Row)=>{const row=records.get(where.id);if(!row||row.version!==where.version)return {count:0};row.data=copy(data.data);row.version+=data.version.increment;return {count:1};}
 },
 chatParticipant:{findUnique:async({where}:Row)=>where.conversationId_userId.conversationId===conversationId&&members.has(where.conversationId_userId.userId)?{userId:where.conversationId_userId.userId,joinedAt:new Date(0)}:null},
 socialBlock:{findFirst:async()=>blocked?{id:'blocked'}:null},
 chatMessage:{
  findUnique:async({where}:Row)=>{const p=where.senderUserId_clientNonce;return copy([...messages.values()].find(m=>m.senderUserId===p.senderUserId&&m.clientNonce===p.clientNonce)??null);},
  findFirst:async({where}:Row)=>copy([...messages.values()].find(m=>m.id===where.id&&m.conversationId===where.conversationId)??null),
  create:async({data}:Row)=>{const row={createdAt:new Date(),deletedAt:null,...data};messages.set(row.id,copy(row));return copy(row);}
 },
 chatConversation:{update:async()=>({id:conversationId})},
 $transaction:async(fn:(tx:any)=>unknown)=>fn(database),
};
let app:FastifyInstance;
before(async()=>{
 process.env.NODE_ENV='test';process.env.DATABASE_URL??='postgresql://test:test@127.0.0.1:5432/test';
 (globalThis as any).__bazaaraPrisma=database;
 app=Fastify({logger:false});await app.register(cookie);
 app.addHook('onRequest',async req=>{const userId=req.headers['x-test-user'];if(typeof userId==='string')req.auth={userId,sessionId:'test-session',verificationLevel:'PHONE',channel:'WEB'};});
 app.setErrorHandler((error:any,_req,reply)=>reply.code(error.statusCode??400).send({error:{message:error.message}}));
 const {bchatGamesRoutes}=await import('./bchat-games.js');await app.register(bchatGamesRoutes);await app.ready();
});
after(async()=>{await app?.close();});
const base='/v1/bchat/v2/conversations/'+conversationId+'/games';
const request=(method:'GET'|'POST',url:string,userId?:string,payload?:Row)=>app.inject({method,url,headers:userId?{'x-test-user':userId}:{},payload});

test('game routes require authentication and conversation membership',async()=>{
 assert.equal((await request('GET',base)).statusCode,401);
 assert.equal((await request('GET',base,'outsider')).statusCode,404);
});
let game:GameSession;
test('an invitation is saved as a chat message and retries create no duplicate',async()=>{
 const payload={type:'tic-tac-toe',opponentId:'player-guest',clientNonce:randomUUID()};
 const first=await request('POST',base,'player-host',payload);assert.equal(first.statusCode,201,first.body);game=first.json().game;
 const again=await request('POST',base,'player-host',payload);assert.equal(again.statusCode,200,again.body);assert.equal(again.json().game.id,game.id);
 assert.equal((await request('POST',base,'player-host',{...payload,type:'connect-four'})).statusCode,409);
 assert.equal(messages.size,1);assert.equal(records.get('message:'+game.messageId)?.data.game.id,game.id);assert.equal(game.version,1);
});
test('hosts cannot accept their own invitation and spectators cannot make moves',async()=>{
 assert.equal((await request('POST',base+'/'+game.id+'/action','player-host',{action:'accept',expectedVersion:1})).statusCode,409);
 assert.equal((await request('POST',base+'/'+game.id+'/action','group-spectator',{action:'move',index:0,expectedVersion:1})).statusCode,403);
 const accepted=await request('POST',base+'/'+game.id+'/action','player-guest',{action:'accept',expectedVersion:1});assert.equal(accepted.statusCode,200,accepted.body);game=accepted.json().game;assert.equal(game.status,'active');
});
test('out-of-turn, stale and concurrent moves cannot overwrite a saved turn',async()=>{
 assert.equal((await request('POST',base+'/'+game.id+'/action','player-guest',{action:'move',index:0,expectedVersion:game.version})).statusCode,409);
 const version=game.version;
 const responses=await Promise.all([0,1].map(index=>request('POST',base+'/'+game.id+'/action','player-host',{action:'move',index,expectedVersion:version})));
 assert.deepEqual(responses.map(r=>r.statusCode).sort(),[200,409]);
 game=responses.find(r=>r.statusCode===200)!.json().game;assert.equal(game.round.board.filter(Boolean).length,1);
 assert.equal((await request('POST',base+'/'+game.id+'/action','player-guest',{action:'move',index:3,expectedVersion:version})).statusCode,409);
 assert.equal((await request('GET',base+'/'+game.id,'player-guest')).json().game.version,game.version);
});
test('blocked pairs and deleted invitations cannot be played or listed',async()=>{
 blocked=true;assert.equal((await request('GET',base+'/'+game.id,'player-host')).statusCode,403);blocked=false;
 messages.get(game.messageId)!.deletedAt=new Date();
 assert.equal((await request('POST',base+'/'+game.id+'/action','player-guest',{action:'move',index:3,expectedVersion:game.version})).statusCode,404);
 assert.deepEqual((await request('GET',base,'player-host')).json().games,[]);
 messages.get(game.messageId)!.deletedAt=null;
});
test('a game cannot be read through a different conversation path',async()=>{
 assert.equal((await request('GET',base.replace(conversationId,'other-conversation')+'/'+game.id,'player-host')).statusCode,404);
});
test('Tic-Tac-Toe detects wins and draws and rejects occupied and finished cells',()=>{
 let r=newRound('tic-tac-toe');for(const i of [0,3,1,4,2])r=move(r,i);assert.equal(r.winner,'X');assert.deepEqual(r.winning,[0,1,2]);assert.throws(()=>move(r,8),/finished/);
 let draw=newRound('tic-tac-toe');for(const i of [0,1,2,4,3,5,7,6,8])draw=move(draw,i);assert.equal(draw.winner,'draw');
 assert.throws(()=>move(move(newRound('tic-tac-toe'),0),0),/empty/);
});
test('Connect Four uses gravity, detects diagonal wins, and rejects full columns',()=>{
 let r=newRound('connect-four');for(const column of [0,1,1,2,4,2,2,3,4,3,5,3,3])r=move(r,column);assert.equal(r.winner,'X');assert.equal(r.winning.length,4);
 let full=newRound('connect-four');for(let i=0;i<6;i++)full=move(full,0);assert.throws(()=>move(full,0),/empty/);assert.throws(()=>move(full,7),/column/);
});
test('accepted games finish on the winning move and reject later actions',()=>{
 let g:GameSession={id:randomUUID(),conversationId,messageId:randomUUID(),hostId:'host',guestId:'guest',status:'invited',round:newRound('tic-tac-toe'),version:1,createdAt:'2026-10-20',updatedAt:'2026-10-20'};
 g=changeGame(g,'guest',{action:'accept',expectedVersion:g.version});for(const index of [0,3,1,4,2])g=changeGame(g,g.round.turn==='X'?'host':'guest',{action:'move',index,expectedVersion:g.version});
 assert.equal(g.status,'finished');assert.throws(()=>changeGame(g,'guest',{action:'move',index:8,expectedVersion:g.version}),/Accept/);
});
