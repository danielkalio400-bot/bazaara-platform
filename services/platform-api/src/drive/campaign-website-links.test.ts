import {test} from 'node:test';import assert from 'node:assert/strict';
process.env.DATABASE_URL??='postgresql://fixture:fixture@127.0.0.1:1/drive_test_a1';
process.env.NODE_ENV='test';
const {websiteLinks}=await import('./experience-policy.js');
test('Rider and Driver celebration links retain the selected country and configured origin',()=>{const saved=process.env.DRIVE_SITE_URL;process.env.DRIVE_SITE_URL='https://drive.example.org';try{for(const role of ['RIDER','DRIVER'] as const)for(const market of ['NG','GH'] as const){const result=websiteLinks(role,market);assert.equal(result.links.celebrations,'https://drive.example.org/celebrations?market='+market);assert.equal(result.states.celebrations,'information');}}finally{if(saved===undefined)delete process.env.DRIVE_SITE_URL;else process.env.DRIVE_SITE_URL=saved;}});
