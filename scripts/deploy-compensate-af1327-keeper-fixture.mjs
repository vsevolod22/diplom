// Independent keeper/RPC model. The earlier43-case fixture remains byte-frozen.
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runInNewContext } from 'node:vm';
import { performance } from 'node:perf_hooks';
import ts from 'typescript';
import { reservationPublicLlmHelperArguments } from './public-llm-stand.mjs';
import { PROJECT } from './public-image-stand.mjs';
import { createHash } from 'node:crypto';
import { Session } from 'node:inspector';
import { spawnSync } from 'node:child_process';

export const ROOT=dirname(dirname(fileURLToPath(import.meta.url)));
export const MIB=1024**2;
// Parent-reported public counts, NOT a live/private manifest read by this owner.
export const PARENT_ACTUAL_STORE_BYTES=Object.freeze({auth:118784,ledger:100401152,history:618496,quota:172032});
export const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
export const read=path=>JSON.parse(fs.readFileSync(path,'utf8'));
export function treeHashes(directory){return fs.readdirSync(directory).sort().flatMap(name=>{const path=join(directory,name),stat=fs.lstatSync(path);assert.equal(stat.isSymbolicLink(),false);return stat.isDirectory()?treeHashes(path).map(row=>({...row,path:name+'/'+row.path})):[{path:name,bytes:stat.size,sha256:sha(fs.readFileSync(path))}];});}
const KEY='diplom.af1327.keeper-regression.v1';
const digestProgram=reservationPublicLlmHelperArguments(PROJECT+'-llm-'+'a'.repeat(32)+'-fenced','sha256:'+'a'.repeat(64),'backup').at(-1);

function once(text,old,value){assert.equal(text.split(old).length,2,'fixture boundary changed: '+old.slice(0,80));return text.replace(old,value);}
function keeperStatements(program){
  const ast=ts.createSourceFile('actual-helper.mjs',program,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS),calls=[];
  const visit=node=>{if(ts.isCallExpression(node))calls.push(node);ts.forEachChild(node,visit);};visit(ast);
  const timer=calls.filter(node=>node.expression.getText(ast)==='setTimeout'&&node.arguments[1]?.getText(ast)==='300000');
  const signal=calls.filter(node=>node.expression.getText(ast)==='process.on'&&node.arguments[0]?.text==='SIGTERM');
  assert.equal(timer.length,1);assert.equal(signal.length,1);
  assert.equal(timer[0].arguments[0].getText(ast),'()=>process.exit(73)');
  return {timer:timer[0].getText(ast)+';',signal:signal[0].getText(ast)+';'};
}
export const PRODUCTION_KEEPER=keeperStatements(digestProgram);

export function virtualKeeper({now,onExit,program=digestProgram}){
  const actual=keeperStatements(program),timers=[],signals=new Map();let exited=null;
  const process={on:(name,callback)=>{assert.equal(name,'SIGTERM');assert.equal(signals.has(name),false);signals.set(name,callback);},
    exit:code=>{assert.equal(exited,null,'a helper cannot exit twice');exited=code;onExit(code);}};
  runInNewContext(actual.signal+actual.timer,{process,setTimeout:(callback,delay)=>{
    assert.equal(delay,300000);assert.equal(timers.length,0,'no renewal/reset/retry');timers.push({at:now()+delay,callback});return 1;
  }},{timeout:1000});
  return {get deadline(){return timers[0].at;},get exitCode(){return exited;},get scheduledCount(){return timers.length;},
    advance(){if(exited===null&&now()>=timers[0].at)timers[0].callback();},
    signal(){if(exited===null)signals.get('SIGTERM')();}};
}

// Parallel requests issued before the next microtask share a virtual200ms wave.
// Actual synchronous host/SQLite/guard CPU is additionally charged, never subtracted.
export function virtualEngineClock({rpcMs=200,realHostCost=true,ledgerPayloadBytes=64*MIB}={}){
  assert.equal(rpcMs,200);assert.ok(Number.isSafeInteger(ledgerPayloadBytes)&&ledgerPayloadBytes>=0);
  let elapsed=0,enabled=false,host=performance.now(),queued=false;
  const helpers=new Map(),waiting=[],waves=[],exits=[];
  const expire=()=>{for(const row of helpers.values())row.keeper.advance();};
  const advance=ms=>{assert.ok(Number.isFinite(ms)&&ms>=0);elapsed+=ms;expire();};
  const chargeHost=()=>{const at=performance.now();if(enabled&&realHostCost)advance(at-host);host=at;};
  const flush=()=>{
    queued=false;chargeHost();const wave=waiting.splice(0),start=elapsed;
    advance(rpcMs);waves.push({start,finish:elapsed,rpcs:wave.map(row=>row.args.slice(0,3))});
    for(const row of wave)row.resolve();host=performance.now();
  };
  const model={helpers,waves,exits,ledgerPayloadBytes,get elapsedMs(){return elapsed;},get enabled(){return enabled;},
    enable(){assert.equal(enabled,false);enabled=true;host=performance.now();},advance,chargeHost,
    async beforeRPC(args){
      if(!enabled){if(args[0]==='container'&&args[1]==='stop')helpers.get(args.at(-1))?.keeper.signal();return;}
      chargeHost();await new Promise(resolve=>{waiting.push({args:[...args],resolve});if(!queued){queued=true;queueMicrotask(flush);}});
      if(args[0]==='container'&&args[1]==='stop')helpers.get(args.at(-1))?.keeper.signal();
    },
    register({container,program,timers,backupDirectory}){
      chargeHost();assert.equal(timers.length,1,'backup watchdog cleared; actual keeper remains armed');
      assert.equal(timers[0].delay,300000);assert.equal(timers[0].callback,'()=>process.exit(73)');
      assert.equal(helpers.has(container.Id),false,'no helper restart');
      const started=elapsed,startedAt=container.State.StartedAt;
      const keeper=virtualKeeper({program,now:()=>elapsed,onExit:code=>{
        const finished=code===73?started+300000:elapsed;
        container.State={...container.State,Running:false,Status:'exited',Pid:0,ExitCode:code,
          FinishedAt:new Date(Date.parse(startedAt)+finished-started).toISOString()};
        exits.push({id:container.Id,code,started,finished,observedAt:elapsed,ageMs:finished-started});
      }});
      helpers.set(container.Id,{container,keeper,started,startedAt,backupDirectory});
    },
  };
  return model;
}

function timerPrelude(path){
  // Execute the complete real helper with virtual timers; do not remove its keeper.
  // The synthetic engine retains the actual registered callback/300s deadline after
  // this bounded materialization child exits, and executes it in virtualKeeper.
  return `import * as __timerIo from 'node:fs';let __timerId=0;const __timers=new Map();globalThis.setTimeout=(callback,delay)=>{const id=++__timerId;__timers.set(id,{delay,callback:callback.toString()});return id;};globalThis.clearTimeout=id=>__timers.delete(id);globalThis.setInterval=()=>{throw Error('UNEXPECTED_INTERVAL');};process.on('beforeExit',()=>__timerIo.writeFileSync(${JSON.stringify(path)},JSON.stringify([...__timers.values()]),{flag:'wx',mode:0o600}));`;
}
export function patchModuleApiKeeperFixture(code){
  const removed=".replace(\"process.on('SIGTERM',()=>process.exit(0));\",'').replace('setTimeout(()=>process.exit(73),300000);','')";
  code=once(code,removed,'');
  code=once(code,'          child(root,program,{});',`          const timerPath=h.backup+'-virtual-timers.json';
          child(root,globalThis[Symbol.for(${JSON.stringify(KEY)})].timerPrelude(timerPath)+program,{});
          globalThis[Symbol.for(${JSON.stringify(KEY)})].register({container:c,program:h.program,timers:JSON.parse(fs.readFileSync(timerPath,'utf8')),backupDirectory:h.backup});`);
  code=once(code,'  const original=Object.fromEntries(Object.entries(paths).map(([k,p])=>[k,fs.readFileSync(p)]));',`  const stressBytes=globalThis[Symbol.for(${JSON.stringify(KEY)})].ledgerPayloadBytes;
  if(stressBytes){const stress=new DB(paths.ledger);try{const insert=stress.prepare('INSERT INTO deploy_test_evidence(value) VALUES(zeroblob(?))');stress.transaction(()=>{for(let at=0;at<stressBytes;at+=1024**2)insert.run(Math.min(1024**2,stressBytes-at));}).immediate();}finally{stress.close();}}
  globalThis[Symbol.for(${JSON.stringify(KEY)})].resizeStores?.(DB,paths);
  const original=Object.fromEntries(Object.entries(paths).map(([k,p])=>[k,fs.readFileSync(p)]));`);
  code=once(code,"        return fs.readFileSync(join(h.backup,'ready.json'),'utf8');",`        const physical=globalThis[Symbol.for(${JSON.stringify(KEY)})];
        if(physical.physicalProgram&&args.at(-1)===physical.physicalProgram){assert.deepEqual(args,['container','exec',c.Id,'node','-e',physical.physicalProgram]);return physical.executePhysical({id:c.Id,backupDirectory:h.backup,program:args.at(-1)});}
        return fs.readFileSync(join(h.backup,'ready.json'),'utf8');`);
  return code;
}

export async function compensationKeeperFixture(t,{ledgerPayloadBytes=64*MIB,rpcMs=200,storeSizes=null}={}){
  assert.equal(globalThis[Symbol.for(KEY)],undefined,'keeper fixtures are sequential');
  const kernel=virtualEngineClock({ledgerPayloadBytes,rpcMs});kernel.timerPrelude=timerPrelude;kernel.physicalExecs=[];
  kernel.executePhysical=info=>{
    kernel.beforePhysical?.(info);const result=executePhysicalProgram(info.program,info.backupDirectory);
    kernel.physicalExecs.push({id:info.id,programSha256:sha(info.program),...result.trace,stdoutBytes:Buffer.byteLength(result.stdout),status:result.status});
    if(result.status!==0)throw Object.assign(Error('Actual fixed physical proof program failed'),{code:result.status,stdout:result.stdout});
    return kernel.afterPhysical?kernel.afterPhysical(result.stdout,info):result.stdout;
  };
  if(storeSizes)kernel.resizeStores=(DB,paths)=>{kernel.storePadding=resizeFixtureStores(DB,paths,storeSizes);};
  globalThis[Symbol.for(KEY)]=kernel;t.after(()=>{delete globalThis[Symbol.for(KEY)];});
  const frozen=new URL('./deploy-compensate-af1327-fixture.mjs',import.meta.url);
  let code=fs.readFileSync(frozen,'utf8');
  code=once(code,"let code = fs.readFileSync(url, 'utf8');","let code = patchModuleApiKeeperFixture(fs.readFileSync(url, 'utf8')); ");
  code=once(code,"import ts from 'typescript';",'import ts from '+JSON.stringify(import.meta.resolve('typescript'))+';');
  code="import {patchModuleApiKeeperFixture} from "+JSON.stringify(import.meta.url)+";\n"+code;
  const marker=code.indexOf('export const ROOT');assert.ok(marker>0);
  code=code.slice(0,marker).replace(/from '(\.\/[^']+)'/g,(_,path)=>'from '+JSON.stringify(new URL(path,frozen).href))+code.slice(marker);
  code=once(code,'export const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));','export const ROOT = '+JSON.stringify(ROOT)+';');
  code=once(code,"new URL('../server/api/package.json', import.meta.url)",JSON.stringify(new URL('../server/api/package.json',frozen).href));
  code=once(code,"new URL('./moduleapi-slot-transition-fixture.mjs', import.meta.url)",'new URL('+JSON.stringify(new URL('./moduleapi-slot-transition-fixture.mjs',frozen).href)+')');
  code=once(code,'assert.equal(initial.ok, true, JSON.stringify(initial));','assert.equal(initial.ok, true, JSON.stringify({initial,diagnostics:f.diagnostics}));');
  code=once(code,'    calls.push([...args]);',`    await globalThis[Symbol.for(${JSON.stringify(KEY)})].beforeRPC(args);\n    calls.push([...args]);`);
  const directory=fs.mkdtempSync(join(tmpdir(),'af1327-keeper-compensation-fixture-'));
  t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
  const path=join(directory,'fixture.mjs');fs.writeFileSync(path,code);
  const copied=await import(pathToFileURL(path).href);
  const state=await copied.compensationFixture(t);
  return {...state,kernel,beginLatency(){kernel.enable();},
    manifestSizes(){return Object.fromEntries(Object.entries(state.f.paths).map(([name,path])=>[name,fs.statSync(path).size]));}};
}

// Generate the consumed attempt with its REAL coordinator, never handwritten rows.
// One explicitly injected uncooperative export crosses the keeper deadline so the
// pending tail is the precise failed READONLY EXPORT, not a later inspection.
// Only this failed-attempt setup uses the fault; GREEN runs every RPC at200ms.
export async function expiredExportContinuationFixture(t,{ledgerPayloadBytes=64*MIB,expireExportAtAge=270000,storeSizes=null,chunkBaseline=false}={}){
  const s=await compensationKeeperFixture(t,{ledgerPayloadBytes,storeSizes}),oldChild=join(s.original,'compensate-published-old-af1327');
  s.beginLatency();
  const normal=s.kernel.beforeRPC;let injection=null;
  s.kernel.beforeRPC=async args=>{
    await normal(args);
    if(injection||args[0]!=='container'||args[1]!=='exec'||!args.at(-1).startsWith('{'))return;
    const request=JSON.parse(args.at(-1)),helper=s.kernel.helpers.get(args[2]);
    if(!helper||request.group!=='core'||request.request?.action!=='chunk'||request.request.role!=='ledger')return;
    const age=s.kernel.elapsedMs-helper.started;
    if(age<expireExportAtAge||expireExportAtAge===0&&request.request.offset===0)return;
    const extra=Math.max(0,helper.keeper.deadline-s.kernel.elapsedMs+1);
    if(expireExportAtAge>0)assert.ok(extra<30000,'the large-incident export fault stays inside its original RPC cap');
    injection={extraMs:extra,ageBeforeMs:age,offset:request.request.offset,uncooperativeSetup:expireExportAtAge===0};
    s.kernel.advance(extra);
  };
  const plan=await s.compensation.prepareAf1327Compensation(s.options({now:()=>s.kernel.elapsedMs}));
  s.f.acquireSupervisor();
  const executor=await s.compensation.prepareAf1327Compensation(s.options({apply:true,review:plan.summary.review,ackDegradedOld:true,now:()=>s.kernel.elapsedMs}));
  let failure;try{await executor.execute();}catch(error){failure=error;}
  s.kernel.beforeRPC=normal;
  assert.ok(failure);assert.ok(injection,'exact pending-export setup fault actually ran');
  const rows=fs.readFileSync(join(oldChild,'engine.jsonl'),'utf8').trimEnd().split('\n').map(JSON.parse),pending=rows.at(-1);
  assert.equal(pending.state,'submitted');assert.equal(pending.code,'COMPENSATION_EXPORT');
  const exited=s.kernel.exits.filter(row=>row.code===73);assert.equal(exited.length,1);assert.equal(exited[0].ageMs,300000);
  const helper=s.kernel.helpers.get(exited[0].id).container;
  const core=join(oldChild,'snapshots/fenced/core'),manifest=read(join(core,'private-manifest.json'));
  assert.equal(manifest.receipt.ledger.bytes,s.manifestSizes().ledger);
  s.f.releaseSupervisor();
  const path=join(s.root,'scripts/deploy-compensate-af1327-export-continuation.mjs');
  let code=fs.readFileSync(path,'utf8');
  if(chunkBaseline){
    const base=join(ROOT,'test-results/completion20261111-compensation-af1327-actual-size-tests');
    code=fs.readFileSync(join(base,'export-continuation-ec3-before.mjs'),'utf8');assert.equal(sha(code),'ec3ff42ca2bf5d991afb4439fcdd511d43898dd9e9fcf895279f7169f38a8081');
    const cli=fs.readFileSync(join(base,'export-continuation-cli-f1f-before.mjs'));assert.equal(sha(cli),'f1f2724bb045d9daed75f4c2bc2a28d26afec550a2a464fae62cb11a8f0b4bcb');fs.writeFileSync(join(s.root,'scripts/deploy-compensate-af1327-export-continuation-cli.mjs'),cli);
  }
  const rebind=(name,value)=>{
    const ast=ts.createSourceFile('continuation.mjs',code,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS),found=[];
    const visit=node=>{if(ts.isVariableDeclaration(node)&&node.name.getText(ast)===name)found.push(node.initializer);ts.forEachChild(node,visit);};visit(ast);assert.equal(found.length,1);
    const node=found[0],start=node.getStart(ast),end=node.end,old=code;
    const text=value&&typeof value==='object'?'Object.freeze('+JSON.stringify(value)+')':JSON.stringify(value);
    code=old.slice(0,start)+text+old.slice(end);assert.equal(code.slice(0,start),old.slice(0,start));assert.equal(code.slice(start+text.length),old.slice(end),'production predicate suffix unchanged');
  };
  rebind('EXPIRED_EXPORT_PENDING_SEQ',pending.seq);
  rebind('FAILED_COMPENSATION_ROUTE_SHA256',sha(fs.readFileSync(join(s.root,'scripts/deploy-compensate-af1327.mjs'))));
  rebind('FAILED_COMPENSATION_CLI_SHA256',sha(fs.readFileSync(join(s.root,'scripts/deploy-compensate-af1327-cli.mjs'))));
  rebind('EXPIRED_EXPORT_HELPER',{id:helper.Id,name:helper.Name.slice(1),image:helper.Image,createdAt:helper.Created,startedAt:helper.State.StartedAt,finishedAt:helper.State.FinishedAt});
  const coreNames={auth:'auth.sqlite',ledger:'.ledger.sqlite.exporting',manifest:'private-manifest.json'};
  rebind('EXPIRED_EXPORT_CORE_NAMES',coreNames);
  rebind('EXPIRED_EXPORT_CORE_BYTES',Object.fromEntries(Object.entries(coreNames).map(([key,name])=>[key,fs.statSync(join(core,name)).size])));
  fs.writeFileSync(path,code);
  const continuation=await import(pathToFileURL(path).href),oldFrozen=treeHashes(oldChild);
  s.kernel.physicalProgram=continuation.AF1327_PHYSICAL_PROOF_PROGRAM;
  const preserve=()=>assert.deepEqual(treeHashes(oldChild),oldFrozen,'consumed attempt/partial/journal immutable');
  return {...s,continuation,oldChild,oldFrozen,oldHelper:structuredClone(helper),injection,preserve,
    continuationOptions:extra=>s.options({now:()=>s.kernel.elapsedMs,...extra})};
}

// Cold TEST database creation only. Allocate real SQLite pages without changing
// the final application schema/data. Ledger's95MiB real bounded rows are seeded
// separately; remaining pages (including other stores) are genuine freelist pages,
// not appended non-SQLite padding or fabricated manifest lengths.
export function resizeFixtureStores(DB,paths,targets){
  assert.deepEqual(Object.keys(targets).sort(),['auth','history','ledger','quota']);
  const results=[];
  for(const [kind,path]of Object.entries(paths)){
    const target=targets[kind],before=fs.statSync(path).size;
    assert.ok(Number.isSafeInteger(target)&&target>=before&&target%4096===0,kind+' exact page-aligned target');
    const db=new DB(path);
    const schemaSql="SELECT type,name,tbl_name,sql FROM sqlite_master ORDER BY type,name,tbl_name,sql";
    try{
      assert.equal(db.pragma('page_size',{simple:true}),4096);
      const schema=JSON.stringify(db.prepare(schemaSql).all()),version=db.pragma('schema_version',{simple:true}),userVersion=db.pragma('user_version',{simple:true}),applicationId=db.pragma('application_id',{simple:true});
      const tables=db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(row=>row.name);
      const cells=[];
      const capture=(table,column,max,all=false)=>{
        const rows=db.prepare('SELECT rowid AS id,"'+column+'" AS value FROM "'+table+'" ORDER BY rowid'+(all?'':' LIMIT 1')).all();assert.ok(rows.length);
        for(const row of rows)cells.push({table,column,max,...row,text:typeof row.value==='string'});
      };
      if(tables.includes('deploy_test_evidence'))capture('deploy_test_evidence','value',4*MIB);
      else if(tables.includes('llm_summary')&&tables.includes('history_head')){capture('history_head','content',524288);capture('llm_summary','content',69632,true);}
      else if(tables.includes('retained'))capture('retained','value',4*MIB);
      else assert.fail(kind+' known fixture cells for page allocation');
      if(before<target){
        let lo=0,hi=Math.min(cells.reduce((sum,cell)=>sum+cell.max,0),target+8*4096),matched=false;const trials=[];
        while(lo<=hi){
          const size=Math.floor((lo+hi)/2);db.exec('BEGIN IMMEDIATE');
          try{
            for(const cell of cells)assert.equal(db.prepare('UPDATE "'+cell.table+'" SET "'+cell.column+'"=? WHERE rowid=?').run(cell.text?'':Buffer.alloc(0),cell.id).changes,1);
            let left=size;
            for(const cell of cells){const bytes=Math.min(left,cell.max);left-=bytes;
              const sql='UPDATE "'+cell.table+'" SET "'+cell.column+'"='+(cell.text?'?':'zeroblob(?)')+' WHERE rowid=?';
              assert.equal(db.prepare(sql).run(cell.text?' '.repeat(bytes):bytes,cell.id).changes,1);
            }
            assert.equal(left,0);
            for(const cell of cells)assert.equal(db.prepare('UPDATE "'+cell.table+'" SET "'+cell.column+'"=? WHERE rowid=?').run(cell.text?'':Buffer.alloc(0),cell.id).changes,1);
            for(const cell of cells)assert.equal(db.prepare('UPDATE "'+cell.table+'" SET "'+cell.column+'"=? WHERE rowid=?').run(cell.value,cell.id).changes,1);
            const pages=db.pragma('page_count',{simple:true});trials.push({size,pages});
            if(pages*4096===target){db.exec('COMMIT');matched=true;break;}
            db.exec('ROLLBACK');if(pages*4096<target)lo=size+1;else hi=size-1;
          }catch(error){if(db.inTransaction)db.exec('ROLLBACK');throw error;}
        }
        assert.equal(matched,true,kind+' physical page-count target attainable: '+JSON.stringify({before,target,cells:cells.map(cell=>({table:cell.table,max:cell.max,originalBytes:Buffer.byteLength(cell.value)})),trials}));
      }
      for(const cell of cells)assert.deepEqual(db.prepare('SELECT "'+cell.column+'" AS value FROM "'+cell.table+'" WHERE rowid=?').get(cell.id).value,cell.value,kind+' fixture cell restored');
      assert.equal(JSON.stringify(db.prepare(schemaSql).all()),schema,kind+' final schema unchanged');
      assert.equal(db.pragma('schema_version',{simple:true}),version);assert.equal(db.pragma('user_version',{simple:true}),userVersion);assert.equal(db.pragma('application_id',{simple:true}),applicationId);
      assert.equal(db.pragma('integrity_check',{simple:true}),'ok');assert.equal(db.pragma('foreign_key_check').length,0);
      results.push({kind,beforeBytes:before,targetBytes:target,freelistPages:db.pragma('freelist_count',{simple:true}),paddingMode:'existing-cell-update-restore',finalSchemaUnchanged:true});
    }finally{db.close();}
    assert.equal(fs.statSync(path).size,target,kind+' physical SQLite length');
    for(const suffix of ['-wal','-shm','-journal'])assert.equal(fs.existsSync(path+suffix),false,kind+' cold standalone DB');
  }
  return results;
}

// In-process V8 sampling, not an inspector network listener. Exact parent CPU
// totals are reported separately from the explicitly sampled verifier estimate.
export async function startVerifierCpuProfile(){
  const session=new Session();session.connect();
  const post=(name,params={})=>new Promise((resolve,reject)=>session.post(name,params,(error,value)=>error?reject(error):resolve(value)));
  await post('Profiler.enable');await post('Profiler.setSamplingInterval',{interval:1000});await post('Profiler.start');
  const wallStart=performance.now(),cpuStart=process.cpuUsage();let stopped=false;
  return {async stop(){
    assert.equal(stopped,false);stopped=true;
    const {profile}=await post('Profiler.stop'),cpu=process.cpuUsage(cpuStart),wallMs=performance.now()-wallStart;session.disconnect();
    const nodes=new Map(profile.nodes.map(node=>[node.id,node])),parent=new Map(),memo=new Map();
    for(const node of profile.nodes)for(const child of node.children??[])parent.set(child,node.id);
    const inVerifier=id=>{if(memo.has(id))return memo.get(id);const node=nodes.get(id),frame=node?.callFrame;
      const own=frame?.functionName==='stable'&&frame.url.includes('deploy-compensate-af1327-export-continuation.mjs');
      const answer=Boolean(own||parent.has(id)&&inVerifier(parent.get(id)));memo.set(id,answer);return answer;};
    let totalUs=0,idleUs=0,verifierUs=0;const leaf=new Map();
    for(let n=0;n<profile.samples.length;n++){
      const id=profile.samples[n],us=profile.timeDeltas[n]??0,frame=nodes.get(id).callFrame;totalUs+=us;
      if(frame.functionName==='(idle)')idleUs+=us;if(inVerifier(id))verifierUs+=us;
      const key=(frame.functionName||'<anonymous>')+'@'+frame.url.split('/').at(-1);leaf.set(key,(leaf.get(key)??0)+us);
    }
    const processCpuMs=(cpu.user+cpu.system)/1000,share=totalUs>idleUs?verifierUs/(totalUs-idleUs):0;
    const summary={samplingIntervalUs:1000,wallMs,processUserCpuMs:cpu.user/1000,processSystemCpuMs:cpu.system/1000,processCpuMs,
      sampledTotalMs:totalUs/1000,sampledIdleMs:idleUs/1000,fullVerifierInclusiveSampledMs:verifierUs/1000,
      fullVerifierNonIdleSampleShare:share,fullVerifierEstimatedProcessCpuMs:processCpuMs*share,
      definition:'Exact parent process.cpuUsage totals; verifier CPU attribution is a V8 sampling estimate for stacks under current route stable(), not an exact instrumented function timer. Child CPU is not included in parent CPU totals; observed host elapsed still charges child wait.',
      topLeafSampledMs:[...leaf].sort((a,b)=>b[1]-a[1]).slice(0,12).map(([name,us])=>({name,ms:us/1000}))};
    return {profile,summary};
  }};
}

// Run the unchanged serialized CJS fs/crypto proof in a real Node child. Only the
// /backup mount is virtualized; all bytes, NOFOLLOW opens, fstats and SHA are real.
export function executePhysicalProgram(program,backupDirectory){
  const nonce=process.pid+'-'+Math.round(performance.now()*1000),preload=backupDirectory+'-proof-'+nonce+'.cjs',tracePath=preload+'.json';
  const code=`const fs=require('node:fs'),cp=require('node:child_process'),net=require('node:net');const native={...fs};const base=${JSON.stringify(fs.realpathSync(backupDirectory))},trace={reads:0,bytes:0,opens:[],uid:process.getuid(),metadata:[]};const fds=new Set();function map(path){if(typeof path!=='string'||!(path==='/backup'||path.startsWith('/backup/')))throw Error('PROOF_PATH_FORBIDDEN');return base+path.slice(7);}fs.realpathSync=path=>{const actual=native.realpathSync(map(path)),value=actual===base?'/backup':actual.startsWith(base+'/')?'/backup'+actual.slice(base.length):actual;trace.realpath={path,value};return value;};fs.lstatSync=(path,...args)=>{const value=native.lstatSync(map(path),...args);if(trace.metadata.length<16)trace.metadata.push({path,missing:value===undefined,...(value?{uid:String(value.uid),mode:(Number(value.mode)&4095).toString(8),nlink:String(value.nlink),size:String(value.size),directory:value.isDirectory(),symlink:value.isSymbolicLink()}:{} )});return value;};fs.openSync=(path,flags,...args)=>{if(flags&(fs.constants.O_WRONLY|fs.constants.O_RDWR|fs.constants.O_CREAT|fs.constants.O_TRUNC|fs.constants.O_APPEND))throw Error('PROOF_WRITE_FORBIDDEN');const fd=native.openSync(map(path),flags,...args);fds.add(fd);trace.opens.push({path,flags});return fd;};fs.readSync=(fd,...args)=>{if(!fds.has(fd))throw Error('PROOF_FD_FORBIDDEN');const n=native.readSync(fd,...args);trace.reads++;trace.bytes+=n;return n;};fs.closeSync=fd=>{fds.delete(fd);return native.closeSync(fd);};for(const name of ['writeFileSync','appendFileSync','writeSync','unlinkSync','renameSync','truncateSync','chmodSync','chownSync','mkdirSync','rmSync'])fs[name]=()=>{throw Error('PROOF_WRITE_FORBIDDEN');};for(const name of ['spawn','spawnSync','exec','execSync','execFile','execFileSync'])cp[name]=()=>{throw Error('PROOF_CHILD_FORBIDDEN');};net.connect=net.createConnection=()=>{throw Error('PROOF_NETWORK_FORBIDDEN');};globalThis.fetch=()=>{throw Error('PROOF_NETWORK_FORBIDDEN');};process.on('exit',()=>{const fd=native.openSync(${JSON.stringify(tracePath)},native.constants.O_WRONLY|native.constants.O_CREAT|native.constants.O_EXCL,0o600);try{native.writeSync(fd,JSON.stringify({...trace,unclosed:fds.size}));}finally{native.closeSync(fd);}});`;
  fs.writeFileSync(preload,code,{flag:'wx',mode:0o600});
  try{
    const result=spawnSync(process.execPath,['--require',preload,'-e',program],{cwd:ROOT,env:{PATH:'/usr/bin:/bin'},timeout:15000,maxBuffer:65536,encoding:'utf8'});
    assert.equal(result.error,undefined,result.error?.message);assert.equal(result.signal,null);assert.equal(result.stderr,'',result.stderr);
    const trace=read(tracePath);assert.equal(trace.unclosed,0);return {status:result.status,stdout:result.stdout,trace};
  }finally{fs.rmSync(preload,{force:true});fs.rmSync(tracePath,{force:true});}
}
