// Prepare an installer for the existing Nova Cloud update feed. No self-install.
import fs from 'node:fs/promises';
import {existsSync, createReadStream, constants} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {createInterface} from 'node:readline/promises';
const here=path.dirname(fileURLToPath(import.meta.url));
const version='0.2.1', name='Nova Setup '+version+'.exe';
const hash=async file=>{
  const h=createHash('sha256');
  for await(const chunk of createReadStream(file)) h.update(chunk);
  return h.digest('hex');
};
const json=async file=>JSON.parse(await fs.readFile(file,'utf8'));
export async function prepare(root,stage,ui){
  const pkg=await json(path.join(root,'package.json'));
  if(pkg.name!=='nova'||pkg.build?.appId!=='app.nova.desktop'||!['0.2.0',version].includes(pkg.version))
    throw Error('Expected the Nova 0.2.0 or 0.2.1 source folder.');
  for(const f of ['public/index.html','public/town2-ui.js','server/update.js','electron/main.js','build/icon.ico','vendor/tts','vendor/whisper','node_modules/electron-builder/package.json']){
    if(!existsSync(path.join(root,f))) throw Error('Missing '+f+' in '+root+'. Use the original complete Windows project.');
  }
  if(!(await fs.readFile(ui,'utf8')).includes('function paintVillage(town)')) throw Error('Missing isometric town source.');
  for(const dir of ['public','server','electron','build'])await fs.cp(path.join(root,dir),path.join(stage,dir),{recursive:true});
  await fs.copyFile(ui,path.join(stage,'public/town2-ui.js'));
  for(const dir of ['node_modules','vendor'])await fs.symlink(path.join(root,dir),path.join(stage,dir),'junction');
  pkg.version=version;
  pkg.build.directories.output='dist';
  pkg.build.win.artifactName=name;
  await fs.writeFile(path.join(stage,'package.json'),JSON.stringify(pkg,null,2));
}
export async function publish(file,folder){
  const dest=path.join(folder,name);
  await fs.mkdir(folder,{recursive:true});
  const digest=await hash(file);
  if(existsSync(dest)){
    if(await hash(dest)!==digest)throw Error('A different 0.2.1 installer already exists. Nothing was overwritten.');
    return digest;
  }
  const tmp=dest+'.'+randomUUID()+'.part';
  try{
    await fs.copyFile(file,tmp,constants.COPYFILE_EXCL);
    if(await hash(tmp)!==digest)throw Error('Copy verification failed.');
    await fs.link(tmp,dest);
  }finally{await fs.rm(tmp,{force:true});}
  return digest;
}
export async function verifyFeed(base,digest,size){
  const url=new URL(base);
  if(!['127.0.0.1','localhost','[::1]'].includes(url.hostname)&&url.protocol!=='https:')throw Error('Use HTTPS for remote gateways.');
  const r=await fetch(base.replace(/\/+$/,'')+'/update/latest',{signal:AbortSignal.timeout(8000),cache:'no-store'});
  if(!r.ok)throw Error('Gateway HTTP '+r.status);
  const m=await r.json();
  if(m.version!==version||Number(m.size)!==size||m.sha256?.toLowerCase()!==digest||!(m.downloadUrl||m.url))
    throw Error('The gateway does not yet advertise this exact installer.');
}
async function main(){
  if(process.platform!=='win32'||Number(process.versions.node.split('.')[0])<20)throw Error('Run on Windows with Node.js 20 or newer.');
  const rel=path.join('Documents','Default Project','abacus-lite');
  const roots=[path.resolve(here,'..'),process.cwd(),path.join(os.homedir(),'OneDrive',rel),path.join(os.homedir(),rel)];
  const rl=createInterface({input:process.stdin,output:process.stdout});
  try{
    const root=path.resolve(process.argv[2]||roots.find(r=>existsSync(path.join(r,'electron/main.js'))&&existsSync(path.join(r,'build/icon.ico')))||(await rl.question('Full path to your abacus-lite folder: ')).trim().replace(/^"|"$/g,''));
    const ui=path.resolve(here,'../public/town2-ui.js');
    const stage=await fs.mkdtemp(path.join(os.tmpdir(),'Nova-town-'));
    let file;
    try{
      console.log('Preparing Nova '+version+' from '+root);
      await prepare(root,stage,ui);
      const builder=path.join(root,'node_modules/electron-builder');
      const bin=(await json(path.join(builder,'package.json'))).bin;
      const run=spawnSync(process.execPath,[path.join(builder,typeof bin==='string'?bin:bin['electron-builder']),'--win','nsis','--x64','--publish','never'],{cwd:stage,stdio:'inherit'});
      if(run.status!==0)throw run.error||Error('Windows build failed. No update was published.');
      const built=path.join(stage,'dist',name);
      const header=await fs.open(built,'r');
      try{const buf=Buffer.alloc(2);await header.read(buf,0,2,0);if(buf.toString()!=='MZ'||(await header.stat()).size<1000000)throw Error('Invalid Windows installer.');}finally{await header.close();}
      const out=await fs.mkdtemp(path.join(root,'town-release-'));
      file=path.join(out,name);
      await fs.copyFile(built,file,constants.COPYFILE_EXCL);
      if(await hash(built)!==await hash(file))throw Error('Build copy verification failed.');
    }finally{
      for(const dir of ['node_modules','vendor']){
        const link=path.join(stage,dir);
        if((await fs.lstat(link).catch(()=>null))?.isSymbolicLink())await fs.unlink(link);
      }
      await fs.rm(stage,{recursive:true,force:true});
    }
    console.log('Installer ready at '+file);
    const folder=path.resolve(process.env.NORU_UPDATE_DIR||path.join(root,'dist'));
    console.log('Gateway update folder: '+folder);
    console.log('Publishing offers this build to ALL users of that gateway. If the gateway runs elsewhere, copy the installer to its update folder instead.');
    if((await rl.question('Type PUBLISH to make the update available, or Enter to keep the build private: ')).trim()!=='PUBLISH')return;
    const digest=await publish(file,folder);
    console.log('Installer copied. SHA-256 '+digest);
    const base=process.env.NORU_CLOUD_URL||'http://127.0.0.1:8787/v1';
    try{
      await verifyFeed(base,digest,(await fs.stat(file)).size);
      console.log('Gateway verified. In Nova connected to this gateway, open Settings > Update Nova > Check again > Update now > Install & restart.');
    }catch(e){throw Error('File copied but feed verification failed at '+base+': '+e.message+' Check the running gateway and its NORU_UPDATE_DIR.');}
  }finally{rl.close();}
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(e=>{console.error(e.message);process.exitCode=1;});
