import assert from 'node:assert/strict';
import test from 'node:test';
import {driveVehicleFitsCostume,normalizeDriveVehicleName} from '@bazaara/contracts';
const kit={requiresVehicleFitment:true,fitments:[{id:'verified-review',makeKey:'toyota',modelKey:'corolla',yearFrom:2020,yearTo:2024}]};
const verified={make:' TOYOTA ',model:'Corolla',modelYear:2023,modelYearVerified:true};
test('fitment matching uses exact normalized names and a verified covered year',()=>{
 assert.equal(driveVehicleFitsCostume(kit,verified),true);
 for(const changes of [{model:'Corolla Cross'},{modelYear:2019},{modelYear:2025},{modelYearVerified:false},{modelYear:null},{make:'Toyota-like'}])assert.equal(driveVehicleFitsCostume(kit,{...verified,...changes}),false);
 assert.equal(driveVehicleFitsCostume({...kit,fitments:[]},verified),false);
 assert.equal(driveVehicleFitsCostume({requiresVehicleFitment:false},verified),true);
 assert.equal(normalizeDriveVehicleName('  Mercedes   Benz  '),'mercedes benz');
});
