import {spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

export function webBuild(app,root=fileURLToPath(new URL('../..',import.meta.url))){
 if(!['auto-web','booking-web','baztune-web','bchat-web','weather-web','workspace-web','bazid-web','bmap-web'].includes(app))throw Error('Choose Auto, Booking, BTune, BChat, Weather, Workspace, BazID or BMap.');
 const cli=path.join(root,'node_modules/next/dist/bin/next');
 if(!existsSync(cli))throw Error('Install project dependencies before building.');
 return {command:process.execPath,args:[cli,'build','--webpack'],cwd:path.join(root,'apps',app)};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const spec=webBuild(process.argv[2]);
 const result=spawnSync(spec.command,spec.args,{cwd:spec.cwd,stdio:'inherit',env:{...process.env,NODE_ENV:'production'}});
 if(result.error)throw result.error;
 process.exitCode=result.status??1;
}
