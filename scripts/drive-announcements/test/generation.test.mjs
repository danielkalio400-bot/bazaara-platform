import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {generateRecording,sessionConfiguration,announcementRequest,transcriptMatches,DEFAULT_MODEL} from '../realtime.mjs';
import {pcmToWav,validateWav,synthesizeCue} from '../wav.mjs';
test('voice generation uses the current Realtime workflow and 24k PCM',()=>{
 const config=sessionConfiguration();assert.equal(config.session.model,DEFAULT_MODEL);assert.deepEqual(config.session.output_modalities,['audio']);assert.equal(config.session.audio.output.format.rate,24000);assert.equal(config.session.audio.input.turn_detection,null);
 assert.equal(announcementRequest('Approved words').response.conversation,'none');assert.deepEqual(announcementRequest('Approved words').response.input,[]);
});
test('transcript validation accepts punctuation and written five but rejects changed meaning',()=>{
 assert.ok(transcriptMatches('You have five minutes.','You have 5 minutes!'));assert.ok(!transcriptMatches('You have five minutes.','You have seven minutes.'));assert.ok(!transcriptMatches('Approved words','Here are the approved words'));assert.ok(!transcriptMatches('Approved words',''));
});
class FakeSocket extends EventEmitter{
 static instances=[];
 constructor(url,options){super();this.url=url;this.options=options;this.sent=[];FakeSocket.instances.push(this);queueMicrotask(()=>this.emit('open'));}
 send(value){this.sent.push(JSON.parse(value));if(this.sent.length===1)queueMicrotask(()=>this.emit('message',JSON.stringify({type:'session.updated'})));}
 close(){this.emit('close');}
 message(value){this.emit('message',JSON.stringify(value));}
}
async function started(){await new Promise(resolve=>setImmediate(resolve));return FakeSocket.instances.at(-1);}
test('generation buffers audio deltas, verifies the transcript and returns a WAV',async()=>{
 const result=generateRecording({WebSocket:FakeSocket,key:'test-not-a-real-key',text:'Approved words'}),socket=await started();
 assert.equal(socket.sent.length,2);assert.match(socket.url,/v1\/realtime\?model=/);
 socket.message({type:'response.output_audio.delta',delta:Buffer.alloc(24000).toString('base64')});socket.message({type:'response.output_audio_transcript.done',transcript:'Approved words.'});socket.message({type:'response.done',response:{status:'completed'}});
 const recording=await result;assert.equal(recording.matches,true);assert.equal(validateWav(recording.wav),.5);
});
test('generation rejects early closure and never exposes provider credentials',async()=>{
 const result=generateRecording({WebSocket:FakeSocket,key:'private-value',text:'Approved words'}),socket=await started();socket.emit('close');await assert.rejects(result,/before completing/);
});
test('provider errors fail without returning partial audio or raw secret-bearing messages',async()=>{
 const result=generateRecording({WebSocket:FakeSocket,key:'private-value',text:'Approved words'}),socket=await started();socket.message({type:'error',error:{message:'private-value'}});await assert.rejects(result,error=>!error.message.includes('private-value'));
});
test('synthesized cues are bounded PCM WAVs, not third-party recordings',()=>{
 const wav=synthesizeCue([523,659,784]);assert.ok(validateWav(wav)>.5);let peak=0;for(let i=44;i<wav.length;i+=2)peak=Math.max(peak,Math.abs(wav.readInt16LE(i)));assert.ok(peak>0&&peak<20000);assert.throws(()=>pcmToWav(Buffer.alloc(3)));
});
