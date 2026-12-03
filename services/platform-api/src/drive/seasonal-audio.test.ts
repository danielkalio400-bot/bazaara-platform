import {test} from 'node:test';
import assert from 'node:assert/strict';
import {seasonalWavDuration,validateAudioPlaybackPolicy,withinAudioWindow} from './seasonal-audio-policy.js';
function wav(seconds=.5){const samples=Math.round(8000*seconds),b=Buffer.alloc(44+samples*2);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(8000,24);b.writeUInt32LE(16000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(samples*2,40);return b;}
test('WAV duration is computed from validated PCM bytes',()=>{assert.equal(seasonalWavDuration(wav()),.5);for(const b of [Buffer.alloc(44),wav().subarray(0,50),wav(16)])assert.throws(()=>seasonalWavDuration(b));const bad=wav();bad.writeUInt32LE(1,28);assert.throws(()=>seasonalWavDuration(bad));});

test('night windows require explicit different hours; scary effects are manual Halloween previews only',()=>{
 const policy={usage:'PREVIEW' as const,scary:true,nightOnly:true,startHour:21,endHour:4};assert.doesNotThrow(()=>validateAudioPlaybackPolicy(policy,'halloween','EFFECT'));
 for(const p of [{...policy,startHour:undefined},{...policy,endHour:21},{...policy,usage:'NOTIFICATION' as const}])assert.throws(()=>validateAudioPlaybackPolicy(p,'halloween','EFFECT'));
 for(const h of [21,23,0,3])assert.equal(withinAudioWindow(policy,h),true);for(const h of [4,18,20])assert.equal(withinAudioWindow(policy,h),false);
});
