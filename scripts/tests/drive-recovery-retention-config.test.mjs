import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../../',import.meta.url));
for(const [label,value,expected] of [['unset',undefined,0],['valid','60',60],['invalid','not-reviewed',0],['negative','-1',0],['excessive','86401',0]]){
 test('optional recovery retention '+label+' does not prevent API configuration',()=>{const env={...process.env,DATABASE_URL:'postgresql://fixture:fixture@127.0.0.1:55434/drive_test_aabb',NODE_ENV:'test'};delete env.DRIVE_RECOVERY_CACHE_TTL_SECONDS;if(value!==undefined)env.DRIVE_RECOVERY_CACHE_TTL_SECONDS=value;const result=spawnSync(process.execPath,['--import','tsx','--input-type=module','-e',"import {env} from './services/platform-api/src/config.ts';process.stdout.write(String(env.DRIVE_RECOVERY_CACHE_TTL_SECONDS));"],{cwd:root,env,encoding:'utf8',timeout:10000});assert.equal(result.status,0,'Configuration must remain usable.');assert.equal(result.stdout,String(expected));});
}
