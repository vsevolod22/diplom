// Independent endpoint-current-authority tests; prior runtime/58/43 files stay frozen.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { ROOT, read } from './deploy-compensate-af1327-keeper-fixture.mjs';
import { CURRENT_ROLES, STRICT_ROLES, sha, role, installHistoricalEndpointMetadata, changeFourCurrentRuntimeEndpoints, genuineRuntimeEndpointFixture } from './deploy-compensate-af1327-runtime-endpoint-fixture.mjs';
import { deploymentAuthority } from './deploy-authority.mjs';
import { PROJECT, LABEL, acquireLock } from './public-image-stand.mjs';
import { EXACT_FORWARD_AF1327 as INCIDENT } from './deploy-forward-af1327.mjs';
import { COMPENSATION_AF1327_GUARD } from './deploy-compensate-af1327.mjs';
import { AF1327_READY_PROGRAM } from './deploy-af1327-observe-ready.mjs';
import { qualifyAf1327CurrentRuntimeAuthority, observeAf1327CurrentFilesystem, AF1327_PHYSICAL_PROOF_PROGRAM, EXPIRED_EXPORT_CORE_NAMES } from './deploy-compensate-af1327-export-continuation.mjs';

const evidence=join(ROOT,'test-results/completion20261111-compensation-af1327-runtime-endpoint-tests');
const route=join(ROOT,'scripts/deploy-compensate-af1327-export-continuation.mjs');
const cli=join(ROOT,'scripts/deploy-compensate-af1327-export-continuation-cli.mjs');
const UUID='00000001-0002-4003-8004-000000000005';
const mutations=calls=>calls.filter(args=>args[0]==='create'||args[0]==='container'&&['create','start','stop','restart','rm','kill','update','rename','pause','unpause'].includes(args[1]));
const rawDigests={originalSupervisorSha256:sha('fixture original supervisor'),forwardAdoptionSha256:sha('fixture forward adoption'),failedAdoptionSha256:sha('fixture failed adoption')};

function declaration(source,name,kind){
  const tree=ts.createSourceFile('actual-route.mjs',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS),found=[];
  const visit=node=>{if(kind==='function'&&ts.isFunctionDeclaration(node)&&node.name?.text===name)found.push(node.getText(tree));if(kind==='variable'&&ts.isVariableDeclaration(node)&&node.name.getText(tree)===name&&(name!=='backup'||ts.isArrowFunction(node.initializer)))found.push(node.initializer.getText(tree));ts.forEachChild(node,visit);};visit(tree);assert.equal(found.length,1);return found[0];
}

test('physical endpoint extension preserves frozen actual-size58 programme batch verifier and helper declarations',t=>{
  const original=fs.readFileSync(join(ROOT,'test-results/completion20261111-compensation-af1327-filesystem-tests/continuation-25dec-before.mjs'),'utf8'),current=fs.readFileSync(route,'utf8');
  assert.equal(sha(original),'25dec2351f8053c1420a9bae5faf4f4949491623f99185da0a4b023785e8bac1');const declarations=[];
  for(const [kind,names]of [['function',['readAf1327PhysicalStores','captureAf1327PhysicalBaseline','runAf1327ReadBatch']],['variable',['AF1327_PHYSICAL_PROOF_PROGRAM','AF1327_PHYSICAL_STORE_BYTES','backup','captures']]])for(const name of names){const actual=declaration(current,name,kind);assert.equal(actual,declaration(original,name,kind),name+' changed; actual-size58 not reusable');declarations.push({name,sha256:sha(actual)});}
  assert.equal(sha(AF1327_PHYSICAL_PROOF_PROGRAM),'02a92e94213c3f1301eceb73460aaae0ae5598c96d832250089ad4d94add2edc');
  assert.deepEqual(EXPIRED_EXPORT_CORE_NAMES,{auth:'auth.sqlite',ledger:'.ledger.sqlite.exporting',manifest:'private-manifest.json'});
  t.diagnostic(JSON.stringify({kind:'endpoint-physical58-reuse',sourceSha256:sha(current),declarations,scope:'Only listed physical declarations; endpoint authority and genuine coordinator are separately tested'}));
});

function typedEndpointFixture(){
  const connections={worker:['scan_internal'],egress:['scan_internal','registry_uplink'],'llm-egress':['llm_internal','llm_uplink'],'openai-egress':['openai_internal','openai_uplink'],api:['scan_internal','ui_internal','llm_internal','openai_internal'],web:['ui_internal'],'auth-volume-init':[],'scan-volume-init':[]};
  const containers=[...CURRENT_ROLES,...STRICT_ROLES].map((name,index)=>({Id:name==='worker'?INCIDENT.worker.id:sha('fixture peer '+name),Image:name==='worker'?INCIDENT.worker.image:'sha256:'+sha('fixture image '+name),Created:'2026-01-01T00:00:00.000000000Z',Name:'/'+PROJECT+'-'+name+'-1',Path:'node',Args:['fixture.mjs'],
    Config:{Labels:{[LABEL]:'v1','com.docker.compose.project':PROJECT,'com.docker.compose.service':name},Entrypoint:['node'],Cmd:['fixture.mjs'],Env:['SYNTHETIC_PRIVATE_VALUE=never-record']},HostConfig:{ReadonlyRootfs:true},Mounts:[],RestartCount:0,
    State:{StartedAt:name==='worker'?INCIDENT.worker.startedAt:'2026-11-01T00:00:00.000000000Z',FinishedAt:CURRENT_ROLES.includes(name)?'0001-01-01T00:00:00Z':'2026-11-01T00:01:00.000000000Z',Running:CURRENT_ROLES.includes(name),Status:CURRENT_ROLES.includes(name)?'running':'exited',Pid:CURRENT_ROLES.includes(name)?2000+index:0,ExitCode:0,Error:'',Paused:false},
    NetworkSettings:{Networks:Object.fromEntries(connections[name].map(n=>[PROJECT+'_'+n,{}])),Ports:{}}}));
  const networks=[...new Set(Object.values(connections).flat())].map(name=>({Name:PROJECT+'_'+name,Id:sha('fixture network '+name),Created:'2026-01-01T00:00:00.000000000Z',Driver:'bridge',Internal:name.endsWith('_internal'),Labels:{[LABEL]:'v1','com.docker.compose.project':PROJECT,'com.docker.compose.network':name},Options:null,Containers:{}}));
  const f={containers,networks};installHistoricalEndpointMetadata(f);const historical=structuredClone(deploymentAuthority({containers,networks,volumes:[]})),changed=changeFourCurrentRuntimeEndpoints(f);
  return {f,changed,options:{acknowledged:true,historical,current:deploymentAuthority({containers,networks,volumes:[]}),containers,recoveryOld:historical.containers.map(c=>({role:c.role,id:c.Id,image:c.Image,startedAt:c.process[0]})),rawReceipts:{...rawDigests},atMs:Date.parse('2026-11-11T23:00:00Z')}};
}
function project(value){value.options.current=deploymentAuthority({containers:value.f.containers,networks:value.f.networks,volumes:[]});}
function workerEndpoint(value){const c=value.f.containers.find(c=>role(c)==='worker'),name=PROJECT+'_scan_internal';return {c,e:c.NetworkSettings.Networks[name],n:value.f.networks.find(n=>n.Name===name)};}

test('fixture changes all four process sandbox endpoint MAC pairs and only two scan IPs before first check without topology rebinding',()=>{
  const value=typedEndpointFixture(),{historical,current,networksBefore,networksCurrent}=value.changed;
  for(const name of CURRENT_ROLES){const a=historical[name],b=current[name];assert.notDeepEqual(a.NetworkSettings,b.NetworkSettings);assert.notEqual(a.State.StartedAt,b.State.StartedAt);for(const network of Object.keys(a.NetworkSettings.Networks)){assert.notEqual(a.NetworkSettings.Networks[network].EndpointID,b.NetworkSettings.Networks[network].EndpointID);assert.notEqual(a.NetworkSettings.Networks[network].MacAddress,b.NetworkSettings.Networks[network].MacAddress);}}
  for(const name of STRICT_ROLES)assert.deepEqual(current[name],historical[name]);
  for(const n of networksBefore){const {Containers:_a,...old}=n,{Containers:_b,...now}=networksCurrent.find(row=>row.Name===n.Name);assert.deepEqual(now,old);}
  const before=structuredClone(value.f.containers);value.f.attachments();assert.deepEqual(value.f.containers,before,'later membership observations never rewrite endpoint values');
});

test('endpoint authority adopts exactly the four explicit current endpoint projections and preserves raw historical bytes',()=>{
  const value=typedEndpointFixture(),before=structuredClone(value.options),authority=qualifyAf1327CurrentRuntimeAuthority(value.options);
  assert.equal(authority.mode,'new-current-runtime');assert.equal(authority.historicalRuntimeContinuity,'unverified');assert.deepEqual(authority.roles,CURRENT_ROLES);assert.deepEqual(authority.rawReceipts,rawDigests);assert.deepEqual(value.options,before);
  assert.equal(authority.version,2);assert.equal(authority.endpointMappings.scope,'af1327-four-runtime-endpoints-v1');assert.equal(authority.endpointMappings.containers.length,4);assert.equal(authority.endpointMappings.networks.length,7);
  for(const record of authority.endpointMappings.containers){assert.deepEqual(record.historicalNetworkSettings,value.changed.historical[record.role].NetworkSettings);assert.deepEqual(record.currentNetworkSettings,value.changed.current[record.role].NetworkSettings);}
  for(const record of authority.endpointMappings.networks){const old=value.changed.networksBefore.find(n=>n.Name===record.network),current=value.changed.networksCurrent.find(n=>n.Name===record.network);assert.equal(record.networkID,old.Id);assert.deepEqual(record.historical,old.Containers[record.containerId]);assert.deepEqual(record.current,current.Containers[record.containerId]);}
  assert.equal(authority.restartWorker,false);assert.equal(authority.restartGateways,false);assert.equal(JSON.stringify(authority).includes('never-record'),false);
  for(const acknowledged of [undefined,false])assert.throws(()=>qualifyAf1327CurrentRuntimeAuthority({...value.options,acknowledged}),error=>/^EXPORT_CONTINUATION_RUNTIME_/.test(error.message));
});

test('endpoint authority rejects NetworkID unknown settings membership IPAM ownership and cross-inspect mismatches',async t=>{
  const cases=[
    ['wrong NetworkID',v=>{workerEndpoint(v).e.NetworkID=sha('foreign');}],
    ['unknown NetworkSettings',v=>{workerEndpoint(v).c.NetworkSettings.UnreviewedSetting='nonneutral';}],
    ['unknown endpoint setting',v=>{workerEndpoint(v).e.UnreviewedSetting='nonneutral';}],
    ['new network attachment',v=>{workerEndpoint(v).c.NetworkSettings.Networks[PROJECT+'_foreign']={NetworkID:sha('foreign')};}],
    ['removed known network',v=>{delete workerEndpoint(v).c.NetworkSettings.Networks[PROJECT+'_scan_internal'];}],
    ['network identity',v=>{workerEndpoint(v).n.Id=sha('wrong network id');}],
    ['network name',v=>{workerEndpoint(v).n.Name+='-foreign';}],
    ['network subnet',v=>{workerEndpoint(v).n.IPAM.Config[0].Subnet='172.26.250.0/24';}],
    ['network gateway',v=>{workerEndpoint(v).n.IPAM.Config[0].Gateway='172.26.250.1';}],
    ['IPAM driver',v=>{workerEndpoint(v).n.IPAM.Driver='untrusted';}],
    ['network owner',v=>{workerEndpoint(v).n.Labels['com.docker.compose.project']='foreign';}],
    ['network policy',v=>{workerEndpoint(v).n.Internal=false;}],
    ['missing membership',v=>{const {c,n}=workerEndpoint(v);delete n.Containers[c.Id];}],
    ['extra membership',v=>{const {c,n}=workerEndpoint(v);n.Containers[sha('foreign')]=structuredClone(n.Containers[c.Id]);}],
    ['inconsistent endpoint ID',v=>{const {c,n}=workerEndpoint(v);n.Containers[c.Id].EndpointID=sha('mismatch');}],
    ['inconsistent MAC',v=>{const {c,n}=workerEndpoint(v);n.Containers[c.Id].MacAddress='02:42:00:00:00:ee';}],
    ['inconsistent IP',v=>{const {c,n}=workerEndpoint(v);n.Containers[c.Id].IPv4Address='192.0.2.1/24';}],
    ['out-of-subnet consistent IP',v=>{const {c,e,n}=workerEndpoint(v);e.IPAddress='192.0.2.1';n.Containers[c.Id].IPv4Address=e.IPAddress+'/24';}],

    ['network address used as peer',v=>{const {c,e,n}=workerEndpoint(v);e.IPAddress=n.IPAM.Config[0].Subnet.split('/')[0];n.Containers[c.Id].IPv4Address=e.IPAddress+'/24';}],
    ['broadcast address used as peer',v=>{const {c,e,n}=workerEndpoint(v);e.IPAddress=e.IPAddress.split('.').slice(0,3).join('.')+'.255';n.Containers[c.Id].IPv4Address=e.IPAddress+'/24';}],
    ['wrong prefix',v=>{const {c,e,n}=workerEndpoint(v);e.IPPrefixLen=16;n.Containers[c.Id].IPv4Address=e.IPAddress+'/16';}],
    ['noncanonical IP',v=>{const {c,e,n}=workerEndpoint(v);e.IPAddress='172.025.40.110';n.Containers[c.Id].IPv4Address=e.IPAddress+'/24';}],
    ['invalid MAC consistent',v=>{const {c,e,n}=workerEndpoint(v);e.MacAddress='invalid';n.Containers[c.Id].MacAddress=e.MacAddress;}],
    ['empty endpoint ID consistent',v=>{const {c,e,n}=workerEndpoint(v);e.EndpointID='';n.Containers[c.Id].EndpointID='';}],
    ['unknown sandbox path',v=>{workerEndpoint(v).c.NetworkSettings.SandboxKey='/tmp/not-docker-netns';}],
    ...STRICT_ROLES.map(name=>['strict '+name+' endpoint drift',v=>{v.f.containers.find(c=>role(c)===name).NetworkSettings.SandboxID=sha('strict drift');}]),
  ];
  for(const [name,mutate]of cases)await t.test(name,()=>{const value=typedEndpointFixture();mutate(value);project(value);assert.throws(()=>qualifyAf1327CurrentRuntimeAuthority(value.options),error=>/^EXPORT_CONTINUATION_RUNTIME_/.test(error.message),name+' must HOLD');});
});

function restoreObjects(objects,saved){assert.equal(objects.length,saved.length);for(let i=0;i<objects.length;i++){for(const key of Object.keys(objects[i]))delete objects[i][key];Object.assign(objects[i],structuredClone(saved[i]));}}

test('coordinator endpoint-current actual original history fresh proof OLD API web LAST terminal guard archive once',{timeout:330000},async t=>{
  const startedAt=new Date().toISOString(),sourceSha256=sha(fs.readFileSync(route)),cliSha256=sha(fs.readFileSync(cli));
  const s=await genuineRuntimeEndpointFixture(t),child=join(s.original,s.continuation.EXPORT_CONTINUATION_AF1327_CHILD),offset=s.calls.length;
  const rawNames=['supervisor.json','forward-ready-worker-af1327/adoption.json','compensate-published-old-af1327/adoption.json'],rawBefore=Object.fromEntries(rawNames.map(name=>[name,fs.readFileSync(join(s.original,name))]));
  const observeFilesystem=({root})=>observeAf1327CurrentFilesystem({root,readVolume:()=>UUID}),options=extra=>s.continuationOptions({ackCurrentFilesystemAuthority:true,ackCurrentRuntimeAuthority:true,observeFilesystem,...extra});
  const requireNoLifecycle=at=>{assert.deepEqual(mutations(s.calls.slice(at)),[]);assert.equal(fs.existsSync(child),false);assert.equal(s.f.locked(),true);s.preserve();};
  const cases=[
    ['wrong NetworkID',({e})=>{e.NetworkID=sha('foreign actual NetworkID');}],
    ['unknown NetworkSettings',({c})=>{c.NetworkSettings.UnreviewedSetting='nonneutral';}],
    ['new network',({c})=>{c.NetworkSettings.Networks[PROJECT+'_foreign']={NetworkID:sha('foreign')};}],
    ['membership',({c,n})=>{delete n.Containers[c.Id];}],
    ['out-of-subnet consistent IP',({c,e,n})=>{e.IPAddress='192.0.2.1';n.Containers[c.Id].IPv4Address=e.IPAddress+'/24';}],
    ['inconsistent MAC',({c,n})=>{n.Containers[c.Id].MacAddress='02:42:00:00:00:ee';}],
    ['inconsistent endpoint ID',({c,n})=>{n.Containers[c.Id].EndpointID=sha('inconsistent');}],
  ];
  const qualified=()=>{const c=s.f.containers().find(c=>role(c)==='worker'),n=s.f.networks.find(n=>n.Name.endsWith('_scan_internal'));return {c,n,e:c.NetworkSettings.Networks[n.Name]};};
  for(const [name,mutate]of cases){let success=false;await t.test('actual endpoint refusal '+name,async()=>{
    const containers=s.f.containers(),saved=structuredClone(containers),savedNetworks=structuredClone(s.f.networks),at=s.calls.length;
    try{mutate(qualified());await assert.rejects(s.continuation.prepareAf1327ExportContinuation(options()),error=>/^(EXPORT_CONTINUATION_|COMPENSATION_)/.test(error.message)||error.message==='Isolated qualification stand refused unsafe configuration or namespace collision.');requireNoLifecycle(at);success=true;}
    finally{restoreObjects(containers,saved);restoreObjects(s.f.networks,savedNetworks);}
  });assert.equal(success,true,'refusal case must PASS before any sole positive execute: '+name);}
  let injected=false;const saved=structuredClone(s.f.containers()),savedNetworks=structuredClone(s.f.networks),driftAt=s.calls.length;
  s.hooks.afterTransport=(args,text)=>{
    if(!injected&&args[0]==='network'&&args[1]==='inspect'){injected=true;const {c,e,n}=qualified();e.EndpointID=sha('post-adoption endpoint drift');n.Containers[c.Id].EndpointID=e.EndpointID;}
    return text;
  };
  try{await assert.rejects(s.continuation.prepareAf1327ExportContinuation(options()),error=>/^(EXPORT_CONTINUATION_|COMPENSATION_)/.test(error.message));assert.equal(injected,true);requireNoLifecycle(driftAt);}
  finally{s.hooks.afterTransport=null;restoreObjects(s.f.containers(),saved);restoreObjects(s.f.networks,savedNetworks);}
  const plan=await s.continuation.prepareAf1327ExportContinuation(options()),authority=plan.authority.runtimeAuthority;
  assert.equal(authority.mode,'new-current-runtime');assert.equal(authority.historicalRuntimeContinuity,'unverified');assert.deepEqual(authority.roles,CURRENT_ROLES);
  assert.equal(authority.version,2);assert.equal(authority.endpointMappings.scope,'af1327-four-runtime-endpoints-v1');assert.equal(authority.endpointMappings.containers.length,4);assert.equal(authority.endpointMappings.networks.length,7);
  for(const name of CURRENT_ROLES){const adopted=plan.authority.current.containers.find(c=>c.role===name),mapping=authority.endpointMappings.containers.find(c=>c.role===name);assert.deepEqual(adopted.NetworkSettings,s.current[name].NetworkSettings);assert.notDeepEqual(adopted.NetworkSettings,s.historical[name].NetworkSettings);assert.deepEqual(mapping.historicalNetworkSettings,s.historical[name].NetworkSettings);assert.deepEqual(mapping.currentNetworkSettings,s.current[name].NetworkSettings);}
  for(const name of STRICT_ROLES)assert.deepEqual(s.f.containers().find(c=>role(c)===name),s.historical[name]);
  s.f.acquireSupervisor();const {e,n,c}=qualified(),oldEndpoint=e.EndpointID,at=s.calls.length;e.EndpointID=sha('new review endpoint');n.Containers[c.Id].EndpointID=e.EndpointID;
  try{await assert.rejects(s.continuation.prepareAf1327ExportContinuation(options({apply:true,review:plan.summary.review,ackExpiredExport:true})),{message:'COMPENSATION_REVIEW_MISMATCH'});requireNoLifecycle(at);}
  finally{e.EndpointID=oldEndpoint;n.Containers[c.Id].EndpointID=oldEndpoint;}
  const phases=[],phaseTimes=[];let guardInode;
  const checkpoint=phase=>{phases.push(phase);const record={phase,atUtc:new Date().toISOString(),virtualAtMs:s.kernel.elapsedMs};phaseTimes.push(record);fs.appendFileSync(join(evidence,'checkpoints.jsonl'),JSON.stringify(record)+'\n',{mode:0o600});s.preserve();if(phase==='terminal-guard-created')guardInode=fs.lstatSync(join(s.f.stand,COMPENSATION_AF1327_GUARD)).ino;if(['terminal-guard-created','completion-written','operation-archived','before-guard-archive'].includes(phase))assert.throws(()=>acquireLock(s.root),/locked\/HOLD/);};
  const apply=await s.continuation.prepareAf1327ExportContinuation(options({apply:true,review:plan.summary.review,ackExpiredExport:true,checkpoint}));
  fs.writeFileSync(join(evidence,'one-small-coordinator-execution.json'),JSON.stringify({startedAt:new Date().toISOString(),sourceSha256,cliSha256,sizes:s.manifestSizes(),changedBeforeFirstCheck:CURRENT_ROLES,endpointAndNetworkMembershipChanged:true,networkIdsAndSubnetsUnchanged:true}),{flag:'wx',mode:0o600});fs.writeFileSync(join(evidence,'checkpoints.jsonl'),'',{flag:'wx',mode:0o600});
  const executionOffset=s.calls.length;let result;
  try{result=await apply.execute();fs.writeFileSync(join(evidence,'execute-result.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx',mode:0o600});}
  catch(error){fs.writeFileSync(join(evidence,'execute-failure.json'),JSON.stringify({atUtc:new Date().toISOString(),diagnostic:s.continuation.exportContinuationDiagnostic(error),phases},null,2)+'\n',{flag:'wx',mode:0o600});throw error;}
  assert.equal(result.outcome,'old-restored-terminalized');assert.equal(result.cveReady,false);assert.equal(result.publication,false);assert.equal(result.globalReadOnly,false);assert.equal(result.locksArchived,true);assert.equal(result.hold,false);
  for(const receipt of [result,read(join(child,'compensated.json')),read(join(child,'degraded-availability.json'))]){assert.equal(receipt.runtimeAuthority,'new-current-runtime');assert.equal(receipt.historicalRuntimeContinuity,'unverified');assert.deepEqual(receipt.currentRuntimeEpochs,authority.epochs);assert.equal(receipt.runtimeAuthorityVersion,2);assert.deepEqual(receipt.currentRuntimeEndpoints,authority.endpointMappings);assert.equal(receipt.filesystemAuthority,'new-current-filesystem');assert.equal(receipt.historicalFilesystemContinuity,'unverified');}
  assert.deepEqual(read(join(child,'adoption.json')).runtimeAuthority,authority);assert.equal(phases.at(-1),'guard-archived');assert.equal(s.f.locked(),false);assert.equal(fs.lstatSync(join(s.original,'operation.lock')).isDirectory(),true);assert.equal(fs.lstatSync(join(s.f.stand,'exact-recovery-compensations','adapter-export-1116-'+s.audit,'operation.lock')).ino,guardInode);
  for(const name of CURRENT_ROLES)assert.deepEqual(s.f.containers().find(c=>role(c)===name),s.current[name],'adopted full process/network state is pinned, never relearned');
  for(const name of STRICT_ROLES.filter(name=>name.endsWith('volume-init')))assert.deepEqual(s.f.containers().find(c=>role(c)===name),s.historical[name]);
  const actions=s.calls.slice(executionOffset),protectedIds=CURRENT_ROLES.map(name=>s.current[name].Id);assert.deepEqual(mutations(actions).filter(args=>args.some(value=>protectedIds.includes(value))),[]);
  assert.deepEqual(actions.filter(args=>args[0]==='container'&&args[1]==='start'&&[s.current.api.Id,s.current.web.Id].includes(args[2])).map(args=>args[2]),[s.current.api.Id,s.current.web.Id]);
  for(const [a,b]of [['fresh-equality','expired-helper-retired'],['before-api-equality','api-start-submitted'],['after-api-equality','web-start-submitted'],['operation-archived','guard-archived']]){assert.notEqual(phases.indexOf(a),-1);assert.ok(phases.indexOf(a)<phases.indexOf(b));}
  assert.equal(s.kernel.physicalExecs.length,3);for(const proof of s.kernel.physicalExecs){assert.equal(proof.status,0);assert.equal(proof.bytes,Object.values(s.manifestSizes()).reduce((sum,n)=>sum+n,0));assert.equal(proof.unclosed,0);}
  const helperTimings=['fenced','before-api','after-api'].map(phase=>{const r=read(join(child,'helper-'+phase+'-complete.json'));assert.equal(r.exit,0);assert.equal(r.removed,true);assert.equal(r.namespaceVerified,true);assert.equal(r.budgetMs,280000);assert.ok(r.elapsedMs<250000);return {phase,elapsedMs:r.elapsedMs,headroomMs:280000-r.elapsedMs};});
  for(const name of rawNames)assert.deepEqual(fs.readFileSync(join(s.original,name)),rawBefore[name]);s.preserve();s.inspectPreserved();s.f.verifyStores();const expired=s.runtime.execute(AF1327_READY_PROGRAM);assert.equal(expired.status,1);assert.match(expired.stderr,/Vulnerability DB bundle preflight failed/);
  assert.equal(sha(fs.readFileSync(route)),sourceSha256);assert.equal(sha(fs.readFileSync(cli)),cliSha256);
  const receipt={startedAt,finishedAt:new Date().toISOString(),sourceSha256,cliSha256,sizes:s.manifestSizes(),physicalProofs:3,changedBeforeFirstCheck:CURRENT_ROLES,strictRolesPreserved:STRICT_ROLES,networkIdsAndSubnetsUnchanged:true,historicalReceiptsUnchanged:true,endpointReadmissionAfterDrift:false,phases,phaseTimes,helperTimings,totalHelperElapsedMs:helperTimings.reduce((sum,r)=>sum+r.elapsedMs,0),minimumHelperHeadroomMs:Math.min(...helperTimings.map(r=>r.headroomMs)),engineCalls:s.calls.length-offset,expiredReadyExit:expired.status,finalHeapUsedBytes:process.memoryUsage().heapUsed,maxRSSKiB:process.resourceUsage().maxRSS};fs.writeFileSync(join(evidence,'coordinator-receipt.json'),JSON.stringify(receipt,null,2)+'\n',{flag:'wx',mode:0o600});t.diagnostic(JSON.stringify(receipt));
});
