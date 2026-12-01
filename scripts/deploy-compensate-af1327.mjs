// Exact AF1327 published-OLD compensation. Import is inert; never a generic recovery API.
import * as fs from 'node:fs';
import { createHash, createPublicKey, verify as verifySignature } from 'node:crypto';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import http from 'node:http';
import { isDeepStrictEqual as equal } from 'node:util';
import { PROJECT, STATE, LABEL, readProfile, runIsolatedDocker, assertReconciliationHistory } from './public-image-stand.mjs';
import { createDeployAdapter, evidenceIndex, captureBuildHistory, legacyReferenceOrigins, assertFourStoreTransition,
  qualifyAdapterAuthCopy, adapterGatewayProbe } from './deploy-adapter.mjs';
import { createAdapterSnapshots, qualifyAdapterStoreCopies } from './deploy-adapter-stores.mjs';
import { exactRestoreFile as file, exactRestoreDirectory as directory } from './deploy-exact-restore-b97d0c7-cli.mjs';
import { EXACT_FORWARD_AF1327 as INCIDENT, FORWARD_AF1327_PREFIX, FORWARD_AF1327_CHILD, qualifyForwardAf1327Journal } from './deploy-forward-af1327.mjs';
import { AF1327_DIAGNOSTIC_ENDPOINT as ENDPOINT, qualifyAf1327DiagnosticChild } from './deploy-af1327-diagnose.mjs';
import { AF1327_READY_PROGRAM } from './deploy-af1327-observe-ready.mjs';
import { requireDeploySupervisor, inspectDeploySupervisor } from './deploy-supervisor.mjs';
import { deploymentAuthority, createEngineJournal } from './deploy-authority.mjs';
import { readPublicLlmBinding, expectedPublicLlmConfig, validatePublicLlmImage, validatePublicLlmContainer,
  capturePublicLlmSource, capturePublicLlmRetentions, validateCurrentAuditHistory,
  reservationPublicLlmHelperArguments, validateReservationPublicLlmHelper } from './public-llm-stand.mjs';
import { captureDeploymentCatalog, DEPLOYMENT_RETAINED_REFERENCE_LIMIT } from './public-llm-deployment-catalog.mjs';
import { validateReferenceCustody, custodyCompletionReferences, completionReferences, retainedReferenceHistory,
  boundedDeploymentRecord, referenceUnion, parseImageInventory, assertImageCapacity } from './deploy-reference-custody.mjs';
import { writeExclusive, syncDirectory } from './setup-local-cve.mjs';
import { CURRENT_DB_POLICY, timestampNs, evaluateDbPolicy } from '../server/api/src/worker/cve-db-policy.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
export const COMPENSATION_AF1327_CHILD = 'compensate-published-old-af1327';
export const COMPENSATION_AF1327_GUARD = '.recover-build-and-redeploy.lock';
export const COMPENSATION_AF1327_EXPIRY = Object.freeze({
  updatedAt:'2026-10-28T01:21:08.391884645Z', downloadedAt:'2026-10-28T01:58:47.119510Z', nextUpdate:'2026-10-29T01:21:08.391884123Z',
});
const ENTRY_FILES = ['deploy.mjs','deploy-core.mjs','deploy-adapter-stores.mjs','public-llm-stand.mjs','deploy-supervisor.mjs','deploy-authority.mjs','deploy-reference-custody.mjs','deploy-image-retirements.mjs'];
const EXECUTOR_FILES = ['deploy-compensate-af1327.mjs','deploy-compensate-af1327-cli.mjs','deploy-adapter.mjs',
  'deploy-forward-af1327.mjs','deploy-forward-af1327-cli.mjs','deploy-af1327-diagnose.mjs','deploy-af1327-observe-ready.mjs',
  'deploy-exact-restore-b97d0c7-cli.mjs','deploy-exact-restore-b97d0c7.mjs',...ENTRY_FILES];
const PATH = '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const digest = value => sha(JSON.stringify(value));
const hex = value => typeof value==='string' && /^[a-f0-9]{64}$/.test(value);
const imageId = value => typeof value==='string' && /^sha256:[a-f0-9]{64}$/.test(value);
const role = c => c.Config?.Labels?.['com.docker.compose.service'];
const names = path => fs.readdirSync(path).sort();
const exists = path => fs.lstatSync(path,{throwIfNoEntry:false})!==undefined;
const stamp = s => [s.dev,s.ino,s.uid,s.mode,s.nlink,s.size,s.mtimeMs,s.ctimeMs];
const errors = new WeakMap();
function need(ok,code='COMPENSATION_REFUSED') { if(!ok){const error=Error(code);errors.set(error,code);throw error;} }
export const compensationDiagnostic = error => errors.get(error) ?? 'COMPENSATION_REFUSED_OR_HOLD';
const processState = c => [c.State.StartedAt,c.State.FinishedAt,c.State.Running,c.State.Status,c.State.Pid,c.RestartCount,c.State.ExitCode];
const control = c => ({Id:c.Id,Image:c.Image,Name:c.Name,Created:c.Created,Path:c.Path,Args:c.Args,Config:c.Config,HostConfig:c.HostConfig,
  Mounts:[...c.Mounts].sort((a,b)=>a.Destination.localeCompare(b.Destination))}); // Private Env is compared, never serialized/hashed.
const sane = c => c.RestartCount===0&&!c.State.Error&&!c.State.OOMKilled&&!c.State.Dead&&!c.State.Paused&&!c.State.Restarting;
const active = c => sane(c)&&c.State.Running===true&&c.State.Status==='running'&&Number.isSafeInteger(c.State.Pid)&&c.State.Pid>0&&c.State.ExitCode===0;
const stopped = c => sane(c)&&c.State.Running===false&&c.State.Status==='exited'&&c.State.Pid===0&&c.State.ExitCode===0;
const topology = observed => ({networks:observed.networks.map(({Containers,...rest})=>rest),volumes:observed.volumes});
const coreProgram = "import {chainReady} from './src/scans/scan-readiness.ts';if(!await chainReady())throw Error('CHAIN_NOT_READY');console.log('{\"coreReady\":true}');";
const resourceEnd = AF1327_READY_PROGRAM.indexOf("import {localDbTrustAnchorFromEnv");
need(resourceEnd>0 && AF1327_READY_PROGRAM.indexOf("import {localDbTrustAnchorFromEnv",resourceEnd+1)===-1,'COMPENSATION_RESOURCE_SOURCE');
export const AF1327_COMPENSATION_WORKER_PROGRAM = AF1327_READY_PROGRAM.slice(0,resourceEnd)+coreProgram;
export const AF1327_COMPENSATION_READY_FILE = "const fs=require('node:fs');try{const b=fs.readFileSync('/backup/ready.json');if(b.length>131072)process.exit(72);process.stdout.write(b);}catch{process.stdout.write('{}');}";

// Pure exact-stage parser, also usable by independent offline fixtures. No trust is granted by caller booleans.
export function qualifyAf1327CompensationEvidence({intent,recovery,built,qualification,baseline,originalJournal,childJournal,childFailure,adoption,custody}) {
  need(intent?.version===2&&intent.kind==='preserving-deployment'&&intent.project===PROJECT&&intent.nonce===INCIDENT.audit&&intent.mode==='app'&&
    equal(intent.services,INCIDENT.services)&&intent.lifecycle===false&&intent.source===INCIDENT.source&&intent.adapter===INCIDENT.adapter&&intent.backendSource===INCIDENT.backend,'COMPENSATION_ORIGINAL_INTENT');
  need(recovery?.version===2&&recovery.project===PROJECT&&recovery.nonce===INCIDENT.audit&&recovery.daemon===intent.daemon&&
    equal(recovery.services,INCIDENT.services)&&equal(recovery.interruptedServices,INCIDENT.interruptedServices)&&recovery.migration===false&&
    recovery.historyMigration==='none'&&recovery.historyVersion===5&&recovery.automaticDatabaseRollback===false&&
    recovery.oldRecipe==='recipe-old.json'&&recovery.candidateRecipe==='recipe-candidate.json','COMPENSATION_ORIGINAL_SCOPE');
  need(built?.version===1&&built.nonce===INCIDENT.audit&&built.outcome==='candidate-built-old-site-unchanged'&&built.lifecycle===false&&
    equal(Object.keys(built.candidates??{}).sort(),INCIDENT.services),'COMPENSATION_BUILT');
  need(qualification?.auth?.migration==='none'&&qualification.auth.constructorPasses===2&&qualification.auth.before===qualification.auth.expected&&
    qualification.constructorPasses===2&&qualification.ledgerUnchanged===true&&qualification.historyUnchanged===true&&qualification.quotaUnchanged===true&&
    qualification.historyProof===null&&qualification.liveMigration===false&&baseline?.historyVersion===5&&
    baseline.core?.auth?.logicalSha256===qualification.auth.before,'COMPENSATION_QUALIFICATION');
  assertFourStoreTransition(baseline,baseline,null,null);
  const journal=qualifyForwardAf1327Journal(originalJournal),failedChild=qualifyAf1327DiagnosticChild(childJournal);
  need(equal(childFailure,{version:1,phase:'qualified',...INCIDENT.failure}),'COMPENSATION_CHILD_FAILURE');
  const {review,newSupervisorSession,...authority}=adoption??{};
  need(adoption?.version===1&&adoption.kind==='exact-forward-ready-worker-af1327'&&adoption.audit===INCIDENT.audit&&
    adoption.originalSource===INCIDENT.source&&adoption.originalAdapter===INCIDENT.adapter&&adoption.backendSource===INCIDENT.backend&&
    adoption.source===INCIDENT.source&&equal(adoption.journal,journal)&&equal(adoption.failure,INCIDENT.failure)&&
    hex(review)&&review===digest(authority)&&hex(newSupervisorSession),'COMPENSATION_FAILED_CHILD_AUTHORITY');
  need(equal(custody,intent.referenceCustody)&&equal(custody,recovery.referenceCustody)&&equal(custody,built.referenceCustody)&&
    equal(custody,adoption.referenceCustody)&&equal(baseline,adoption.baseline),'COMPENSATION_CUSTODY_BASELINE');
  need(Array.isArray(recovery.old)&&recovery.old.length===8&&new Set(recovery.old.map(c=>c.id)).size===8&&new Set(recovery.old.map(c=>c.role)).size===8&&
    recovery.old.every(c=>hex(c.id)&&imageId(c.image)&&Number.isFinite(Date.parse(c.startedAt))),'COMPENSATION_OLD_IDENTITIES');
  return {journal,failedChild};
}

function statusRequest(path,timeout) {
  need(['/','/api/v1/auth/me'].includes(path),'COMPENSATION_HTTP_SCOPE');
  return new Promise((done,reject)=>{const request=http.get({host:'127.0.0.1',port:8081,path,agent:false,headers:{Connection:'close'}},response=>{
    const status=response.statusCode;response.destroy();done(status);
  });const timer=setTimeout(()=>request.destroy(Error('COMPENSATION_HTTP_TIMEOUT')),timeout);
  request.on('error',()=>reject(Error('COMPENSATION_HTTP_FAILED')));request.on('close',()=>clearTimeout(timer));});
}

// Library-only injected transports/clocks/readers support owned offline fixtures; the CLI exposes none.
export async function prepareAf1327Compensation({root=ROOT,home=homedir(),apply=false,review,ackDegradedOld,
  run=runIsolatedDocker,Database,inspectSupervisor=inspectDeploySupervisor,requireSupervisor=requireDeploySupervisor,
  requestStatus=statusRequest,now=()=>performance.now(),sleep=ms=>new Promise(done=>setTimeout(done,ms)),checkpoint=async()=>{},
  adapterFactory=createDeployAdapter,catalogReader=captureDeploymentCatalog,retentionsReader=capturePublicLlmRetentions,
  historyReader=captureBuildHistory,otherHistoryCheck=value=>{validateCurrentAuditHistory(value);assertReconciliationHistory(value);},
}={}) {
  need(typeof apply==='boolean'&&(apply?hex(review)&&ackDegradedOld===true:review===undefined&&ackDegradedOld===undefined),'COMPENSATION_ARGUMENTS');
  need(resolve(root)===root&&fs.realpathSync(root)===root&&typeof home==='string'&&home.startsWith('/'),'COMPENSATION_ROOT');
  const deadline=now()+1200000;
  const remaining=cap=>{const n=Math.floor(Math.min(cap,deadline-now()));need(Number.isFinite(n)&&n>0,'COMPENSATION_DEADLINE');return n;};
  const lease=apply?requireSupervisor(root):null;lease?.verify();
  const supervisor=lease?.identity??inspectSupervisor(root);
  const state=join(root,STATE),parent=join(state,'deploy-adapter-v1'),original=join(parent,INCIDENT.audit);
  const failedChild=join(original,FORWARD_AF1327_CHILD),child=join(original,COMPENSATION_AF1327_CHILD);
  const lock=join(state,'.operation.lock'),archivedLock=join(original,'operation.lock'),guardPath=join(state,COMPENSATION_AF1327_GUARD);
  const archiveParent=join(state,'exact-recovery-compensations'),archive=join(archiveParent,'adapter-exact-old-'+INCIDENT.audit);
  const otherGuards=['.reconcile-build-only.lock','.reconcile-network-only.lock','.reconcile-running-build-only.lock'].map(name=>join(state,name));
  need(!exists(child)&&!exists(archivedLock)&&!exists(guardPath)&&!exists(archive)&&otherGuards.every(path=>!exists(path)),'COMPENSATION_ALREADY_ATTEMPTED_OR_FOREIGN_GUARD');
  const guards=[state,parent,original,failedChild].map(directory);let lockGuard=directory(lock),created=false,moved=false,claimed=false,guardArchived=false,sealed=false;
  need(equal(names(original),[...FORWARD_AF1327_PREFIX,FORWARD_AF1327_CHILD].sort())&&equal(names(failedChild),['adoption.json','engine.jsonl','failure.json'])&&
    equal(names(lock),['deploy-adapter-owner.json']),'COMPENSATION_EXACT_PREFIX');
  const proofs=[],seals={};
  const capture=(key,path,options)=>{const p=file(path,options);proofs.push(p);seals[key]=p.seal;return p;};
  const read=(name,options)=>JSON.parse(capture('original/'+name,join(original,name),options).bytes);
  let owner=capture('owner',join(lock,'deploy-adapter-owner.json'));
  need(equal(JSON.parse(owner.bytes),{version:2,nonce:INCIDENT.audit,kind:'preserving-deployment'}),'COMPENSATION_OWNER');
  const intent=read('intent.json'),recovery=read('recovery.json'),built=read('built.json'),qualification=read('qualification.json'),baseline=read('snapshot-fenced.json');
  const custody=read('reference-custody.json'),adoption=read(FORWARD_AF1327_CHILD+'/adoption.json');
  const originalJournal=capture('original/engine.jsonl',join(original,'engine.jsonl')).bytes.toString();
  const childJournal=capture('original/failed-engine.jsonl',join(failedChild,'engine.jsonl')).bytes.toString();
  const stage=qualifyAf1327CompensationEvidence({intent,recovery,built,qualification,baseline,originalJournal,childJournal,
    childFailure:read(FORWARD_AF1327_CHILD+'/failure.json'),adoption,custody});
  need(equal(read('failure-switchservices.json'),INCIDENT.failure)&&equal(read('lease.json'),{version:2,project:PROJECT,nonce:INCIDENT.audit}),'COMPENSATION_ORIGINAL_FAILURE_LEASE');
  const oldSupervisor=read('supervisor.json'),lockStat=fs.lstatSync(lock);
  need(oldSupervisor.version===1&&hex(oldSupervisor.session)&&equal(oldSupervisor.identity,supervisor)&&equal(adoption.supervisor,supervisor)&&
    adoption.newSupervisorSession!==oldSupervisor.session&&(!apply||lease.session!==oldSupervisor.session&&lease.session!==adoption.newSupervisorSession)&&
    equal(adoption.lock,{dev:lockStat.dev,ino:lockStat.ino,owner:{stamp:owner.seal.identity,sha256:owner.seal.sha256}}),'COMPENSATION_SUPERVISOR_LOCK');
  need(equal(read('start-worker-complete.json'),{role:'worker',...INCIDENT.worker})&&
    equal(read('start-worker-submission.json'),{role:'worker',previous:INCIDENT.worker.id,image:INCIDENT.worker.image,recreate:false}),'COMPENSATION_WORKER_RECEIPTS');
  const workerOrigin=recovery.old.find(c=>c.role==='worker');
  need(workerOrigin?.id===INCIDENT.worker.id&&workerOrigin.image===INCIDENT.worker.image&&workerOrigin.startedAt!==INCIDENT.worker.startedAt,'COMPENSATION_WORKER_ORIGIN');
  const helper=read('helper-fenced-complete.json');need(helper.exit===0&&helper.removed===true&&helper.namespaceVerified===true,'COMPENSATION_ORIGINAL_HELPER');
  need(equal(names(join(original,'snapshots')),['fenced'])&&equal(names(join(original,'snapshots/fenced')),['core','llm']),'COMPENSATION_ORIGINAL_SNAPSHOTS');
  const publication=['profile.json','llm-profile.json','compose.images.json','compose.llm-env.json','compose.cve.json'];
  for(const name of publication)capture('published/'+name,join(state,name));
  need(!names(state).some(name=>name.startsWith('.adapter-pending-')||name.startsWith('.llm-pending-')),'COMPENSATION_PUBLICATION_PENDING');
  const profile=readProfile(root),selection=readPublicLlmBinding(root),pins=JSON.parse(file(join(state,'compose.images.json')).bytes);
  need(profile?.cve&&selection?.version===7&&equal(adoption.published,selection)&&equal(adoption.desired,selection),'COMPENSATION_PUBLISHED_SCOPE');
  const model=expectedPublicLlmConfig(root,profile.cve,selection),roles=Object.keys(model.services).sort(),apiProgram=adapterGatewayProbe(selection)+coreProgram;
  need(roles.length===8&&equal(roles,recovery.old.map(c=>c.role).sort())&&equal(Object.keys(pins),['services'])&&
    equal(Object.keys(pins.services).sort(),roles)&&roles.every(name=>equal(pins.services[name],{image:recovery.old.find(c=>c.role===name).image})),'COMPENSATION_PUBLISHED_PINS');
  const source=capturePublicLlmSource(root,{moduleapi:true});guards.push(source.verify);
  need(digest(source.manifest.files.map(f=>({path:f.path,digest:f.digest})))===INCIDENT.source,'COMPENSATION_SOURCE');
  const entries=ENTRY_FILES.map(name=>capture('entry/'+name,join(root,'scripts',name),{source:true,limit:1024**2}));
  need(equal(entries.map(p=>sha(p.bytes)),intent.entrySources)&&equal(adoption.entrySources,intent.entrySources),'COMPENSATION_ENTRY_SOURCE');
  for(const name of EXECUTOR_FILES.filter(name=>!ENTRY_FILES.includes(name)))capture('executor/'+name,join(root,'scripts',name),{source:true,limit:1024**2});
  need(adoption.qualifiedAdapter===seals['executor/deploy-adapter.mjs'].sha256&&
    equal(adoption.code,['deploy-forward-af1327.mjs','deploy-forward-af1327-cli.mjs'].map(name=>seals['executor/'+name].sha256)),'COMPENSATION_FAILED_EXECUTOR');
  const authPaths=['src/auth/auth.store.ts','src/auth/auth.controller.ts'],authHash=createHash('sha256');
  for(const name of authPaths)authHash.update(name).update('\0').update(capture('backend/'+name,join(root,'server/api',name),{source:true,limit:1024**2}).bytes).update('\0');
  need(authHash.digest('hex')===INCIDENT.backend,'COMPENSATION_BACKEND_SOURCE');
  const catalog=catalogReader(root),retentions=retentionsReader(root),legacy=legacyReferenceOrigins(catalog,retentions);
  const history=historyReader(root,INCIDENT.audit,legacy,()=>remaining(1));otherHistoryCheck(root);
  validateReferenceCustody(custody,INCIDENT.audit,history.references);
  const references=custodyCompletionReferences(custody,INCIDENT.audit,built.candidates);
  const completionBase={version:custody.version===2?4:3,project:PROJECT,nonce:INCIDENT.audit,outcome:'old-restored',...references,referenceCustody:custody};
  completionReferences(completionBase,INCIDENT.audit);
  // Validate the direct borrowed origins, not a new borrower-as-owner chain; use the reader's retired-filtered union below.
  retainedReferenceHistory({legacy,completions:[...history.completions,{nonce:INCIDENT.audit,sha256:digest(completionBase),record:completionBase}]});
  const retained=referenceUnion([...history.references,...references.references,...references.borrowedReferences]);
  need(retained.length<=DEPLOYMENT_RETAINED_REFERENCE_LIMIT,'COMPENSATION_RETAINED_CAPACITY');
  const originalEvidence=evidenceIndex(original,()=>remaining(1));
  need(adoption.evidence===digest(originalEvidence.filter(e=>e.path!==FORWARD_AF1327_CHILD&&!e.path.startsWith(FORWARD_AF1327_CHILD+'/'))),'COMPENSATION_HISTORICAL_EVIDENCE');
  need(originalEvidence.length+140<256,'COMPENSATION_EVIDENCE_CAPACITY');
  const retainedBytes=originalEvidence.reduce((n,e)=>n+(e.bytes??0),0),snapshotBytes=originalEvidence.filter(e=>e.path.startsWith('snapshots/fenced/')).reduce((n,e)=>n+(e.bytes??0),0);
  need(retainedBytes+3*snapshotBytes+32*1024**2<=4*1024**3,'COMPENSATION_EVIDENCE_BYTE_CAPACITY');
  const stamps=originalEvidence.map(e=>({path:join(original,e.path),identity:stamp(fs.lstatSync(join(original,e.path)))}));
  const jwt=capture('jwt-identity',join(state,'scan-jwt'),{opaque:true,limit:96});
  let privateJwt=file(join(state,'scan-jwt'),{limit:96});need(/^[a-f0-9]{96}$/.test(privateJwt.bytes.toString()),'COMPENSATION_JWT_FORMAT');
  // The public authority contains metadata-only JWT identity, never its bytes or digest.
  const secret=privateJwt.bytes.toString();guards.push(privateJwt.verify);privateJwt=null;
  let guardFence=null,guardIntent=null,archiveFence=null,journal=null;const ownProofs=[],childNames=new Set();
  const stable=()=>{
    remaining(1);lease?.verify();guards.forEach(check=>check());lockGuard();owner.verify();proofs.forEach(p=>p.verify());ownProofs.forEach(p=>p.verify());
    need(equal(names(original),[...FORWARD_AF1327_PREFIX,FORWARD_AF1327_CHILD,...(created?[COMPENSATION_AF1327_CHILD]:[]),...(sealed?['complete.json']:[]),...(moved?['operation.lock']:[])].sort()),'COMPENSATION_ORIGINAL_PREFIX_DRIFT');
    for(const p of stamps)need(equal(stamp(fs.lstatSync(p.path)),p.identity),'COMPENSATION_ORIGINAL_EVIDENCE_DRIFT');
    need(otherGuards.every(path=>!exists(path)),'COMPENSATION_FOREIGN_GUARD');
    need(!names(state).some(name=>name.startsWith('.adapter-pending-')||name.startsWith('.llm-pending-'))&&
      ['.profile.pending','.compose.cve.pending','.compose.images.pending'].every(name=>!exists(join(state,name))),'COMPENSATION_PUBLICATION_DRIFT');
    if(created)need(equal(names(child),[...childNames].sort()),'COMPENSATION_CHILD_FILESET_DRIFT');
    need(equal(names(moved?archivedLock:lock),['deploy-adapter-owner.json']),'COMPENSATION_OWNER_FILESET');
    if(claimed&&!guardArchived)guardFence();else if(!claimed)need(!exists(guardPath),'COMPENSATION_GUARD_COLLISION');
    catalog.verify();retentions.verify();history.verify();if(!apply)need(equal(inspectSupervisor(root),supervisor),'COMPENSATION_SUPERVISOR_DRIFT');
  };
  const env={PATH,HOME:home,COMPOSE_DISABLE_ENV_FILE:'1',DOCKER_HOST:ENDPOINT};
  const queries=new Set(['container/inspect','container/ls','image/inspect','image/ls','network/ls','network/inspect','volume/inspect']);
  const request=async(args,code='COMPENSATION_ENGINE',cap=30000)=>{
    stable();need(Array.isArray(args)&&args.every(v=>typeof v==='string'),'COMPENSATION_ENGINE_ARGUMENTS');
    if(sealed)need(queries.has(args.slice(0,2).join('/'))||args[0]==='info'||args[0]==='context'||
      equal(args,['container','exec',INCIDENT.worker.id,'node','--import','tsx','--input-type=module','-e',AF1327_COMPENSATION_WORKER_PROGRAM])||
      equal(args,['container','exec',recovery.old.find(c=>c.role==='api').id,'node','--import','tsx','--input-type=module','-e',apiProgram]),'COMPENSATION_SEALED_MUTATION');
    if(journal&&!sealed)journal.submit(code);
    let text;try{text=await run(args,{root,env:args[0]==='context'?{PATH,HOME:home,COMPOSE_DISABLE_ENV_FILE:'1'}:env,timeout:remaining(cap)});}
    catch{need(false,code);}
    need(typeof text==='string'&&Buffer.byteLength(text)<=4*1024**2,'COMPENSATION_OUTPUT_LIMIT');
    if(journal&&!sealed)journal.settle();stable();return text;
  };
  let peers=null,images=null,firstTopology=null,starting=null,apiReady=false;
  const describe=async(extraHelper=null)=>{
    const context=JSON.parse(await request(['context','inspect','desktop-linux','--format','{{json .Endpoints.docker.Host}}'],'COMPENSATION_CONTEXT'));
    need(context===ENDPOINT,'COMPENSATION_ENDPOINT');
    const info=JSON.parse(await request(['info','--format','{"id":{{json .ID}}}'],'COMPENSATION_DAEMON'));
    need(equal(info,{id:intent.daemon}),'COMPENSATION_DAEMON_DRIFT');
    const cs=JSON.parse(await request(['container','inspect',...roles.map(name=>`${PROJECT}-${name}-1`)],'COMPENSATION_PEERS'));
    need(Array.isArray(cs)&&cs.length===8&&new Set(cs.map(c=>c.Id)).size===8&&equal(cs.map(role).sort(),roles),'COMPENSATION_NAMESPACE');
    const all=[...cs,...(extraHelper?[extraHelper]:[])],ids=all.map(c=>c.Id).sort();
    for(const filter of [`label=com.docker.compose.project=${PROJECT}`,`name=${PROJECT}`]){
      const listed=(await request(['container','ls','--all','--filter',filter,'--format','{{.ID}}','--no-trunc'],'COMPENSATION_CENSUS')).trim().split('\n').filter(Boolean).sort();
      need(equal(listed,ids),'COMPENSATION_FOREIGN_CONTAINER');
    }
    const im=JSON.parse(await request(['image','inspect',...new Set(cs.map(c=>c.Image))],'COMPENSATION_IMAGES'));
    need(Array.isArray(im)&&im.length===new Set(cs.map(c=>c.Image)).size&&new Set(im.map(i=>i.Id)).size===im.length,'COMPENSATION_IMAGE_CENSUS');
    const byRole=Object.fromEntries(cs.map(c=>[role(c),im.find(i=>i.Id===c.Image)]));
    for(const c of cs){
      const name=role(c),old=recovery.old.find(row=>row.role===name);need(c.Id===old.id&&c.Image===old.image&&c.Name===`/${PROJECT}-${name}-1`,'COMPENSATION_OLD_ID_IMAGE');
      validatePublicLlmImage(byRole[name],name,selection);
      validatePublicLlmContainer(c,name,model.services[name],byRole[name],model,{images:byRole,secret},selection);
      const cmd=[...(c.Config.Entrypoint??[]),...c.Config.Cmd];need(c.Path===cmd[0]&&equal(c.Args,cmd.slice(1)),'COMPENSATION_COMMAND');
      if(peers){need(equal(control(c),control(peers.get(name))),'COMPENSATION_CONTROL_DRIFT');if(name!==starting)need(equal(processState(c),processState(peers.get(name))),'COMPENSATION_EPOCH_DRIFT');}
      else if(['api','web'].includes(name)){
        const stop=read('stop-'+name+'-complete.json'),obs=read('stop-'+name+'-observation.json');
        need(stopped(c)&&c.State.StartedAt===old.startedAt&&stop.id===c.Id&&stop.exit===0&&stop.startedAt===c.State.StartedAt&&stop.finishedAt===c.State.FinishedAt&&
          obs.sameControl===true&&obs.sameStart===true&&obs.cleanWriterStop===true&&obs.dispatch==='exit-zero'&&obs.acknowledgement==='id'&&
          obs.exited===true&&obs.running===false&&obs.zeroPid===true&&obs.exitCode===0,'COMPENSATION_STOP_PROOF');
      }else if(name==='worker')need(active(c)&&c.Id===INCIDENT.worker.id&&c.Image===INCIDENT.worker.image&&c.State.StartedAt===INCIDENT.worker.startedAt,'COMPENSATION_WORKER_EPOCH');
      else if(name.endsWith('volume-init'))need(stopped(c)&&c.State.StartedAt===old.startedAt,'COMPENSATION_INITIALIZER');
      else need(active(c)&&c.State.StartedAt===old.startedAt,'COMPENSATION_PEER_PROCESS');
      if(name==='worker')need(active(c)&&c.State.StartedAt===INCIDENT.worker.startedAt,'COMPENSATION_WORKER_DRIFT');
      if(apiReady&&name==='api')need(active(c)&&c.State.Health?.Status==='healthy','COMPENSATION_API_HEALTH_LOST');
    }
    const netNames=Object.values(model.networks).map(n=>n.name).sort(),volumeNames=[...new Set(Object.values(model.volumes).map(v=>v.name))].sort();
    const listed=(await request(['network','ls','--filter',`label=com.docker.compose.project=${PROJECT}`,'--format','{{.Name}}'],'COMPENSATION_NETWORK_CENSUS')).trim().split('\n').filter(Boolean).sort();
    need(equal(listed,netNames),'COMPENSATION_FOREIGN_NETWORK');
    const networks=JSON.parse(await request(['network','inspect',...netNames],'COMPENSATION_NETWORKS')),volumes=JSON.parse(await request(['volume','inspect',...volumeNames],'COMPENSATION_VOLUMES'));
    need(Array.isArray(networks)&&equal(networks.map(n=>n.Name).sort(),netNames)&&Array.isArray(volumes)&&equal(volumes.map(v=>v.Name).sort(),volumeNames),'COMPENSATION_TOPOLOGY_CENSUS');
    for(const n of networks){const spec=Object.values(model.networks).find(s=>s.name===n.Name),members=cs.filter(c=>c.State.Running&&Object.hasOwn(c.NetworkSettings.Networks,n.Name));
      need(n.Driver==='bridge'&&n.Labels?.[LABEL]==='v1'&&n.Labels?.['com.docker.compose.project']===PROJECT&&Boolean(n.Internal)===Boolean(spec.internal)&&
        !n.Attachable&&!n.Ingress&&!n.EnableIPv6&&equal(n.Options??{},{})&&equal(Object.keys(n.Containers??{}).sort(),members.map(c=>c.Id).sort()),'COMPENSATION_NETWORK_POLICY');
      for(const c of members)need(c.NetworkSettings.Networks[n.Name].NetworkID===n.Id&&n.Containers[c.Id].Name===c.Name.slice(1),'COMPENSATION_NETWORK_ENDPOINT');
    }
    for(const v of volumes){need(v.Driver==='local'&&v.Scope==='local'&&equal(v.Options??{},{}),'COMPENSATION_VOLUME_POLICY');
      const expected=all.filter(c=>c.Mounts.some(m=>m.Type==='volume'&&m.Name===v.Name));
      const actual=(await request(['container','ls','--all','--filter',`volume=${v.Name}`,'--format','{{.ID}}','--no-trunc'],'COMPENSATION_VOLUME_CONSUMERS')).trim().split('\n').filter(Boolean).sort();
      need(equal(actual,expected.map(c=>c.Id).sort()),'COMPENSATION_FOREIGN_VOLUME_CONSUMER');
      for(const c of expected)need(c.Mounts.filter(m=>m.Name===v.Name).every(m=>m.Source===v.Mountpoint&&m.Driver==='local'),'COMPENSATION_VOLUME_MOUNT');
    }
    const observed={containers:cs,images:byRole,networks,volumes};
    if(firstTopology)need(equal(topology(observed),firstTopology),'COMPENSATION_TOPOLOGY_DRIFT');else firstTopology=topology(observed);
    if(!peers){peers=new Map(cs.map(c=>[role(c),c]));images=byRole;}
    return observed;
  };
  const observed=await describe();
  need(equal(intent.old,INCIDENT.services.map(name=>{const old=recovery.old.find(c=>c.role===name);return {role:name,id:old.id,image:old.image};})),'COMPENSATION_INTENT_OLD');
  const childWorker=adoption.current?.containers?.find(c=>c.role==='worker');
  const currentAuthority=deploymentAuthority(observed);
  need(adoption.current?.containers?.length===8&&equal(childWorker,currentAuthority.containers.find(c=>c.role==='worker'))&&equal(adoption.current,currentAuthority),'COMPENSATION_ADOPTED_CONTROLS');
  // Normative production namespace validator additionally qualifies credential volume metadata and full shared topology.
  const statusAdapter=adapterFactory({root,home,run:(args,options)=>{need(queries.has(args.slice(0,2).join('/'))||args[0]==='context'||args[0]==='info','COMPENSATION_STATUS_MUTATION');return request(args,'COMPENSATION_STATUS');},now});
  const checkStatus=async()=>{const status=await statusAdapter.status();need(status.project===PROJECT&&status.daemon===intent.daemon&&status.services.length===8&&status.hold===!moved,'COMPENSATION_STATUS_SCOPE');};
  await checkStatus();
  // Public descriptor authentication is age-independent; no payload hashing, historical clock or policy exception.
  const cve=profile.cve;
  const publicProof=(key,path,limit)=>capture(key,path,{source:true,limit});
  // readProfile validates the frozen 0555 layout; retain ancestor identity too, without applying a private-0700 fence to it.
  guards.push(directory(dirname(cve.publicKeyPath)),directory(dirname(cve.releaseHostDir)));
  for(const path of [cve.releaseHostDir,join(cve.releaseHostDir,'db')]){
    const before=fs.lstatSync(path);need(fs.realpathSync(path)===path&&before.isDirectory()&&!before.isSymbolicLink()&&before.uid===process.getuid()&&(before.mode&0o7777)===0o555,'COMPENSATION_PUBLIC_DIRECTORY');
    guards.push(()=>{const next=fs.lstatSync(path);need(fs.realpathSync(path)===path&&next.isDirectory()&&equal([next.dev,next.ino,next.uid,next.mode],[before.dev,before.ino,before.uid,before.mode]),'COMPENSATION_PUBLIC_DIRECTORY_DRIFT');});
  }
  const publicKey=publicProof('public/trust',cve.publicKeyPath,8192),descriptorBytes=publicProof('public/descriptor',join(cve.releaseHostDir,'descriptor.json'),4096),
    signature=publicProof('public/signature',join(cve.releaseHostDir,'descriptor.sig'),64),metadataBytes=publicProof('public/metadata',join(cve.releaseHostDir,'db/metadata.json'),4096);
  need(/^-----BEGIN PUBLIC KEY-----\r?\n[A-Za-z0-9+/=\r\n]+\r?\n-----END PUBLIC KEY-----\s*$/.test(publicKey.bytes.toString()),'COMPENSATION_PUBLIC_KEY');
  const key=createPublicKey(publicKey.bytes);need(key.asymmetricKeyType==='ed25519'&&sha(key.export({type:'spki',format:'der'}))===cve.publicKeySha256&&
    signature.bytes.length===64&&verifySignature(null,descriptorBytes.bytes,key,signature.bytes),'COMPENSATION_PUBLIC_SIGNATURE');
  const descriptor=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(descriptorBytes.bytes)),metadata=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(metadataBytes.bytes));
  need(equal(Object.keys(descriptor),['envelopeVersion','signer','source','schemaVersion','artifactSha256','metadataSha256','dbSha256','manifestDigest','updatedAt','downloadedAt','nextUpdate'])&&
    JSON.stringify(descriptor)===descriptorBytes.bytes.toString()&&descriptor.envelopeVersion===1&&descriptor.signer==='local-db-operator-v1'&&
    descriptor.source==='ghcr.io/aquasecurity/trivy-db@'+cve.manifestDigest&&descriptor.schemaVersion===2&&descriptor.manifestDigest===cve.manifestDigest&&
    descriptor.artifactSha256===cve.artifactSha256&&hex(descriptor.dbSha256)&&sha(metadataBytes.bytes)===descriptor.metadataSha256&&metadata.Version===2&&
    metadata.UpdatedAt===descriptor.updatedAt&&metadata.DownloadedAt===descriptor.downloadedAt&&metadata.NextUpdate===descriptor.nextUpdate&&
    Object.entries(COMPENSATION_AF1327_EXPIRY).every(([name,value])=>descriptor[name]===value),'COMPENSATION_PUBLIC_DESCRIPTOR');
  const checkExpired=()=>{const at=Date.now(),time=BigInt(at)*1000000n,updated=timestampNs(descriptor.updatedAt),downloaded=timestampNs(descriptor.downloadedAt),next=timestampNs(descriptor.nextUpdate);
    need(time-updated>14n*86400n*1000000000n&&downloaded>=updated&&downloaded<=time&&next>updated&&next-updated<=7n*86400n*1000000000n,'COMPENSATION_EXPIRY_ONLY');
    let refused=false;try{evaluateDbPolicy(descriptor,CURRENT_DB_POLICY,at);}catch{refused=true;}need(refused,'COMPENSATION_CVE_NOT_EXPIRED');};
  checkExpired();
  const expiry={version:1,policy:CURRENT_DB_POLICY,...COMPENSATION_AF1327_EXPIRY,signatureVerified:true,metadataCoherent:true,pinsMatched:true,
    payloadIntegrityComplete:false,cveReady:false,degradedReason:'DB_EXPIRED'};
  const oldRecipe=JSON.parse(capture('recipe-old',join(original,'recipe-old.json')).bytes);
  // Existing fixed recipe is private: check effective immutable service images without emitting/hashing Env.
  const expectedRecipe=structuredClone(model);for(const name of roles)expectedRecipe.services[name].image=pins.services[name].image;
  expectedRecipe.services.api.environment.SCAN_JWT_SECRET='${SCAN_JWT_SECRET:?required}';
  need(equal(oldRecipe,expectedRecipe),'COMPENSATION_OLD_RECIPE');
  const retainedCheck=async()=>{
    for(const r of retained){const row=JSON.parse(await request(['image','inspect',r.tag],'COMPENSATION_RETAINED_IMAGE'));need(row.length===1&&row[0].Id===r.image&&row[0].RepoTags?.includes(r.tag),'COMPENSATION_RETAINED_DRIFT');
      if(INCIDENT.services.includes(r.name)&&[built.candidates[r.name].tag,built.candidates[r.name].oldTag].includes(r.tag))validatePublicLlmImage(row[0],r.name,selection);} 
    const inventory=parseImageInventory(await request(['image','ls','--no-trunc','--filter',`label=org.diplom.public-image-project=${PROJECT}`,'--format','{{.Repository}}:{{.Tag}}\t{{.ID}}'],'COMPENSATION_IMAGE_INVENTORY'));
    assertImageCapacity(inventory,retained,[]);
  };
  await retainedCheck();
  const coreReady=async()=>{await describe();checkExpired();const value=JSON.parse(await request(['container','exec',INCIDENT.worker.id,'node','--import','tsx','--input-type=module','-e',AF1327_COMPENSATION_WORKER_PROGRAM],'COMPENSATION_WORKER_OPERATIONAL',15000));
    need(equal(value,{coreReady:true}),'COMPENSATION_WORKER_NOT_OPERATIONAL');
    if(apiReady){const api=peers.get('api'),result=JSON.parse(await request(['container','exec',api.Id,'node','--import','tsx','--input-type=module','-e',apiProgram],'COMPENSATION_API_CORE',15000));
      need(equal(result,{coreReady:true}),'COMPENSATION_API_CORE_NOT_READY');}await describe();};
  await coreReady();stable();
  const authority={version:1,kind:'exact-af1327-published-old-degraded-compensation',audit:INCIDENT.audit,root,home,endpoint:ENDPOINT,daemon:intent.daemon,
    originalSource:INCIDENT.source,originalAdapter:INCIDENT.adapter,backendSource:INCIDENT.backend,seals,supervisor,operation:{dev:lockStat.dev,ino:lockStat.ino,owner:owner.seal},
    originalEvidence,journals:stage,published:selection,current:currentAuthority,expiry,referenceCustody:custody,
    priorHistory:history.completions.map(c=>({nonce:c.nonce,sha256:c.sha256})),catalog:{active:catalog.active,archived:catalog.archived,records:catalog.records},
    references:completionBase,actions:['fresh-stores','start-exact-old-api','after-api-stores','start-exact-old-web','degraded-compensation','archive-owned-locks'],
    restartWorker:false,replaceGateway:false,migration:false,databaseRollback:false,publication:false,globalReadOnly:false};
  boundedDeploymentRecord('adoption.json',{...authority,review:'f'.repeat(64),newSupervisorSession:'f'.repeat(64)});
  const token=digest(authority);if(apply)need(review===token,'COMPENSATION_REVIEW_MISMATCH');
  const summary={eligible:true,audit:INCIDENT.audit,review:token,lifecycle:false,hold:true,phase:'published-old-compensation-eligible',cveReady:false,
    degradedReason:'DB_EXPIRED',payloadIntegrityComplete:false,globalReadOnly:false,restartWorker:false,replaceGateway:false};
  let executed=false;
  return {summary,authority,async execute(){
    need(apply&&lease&&!executed,'COMPENSATION_APPLY_REQUIRED');executed=true;stable();lease.verify();await describe();await coreReady();await retainedCheck();
    fs.mkdirSync(child,{mode:0o700});created=true;syncDirectory(original);const childGuard=directory(child);guards.push(childGuard);
    const record=(name,value)=>{stable();need(!sealed&&/^[a-z][a-z0-9-]{0,79}\.json$/.test(name)&&!exists(join(child,name)),'COMPENSATION_RECORD_COLLISION');
      writeExclusive(join(child,name),boundedDeploymentRecord(name,value),0o600);childNames.add(name);syncDirectory(child);ownProofs.push(file(join(child,name)));stable();};
    record('adoption.json',{...authority,review:token,newSupervisorSession:lease.session});
    childNames.add('engine.jsonl');journal=createEngineJournal(join(child,'engine.jsonl'),stable);
    const database=()=>Database??createRequire(join(root,'server/api/package.json'))('better-sqlite3');
    try{
      await checkpoint('adopted');
      const environment=Object.fromEntries(['AUTH_ORIGIN','AUTH_ALLOW_INSECURE_LOCAL_HTTP','SCAN_BROWSER_ALLOWED_USER_IDS','SCAN_BROWSER_ALLOW_ALL_LOCAL_ACCOUNTS'].map(name=>[name,model.services.api.environment[name]]));
      const auth=qualifyAdapterAuthCopy(root,{DB:database(),snapshotPath:join(original,'snapshots/fenced/core/auth.sqlite'),environment,migrate:false});
      need(auth.migration==='none'&&auth.before===baseline.core.auth.logicalSha256&&auth.expected===auth.before,'COMPENSATION_AUTH_COMPATIBILITY');
      const copies=qualifyAdapterStoreCopies({root,DB:database(),directory:join(original,'snapshots/fenced'),environment:selection.environment,baseline,verify:stable,migrateHistory:false});
      need(copies.constructorPasses===2&&copies.ledgerUnchanged&&copies.historyUnchanged&&copies.quotaUnchanged&&copies.historyProof===null,'COMPENSATION_COPY_COMPATIBILITY');
      record('copy-qualification.json',{auth,copies,historyVersion:5,migration:false});
      const backup=async(phase,work)=>{
        await describe();const helperNonce=sha(INCIDENT.audit+'/'+COMPENSATION_AF1327_CHILD).slice(0,32),name=`${PROJECT}-llm-${helperNonce}-${phase}`;
        record('helper-'+phase+'-submission.json',{name,image:images.api.Id,purpose:'backup'});
        const id=(await request(reservationPublicLlmHelperArguments(name,images.api.Id,'backup'),'COMPENSATION_HELPER_CREATE')).trim();need(hex(id),'COMPENSATION_HELPER_ID');
        record('helper-'+phase+'-created.json',{id});let ctl=null,epoch=null,latest;
        const check=async state=>{
          const rows=JSON.parse(await request(['container','inspect',id],'COMPENSATION_HELPER_INSPECT'));need(rows.length===1&&rows[0].Id===id,'COMPENSATION_HELPER_ID_DRIFT');
          const c=rows[0];validateReservationPublicLlmHelper(c,name,images.api,'backup',state);
          need([null,false].includes(c.HostConfig.OomKillDisable),'COMPENSATION_HELPER_OOM');const normalized=control(c);normalized.HostConfig={...normalized.HostConfig,OomKillDisable:false};
          if(ctl)need(equal(ctl,normalized),'COMPENSATION_HELPER_CONTROL');else ctl=normalized;
          if(state==='running'){if(epoch)need(equal(processState(c),epoch),'COMPENSATION_HELPER_EPOCH');else epoch=processState(c);}
          if(state==='exited')need(c.State.ExitCode===0&&c.State.StartedAt===epoch[0],'COMPENSATION_HELPER_EXIT');
          await describe(c);for(const m of c.Mounts.filter(m=>m.Type==='volume'))need(observed.volumes.some(v=>v.Name===m.Name&&v.Mountpoint===m.Source&&m.Driver==='local'),'COMPENSATION_HELPER_VOLUME');latest=c;
        };
        await check('created');record('helper-'+phase+'-start-submission.json',{id});
        need((await request(['container','start',id],'COMPENSATION_HELPER_START')).trim()===id,'COMPENSATION_HELPER_START_ACK');await check('running');
        const end=now()+120000;let ready;
        do{await check('running');ready=JSON.parse(await request(['container','exec',id,'node','-e',AF1327_COMPENSATION_READY_FILE],'COMPENSATION_HELPER_READY',5000));
          if(ready.ready===true)break;need(equal(ready,{})&&now()<end,'COMPENSATION_HELPER_READY_TIMEOUT');await sleep(500);
        }while(true);
        const result=await work(id,args=>request(args,'COMPENSATION_EXPORT'),()=>check('running'),ready);
        await check('running');record('helper-'+phase+'-stop-submission.json',{id});
        need((await request(['container','stop','--timeout','10',id],'COMPENSATION_HELPER_STOP',20000)).trim()===id,'COMPENSATION_HELPER_STOP_ACK');await check('exited');
        record('helper-'+phase+'-remove-submission.json',{id});
        need((await request(['container','rm',id],'COMPENSATION_HELPER_REMOVE')).trim()===id,'COMPENSATION_HELPER_REMOVE_ACK');await describe();
        record('helper-'+phase+'-complete.json',{id,exit:0,removed:true,namespaceVerified:true});return result;
      };
      const snapshots=join(child,'snapshots');fs.mkdirSync(snapshots,{mode:0o700});childNames.add('snapshots');syncDirectory(child);
      const captures=createAdapterSnapshots({DB:database(),directory:snapshots,helper:backup,guard:stable,record,historyVersion:5,migrateHistory:false});
      const fresh=await captures.capture('fenced');assertFourStoreTransition(baseline,fresh,null,null);
      record('fresh-original-equality.json',{version:1,stores:fresh,equalOriginal:true});await checkpoint('fresh-equality');
      const beforeApi=await captures.capture('before-api');assertFourStoreTransition(baseline,beforeApi,null,null);await checkpoint('before-api-equality');
      const startOld=async name=>{
        need(['api','web'].includes(name)&&starting===null,'COMPENSATION_START_SCOPE');await describe();await coreReady();const previous=peers.get(name);
        need(stopped(previous),'COMPENSATION_START_REQUIRES_STOPPED');record('start-'+name+'-submission.json',{role:name,id:previous.Id,image:previous.Image,recreate:false});
        await checkpoint(name+'-start-submitted');starting=name;
        need((await request(['container','start',previous.Id],'COMPENSATION_OLD_'+name.toUpperCase()+'_START')).trim()===previous.Id,'COMPENSATION_START_ACK');
        const live=await describe(),c=live.containers.find(c=>role(c)===name);
        need(active(c)&&c.State.StartedAt!==previous.State.StartedAt&&Date.parse(c.State.StartedAt)>=Date.parse(previous.State.FinishedAt),'COMPENSATION_OLD_START_NOT_PROVEN');
        peers.set(name,c);starting=null;
        if(name==='api'){
          const end=now()+60000;let current=c;
          while(current.State.Health?.Status!=='healthy'){need(current.State.Health?.Status==='starting'&&now()<end,'COMPENSATION_API_NOT_HEALTHY');await sleep(500);current=(await describe()).containers.find(c=>role(c)==='api');}
          apiReady=true;const value=JSON.parse(await request(['container','exec',c.Id,'node','--import','tsx','--input-type=module','-e',apiProgram],'COMPENSATION_API_CORE',15000));
          need(equal(value,{coreReady:true}),'COMPENSATION_API_CORE_NOT_READY');
        }
        await describe();record('start-'+name+'-complete.json',{role:name,id:c.Id,image:c.Image,startedAt:c.State.StartedAt,recreate:false});await checkpoint(name+'-started');
      };
      await startOld('api');const afterApi=await captures.capture('after-api');assertFourStoreTransition(baseline,afterApi,null,null);
      record('preservation.json',{version:1,baseline,fresh,beforeApi,afterApi,allFourStores:true,historyVersion:5,migration:false,databaseRollback:false});await checkpoint('after-api-equality');
      await startOld('web');
      const qualify=async()=>{await describe();await checkStatus();await coreReady();await retainedCheck();captures.verify();assertFourStoreTransition(baseline,afterApi,null,null);
        for(const [path,status]of [['/',200],['/api/v1/auth/me',401]]){need(await requestStatus(path,remaining(5000))===status,'COMPENSATION_HTTP_HEALTH');stable();}await describe();};
      await qualify();
      record('degraded-availability.json',{version:1,outcome:'published-old-serving-cve-expired-degraded',siteServing:true,workerOperational:true,coreReady:true,
        cveReady:false,degradedReason:'DB_EXPIRED',payloadIntegrityComplete:false,globalReadOnly:false,operatorNewScans:false,operatorProviderCalls:false,
        publication:false,migration:false,databaseRollback:false,expiry});await checkpoint('degraded-qualified');
      fs.mkdirSync(guardPath,{mode:0o700});claimed=true;
      writeExclusive(join(guardPath,'intent.json'),boundedDeploymentRecord('compensation-guard.json',{version:1,audit:INCIDENT.audit,review:token,kind:'exact-af1327-old-compensation'}),0o600);
      syncDirectory(guardPath);syncDirectory(state);const guardIdentity=directory(guardPath);guardIntent=file(join(guardPath,'intent.json'));
      guardFence=()=>{guardIdentity();guardIntent.verify();need(equal(names(guardPath),['intent.json']),'COMPENSATION_GUARD_DRIFT');};
      await checkpoint('terminal-guard-created');
      record('compensated.json',{version:1,review:token,outcome:'old-restored',subtype:'CVE_EXPIRED_DEGRADED',publication:false,cveReady:false,
        journalsUnmodified:true,pendingReadOnlyPreserved:true,migration:false,databaseRollback:false});
      await qualify();journal.checkpoint();
      if(exists(archiveParent))archiveFence=directory(archiveParent);else{fs.mkdirSync(archiveParent,{mode:0o700});syncDirectory(state);archiveFence=directory(archiveParent);}
      need(!exists(archive)&&fs.lstatSync(archiveParent).dev===fs.lstatSync(lock).dev,'COMPENSATION_ARCHIVE_DESTINATION');
      fs.mkdirSync(archive,{mode:0o700});syncDirectory(archiveParent);const destinationFence=directory(archive);
      const complete={...completionBase,evidence:evidenceIndex(original,()=>remaining(1))};completionReferences(complete,INCIDENT.audit);
      writeExclusive(join(original,'complete.json'),boundedDeploymentRecord('complete.json',complete),0o600);sealed=true;syncDirectory(original);ownProofs.push(file(join(original,'complete.json')));
      await checkpoint('completion-written');stable();await qualify();guardFence();destinationFence();archiveFence();
      need(!exists(archivedLock),'COMPENSATION_LOCK_ARCHIVE_COLLISION');fs.renameSync(lock,archivedLock);moved=true;syncDirectory(original);syncDirectory(state);lockGuard=directory(archivedLock);
      // Update the owner path fence without ever replacing/deleting its inode or bytes.
      const oldOwner=owner,ownerIndex=proofs.indexOf(oldOwner);owner=file(join(archivedLock,'deploy-adapter-owner.json'));need(equal(owner.seal,oldOwner.seal),'COMPENSATION_ARCHIVED_OWNER');proofs[ownerIndex]=owner;
      await checkpoint('operation-archived');stable();
      const completed=historyReader(root,null,legacy,()=>remaining(1));completed.verify();
      need(completed.completions.some(c=>c.nonce===INCIDENT.audit&&equal(c.record,complete)),'COMPENSATION_HISTORY_NOT_VISIBLE');otherHistoryCheck(root);
      await qualify();need(equal(evidenceIndex(original,()=>remaining(1)),complete.evidence),'COMPENSATION_FINAL_EVIDENCE');
      await checkpoint('before-guard-archive');stable();guardFence();destinationFence();archiveFence();completed.verify();
      need(equal(names(archive),[]),'COMPENSATION_GUARD_ARCHIVE_COLLISION');
      const guardStat=fs.lstatSync(guardPath),guardSeal=guardIntent.seal,archivedGuard=join(archive,'operation.lock');
      try{
        fs.renameSync(guardPath,archivedGuard);guardArchived=true;syncDirectory(archive);syncDirectory(state);
        const current=fs.lstatSync(archivedGuard);need(current.dev===guardStat.dev&&current.ino===guardStat.ino&&equal(names(archivedGuard),['intent.json'])&&
          equal(file(join(archivedGuard,'intent.json')).seal,guardSeal),'COMPENSATION_ARCHIVED_GUARD');await checkpoint('guard-archived');completed.verify();
      }catch(error){
        // Re-fence a known just-archived guard on late failure; never retry lifecycle, delete an owner or roll back data.
        if(guardArchived&&!exists(guardPath)&&exists(archivedGuard)){const current=fs.lstatSync(archivedGuard);
          if(current.dev===guardStat.dev&&current.ino===guardStat.ino){fs.renameSync(archivedGuard,guardPath);guardArchived=false;syncDirectory(state);syncDirectory(archive);}}
        throw error;
      }
      return {outcome:'old-restored-terminalized',subtype:'CVE_EXPIRED_DEGRADED',audit:INCIDENT.audit,review:token,siteServing:true,
        cveReady:false,degradedReason:'DB_EXPIRED',payloadIntegrityComplete:false,globalReadOnly:false,locksArchived:true,hold:false,
        restartWorker:false,replaceGateway:false,migration:false,databaseRollback:false,publication:false,lifecycle:true,retry:false};
    }catch(error){
      if(!sealed)try{record('failure.json',{version:1,code:compensationDiagnostic(error),hold:true,retry:false});}catch{/* Preserve ambiguous evidence and all guards. */}
      throw error;
    }
  }};
}
