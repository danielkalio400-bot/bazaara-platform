import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import net from 'node:net';
import {execFile,spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import {parseArgs} from 'node:util';
import {fileURLToPath,pathToFileURL} from 'node:url';

export const ports=[8089,8090,3009,3057,4000,3004,3010];
export function roleConfig(role){
 if(!['Rider','Driver'].includes(role))throw Error('Role must be Rider or Driver.');
 return role==='Driver'?{role,folder:'drive-driver-mobile',appId:'com.bazaara.drive.driver',scheme:'exp+drive-driver-mobile',port:8090,webPort:3057}:{role,folder:'drive-rider-mobile',appId:'com.bazaara.bazaaradrive',scheme:'exp+bazaara-drive',port:8089,webPort:3009};
}
export function devicesFrom(text){
 return String(text).split(/\r?\n/).flatMap(line=>{const m=/^(\S+)\s+(device|offline|unauthorized)\b/.exec(line.trim());return m&&!m[1].startsWith('emulator-')?[{serial:m[1],state:m[2]}]:[];});
}
export function chooseDevice(devices,serial){
 if(serial)return devices.find(d=>d.serial===serial)??null;
 if(devices.length>1)throw Error('More than one phone is connected. Pass -DeviceSerial with one of: '+devices.map(d=>d.serial+' ('+d.state+')').join(', '));
 return devices[0]??null;
}
export const transportFailure=result=>/device.*not found|no devices|device.*offline|device.*unauthorized|error:\s*closed|transport error|cannot connect to daemon|connection (?:reset|closed)/i.test(result.stdout+'\n'+result.stderr);
export const ok=result=>result.code===0&&!/^\s*(?:Error:|Failure\s*\[|Exception)/im.test(result.stdout+'\n'+result.stderr);
export function adbDiagnostic(result){return [result.stdout,result.stderr].filter(Boolean).join('\n').trim()||('ADB exited with '+result.code+'.');}
export function runProcess(executable,args,{cwd,env=process.env,timeoutMs=15000}={}){
 return new Promise(resolve=>execFile(executable,args,{cwd,env,timeout:timeoutMs,maxBuffer:2*1024*1024,windowsHide:true},(error,stdout,stderr)=>resolve({code:error?(typeof error.code==='number'?error.code:1):0,stdout:String(stdout??''),stderr:String(stderr??'')+(error?.killed?'\nCommand timed out.':''),errorCode:error?.code})));
}
export function delay(ms,signal){
 if(signal?.aborted)return Promise.resolve();
 return new Promise(resolve=>{const finish=()=>{clearTimeout(timer);signal?.removeEventListener('abort',finish);resolve();};const timer=setTimeout(finish,ms);signal?.addEventListener('abort',finish,{once:true});});
}
export function metroReady(port,{timeoutMs=2000}={}){
 return new Promise(resolve=>{let settled=false;const finish=value=>{if(!settled){settled=true;resolve(value);}};
  const req=http.get({host:'127.0.0.1',port,path:'/status',agent:false},res=>{let body='';res.setEncoding('utf8');res.on('data',chunk=>{body+=chunk;if(body.length>8192){finish(false);req.destroy();}});res.on('end',()=>finish(res.statusCode===200&&body.trim()==='packager-status:running'));res.on('error',()=>finish(false));});
  req.setTimeout(timeoutMs,()=>{finish(false);req.destroy();});req.on('error',()=>finish(false));
 });
}
export function portOpen(port){return new Promise(resolve=>{const socket=net.connect({host:'127.0.0.1',port});let settled=false;const finish=value=>{if(settled)return;settled=true;socket.destroy();resolve(value);};socket.once('connect',()=>finish(true));socket.once('error',()=>finish(false));socket.setTimeout(500,()=>finish(false));});}
export function metroArgs(config){return [config.cli,'start','--dev-client','--localhost','--port',String(config.port),...(config.clear?['--clear']:[])];}
export function launchArgs(config){return ['-s',config.serial,'shell','am','start','-a','android.intent.action.VIEW','-p',config.appId,'-d',config.scheme+'://?__expo_url='+encodeURIComponent('http://127.0.0.1:'+config.port)];}
export function findAdb(explicit,env=process.env,platform=process.platform){
 const exe=platform==='win32'?'adb.exe':'adb',candidates=[];
 if(explicit)candidates.push(path.resolve(explicit));
 else{
  for(const dir of String(env.PATH??env.Path??'').split(path.delimiter))if(dir)candidates.push(path.join(dir,exe));
  for(const sdk of [env.ANDROID_HOME,env.ANDROID_SDK_ROOT,env.LOCALAPPDATA&&path.join(env.LOCALAPPDATA,'Android','Sdk')])if(sdk)candidates.push(path.join(sdk,'platform-tools',exe));
 }
 const found=candidates.find(file=>{try{return fs.statSync(file).isFile();}catch{return false;}});
 if(!found)throw Error('ADB was not found. Install Android SDK Platform-Tools or pass -AdbPath with the full path to adb.exe.');
 return found;
}
export function resolveConfig(values){
 if(Number(process.versions.node.split('.')[0])<22)throw Error('Use Node 22 or later.');
 if(values.build&&values.apk)throw Error('Choose either -Build or -ApkPath.');
 const role=roleConfig(values.role??'Rider'),root=path.resolve(values.root??path.join(path.dirname(fileURLToPath(import.meta.url)),'../..')),appRoot=path.join(root,'apps',role.folder);
 if(!fs.existsSync(path.join(appRoot,'package.json')))throw Error('Drive project not found: '+appRoot);
 const local=createRequire(path.join(appRoot,'package.json'));let expoPackage,cli;
 try{expoPackage=local.resolve('expo/package.json');cli=local.resolve('expo/bin/cli');local.resolve('expo-dev-client/package.json');}catch{throw Error('Install the existing Drive SDK 58 development-client dependencies first.');}
 const version=JSON.parse(fs.readFileSync(expoPackage,'utf8')).version;
 if(!/^58\./.test(version))throw Error('This launcher expects the existing Drive Expo SDK 58 project. Detected '+version+'.');
 const config={...role,root,appRoot,cli,expoPackage,node:process.execPath,adb:findAdb(values.adb),serial:values.serial??'',build:!!values.build,clear:!!values.clear,reuse:!!values.reuse,metroTimeoutMs:Number(values['metro-timeout']??300)*1000,usbTimeoutMs:Number(values['usb-timeout']??60)*1000};
 const appConfig=path.join(appRoot,'app.json');
 if(fs.existsSync(appConfig)){
  const expo=JSON.parse(fs.readFileSync(appConfig,'utf8')).expo;
  if(!/^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+$/.test(expo?.android?.package??'')||!/^[a-z0-9][a-z0-9._-]*$/.test(expo?.slug??''))throw Error('The Android package or Expo slug is not valid. Review the existing app.json.');
  config.appId=expo.android.package;config.scheme='exp+'+expo.slug;
 }
 if(!Number.isInteger(config.metroTimeoutMs)||config.metroTimeoutMs<10000||config.metroTimeoutMs>600000||!Number.isInteger(config.usbTimeoutMs)||config.usbTimeoutMs<5000||config.usbTimeoutMs>300000)throw Error('Invalid readiness timeout.');
 if(config.serial&&!/^[A-Za-z0-9._:-]{1,200}$/.test(config.serial))throw Error('Invalid device serial.');
 if(values.apk){config.apk=path.resolve(values.apk);if(!fs.existsSync(config.apk)||!fs.statSync(config.apk).isFile())throw Error('APK file not found: '+config.apk);}
 config.env={...process.env,EXPO_PUBLIC_API_BASE_URL:'http://127.0.0.1:4000',EXPO_PUBLIC_BAZID_BASE_URL:'http://127.0.0.1:3004',EXPO_PUBLIC_PAY_WEB_BASE_URL:'http://127.0.0.1:3010',EXPO_PUBLIC_DRIVE_WEB_BASE_URL:'http://127.0.0.1:3009',EXPO_PUBLIC_DRIVE_DRIVER_WEB_BASE_URL:'http://127.0.0.1:3057',EAS_BUILD_PROFILE:'development'};
 return config;
}

export function checkBuildDependencies(config){
 const local=createRequire(path.join(config.appRoot,'package.json'));
 const app=JSON.parse(fs.readFileSync(path.join(config.appRoot,'package.json'),'utf8'));
 const common=path.join(config.root,'packages','drive-native-ui','package.json');
 const shared=fs.existsSync(common)?JSON.parse(fs.readFileSync(common,'utf8')):{};
 for(const name of ['expo-audio','expo-calendar','expo-contacts','expo-camera','expo-haptics','expo-file-system','expo-sharing']){
  if(!app.dependencies?.[name]&&!shared.dependencies?.[name])continue;
  try{local.resolve(name+'/package.json');}catch{throw Error('Missing installed '+name+'. Run npm install in the project root, then retry -Build.');}
 }
}

export async function listDevices(adb,run=runProcess){
 const start=await run(adb,['start-server']);if(!ok(start))throw Error(adbDiagnostic(start));
 const result=await run(adb,['devices','-l']);if(!ok(result))throw Error(adbDiagnostic(result));
 return result.stdout.trim()||'No ADB devices were reported.';
}

export function createUsb(config,deps={}){
 const log=deps.log??console.log,warn=deps.warn??console.warn,now=deps.now??Date.now,sleep=deps.sleep??delay;
 const adb=deps.adb??((args,options)=>runProcess(config.adb,args,{...options,env:config.env}));
 async function list(){const result=await adb(['devices','-l']);return{result,devices:result.code===0?devicesFrom(result.stdout):[]};}
 async function wait(signal){
  const deadline=now()+config.usbTimeoutMs;let previous='';
  do{
   if(signal?.aborted)return false;
   const current=await list(),chosen=chooseDevice(current.devices,config.serial);
   if(chosen&&!config.serial)config.serial=chosen.serial;
   if(chosen?.state==='device')return true;
   const message=chosen?.state==='unauthorized'?'Unlock '+config.serial+' and tap Allow USB debugging.':chosen?.state==='offline'?'Phone '+config.serial+' is offline. Reconnect the USB data cable.':'Waiting for '+(config.serial?'the same phone '+config.serial:'one USB phone')+'. Keep it unlocked with USB debugging enabled.';
   if(message!==previous){warn(message);previous=message;}
   if(now()>=deadline)throw Error('USB phone is not ready. '+message+(current.result.code!==0?'\n'+adbDiagnostic(current.result):''));
   await sleep(1000,signal);
  }while(true);
 }
 async function command(args,{retry=true,timeoutMs=15000,signal}={}){
  for(let attempt=0;attempt<(retry?3:1);attempt++){
   if(signal?.aborted)throw Error('Drive startup cancelled.');
   const result=await adb(['-s',config.serial,...args],{timeoutMs});
   if(ok(result))return result;
   if(!retry||!transportFailure(result)||attempt===2)throw Error(adbDiagnostic(result));
   warn('USB connection interrupted; waiting for '+config.serial+'.');if(!await wait(signal))throw Error('Drive startup cancelled.');
  }
 }
 async function forward(signal){for(const port of ports)await command(['reverse','tcp:'+port,'tcp:'+port],{signal});log('USB forwarding ready for '+config.serial+'.');}
 async function installed(signal){
  // Only a completed package query can establish that an APK is missing.
  const result=await command(['shell','pm','path',config.appId],{signal});
  if(!/^package:/m.test(result.stdout))throw Error('The '+config.role+' app is not installed on '+config.serial+'. Run with -ApkPath once, or use -Build.');
 }
 async function open(signal){
  await installed(signal);
  const result=await command(launchArgs(config).slice(2),{signal});
  if(/unable to resolve Intent|does not exist|Exception|Error:/i.test(result.stdout+'\n'+result.stderr))throw Error('Android could not open the Drive development link.\n'+adbDiagnostic(result));
  log('Opened installed Drive '+config.role+' on '+config.serial+'.');
 }
 async function connected(){const current=await list();return current.result.code===0&&current.devices.some(d=>d.serial===config.serial&&d.state==='device');}
 return{adb,wait,command,forward,installed,open,connected,log,warn,now,sleep};
}

export async function monitorUsb(config,usb,{signal,alive,ready=metroReady}={}){
 const started=usb.now();let deadlineNotice=false,wasConnected=true,opened=false,readyNotice=false,nextOpen=0,connectionNotice=false;
 while(!signal?.aborted&&alive()){
  const connected=await usb.connected();
  if(signal?.aborted||!alive())break;
  if(!connected){
   if(!connectionNotice){usb.warn('USB phone '+config.serial+' disconnected or needs authorization. Metro stays running. Reconnect and unlock the same phone.');connectionNotice=true;}
   wasConnected=false;opened=false;readyNotice=false;
  }else{
   if(!wasConnected){
    try{await usb.forward(signal);wasConnected=true;connectionNotice=false;usb.log('Same phone reconnected; USB forwarding restored.');}catch(error){if(!signal?.aborted&&alive())usb.warn('Cannot restore USB forwarding: '+error.message);}
   }
   if(wasConnected&&!opened&&usb.now()>=nextOpen&&await ready(config.port)){
    if(signal?.aborted||!alive())break;
    if(!readyNotice){usb.log('Metro is ready on 127.0.0.1:'+config.port+'.');readyNotice=true;}
    try{await usb.open(signal);opened=true;}catch(error){if(!signal?.aborted&&alive())usb.warn('Could not open Drive yet: '+error.message);nextOpen=usb.now()+10000;}
   }
  }
  if(!opened&&!deadlineNotice&&usb.now()-started>=config.metroTimeoutMs&&alive()&&!signal?.aborted){usb.warn('Drive has not opened within the readiness window. Metro is still running; the launcher will keep checking USB and Metro.');deadlineNotice=true;}
  await usb.sleep(opened?3000:1000,signal);
 }
}

export async function runSession(config,deps={}){
 const usb=createUsb(config,deps),controller=new AbortController(),signal=controller.signal;
 let child=null,running=false,exit=null,stopping=false;
 const childSpawn=deps.spawn??spawn,isPortOpen=deps.portOpen??portOpen,isReady=deps.ready??metroReady;
 const buildRun=deps.buildRun??((args)=>new Promise((resolve,reject)=>{const buildProcess=childSpawn(config.node,args,{cwd:config.appRoot,env:config.env,stdio:'inherit',shell:false});buildProcess.once('error',reject);buildProcess.once('exit',code=>code===0?resolve():reject(Error('Expo build/configuration exited with '+code+'.')));}));
 const stop=()=>{if(stopping)return;stopping=true;controller.abort();if(child&&running)child.kill('SIGINT');};
 deps.signal?.addEventListener('abort',stop,{once:true});
 if(!deps.noSignals){process.on('SIGINT',stop);process.on('SIGTERM',stop);}
 try{
  if(deps.signal?.aborted)return 0;
  const server=await usb.adb(['start-server']);if(!ok(server))throw Error('ADB could not start.\n'+adbDiagnostic(server));
  if(!await usb.wait(signal))return 0;
  const occupied=await isPortOpen(config.port);
  if(occupied&&(!config.reuse||!await isReady(config.port)))throw Error('Port '+config.port+' is already in use. Keep its Metro terminal open. To use that existing Drive Metro, rerun with -ReuseMetro. A non-Metro service must be stopped separately.');
  if(config.apk){usb.log('Installing the explicitly supplied APK; existing app data is retained.');await usb.command(['install','-r',config.apk],{retry:false,timeoutMs:180000,signal});if(!await usb.wait(signal))return 0;}
  if(config.build){
   (deps.checkBuildDependencies??checkBuildDependencies)(config);
   const template=path.join(path.dirname(config.expoPackage),'template.tgz');if(!fs.existsSync(template))throw Error('The installed SDK 58 Android template was not found.');
   usb.log('Rebuilding the current native app. This is required after adding ExpoAudio or another native module.');
   await buildRun([config.cli,'prebuild','--platform','android','--no-install','--template',template]);
   if(!await usb.wait(signal))return 0;
   // Expo rejects --port with --no-bundler. The separate Metro process owns the role's port.
   await buildRun([config.cli,'run:android','--device',config.serial,'--no-bundler','--no-install']);
   if(!await usb.wait(signal))return 0;
  }
  await usb.installed(signal);await usb.forward(signal);
  if(signal.aborted)return 0;
  usb.log('Keep this terminal open. Ctrl+C stops this launcher'+(occupied?'; the reused Metro remains in its own terminal.':' and its Metro server.'));
  usb.log('Keep API 4000, BazID 3004, Wallet 3010 and Drive web '+config.webPort+' running.');
  if(occupied){
   usb.log('Using the existing Drive Metro on '+config.port+'.');
   await monitorUsb(config,usb,{signal,alive:()=>!stopping,ready:isReady});return 0;
  }
  running=true;
  child=childSpawn(config.node,metroArgs(config),{cwd:config.appRoot,env:config.env,stdio:'inherit',shell:false});
  const exited=new Promise((resolve,reject)=>{
   child.once('error',error=>{running=false;controller.abort();reject(error);});
   child.once('exit',(code,childSignal)=>{running=false;exit={code,signal:childSignal};controller.abort();resolve(exit);});
  });
  // Process launch failure may arrive while the first USB check is pending.
  exited.catch(()=>{});
  await monitorUsb(config,usb,{signal,alive:()=>running,ready:isReady});
  await exited;
  if(!stopping&&exit?.code!==0)throw Error('Metro exited with '+(exit?.code??exit?.signal)+'. Review the Metro error above. USB readiness did not stop it.');
  if(!stopping)usb.log('Metro has stopped. Run the launcher again when you want to restart it.');
  return 0;
 }finally{
  controller.abort();if(child&&running)child.kill('SIGTERM');
  deps.signal?.removeEventListener('abort',stop);
  if(!deps.noSignals){process.removeListener('SIGINT',stop);process.removeListener('SIGTERM',stop);}
 }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 try{
  const {values}=parseArgs({options:{root:{type:'string'},role:{type:'string'},apk:{type:'string'},adb:{type:'string'},serial:{type:'string'},build:{type:'boolean'},clear:{type:'boolean'},reuse:{type:'boolean'},list:{type:'boolean'},'metro-timeout':{type:'string'},'usb-timeout':{type:'string'}}});
  if(values.list)console.log(await listDevices(findAdb(values.adb)));
  else process.exitCode=await runSession(resolveConfig(values));
 }catch(error){console.error('\nDrive USB: '+error.message);process.exitCode=1;}
}
