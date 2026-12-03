import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,copyFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
test('database commands keep caller environment before root .env and never expose credentials',t=>{
 const root=mkdtempSync(join(tmpdir(),'bazaara-db-target-'));t.after(()=>rmSync(root,{recursive:true,force:true}));mkdirSync(join(root,'infrastructure/database'),{recursive:true});copyFileSync(new URL('./db-command.mjs',import.meta.url),join(root,'infrastructure/database/db-command.mjs'));
 writeFileSync(join(root,'.env'),'DATABASE_URL=postgresql://file-user:file-password@localhost:55433/file_database\n');
 const run=env=>spawnSync(process.execPath,[join(root,'infrastructure/database/db-command.mjs'),'status','--target-only'],{encoding:'utf8',env:{...process.env,DATABASE_URL:undefined,...env}});
 const caller=run({DATABASE_URL:'postgresql://caller:secret-that-must-not-print@127.0.0.1:15433/runtime_database'});assert.equal(caller.status,0);assert.match(caller.stdout,/127\.0\.0\.1:15433\/runtime_database/);assert.doesNotMatch(caller.stdout+caller.stderr,/caller|secret-that/);
 const fallback=run({});assert.equal(fallback.status,0);assert.match(fallback.stdout,/localhost:55433\/file_database/);assert.doesNotMatch(fallback.stdout+fallback.stderr,/file-user|file-password/);
 const unsafe=run({DATABASE_URL:'https://wrong.example/data'});assert.notEqual(unsafe.status,0);assert.match(unsafe.stderr,/No database command was executed/);
});
