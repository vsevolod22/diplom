#!/usr/bin/env node
// Exact restored incident terminalization. No app stop/start/build or migration.
// Two fresh snapshots are compared to each other, never to pre-restoration data.
import * as fs from 'node:fs';
import * as crypto from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire, isBuiltin } from 'node:module';
import ts from 'typescript';
import { isDeepStrictEqual as equal } from 'node:util';
import { PROJECT, STATE, runIsolatedDocker, validateExportManifest, helperAuthorityProjection, assertReconciliationHistory } from './public-image-stand.mjs';
import { dockerEnvironment } from './local-stand.mjs';
import { directory, writeExclusive, syncDirectory } from './setup-local-cve.mjs';
import { privateFile, byteFile, directoryIdentity } from './public-llm-build-continuation.mjs';
import { captureOpenAiPreflightState, expectedPublicLlmConfig, publicLlmEnvironmentOverlay,
  validatePublicLlmImage, validatePublicLlmContainer, inspectCurrentPublicLlmNamespace,
  currentPublicLlmHelperArguments, validateCurrentPublicLlmHelper, PUBLIC_LLM_EXPORT_PROGRAM,
  publicAuthSchema, sealedSnapshotDatabase, validateCurrentAuditHistory, capturePublicLlmSource } from './public-llm-stand.mjs';
import { assertNoOpenAiDockerSecret, PUBLIC_IMAGE_OPERATIONS } from './public-llm-source-build.mjs';
import { captureDeploymentCatalog } from './public-llm-deployment-catalog.mjs';
import { readCurrentBackupExport, transferCurrentBackupSnapshot } from './public-current-backup-transfer.mjs';
import { captureOpenAiRestoreSource, readOpenAiRestoreBaseline, decodeOpenAiRestoreBatch,
  collectOpenAiRestoreMetadata, openAiRestoreReadyProgram, classifyOpenAiRestoreReadiness, captureOpenAiRestoreEvidence } from './public-openai-prebuild-restore.mjs';

import { INCIDENT, OLD } from './public-images-v6-restore-03abeabc.mjs';
import { PUBLIC_DRAIN_PROBE } from './refresh-public-cve.mjs';
export const TERMINAL = Object.freeze({
  attempt: 'terminalize-restored-v6',
  restoreEntry: '6176a5b3fc6f283fda760b73c609c0ddc6a005671e7af6e32b4be9c7a813f045',
  restoreAuthority: 'eea40a8f3204db88299364e682acbfe1da61aebd8673803182805f7b190f6030',
});
const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), SELF = 'scripts/public-images-v6-terminalize-03abeabc.mjs';
const requireApi = createRequire(new URL('../server/api/package.json', import.meta.url));
const roles = Object.keys(OLD).sort(), phases = ['fresh-before', 'fresh-after'];
const need = v => { if (!v) throw Error('INCIDENT_RESTORE_GUARD'); };
const exists = p => fs.lstatSync(p, { throwIfNoEntry: false }) !== undefined;
const names = p => fs.readdirSync(p).sort();
const canonical = v => Array.isArray(v) ? v.map(canonical) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, canonical(v[k])])) : v;
const hash = v => crypto.createHash('sha256').update(typeof v === 'string' ? v : JSON.stringify(canonical(v))).digest('hex');
const hex = v => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
const parse = s => JSON.parse(s);
const role = c => c.Config.Labels['com.docker.compose.service'];
const epoch = c => [c.Id,c.State.StartedAt,c.State.FinishedAt,c.State.Pid,c.RestartCount,c.State.Running,c.State.Status,c.State.ExitCode,c.State.Error];
const stamp = s => [s.dev,s.ino,s.uid,s.mode,s.nlink,s.size,s.mtimeMs,s.ctimeMs];
function control(c) {
  const command = [...(c.Config.Entrypoint ?? []), ...c.Config.Cmd];
  need(c.Path === command[0] && equal(c.Args, command.slice(1))); assertNoOpenAiDockerSecret(c.Config);
  const config = structuredClone(c.Config); config.Env = config.Env.filter(v => !v.startsWith('SCAN_JWT_SECRET='));
  return hash({Name:c.Name,Image:c.Image,Path:c.Path,Args:c.Args,Config:config,HostConfig:c.HostConfig,
    Mounts:[...c.Mounts].sort((a,b)=>a.Destination.localeCompare(b.Destination))});
}
export function validateIncidentState(c, running) {
  need(c.RestartCount === 0 && !c.State.OOMKilled && !c.State.Paused && !c.State.Restarting && !c.State.Dead && !c.State.Error);
  need(c.State.Running === running && c.State.Status === (running ? 'running' : 'exited'));
  if (running) need(Number.isSafeInteger(c.State.Pid) && c.State.Pid > 0 && c.State.ExitCode === 0);
  else {
    need(c.State.Pid === 0);
    need(role(c).endsWith('volume-init') && c.State.ExitCode === 0);
  }
  need(Number.isFinite(Date.parse(c.State.StartedAt)) && c.State.StartedAt !== '0001-01-01T00:00:00Z');
}
const sameStores = (a,b) => a?.historyVersion === 4 && b?.historyVersion === 4 && a.llm !== null && b.llm !== null && equal(a.core,b.core) && equal(a.llm,b.llm);
export async function executeIncidentTerminalization(ops) {
  await ops.verify(); await ops.idle(); await ops.intent();
  const fresh = await ops.snapshot('fresh-before');
  await ops.idle();
  need(sameStores(fresh, await ops.snapshot('fresh-after')));
  await ops.idle(); await ops.ready('worker'); await ops.ready('api'); await ops.ready('web');
  await ops.verify(); await ops.archive();
  return { outcome:'restored-old-v6-terminalized', preserved:true, migration:false, appLifecycle:false, lockRetained:false };
}

export function captureIncidentTerminalSource(root) {
  const manifest=capturePublicLlmSource(root,{openai:true}),base=captureOpenAiRestoreSource(root);
  const restore=byteFile(join(root,'scripts/public-images-v6-restore-03abeabc.mjs'),false,{maxBytes:1024**2});
  const self=byteFile(join(root,SELF),false,{maxBytes:1024**2,captureText:true});
  need(restore.sha256===TERMINAL.restoreEntry);
  const allowed=new Set([...manifest.manifest.executionClosure.modules,'scripts/public-openai-prebuild-restore.mjs','scripts/public-images-v6-restore-03abeabc.mjs']);
  const ast=ts.createSourceFile(SELF,self.text,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS),edges=[];need(ast.parseDiagnostics.length===0);
  const visit=node=>{
    if((ts.isImportDeclaration(node)||ts.isExportDeclaration(node))&&node.moduleSpecifier){
      need(ts.isStringLiteralLike(node.moduleSpecifier));const spec=node.moduleSpecifier.text;
      if(spec.startsWith('.')){need(/^\.\/[a-z0-9-]+\.mjs$/.test(spec));const target='scripts/'+spec.slice(2);need(allowed.has(target));edges.push(SELF+' -> '+target);}
      else need(isBuiltin(spec)||spec==='typescript');
    }
    if(ts.isCallExpression(node)){
      need(node.expression.kind!==ts.SyntaxKind.ImportKeyword);
      if(ts.isIdentifier(node.expression)&&['require','requireApi'].includes(node.expression.text))need(node.expression.text==='requireApi'&&node.arguments.length===1&&ts.isStringLiteralLike(node.arguments[0])&&node.arguments[0].text==='better-sqlite3');
    }
    ts.forEachChild(node,visit);
  };visit(ast);
  const verify=()=>{manifest.verify();base.verify();restore.verify();self.verify();};verify();
  return {verify,digest:hash({base:base.digest,restore:restore.sha256,entry:self.sha256,edges}),entry:self.sha256,files:base.files+2,modules:base.modules+2};
}

export function prepareIncidentTerminalization(options) {
  return prepareBoundIncidentTerminalization(TERMINAL.restoreAuthority, options);
}
// Deterministic positive fixtures must not forge the real authority's digest.
// This seam requires a separate real directory and fake engine/HTTP adapters;
// it is not reachable from CLI, and cannot target the production project root.
export function createIncidentTerminalFixture(restoreAuthority) {
  need(hex(restoreAuthority));
  return options => {
    need(options && typeof options.root==='string' && resolve(options.root)!==ROOT && fs.realpathSync(options.root)!==ROOT);
    need(typeof options.run==='function' && options.run!==runIsolatedDocker && typeof options.request==='function' && options.request!==fetch);
    need(options.ambient && equal(Object.keys(options.ambient),[]));
    return prepareBoundIncidentTerminalization(restoreAuthority,options);
  };
}
async function prepareBoundIncidentTerminalization(restoredAuthority,{root=ROOT,run=runIsolatedDocker,ambient=process.env,
  now=()=>performance.now(),sleep=ms=>new Promise(r=>setTimeout(r,ms)),request=fetch}={}) {
  let phase='admission', claimed=false, archiveStarted=false;
  const records=[], snapshots=[], snapshotDirectories=[];
  const reportError = error => { const e=Error('TERMINAL_03ABEABC_REFUSED_OR_HOLD'); e.phase=phase; e.claimed=claimed; return e; };
  try {
    need(resolve(root)===root && fs.realpathSync(root)===root);
    const statePath=join(root,STATE),audit=join(statePath,'llm-deployments',INCIDENT.audit),lock=join(statePath,'.operation.lock'),stage=join(lock,'llm-candidate'),attempt=join(audit,TERMINAL.attempt),restored=join(audit,INCIDENT.attempt);
        const archiveParent=join(statePath,'exact-recovery-compensations'),archiveTarget=join(archiveParent,'images-v6-'+INCIDENT.audit.slice(7));
        need(!exists(archiveTarget));
        const archiveParentGuard=exists(archiveParent)?directoryIdentity(archiveParent):()=>need(!exists(archiveParent));
    need(!exists(attempt));
    phase='source';const source=captureIncidentTerminalSource(root),self=byteFile(join(root,SELF),false,{maxBytes:1024**2});
    const restoredSeal=captureOpenAiRestoreEvidence(restored);
    const saved=parse(privateFile(join(restored,'authority.json'),4*1024**2).bytes),receipt=parse(privateFile(join(restored,'restored-existing-v6.json'),4096).bytes);
    need(hash(saved)===restoredAuthority && saved.source===INCIDENT.source && saved.entry===TERMINAL.restoreEntry && saved.audit===INCIDENT.audit);
    need(equal(receipt,{version:1,audit:INCIDENT.audit,review:restoredAuthority,source:INCIDENT.source,entry:TERMINAL.restoreEntry,outcome:'restored-old-v6-maintenance-hold',preserved:true,authSchema:'A2',migration:false,publishedProfileUnchanged:true,lockRetained:true,web:200,auth:401}));
    const oldPhases=['fenced','before-api','after-api'],restarted=['egress','worker','api','web'];
    need(equal(names(restored),[
      'authority.json','restored-existing-v6.json',...['worker','api','web'].map(n=>'ready-'+n+'.json'),
      ...restarted.flatMap(n=>['start-'+n+'-submission.json','started-'+n+'.json']),
      ...oldPhases.flatMap(n=>[n,'verified-'+n+'.json','helper-'+n+'.json',...['submission','start-submission','stop-submission','remove-submission','retired'].map(s=>'helper-'+n+'-'+s+'.json')]),
    ].sort()));
    const oldRead=name=>parse(privateFile(join(restored,name),65536).bytes);
    for(const label of oldPhases){
      const helper=oldRead('helper-'+label+'.json');need(equal(Object.keys(helper).sort(),['id','image'])&&hex(helper.id)&&helper.image===OLD.api[1]);
      need(equal(oldRead('helper-'+label+'-submission.json'),{version:1,name:PROJECT+'-llm-'+restoredAuthority.slice(0,32)+'-'+label,image:OLD.api[1],purpose:'backup'}));
      for(const step of ['start','stop','remove'])need(equal(oldRead('helper-'+label+'-'+step+'-submission.json'),{id:helper.id}));
      need(equal(oldRead('helper-'+label+'-retired.json'),{id:helper.id,exit:0}));
    }
    for(const name of restarted)need(equal(oldRead('start-'+name+'-submission.json'),{id:OLD[name][0],image:OLD[name][1],operation:'start-same-id'}));
    for(const name of ['worker','api'])need(equal(oldRead('ready-'+name+'.json'),{ready:true}));
    need(equal(oldRead('ready-web.json'),{web:200,auth:401}));
    phase='published-state';const captured=captureOpenAiPreflightState(root),selection=captured.priorSelection,profile=captured.profile;
    need(selection.version===6 && !Object.hasOwn(selection,'operations') && profile.version===2 && profile.cve);
        need(equal(selection,saved.selection)&&equal(profile,saved.profile)&&equal(stamp(fs.lstatSync(join(statePath,'scan-jwt'))),saved.jwtIdentity));
    const dirs=[statePath,dirname(audit),audit,lock,stage].map(directoryIdentity);
    phase='incident-marker';const markerFile=privateFile(join(lock,'mutation.json')),marker=parse(markerFile.bytes);
    need(equal(marker,{version:1,project:PROJECT,command:'public-openai-worker-egress-upgrade',phase:'fence-web',endpoint:marker.endpoint,authMigration:'auth-a2-to-a3',authMigrationAck:'--ack-auth-a2-to-a3'}));
    need(/^unix:\/\/\/[^\s\0]+$/.test(marker.endpoint));
    phase='incident-schema';const schema=privateFile(join(audit,'history-schema-preflight.json'));
    need(equal(parse(schema.bytes),{version:1,historyVersion:4,migrateSummary:false}));
    phase='incident-stage';const stageFiles=names(stage).map(n=>privateFile(join(stage,n),16384));
    need(equal(stageFiles.map(f=>f.path.split('/').at(-1)),['compose.cve.json','compose.llm-env.json']));
    need(stageFiles[0].bytes===privateFile(join(statePath,'compose.cve.json'),16384).bytes);
    need(equal(parse(stageFiles[1].bytes),publicLlmEnvironmentOverlay({...selection,operations:PUBLIC_IMAGE_OPERATIONS})));
    phase='published-images';const pinsFile=privateFile(join(statePath,'compose.images.json'),16384),pins=parse(pinsFile.bytes);
    need(equal(Object.keys(pins),['services']) && equal(Object.keys(pins.services).sort(),roles));
    for(const n of roles) need(equal(pins.services[n],{image:OLD[n][1]}));
    phase='catalog';const catalog=captureDeploymentCatalog(root),completed=catalog.entries.filter(e=>e.name!==INCIDENT.audit).map(e=>privateFile(join(e.path,'complete.json'),4096));
    for(const p of completed)need(equal(parse(p.bytes),{version:1,project:PROJECT,preserved:true}));
    need(catalog.active.includes(INCIDENT.audit));
    phase='release-metadata';const cvePaths=[profile.cve.releaseHostDir,join(profile.cve.releaseHostDir,'db'),profile.cve.publicKeyPath,
      ...['descriptor.json','descriptor.sig','bundle.bin','db/metadata.json','db/trivy.db'].map(n=>join(profile.cve.releaseHostDir,n))];
    const cve=cvePaths.map(p=>{need(p.startsWith(statePath+'/')&&fs.realpathSync(p)===p);return {path:p,identity:stamp(fs.lstatSync(p))};});
    const originals=[markerFile,schema,pinsFile,...stageFiles,...completed];let attemptIdentity;
        need(equal(originals.map(p=>({path:p.path.slice(statePath.length+1),identity:p.identity,digest:hash(p.bytes)})),saved.originalEvidence));
        assertReconciliationHistory(root);
    const fence=()=>{
      need(!archiveStarted);source.verify();self.verify();captured.verify();dirs.forEach(f=>f());catalog.verify();archiveParentGuard();restoredSeal.verifyIdentityAt(restored);
      need(equal(names(lock),['llm-candidate','mutation.json']) && equal(names(stage),['compose.cve.json','compose.llm-env.json']));
      need(equal(names(audit),['history-schema-preflight.json',INCIDENT.attempt,...(claimed?[TERMINAL.attempt]:[])].sort()));
      need(!names(statePath).some(n=>n.endsWith('.lock')&&n!=='.operation.lock'));
      if(claimed){attemptIdentity();need(equal(names(attempt),[...records.map(p=>p.path.split('/').at(-1)),...snapshotDirectories].sort()));}
      for(const p of [...originals,...records])p.verify();for(const s of snapshots)s.verify();
      for(const p of cve)need(fs.realpathSync(p.path)===p.path&&equal(stamp(fs.lstatSync(p.path)),p.identity));
    };
    phase='protected-fences';fence();const disk=fs.statfsSync(statePath);need(disk.bavail*disk.bsize>=4*1024**3);
    const env=dockerEnvironment(ambient);delete env.DOCKER_CONTEXT;delete env.DOCKER_TLS_VERIFY;delete env.DOCKER_CERT_PATH;
    env.DOCKER_HOST=marker.endpoint;env.COMPOSE_DISABLE_ENV_FILE='1';const options={root,env},deadline=now()+1800000;
    const dispatch=async(args,extra={})=>{fence();need(now()<deadline);const result=await run(args,{...options,...extra,timeout:Math.max(1,Math.floor(Math.min(extra.timeout??30000,deadline-now())))});fence();return result;};
    const model=expectedPublicLlmConfig(root,profile.cve,selection);
    const volumeNames=[PROJECT+'_auth_accounts',PROJECT+'_scan_ledger',selection.keyVolume,selection.credentialVolume];need(new Set(volumeNames).size===4&&volumeNames.every(v=>typeof v==='string'));
    const networkNames=Object.keys(model.networks).map(n=>model.networks[n].name??PROJECT+'_'+n);
    const metadata=async args=>{
      const [kind,op,...refs]=args;need(['container','image','volume','network'].includes(kind)&&['inspect','ls'].includes(op));
      if(op==='inspect'){
        need(refs.length>0&&refs.length<=16&&new Set(refs).size===refs.length);
        for(const ref of refs)need(kind==='container'?hex(ref)||roles.some(n=>ref===PROJECT+'-'+n+'-1'):kind==='image'?/^sha256:[a-f0-9]{64}$/.test(ref)||ref.startsWith(PROJECT+'-'):kind==='volume'?volumeNames.includes(ref):networkNames.includes(ref));
        return dispatch(args);
      }
      if(kind==='image')return dispatch([...args,'--filter','reference='+PROJECT+'-*']);
      if(args.includes('--filter')){need(args.filter((_,i)=>args[i-1]==='--filter').every(f=>volumeNames.some(v=>f==='volume='+v)));return dispatch(args);}
      const a=await dispatch([...args,'--filter','name='+(kind==='container'?'^/':'^')+PROJECT+(kind==='container'?'-':'_')]);
      const b=await dispatch([...args,'--filter','label=com.docker.compose.project='+PROJECT]);
      return [...new Set((a+'\n'+b).split('\n').filter(Boolean))].join('\n');
    };
    const one=async(kind,ref)=>{const a=parse(await metadata([kind,'inspect',ref]));need(a.length===1);return a[0];};
    phase='daemon';need(parse(await dispatch(['info','--format','{{json .ID}}']))===INCIDENT.daemon);
    // Original event proof remains sealed inside restored authority; no log retention
    // assumption or new permission to accept a stopped gateway is introduced.
    phase='immutable-images';const images={};for(const n of roles){const im=await one('image',OLD[n][1]);need(im.Id===OLD[n][1]);validatePublicLlmImage(im,n);images[n]=im;}
    phase='namespace';const inventory=await inspectCurrentPublicLlmNamespace(metadata,options,root,profile.cve,selection,{secret:captured.jwt,images});
    need(inventory.containers.length===8&&inventory.networks.length===8&&inventory.volumes.length===4);
    phase='peer-control';const peers=new Map(inventory.containers.map(c=>[role(c),c]));need(equal([...peers.keys()].sort(),roles));
    for(const [n,c]of peers){
      const original=saved.peers.find(p=>p.name===n);need(original&&c.Id===OLD[n][0]&&c.Image===OLD[n][1]&&control(c)===original.control);
      const started=['egress','worker','api','web'].includes(n)?parse(privateFile(join(restored,'started-'+n+'.json'),4096).bytes):null;
      need(equal(epoch(c),started?started.epoch:original.epoch)&&(!started||equal(Object.keys(started).sort(),['epoch','id'])&&started.id===c.Id));
      validateIncidentState(c,!n.endsWith('volume-init'));
    }
    need(peers.get('api').State.Health?.Status==='healthy'&&equal(inventory.volumes,saved.volumes));
    need(equal(inventory.networks.map(n=>({...n,Containers:{}})),saved.networks.map(n=>({...n,Containers:{}}))));
    let activeHelper=null;
    const batch=async(kind,refs)=>{const unique=[...new Set(refs)];return decodeOpenAiRestoreBatch(kind,unique,await metadata([kind,'inspect',...unique]));};
    const verify=async()=>{
      fence();const userRequests=volumeNames.flatMap(volume=>[true,false].map(all=>({volume,all})));
      const [daemon,containers,ims,vols,nets,...lists]=await collectOpenAiRestoreMetadata([
        ()=>dispatch(['info','--format','{{json .ID}}']),()=>batch('container',[...peers.values()].map(c=>c.Id).concat(activeHelper?[activeHelper.id]:[])),
        ()=>batch('image',roles.map(n=>images[n].Id)),()=>batch('volume',volumeNames),()=>batch('network',inventory.networks.map(n=>n.Name)),
        ()=>metadata(['network','ls','--format','{{.Name}}\t{{.Label "com.docker.compose.project"}}']),
        ()=>metadata(['volume','ls','--format','{{.Name}}\t{{.Label "com.docker.compose.project"}}']),
        ()=>metadata(['container','ls','--all','--no-trunc','--format','{{.ID}}\t{{.Names}}\t{{.Label "com.docker.compose.project"}}']),
        ...userRequests.map(({volume,all})=>()=>metadata(['container','ls',...(all?['--all']:[]),'--no-trunc','--filter','volume='+volume,'--format','{{.ID}}'])),
      ]);need(parse(daemon)===INCIDENT.daemon);
      for(const [n,previous]of peers){const c=containers.get(previous.Id);need(c.Id===previous.Id&&control(c)===control(previous)&&equal(epoch(c),epoch(previous)));validateIncidentState(c,previous.State.Running);validatePublicLlmContainer(c,n,model.services[n],images[n],model,{secret:captured.jwt,images},selection);if(n==='api'&&previous.State.Running&&previous.State.Health?.Status==='healthy')need(c.State.Health?.Status==='healthy');}
      for(const n of roles){const im=ims.get(images[n].Id);need(im.Id===images[n].Id&&im.Os===images[n].Os&&equal(im.Config,images[n].Config));validatePublicLlmImage(im,n);}
      for(const v of inventory.volumes)need(equal(vols.get(v.Name),v));
      const lines=s=>s.trim().split('\n').filter(Boolean).sort();
      need(equal(lines(lists[0]),inventory.networks.map(n=>n.Name+'\t'+PROJECT).sort()));
      need(equal(lines(lists[1]),inventory.volumes.filter(v=>v.Name.startsWith(PROJECT+'_')).map(v=>v.Name+'\t'+PROJECT).sort()));
      for(const n of inventory.networks){const current=nets.get(n.Name);need(equal({...current,Containers:{}},{...n,Containers:{}}));need(equal(Object.keys(current.Containers??{}).sort(),[...peers.values()].filter(c=>c.State.Running&&Object.hasOwn(c.NetworkSettings.Networks,n.Name)).map(c=>c.Id).sort()));}
      need(equal(lines(lists[2]),[...peers.values()].map(c=>[c.Id,c.Name.slice(1),PROJECT].join('\t')).concat(activeHelper?[[activeHelper.id,activeHelper.name,PROJECT].join('\t')]:[]).sort()));
      if(activeHelper){const c=containers.get(activeHelper.id);validateCurrentPublicLlmHelper(c,activeHelper.name,images.api,'backup',activeHelper.mode);if(activeHelper.control)need(hash(helperAuthorityProjection(c))===activeHelper.control);if(activeHelper.mode==='running'&&activeHelper.execution)need(equal([c.Created,c.State.StartedAt,c.State.Pid,c.RestartCount],activeHelper.execution));if(activeHelper.mode==='exited')need(c.State.ExitCode===0&&c.State.StartedAt===activeHelper.execution[1]);}
      for(const [i,{volume,all}]of userRequests.entries()){const wanted=[...peers.values()].filter(c=>(all||c.State.Running)&&c.Mounts.some(m=>m.Type==='volume'&&m.Name===volume)).map(c=>c.Id);if(activeHelper&&(all||activeHelper.mode==='running')&&[PROJECT+'_auth_accounts',PROJECT+'_scan_ledger'].includes(volume))wanted.push(activeHelper.id);need(equal(lines(lists[i+3]),wanted.sort()));}fence();
    };
    phase='repeated-metadata';await verify();
    const authority={version:1,audit:INCIDENT.audit,authority:'restored-receipt-and-fresh-current-stores',restoredAuthority,restoredEvidence:restoredSeal.digest,source:source.digest,entry:self.sha256,daemon:INCIDENT.daemon,endpoint:marker.endpoint,selection,profile,pins,
      peers:[...peers].map(([name,c])=>({name,id:c.Id,image:c.Image,control:control(c),epoch:epoch(c)})),networks:inventory.networks,volumes:inventory.volumes,
      originalEvidence:originals.map(p=>({path:p.path.slice(statePath.length+1),identity:p.identity,digest:hash(p.bytes)})),jwtIdentity:stamp(fs.lstatSync(join(statePath,'scan-jwt')))};
    const review=hash(authority),DB=requireApi('better-sqlite3');let nextSnapshot=0;
    const idle=async()=>{
      phase='idle';await verify();
      const counts=parse(await dispatch(['container','exec',peers.get('worker').Id,'node','-e',PUBLIC_DRAIN_PROBE]));
      need(equal(Object.keys(counts).sort(),['jobs','leases','outbox'])&&Object.values(counts).every(v=>v===0));await verify();
    };
    const record=(name,value)=>{fence();const p=join(attempt,name);writeExclusive(p,JSON.stringify(value),0o600);syncDirectory(attempt);records.push(privateFile(p,4*1024**2));};
    const snapshot=async label=>{
      phase='snapshot-'+label;need(label===phases[nextSnapshot]);await verify();snapshots.forEach(p=>p.verifyBytes());
      const output=join(attempt,label);fs.mkdirSync(output,{mode:0o700});snapshotDirectories.push(label);syncDirectory(attempt);
      const name=PROJECT+'-llm-'+review.slice(0,32)+'-'+(label==='fresh-before'?'fenced':'before-api'),image=images.api;
      record('helper-'+label+'-submission.json',{version:1,name,image:image.Id,purpose:'backup'});
      const id=(await dispatch(currentPublicLlmHelperArguments(name,image.Id,'backup'))).trim();need(hex(id));activeHelper={id,name,mode:'created'};record('helper-'+label+'.json',{id,image:image.Id});
      const check=async mode=>{const c=await one('container',id);need(c.Id===id);validateCurrentPublicLlmHelper(c,name,image,'backup',mode);const h=hash(helperAuthorityProjection(c));if(activeHelper.control)need(h===activeHelper.control);else activeHelper.control=h;if(mode==='running'){const e=[c.Created,c.State.StartedAt,c.State.Pid,c.RestartCount];if(activeHelper.execution)need(equal(e,activeHelper.execution));else activeHelper.execution=e;}if(mode==='exited')need(c.State.ExitCode===0&&c.State.StartedAt===activeHelper.execution[1]);for(const m of c.Mounts.filter(m=>m.Type==='volume'))need(inventory.volumes.some(v=>v.Name===m.Name&&v.Mountpoint===m.Source&&m.Driver==='local'));await verify();};
      await check('created');record('helper-'+label+'-start-submission.json',{id});await dispatch(['container','start',id]);activeHelper.mode='running';await check('running');
      const end=now()+120000;for(;;){await check('running');const r=parse(await dispatch(['container','exec',id,'node','-e',"const fs=require('node:fs');try{process.stdout.write(fs.readFileSync('/backup/ready.json','utf8'));}catch{process.stdout.write('{}');}"]));if(r.ready===true){need(r.llmPresent===true);break;}need(now()<end);await sleep(1000);}
      for(const group of ['core','llm']){const dir=join(output,group);fs.mkdirSync(dir,{mode:0o700});syncDirectory(output);const read=request=>readCurrentBackupExport({request,check:()=>check('running'),dispatch:r=>dispatch(['container','exec',id,'node','-e',PUBLIC_LLM_EXPORT_PROGRAM,JSON.stringify({group,request:r})]),phase:label,group});const manifest=await read({action:'manifest'});validateExportManifest(manifest);writeExclusive(join(dir,'private-manifest.json'),JSON.stringify(manifest),0o600);syncDirectory(dir);for(const role of ['auth','ledger'])await transferCurrentBackupSnapshot({dir,role,manifest,readChunk:read,verify:()=>check('running'),phase:label,group});need(equal(manifest,await read({action:'manifest'})));syncDirectory(dir);}
      await check('running');record('helper-'+label+'-stop-submission.json',{id});await dispatch(['container','stop','--time','10',id],{timeout:20000});activeHelper.mode='exited';await check('exited');record('helper-'+label+'-remove-submission.json',{id});await dispatch(['container','rm',id]);activeHelper=null;record('helper-'+label+'-retired.json',{id,exit:0});await verify();
      for(const group of ['core','llm'])need(equal(names(join(output,group)),['auth.sqlite','ledger.sqlite','private-manifest.json']));
      const proof=await readOpenAiRestoreBaseline(output,DB);snapshots.push(proof);
      const ReadDB=sealedSnapshotDatabase(DB),auth=new ReadDB(join(output,'core/auth.sqlite'),{readonly:true,fileMustExist:true});try{need(publicAuthSchema(auth)===2);}finally{auth.close();}
      nextSnapshot++;record('verified-'+label+'.json',{version:1,stores:proof.value,authSchema:'A2',equalB0:nextSnapshot===1||sameStores(snapshots[0].value,proof.value)});return proof.value;
    };

    const ready=async n=>{phase='ready-'+n;const end=now()+120000;for(;;){need(now()<end);await verify();if(n==='web'){for(const [p,status]of [['/',200],['/api/v1/auth/me',401]]){const r=await request('http://127.0.0.1:8081'+p,{redirect:'error',signal:AbortSignal.timeout(5000)});await r.body?.cancel();need(r.status===status);}record('ready-web.json',{web:200,auth:401});return;}const previous=peers.get(n),c=await one('container',previous.Id);need(control(c)===control(previous)&&equal(epoch(c),epoch(previous)));validateIncidentState(c,true);if(n==='worker'||c.State.Health?.Status==='healthy'){const receipt=await dispatch(['container','exec',c.Id,'node','--import','tsx','--input-type=module','-e',openAiRestoreReadyProgram(n)],{timeout:Math.max(1,Math.floor(end-now()))});const result=classifyOpenAiRestoreReadiness(receipt,profile.cve);await verify();if(result==='READY'){if(n==='api'){const after=await one('container',c.Id);need(equal(epoch(after),epoch(c))&&control(after)===control(c)&&after.State.Health?.Status==='healthy');peers.set(n,after);}record('ready-'+n+'.json',{ready:true});return;}}await sleep(1000);}};
    const archive=async()=>{
      phase='terminal-archive';await verify();need(nextSnapshot===2&&!activeHelper);
      snapshots.forEach(p=>p.verifyBytes());restoredSeal.verifyAt(restored);
      record('terminal-prepared.json',{version:1,audit:INCIDENT.audit,review,source:source.digest,outcome:'restored-old-v6-terminalized',preserved:true,freshStoresEqual:true,historicalEqualityClaimed:false,appLifecycle:false});
      const sealedAudit=captureOpenAiRestoreEvidence(audit),sealedLock=captureOpenAiRestoreEvidence(lock);
      await verify();await idle();fence();
      const terminalGuard=join(statePath,'.recover-build-and-redeploy.lock');need(!exists(terminalGuard));
      fs.mkdirSync(terminalGuard,{mode:0o700});
      writeExclusive(join(terminalGuard,'intent.json'),JSON.stringify({version:1,project:PROJECT,command:'terminalize-restored-images-v6-03abeabc',audit:INCIDENT.audit,review,source:source.digest}),0o600);
      syncDirectory(terminalGuard);syncDirectory(statePath);
      const sealedGuard=captureOpenAiRestoreEvidence(terminalGuard);
      archiveStarted=true;
      const stable=()=>{need(now()<deadline);source.verify();captured.verify();for(const p of cve)need(fs.realpathSync(p.path)===p.path&&equal(stamp(fs.lstatSync(p.path)),p.identity));};
      stable();sealedAudit.verifyAt(audit);sealedLock.verifyAt(lock);
      if(!exists(archiveParent)){fs.mkdirSync(archiveParent,{mode:0o700});syncDirectory(statePath);}
      directory(archiveParent,0o700);need(fs.lstatSync(archiveParent).dev===fs.lstatSync(audit).dev&&!exists(archiveTarget));
      fs.mkdirSync(archiveTarget,{mode:0o700});syncDirectory(archiveParent);
      fs.renameSync(audit,join(archiveTarget,'incident'));syncDirectory(dirname(audit));syncDirectory(archiveTarget);
      sealedAudit.verifyAt(join(archiveTarget,'incident'));sealedLock.verifyAt(lock);
      validateCurrentAuditHistory(root);assertReconciliationHistory(root);stable();
      writeExclusive(join(archiveTarget,'terminalized-v6.json'),JSON.stringify({version:1,project:PROJECT,audit:INCIDENT.audit,review,source:source.digest,entry:self.sha256,outcome:'restored-old-v6-terminalized',preserved:true,freshStoresEqual:true,historicalEqualityClaimed:false,authSchema:'A2',migration:false,appLifecycle:false,publishedProfileUnchanged:true,evidence:{incident:sealedAudit.digest,lock:sealedLock.digest},web:200,auth:401}),0o600);syncDirectory(archiveTarget);
      sealedAudit.verifyAt(join(archiveTarget,'incident'));sealedLock.verifyAt(lock);sealedGuard.verifyAt(terminalGuard);stable();
      // Move the whole exact owned lock. No unlink, replacement of authority, or
      // invented complete.json. The separate recognized guard still blocks up.
      fs.renameSync(lock,join(archiveTarget,'operation.lock'));syncDirectory(archiveTarget);syncDirectory(statePath);
      sealedLock.verifyAt(join(archiveTarget,'operation.lock'));sealedAudit.verifyAt(join(archiveTarget,'incident'));
      validateCurrentAuditHistory(root);assertReconciliationHistory(root);stable();sealedGuard.verifyAt(terminalGuard);
      // Commit point: unlock by same-filesystem rename only after durable evidence.
      // Any earlier partial result remains HOLD; no resume/retry path is provided.
      fs.renameSync(terminalGuard,join(archiveTarget,'terminal-operation.lock'));syncDirectory(archiveTarget);syncDirectory(statePath);
    };
    const ops={verify,idle,snapshot,ready,archive,
      async intent(){
        phase='intent';await verify();need(!claimed&&!exists(attempt));
        // Validate actual sealed old proof, but do not require new writes to equal it.
        let first;
        for(const label of ['fenced','before-api','after-api']){
          const proof=await readOpenAiRestoreBaseline(join(restored,label),DB);
          const receipt=parse(privateFile(join(restored,'verified-'+label+'.json'),65536).bytes);
          need(equal(receipt,{version:1,stores:proof.value,authSchema:'A2',equalB0:true})&&(!first||sameStores(first,proof.value)));first??=proof.value;
          proof.verifyBytes();
        }
        restoredSeal.verifyAt(restored);await verify();
        fs.mkdirSync(attempt,{mode:0o700});syncDirectory(audit);claimed=true;attemptIdentity=directoryIdentity(attempt);record('authority.json',authority);
      },
    };
    return {summary:{audit:INCIDENT.audit,review:review,source:source.digest,entry:self.sha256,restoredAuthority,services:8,networks:8,lifecycle:false},
      async execute(binding){need(equal(binding,{review,source:source.digest}));try{return await executeIncidentTerminalization(ops);}catch(e){try{if(claimed&&!archiveStarted)record('failure.json',{version:1,phase,reason:'TERMINAL_GUARD_OR_ACTION_FAILED'});}catch{}throw reportError(e);}}};
  } catch(error){throw reportError(error);}
}
export async function incidentTerminalCli(argv){
  const [command,...args]=argv;need(['check','terminalize'].includes(command));need(args[0]==='--audit'&&args[1]===INCIDENT.audit);
  need(command==='check'?args.length===2:args.length===7&&args[2]==='--review'&&hex(args[3])&&args[4]==='--source'&&hex(args[5])&&args[6]==='--ack-terminalize-restored-old-v6');
  const prepared=await prepareIncidentTerminalization();if(command==='check')return prepared.summary;
  return prepared.execute({review:args[3],source:args[5]});
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))incidentTerminalCli(process.argv.slice(2)).then(v=>console.log(JSON.stringify(v))).catch(e=>{console.error(JSON.stringify({outcome:'TERMINAL_REFUSED_OR_HOLD',phase:typeof e.phase==='string'&&/^[a-z-]+$/.test(e.phase)?e.phase:'admission',claimed:e.claimed===true,noRetry:true}));process.exitCode=1;});
