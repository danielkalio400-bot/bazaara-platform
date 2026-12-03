import ts from 'typescript';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {dirname,resolve,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
export async function loadModules(names){const app=resolve(dirname(fileURLToPath(import.meta.url)),'..'),directory=await mkdtemp(join(app,'.test-runtime-'));try{for(const name of names){const source=await readFile(join(app,'lib',name+'.ts'),'utf8');const compiled=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ES2022}}).outputText.replace(/from ['"]\.\/([^'"]+)['"]/g,"from './$1.mjs'").replace("from 'next/server'","from 'next/server.js'");await writeFile(join(directory,name+'.mjs'),compiled);}return {modules:await Promise.all(names.map(name=>import(pathToFileURL(join(directory,name+'.mjs')).href))),dispose:()=>rm(directory,{recursive:true,force:true})};}catch(error){await rm(directory,{recursive:true,force:true});throw error;}}
