// Slot-transition-local fork of the batch26 adapter fake engine; existing tests stay untouched.
// No registered tests, Docker process or network request. New v5 helpers execute
// reviewed production programs with /auth,/data,/backup mapped to temp paths.
// All Docker/HTTP operations are fakes; SQLite and constructors use test-owned temp paths.
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import fsDefault from 'node:fs';
import * as crypto from 'node:crypto';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fixture } from './public-refresh-cve-fixtures.mjs';
import { PROJECT, STATE, LABEL, backupExportOperation, CONFIG_SECRET, runIsolatedDocker } from './public-image-stand.mjs';
import { expectedPublicLlmConfig, publicLlmEnvironmentOverlay, PUBLIC_LLM_ENV, PUBLIC_LLM_CURRENT_BACKUP_PROGRAM, capturePublicLlmSource, readPublicLlmBinding, loadPublicLlmSettings, PUBLIC_LLM_GATEWAY_PROBE } from './public-llm-stand.mjs';
import { createDeployAdapter, deployAdapterDiagnostic, WEB_BACKEND_SOURCE_PROBE, ADAPTER_READY_PROBE, adapterGatewayProbe } from './deploy-adapter.mjs';
import * as v5 from './public-llm-stand.mjs';
import { PUBLIC_LLM_EXECUTION_MODULES } from './public-llm-build-continuation.mjs';
import { OPENAI_DEPLOYMENT, PUBLIC_IMAGE_OPERATIONS, validateOpenAiDeployment } from './public-llm-source-build.mjs';
import * as deployment from './public-llm-source-build.mjs';
import { runAuthSchemaProbe, useLegacyAuthSources } from './deploy-auth-chat-consent.fixture.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const DB = createRequire(join(ROOT, 'server/api/package.json'))('better-sqlite3');
const sha = value => crypto.createHash('sha256').update(value).digest('hex');
const clone = value => structuredClone(value);
const role = c => c.Config.Labels['com.docker.compose.service'];
function temporary(t) {
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'fast-deploy-test-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true })); return root;
}
export function openAiSelection() {
  const environment = { LLM_PROVIDER: 'openai', OPENAI_ENABLED: 'true', OPENAI_MODEL: OPENAI_DEPLOYMENT.model,
    OPENAI_ROUTING_APPROVED: 'true', OPENAI_RETENTION: 'no-training', OPENAI_POLICY_REVISION: 'independent-v1',
    OPENAI_ACCOUNTING_REVISION: 'independent-v1', OPENAI_MONETARY_LIMIT: 'uncapped',
    OPENAI_INPUT_PRICE_MICROS_PER_MILLION: '1000000', OPENAI_OUTPUT_PRICE_MICROS_PER_MILLION: '2000000',
    OPENAI_TIMEOUT_MS: '1000', OPENAI_REQUEST_BYTES: '65536', OPENAI_RESPONSE_BYTES: '8192',
    OPENAI_INPUT_TOKENS: '4096', OPENAI_OUTPUT_TOKENS: '256', OPENAI_FINDINGS: '100', OPENAI_MAX_CONCURRENT: '2',
    LLM_QUOTA_ENABLED: 'true', LLM_QUOTA_REVISION: 'independent-v1', LLM_QUOTA_WINDOW: 'utc-day', LLM_QUOTA_MONETARY_LIMIT: 'uncapped',
    LLM_QUOTA_USER_INPUT: '100000', LLM_QUOTA_USER_OUTPUT: '10000', LLM_QUOTA_SCAN_INPUT: '100000', LLM_QUOTA_SCAN_OUTPUT: '10000',
    LLM_QUOTA_WARNING_PERCENT: '80', LLM_QUOTA_REQUEST_INPUT: '4096', LLM_QUOTA_OBSERVATION_TOKENS: '65536',
    LLM_QUOTA_OBSERVATION_COST_MICROS: '1000000', LLM_QUOTA_RECEIPT_MS: '30000', LLM_QUOTA_REPLAY_DAYS: '7',
    LLM_QUOTA_MAX_ROWS: '100', LLM_QUOTA_DB_BYTES: '1048576', LLM_QUOTA_DISK_HEADROOM_BYTES: '134217728',
    LLM_QUOTA_BUSY_MS: '10', LLM_QUOTA_CLEANUP_BATCH: '10', LLM_QUOTA_LIFETIME_USER_COST_MICROS: '5000000' };
  return { version: 6, provider: 'OpenAI', keyVolume: null, openrouter: { version: 1, keyVolume: null },
    monetaryLimit: 'uncapped', credentialVolume: 'openai-secrets', environment, operations: PUBLIC_IMAGE_OPERATIONS };
}
export function moduleApiSelection(prior = validateOpenAiDeployment(openAiSelection())) {
  const environment = Object.fromEntries(Object.entries(prior.environment).filter(([key]) => key.startsWith('LLM_QUOTA_')));
  Object.assign(environment, {
    LLM_PROVIDER: 'moduleapi', MODULEAPI_ENABLED: 'true', MODULEAPI_MODEL: 'gpt-5.4-mini',
    MODULEAPI_ROUTING_APPROVED: 'true', MODULEAPI_RETENTION: 'unknown',
    MODULEAPI_POLICY_REVISION: 'synthetic-moduleapi-v1', MODULEAPI_ACCOUNTING_REVISION: 'synthetic-moduleapi-v1',
    MODULEAPI_MONETARY_LIMIT: 'uncapped', MODULEAPI_INPUT_PRICE_MICROS_PER_MILLION: '1100000',
    MODULEAPI_OUTPUT_PRICE_MICROS_PER_MILLION: '2300000', MODULEAPI_TIMEOUT_MS: '1000',
    MODULEAPI_REQUEST_BYTES: '65536', MODULEAPI_RESPONSE_BYTES: '8192', MODULEAPI_INPUT_TOKENS: '4096',
    MODULEAPI_OUTPUT_TOKENS: '256', MODULEAPI_FINDINGS: '100', MODULEAPI_MAX_CONCURRENT: '2',
  });
  return { version: 7, provider: 'ModuleAPI', keyVolume: prior.keyVolume, openrouter: clone(prior.openrouter),
    openai: clone(prior), monetaryLimit: 'uncapped', environment, credentialVolume: 'moduleapi-secrets',
    operations: PUBLIC_IMAGE_OPERATIONS };
}
function sources(root) {
  const files = [...PUBLIC_LLM_EXECUTION_MODULES, 'package.json','pnpm-lock.yaml','pnpm-workspace.yaml','index.html','admin.html','vite.config.ts','tsconfig.json','.gitignore','.dockerignore',
    'server/api/package.json','server/api/tsconfig.json','server/deploy/trust/db-signing-key.pub.pem',
    'server/deploy/compose.public-images.yaml','server/deploy/compose.public-llm.yaml','server/deploy/public-stand.Dockerfile',
    'server/deploy/public-stand.nginx.conf','server/deploy/api.Dockerfile','server/deploy/worker.Dockerfile','server/deploy/openai-api.Dockerfile',
    'server/deploy/openai-secret-bootstrap.mjs','server/deploy/openai-secret-init.py'];
  for (const name of fs.readdirSync(join(ROOT,'scripts'))) if (/\.(mjs|py)$/.test(name) && !/(?:^test_|\.test\.)/.test(name)) files.push('scripts/'+name);
  for (const name of fs.readdirSync(join(ROOT,'server/deploy'))) if (/^(moduleapi|openai)-.*\.(mjs|py|Dockerfile)$/.test(name)) files.push('server/deploy/'+name);
    for (const name of fs.readdirSync(join(ROOT,'server/deploy/gateway'))) if (/\.(py|Dockerfile)$/.test(name) || name === 'Dockerfile') files.push('server/deploy/gateway/'+name);
  for (const name of files) { fs.mkdirSync(dirname(join(root,name)),{recursive:true,mode:0o700}); fs.copyFileSync(join(ROOT,name),join(root,name)); }
  for (const name of ['src','public','server/api/src','server/runtime/src']) fs.cpSync(join(ROOT,name),join(root,name),{recursive:true});
  fs.symlinkSync(join(ROOT,'node_modules'),join(root,'node_modules'),'dir');
  fs.symlinkSync(join(ROOT,'server/api/node_modules'),join(root,'server/api/node_modules'),'dir');
}
function child(root, code, input) {
  const result=spawnSync(process.execPath,['--import','tsx','--input-type=module','-e',code],{
    cwd:join(root,'server/api'),env:{PATH:'/usr/bin:/bin'},input:JSON.stringify(input),encoding:'utf8',timeout:10000,maxBuffer:65536});
  assert.equal(result.error,undefined); assert.equal(result.status,0,'fixture constructor/helper failed: '+result.stderr); return result;
}
export async function adapterFixture(t, { historyVersion = 5, seedAuthA3 = false, candidateAuthVersion = 4, sourceAuthVersion = seedAuthA3 ? 3 : candidateAuthVersion,
  authProbe = null, backendSource = null, publishedVersion = 6, protectedOperations = true, installModuleApi = true, configure = null, migrationFault = null, tamper = null, helperTamper = null, failedStart = null, publishedOperations = false, stopStdout = 'id', stopFault = null, helperTransition = null, lifecycleStdout = 'id', helperLifecycleFault = null, engineHook = null, clockHook = null, qualificationHook = null } = {}) {
  // Reuse metadata constructors only. Synthetic release files are not activated;
  // reset to the non-CVE profile before invoking any new adapter method.
  const f=fixture(t), root=f.root, home=temporary(t); sources(root);
  if(candidateAuthVersion<5)useLegacyAuthSources(root,candidateAuthVersion);
  // A real shared open-file-description flock, not a forged authority flag.
  // Python exits after locking its inherited fd; this Node fixture retains the
  // same description. Parent/child crash behavior is tested by batch27 separately.
  assert.equal(Object.hasOwn(process.env,'DIP_DEPLOY_SUPERVISOR_FD'),false,'fixture requires isolated supervisor environment');
  assert.equal(Object.hasOwn(process.env,'DIP_DEPLOY_SUPERVISOR_SESSION'),false);
  const supervisorPath=join(f.stand,'.deploy-supervisor-v1.lock');
  let supervisorFd=null;
  const releaseSupervisor=()=>{delete process.env.DIP_DEPLOY_SUPERVISOR_FD;delete process.env.DIP_DEPLOY_SUPERVISOR_SESSION;if(supervisorFd!==null)fs.closeSync(supervisorFd);supervisorFd=null;};
  const acquireSupervisor=(initial=false)=>{
    assert.equal(supervisorFd,null);supervisorFd=fs.openSync(supervisorPath,fs.constants.O_RDWR|(initial?fs.constants.O_CREAT|fs.constants.O_EXCL:0),0o600);
    const supervisorLock=spawnSync('/usr/bin/python3',['-I','-c','import fcntl; fcntl.flock(3, fcntl.LOCK_EX | fcntl.LOCK_NB)'],{
      env:{PATH:'/usr/bin:/bin'},stdio:['ignore','pipe','pipe',supervisorFd],timeout:5000});
    assert.equal(supervisorLock.error,undefined);assert.equal(supervisorLock.status,0,'real synthetic OS lease acquisition failed');
    process.env.DIP_DEPLOY_SUPERVISOR_FD=String(supervisorFd);process.env.DIP_DEPLOY_SUPERVISOR_SESSION=crypto.randomBytes(32).toString('hex');
  };
  acquireSupervisor(true);t.after(releaseSupervisor);
    // Capacity is part of this fake environment, not the developer's free disk.
    const statfs = fsDefault.statfsSync;
    const capacityMock = t.mock.method(fsDefault, 'statfsSync', (...args) => ({ ...statfs(...args), bavail: 8 * 1024 ** 2, bsize: 4096 }));
    syncBuiltinESMExports();
    t.after(() => { capacityMock.mock.restore(); syncBuiltinESMExports(); });
  fs.writeFileSync(join(f.stand,'profile.json'),JSON.stringify({version:1,project:PROJECT,cve:null}));
  fs.rmSync(join(f.stand,'compose.cve.json'));
  const published=validateOpenAiDeployment(openAiSelection());
  const configuredInput=clone(published);if(!protectedOperations)delete configuredInput.operations;
  const configured=validateOpenAiDeployment(configuredInput);
  const desired=moduleApiSelection(published);
  const s=publishedVersion===7 ? deployment.validateModuleApiDeployment(desired) : published;
    const settings=join(home,'.local/state/diplom-public-images/llm');
  fs.mkdirSync(settings,{recursive:true,mode:0o700});
  const write=(path,value)=>fs.writeFileSync(path,typeof value==='string'?value:JSON.stringify(value),{mode:0o600});
  write(join(settings,'llm.env'),Object.entries(PUBLIC_LLM_ENV).map(([k,v])=>`${k}=${v}`).join('\n')+'\n');
  write(join(settings,'openai-deployment.json'),configured);
    if(installModuleApi)write(join(settings,'moduleapi-deployment.json'),desired);
    configure?.({settings,write,desired,configured});
  write(join(f.stand,'llm-profile.json'),s); write(join(f.stand,'compose.llm-env.json'),publicLlmEnvironmentOverlay(s));
  const model=expectedPublicLlmConfig(root,null,s);
  for(const [name,cmd]of [['llm-egress',['python','-I','openrouter.py']],['openai-egress',s.version===7?['python','-I','moduleapi.py','--serve']:[...OPENAI_DEPLOYMENT.gatewayCommand]]]){
    f.images[name]=clone(f.images.egress);f.images[name].Id='sha256:'+sha(name);f.images[name].RepoTags=[`${PROJECT}-${name}:local`];f.images[name].Config.Cmd=cmd;
  }
  const allImages=new Map(Object.values(f.images).map(i=>[i.Id,clone(i)])), events=[],diagnostics=[],helperTransitions=[],lifecycleReplies=[],httpCalls=[];
  let generation=10, tick=0;
  const timestamp=()=>new Date(Date.UTC(2026,10,1,0,0,++tick)).toISOString();
  const materialize=(name,spec,image)=>{
    const previous=f.images[name];f.images[name]=image;const c=f.makeContainer(name,spec,8,++generation);f.images[name]=previous;
    c.Config.Entrypoint=spec.entrypoint??c.Config.Entrypoint;
    if(name.endsWith('egress'))c.Config.Env=[...image.Config.Env];
    const command=[...(c.Config.Entrypoint??[]),...c.Config.Cmd];c.Path=command[0];c.Args=command.slice(1);
    if(spec.ulimits)c.HostConfig.Ulimits=[{Name:'core',Soft:0,Hard:0}];
    if(spec.logging)c.HostConfig.LogConfig={Type:spec.logging.driver,Config:clone(spec.logging.options)};
    for(const mount of c.Mounts.filter(m=>m.Type==='volume')){
      const declaration=c.HostConfig.Mounts.find(m=>m.Target===mount.Destination);
      if(['/run/openai-secrets','/run/moduleapi-secrets'].includes(mount.Destination)){const volume=mount.Destination.slice(5);declaration.Source=volume;declaration.VolumeOptions={NoCopy:true};mount.Name=volume;}
      mount.Driver='local';mount.Source='/fixture/volumes/'+mount.Name;
    }
    for(const [network,options] of Object.entries(spec.networks??{}))if(options?.aliases)c.NetworkSettings.Networks[PROJECT+'_'+network].Aliases=[...options.aliases];
        c.Created=timestamp();c.State.StartedAt=timestamp();c.State.FinishedAt=name.endsWith('volume-init')?timestamp():'0001-01-01T00:00:00Z';return c;
  };
  f.containers=Object.entries(model.services).map(([name,spec])=>materialize(name,spec,allImages.get(f.images[name].Id)));
  f.networks=Object.values(model.networks).map(n=>({Name:n.name,Id:sha(n.name),Driver:'bridge',Labels:{[LABEL]:'v1','com.docker.compose.project':PROJECT},Internal:Boolean(n.internal),Options:null,Containers:{}}));
  f.volumes=Object.values(model.volumes).map(v=>({Name:v.name,Driver:'local',Scope:'local',Mountpoint:'/fixture/volumes/'+v.name,Options:null,
    Labels:v.external?{'org.diplom.openai-secret':'v1','org.diplom.openai-secret.claim':'f'.repeat(32)}:{[LABEL]:'v1','com.docker.compose.project':PROJECT}}));
  if(!f.volumes.some(v=>v.Name==='moduleapi-secrets'))f.volumes.push({Name:'moduleapi-secrets',Driver:'local',Scope:'local',Mountpoint:'/fixture/volumes/moduleapi-secrets',Options:null,Labels:{'org.diplom.moduleapi-secret':'v1','org.diplom.moduleapi-secret.claim':'e'.repeat(32)}});
    f.attachments();write(join(f.stand,'compose.images.json'),{services:Object.fromEntries(f.containers.map(c=>[role(c),{image:c.Image}]))});
  const data=temporary(t);fs.mkdirSync(join(data,'auth'));fs.mkdirSync(join(data,'data'));
  const paths={auth:join(data,'auth/auth.sqlite'),ledger:join(data,'data/ledger.sqlite'),history:join(data,'auth/llm-history.sqlite'),quota:join(data,'auth/llm-usage.sqlite')};
  const authEnv=Object.fromEntries(['AUTH_ORIGIN','AUTH_ALLOW_INSECURE_LOCAL_HTTP','SCAN_BROWSER_ALLOWED_USER_IDS','SCAN_BROWSER_ALLOW_ALL_LOCAL_ACCOUNTS'].map(k=>[k,model.services.api.environment[k]]));
  const runFixtureAuth=(seed=false)=>child(root,`import assert from 'node:assert/strict';import fs from 'node:fs';
    const {path,env,seed}=JSON.parse(fs.readFileSync(0,'utf8'));
    Object.assign(process.env,env,{AUTH_DB_PATH:path});
    const {AuthStore}=await import('./src/auth/auth.store.ts');const store=new AuthStore();
    try {
      store.assertAvailable();
      if(seed) {
        for(const email of ['first@example.test','second@example.test']) {
          const user=await store.register(email,'synthetic-fixture-password');assert.ok(user);
          const token=store.createAuthenticatedSession(user);
          assert.ok(store.sessionForToken(token));
          if(seed===5&&email.startsWith('second'))store.revoke(token);
        }
        if(seed===5)assert.ok(store.rateLimit('login','first@example.test','192.0.2.1'));
        assert.ok(store.issuePasswordReset('first@example.test'));
      }
    } finally {store.onModuleDestroy();}`,{path:paths.auth,env:authEnv,seed});
  runFixtureAuth(candidateAuthVersion===5?5:seedAuthA3);
  if(candidateAuthVersion===5){
    const db=new DB(paths.auth,{fileMustExist:true});
    try{
      assert.equal(v5.publicAuthSchemaCurrent(db),5);
      db.transaction(()=>{
        db.exec(`INSERT INTO account_report_preferences(user_id,language,auto_summary,revision)
          SELECT id,'ru',1,'report-automation-v4-remediation' FROM users;
          UPDATE user_auth_state SET generation=9 WHERE user_id IN (SELECT user_id FROM password_resets);
          UPDATE trusted_sessions SET generation=9 WHERE token_hash IN (SELECT token_hash FROM sessions WHERE user_id IN (SELECT user_id FROM password_resets));
          UPDATE password_resets SET generation=9;`);
        if(sourceAuthVersion<5)db.exec('DROP TABLE account_chat_consent');
        if(sourceAuthVersion<4)db.exec('DROP TABLE account_report_preferences');
      }).immediate();
      assert.equal(v5.publicAuthSchemaCurrent(db),sourceAuthVersion);
    }finally{db.close();}
  }else if(seedAuthA3){
    const db=new DB(paths.auth,{fileMustExist:true});
    try{
      // Derive A3 from the real cold schema, dropping only the verified empty A4 addition.
      db.transaction(()=>{
        assert.equal(v5.publicAuthSchemaWithPreferences(db),4);
        assert.equal(db.prepare('SELECT count(*) FROM account_report_preferences').pluck().get(),0);
        db.exec('DROP TABLE account_report_preferences');
        assert.equal(v5.publicAuthSchemaWithPreferences(db),3);
      }).immediate();
    }finally{db.close();}
  }
  child(root,`import fs from 'node:fs';import {ScanLedger} from './src/ledger/ledger.ts';import {HistoryStore} from './src/llm/history-store.ts';import {QuotaLedger} from './src/llm/quota-ledger.ts';import {quotaPolicyFromEnvironment} from './src/llm/quota-policy.ts';const {paths,env}=JSON.parse(fs.readFileSync(0,'utf8'));const l=new ScanLedger(paths.ledger);l.close();const h=new HistoryStore(paths.history,true);h.close();const q=new QuotaLedger(paths.quota,quotaPolicyFromEnvironment(env),Date.now,true);q.close();`,{paths,env:s.environment});
  for(const [kind,path] of Object.entries(paths)) {fs.chmodSync(path,0o600);if(kind==='history'||kind==='auth'&&candidateAuthVersion===5)continue;const db=new DB(path);db.exec("CREATE TABLE deploy_test_evidence(value BLOB);INSERT INTO deploy_test_evidence VALUES(X'0001ff')");db.close();}
  child(root, `import fs from 'node:fs';import Database from 'better-sqlite3';import {HistoryStore} from './src/llm/history-store.ts';import {hashValue,reportBinding} from './src/llm/history-contract.ts';import {randomUUID} from 'node:crypto';import {fixtureReport,fixtureEnv,reply} from './src/llm/tests/fixtures.ts';import {PUBLIC_IMAGE_PROFILE} from './src/oci/public-image-policy.ts';import {validateReply} from './src/llm/response.ts';import {SUMMARY_STORAGE,summaryRecordHash} from './src/llm/summary-record.ts';import {policyFromEnvironment} from './src/llm/policy.ts';const {path,version}=JSON.parse(fs.readFileSync(0,'utf8'));const h=new HistoryStore(path);const owner='a'.repeat(32),report={...fixtureReport,profile:PUBLIC_IMAGE_PROFILE,findingCounts:{byCheck:{vuln:1,secret:null,sbom:null,config:null},bySeverity:{LOW:1}}};const p=policyFromEnvironment({...fixtureEnv,LLM_FREE_ONLY:'true',LLM_MODEL:'dots-studio/dots-3-note-preview:free',LLM_PROVIDER_ALLOWLIST:'atlas-cloud/fp8',LLM_RETENTION:'no-training',LLM_REQUEST_BUDGET_USD:'0',LLM_INPUT_PRICE_PER_MILLION_USD:'0',LLM_OUTPUT_PRICE_PER_MILLION_USD:'0',LLM_REQUEST_PRICE_USD:'0'});const head=h.snapshot(owner,report.scanId);h.decision(owner,report.scanId,head.epoch,head.revision,{id:randomUUID(),mutationId:randomUUID(),kind:'user-decision',text:'Сохранить решение.',report:reportBinding(report),sources:[]});h.close();const db=new Database(path);const value={...validateReply(reply(report),report,true),findingCount:report.findingCount,coverage:report.coverage,findingCounts:report.findingCounts,contextSelection:{totalFindings:1,selectedFindings:1,omittedFindings:0,strategy:'all-critical-and-unknown-then-severity',selectedFindingIds:[report.findings[0].findingId]}};for(const [n,padding]of [[17,0],[91,4096]]){const scope=hashValue([owner,n===17?report.scanId:randomUUID()]),content=JSON.stringify({version:SUMMARY_STORAGE.version,policyVersion:p.version,value})+' '.repeat(padding);db.prepare('INSERT INTO llm_summary(rowid,scope,content,content_hash) VALUES(?,?,?,?)').run(n,scope,content,summaryRecordHash(scope,content));}db.pragma('user_version='+version);db.close();`, {path:paths.history,version:historyVersion});
  // Real branded OpenAI accounting constructs historical settled/reserved/UNKNOWN
  // liabilities. The transition must not relabel or rewrite any of these bytes.
  child(root, `import assert from 'node:assert/strict';import fs from 'node:fs';
    import {QuotaLedger} from './src/llm/quota-ledger.ts';import {quotaPolicyFromEnvironment} from './src/llm/quota-policy.ts';
    import {readOpenAiEnvironment} from './src/llm/openai-environment.ts';
    import {createOpenAiAccountingPolicy,createOpenAiQuotaContext,OPENAI_COST_BASIS} from './src/llm/openai-accounting.ts';
    import {prepareOpenAiSummary} from './src/llm/openai-prepared-request.ts';import {observeOpenAiUsage} from './src/llm/openai-usage.ts';
    import {openAiReport,openAiPrompts} from './src/llm/tests/openai-core.fixture.ts';
    const {path,env}=JSON.parse(fs.readFileSync(0,'utf8')),quota=quotaPolicyFromEnvironment(env),config=readOpenAiEnvironment(openAiPrompts,env);
    assert.ok(quota&&config);const policy=config.policy,prepared=prepareOpenAiSummary(openAiReport,policy);
    const approval=createOpenAiAccountingPolicy({enabled:true,revision:config.accountingRevision,providerPolicyVersion:policy.version,
      quotaPolicyVersion:quota.version,billing:'text-tokens-only-no-additional-fees',costBasis:OPENAI_COST_BASIS,monetaryLimit:'uncapped'},policy,quota);
    assert.ok(approval);const context=createOpenAiQuotaContext({subject:'synthetic-retained-owner',scanId:'synthetic-retained-scan',reportVersion:openAiReport.reportVersion,
      policyVersion:policy.version,requestHash:prepared.hash},prepared,policy,approval);
    const ledger=new QuotaLedger(path,quota);
    const settled=ledger.reserveOpenAi(context);assert.equal(ledger.dispatchOpenAi(settled,context),true);
    assert.equal(ledger.observeOpenAi(settled,context,observeOpenAiUsage({prompt_tokens:20,completion_tokens:10,total_tokens:30},context.reserve,policy)),true);
    ledger.reserveOpenAi(context);const unknown=ledger.reserveOpenAi(context);assert.equal(ledger.dispatchOpenAi(unknown,context),true);
    assert.equal(ledger.observeOpenAi(unknown,context,observeOpenAiUsage(undefined,context.reserve,policy)),false);ledger.close();`,{path:paths.quota,env:configured.environment});
  const quotaDb=new DB(paths.quota,{readonly:true});let quotaRows;
  try{quotaRows=quotaDb.prepare('SELECT * FROM quota_attempt ORDER BY id').all();}finally{quotaDb.close();}
  assert.equal(quotaRows.length,3);
  const original=Object.fromEntries(Object.entries(paths).map(([k,p])=>[k,fs.readFileSync(p)]));
  const helpers=new Map();const calls=[];
  const imageVersion=id=>[...allImages.values()].find(i=>i.Id===id)?.RepoTags.some(tag=>tag.includes(':candidate-'))?'candidate':'old';
  const lookup=(kind,ref)=>kind==='image'?allImages.get(ref)??[...allImages.values()].find(i=>i.RepoTags.includes(ref)):f[kind+'s'].find(c=>c.Id===ref||c.Name===ref||c.Name==='/'+ref);
  const backendHash=crypto.createHash('sha256');for(const name of ['src/auth/auth.store.ts','src/auth/auth.controller.ts'])backendHash.update(name).update('\0').update(fs.readFileSync(join(root,'server/api',name))).update('\0');
  const sourceHash=backendHash.digest('hex');
  const run=async(args,options)=>{
    calls.push([...args]);engineHook?.({args,images:allImages,containers:f.containers,networks:f.networks,volumes:f.volumes,events,root,stand:f.stand,settings,paths});assert.ok(options.timeout>0);assert.ok(!args.some(a=>/dip-local-full|\.local-auth/.test(a)));
    if(args[0]==='context')return JSON.stringify('unix:///fixture/docker.sock');
    if(args[0]==='info')return args.includes('{{json .SystemTime}}')?JSON.stringify(timestamp()):JSON.stringify({id:'test-daemon-1234',memory:32*1024**3,cpus:8});
    if(['container','image','network','volume'].includes(args[0])&&args[1]==='inspect'){
      const rows=args.slice(2).map(ref=>lookup(args[0],ref));assert.ok(rows.every(Boolean),'unknown fake inspect identity');
            if(args[0]==='container' && args.length===3 && events.includes('stop:web') && role(rows[0])==='web') {
              const observed=clone(rows[0]);
              if(stopFault==='identity')observed.Id=sha('wrong-post-stop-identity');
              if(stopFault==='control')observed.Config.Cmd=['unapproved-command'];
              if(stopFault==='started-at')observed.State.StartedAt=timestamp();
              return JSON.stringify([observed]);
            }
            return JSON.stringify(rows);
    }
    if(args[0]==='image'){
      if(args[1]==='ls'){const reference=args.find(a=>a.startsWith('reference='))?.slice(10),withImage=args.at(-1)==='{{.Repository}}:{{.Tag}}\t{{.ID}}';
              return [...allImages.values()].flatMap(i=>(i.RepoTags.length?i.RepoTags:['<none>:<none>']).filter(t=>!reference||t===reference).map(t=>withImage?t+'\t'+i.Id:t)).join('\n');}
      assert.equal(args[1],'tag');const image=lookup('image',args[2]);assert.ok(image);image.RepoTags.push(args[3]);return '';
    }
    if(args[0]==='build'){
      const tag=args[args.indexOf('--tag')+1],name=tag.match(/^dip-deploy-(.+):candidate-/)[1];
      assert.ok(f.containers.filter(c=>['api','web','worker'].includes(role(c))).every(c=>c.State.Running),'OLD must serve during build');
      const image=clone(f.images[name]);image.Id='sha256:'+sha(tag);image.RepoTags=[tag];
            if(name==='openai-egress'&&args.some(a=>a.endsWith('/moduleapi.Dockerfile')))image.Config.Cmd=['python','-I','moduleapi.py','--serve'];allImages.set(image.Id,image);events.push('build:'+name);return '';
    }
    if(args[0]==='compose'){
      const path=args[args.indexOf('-f')+1],recipe=JSON.parse(fs.readFileSync(path));
      if(args.includes('config')){recipe.services.api.environment.SCAN_JWT_SECRET=CONFIG_SECRET;return JSON.stringify(recipe);}
      assert.ok(args.includes('up')&&args.includes('--no-deps')&&args.includes('--no-build')&&args.includes('never'));
      const name=args.at(-1),spec=recipe.services[name],image=lookup('image',spec.image);assert.ok(image);
      const current=materialize(name,spec,image);
            if(name===failedStart && path.endsWith('recipe-candidate.json')) {
              current.State={...current.State,Running:false,Status:'exited',Pid:0,ExitCode:1,FinishedAt:timestamp()};
              events.push('failed-start:'+name);
            }else if((seedAuthA3||candidateAuthVersion===5)&&name==='api'&&path.endsWith('recipe-candidate.json')){
              assert.equal(imageVersion(current.Image),'candidate');
              // Only this fixture's temp auth DB represents the writable candidate volume.
              runFixtureAuth();events.push('auth:constructor');
            }
            f.containers=f.containers.filter(c=>role(c)!==name);f.containers.push(current);f.attachments();events.push('up:'+name);return '';
    }
    if(['network','volume'].includes(args[0])&&args[1]==='ls')return f[args[0]+'s'].map(n=>n.Name).join('\n');
    if(args[0]==='create'){
      const name=args[args.indexOf('--name')+1],image=lookup('image',args.find(a=>a.startsWith('sha256:'))),backup=temporary(t);
      assert.ok(args.includes('--read-only')&&args[args.indexOf('--network')+1]==='none');
      const c=clone(f.containers.find(c=>role(c)==='api'));
      Object.assign(c,{Id:sha(name),Name:'/'+name,Image:image.Id,Created:timestamp(),Path:'node',Args:args.slice(args.indexOf(image.Id)+1)});
      const observedPurpose = args.find(a=>a.startsWith('org.diplom.recovery-purpose='))?.split('=')[1] ?? 'backup';
            const purpose = args.at(-1)===v5.PUBLIC_LLM_RESERVATION_MIGRATE_PROGRAM?'migrate-history-v4-to-v5':'backup';
      c.Config={...clone(image.Config),Image:image.Id,Entrypoint:['node'],Cmd:c.Args,Env:[...image.Config.Env,'TMPDIR=/backup'],Labels:{[LABEL]:'v1','com.docker.compose.project':PROJECT,'org.diplom.recovery-helper':'v1','org.diplom.recovery-purpose':observedPurpose}};
      c.State={Status:'created',Running:false,Pid:0,ExitCode:0,StartedAt:'0001-01-01T00:00:00Z'};c.NetworkSettings={Networks:{},Ports:{}};
      Object.assign(c.HostConfig,{Memory:1073741824,MemorySwap:1073741824,NanoCpus:1e9,PidsLimit:32,NetworkMode:'none',PortBindings:{},RestartPolicy:{Name:'no',MaximumRetryCount:0},Tmpfs:{'/backup':'rw,noexec,nosuid,uid=65532,gid=65532,size=512m'},Mounts:[['auth_accounts','/auth'],['scan_ledger','/data']].map(([name,target])=>({Type:'volume',Source:PROJECT+'_'+name,Target:target,ReadOnly:true,VolumeOptions:{NoCopy:true,DriverConfig:{}}}))});
      delete c.HostConfig.Ulimits;c.HostConfig.LogConfig={Type:'json-file',Config:{}};c.HostConfig.OomKillDisable=false;c.Mounts=c.HostConfig.Mounts.map(m=>({Type:'volume',Name:m.Source,Source:'/fixture/volumes/'+m.Source,Driver:'local',Destination:m.Target,RW:false,Propagation:'rprivate'}));
      const authMount=args.find(x=>x.startsWith('type=volume,src='+PROJECT+'_auth_accounts,dst=/auth,'));
            assert.ok(authMount,'exact auth mount required');
            if(!authMount.split(',').includes('readonly')){c.HostConfig.Mounts[0].ReadOnly=false;c.Mounts[0].RW=true;}
      helperTamper?.(c,{purpose,args,image});
      helpers.set(c.Id,{backup,purpose,phase:name.split('-').slice(-2).join('-'),program:args.at(-1),created:clone(c)});f.containers.push(c);return c.Id+'\n';
    }
    if(args[0]==='container'){
      if(args[1]==='ls'){
        const filters=args.filter((_,i)=>args[i-1]==='--filter');
        return f.containers.filter(c=>filters.every(filter=>{
          if(filter.startsWith('volume='))return c.Mounts.some(m=>m.Name===filter.slice(7));
          if(filter.startsWith('id='))return c.Id.startsWith(filter.slice(3));
          if(filter.startsWith('name='))return new RegExp(filter.slice(5)).test(c.Name);
          if(filter.startsWith('label=')){const [key,value]=filter.slice(6).split('=');return value===undefined?Object.hasOwn(c.Config.Labels,key):c.Config.Labels[key]===value;}
          assert.fail('unsupported fake container filter');
        })).map(c=>c.Id).join('\n');
      }
      const c=lookup('container',args[1]==='stop'?args.at(-1):args[2]);assert.ok(c,'unknown fake container');const name=role(c)??'helper',h=helpers.get(c.Id);
      if(args[1]==='start'){
        c.State={...c.State,Running:true,Status:'running',Pid:123,ExitCode:0,StartedAt:timestamp(),FinishedAt:'0001-01-01T00:00:00Z'};
        if(h){c.NetworkSettings.Networks={none:{}};c.HostConfig.OomKillDisable=false;
          // a7 same-image evidence: the sole benign control delta is false -> null.
          if(helperTransition)c.HostConfig.OomKillDisable=null;
          if(helperTransition==='oom-true')c.HostConfig.OomKillDisable=true;
          if(helperTransition==='readonly-drift')c.HostConfig.ReadonlyRootfs=false;
          if(helperTransition==='mount-drift'){
            c.HostConfig.Mounts[0].ReadOnly=false;c.Mounts[0].RW=true;
          }
          helperTransitions.push({created:h.created,running:clone(c)});
          assert.ok([PUBLIC_LLM_CURRENT_BACKUP_PROGRAM,v5.PUBLIC_LLM_RESERVATION_BACKUP_PROGRAM,v5.PUBLIC_LLM_RESERVATION_MIGRATE_PROGRAM].includes(h.program),'only exact reviewed production helper programs execute');
          if(h.purpose==='migrate-history-v4-to-v5'){
            assert.equal(imageVersion(c.Image),'candidate','migration must run in pinned candidate, never old API image');
            const auditRoot=join(f.stand,'deploy-adapter-v1');
            const intents=fs.readdirSync(auditRoot).map(n=>join(auditRoot,n,'history-migration-intent.json')).filter(p=>fs.existsSync(p));
            assert.equal(intents.length,1,'durable migration intent must exist BEFORE helper dispatch');
            const intent=JSON.parse(fs.readFileSync(intents[0],'utf8'));
            assert.equal(intent.migration,'history-reservations-v4-to-v5');assert.equal(intent.candidateImage,c.Image);
            assert.equal(intent.from,4);assert.equal(intent.to,5);
            events.push('migration:intent-verified');events.push('migration:dispatch');
            if(migrationFault==='before-commit')throw Error('synthetic before commit');
          }
          const program=h.program.replaceAll('/auth/',join(data,'auth')+'/').replaceAll("'/auth'",JSON.stringify(join(data,'auth'))).replaceAll('/data/',join(data,'data')+'/').replaceAll('/backup',h.backup).replace("process.on('SIGTERM',()=>process.exit(0));",'').replace('setTimeout(()=>process.exit(73),300000);','');
          if(h.purpose==='backup')tamper?.({phase:c.Name.match(/-(fenced|post-migration|before-api|after-api)$/)?.[1],paths,DB});
          child(root,program,{});
          if(h.purpose==='migrate-history-v4-to-v5'){
            events.push('migration:committed');
            if(migrationFault==='after-commit')throw Error('synthetic after commit lost acknowledgement');
          }else{const phase=c.Name.match(/-(fenced|post-migration|before-api|after-api)$/)?.[1];events.push('snapshot:'+phase);}
        }
        f.attachments();events.push('start:'+name);return lifecycleStdout === 'empty' ? '' : c.Id+'\n';
      }
      if(args[1]==='stop'){
              c.State={...c.State,Running:false,Status:'exited',Pid:0,ExitCode:0,FinishedAt:timestamp()};
              if(name==='web' && stopFault==='nonclean')c.State.ExitCode=137;
              if(h && helperLifecycleFault==='stop-137')c.State.ExitCode=137;
              if(h && helperLifecycleFault==='stop-control')c.Config.Cmd=['unapproved-helper-command'];
              f.attachments();events.push('stop:'+name);
              if(h && helperLifecycleFault==='stop-error')throw Object.assign(Error('synthetic helper stop subprocess error'),{code:1,stdout:c.Id+'\n'});
              if(name==='web' && stopFault==='dispatch')throw Object.assign(Error('synthetic uncertain stop dispatch'),{code:1,stdout:c.Id+'\n'});
              return lifecycleStdout === 'empty' || stopStdout === 'empty' ? '' : c.Id+'\n';
            }
      if(args[1]==='rm'){
              assert.ok(h);events.push('rm:helper');
              if(helperLifecycleFault!=='rm-present'){f.containers=f.containers.filter(item=>item!==c);helpers.delete(c.Id);}
              return lifecycleStdout === 'empty' ? '' : c.Id+'\n';
            }
      assert.equal(args[1],'exec');assert.equal(c.State.Running,true);
      if(h){
        if(args.at(-1).startsWith('{')){
          const {group,request}=JSON.parse(args.at(-1));if(request.action==='chunk')request.stamp.uid=String(process.getuid());
          const value=backupExportOperation(fs,crypto,request,{backup:join(h.backup,group),auth:group==='core'?paths.auth:paths.history,ledger:group==='core'?paths.ledger:paths.quota});
          if(request.action==='manifest')for(const r of ['auth','ledger']){value.files[r].uid='65532';for(const source of value.sources[r])source.stamp.uid='65532';}return JSON.stringify(value);
        }
        return fs.readFileSync(join(h.backup,'ready.json'),'utf8');
      }
      if(args.at(-1)===WEB_BACKEND_SOURCE_PROBE)return JSON.stringify({version:1,source:backendSource??sourceHash});
      if(args.at(-2)===v5.PUBLIC_AUTH_CURRENT_SCHEMA_PROBE){
        assert.equal(name,'api');
        const overridden=authProbe?.(); if(overridden!==undefined)return overridden;
        const result=runAuthSchemaProbe({root,path:paths.auth,scratch:data,mode:args.at(-1)});
        assert.ifError(result.error);assert.equal(result.status,0,'fixture auth schema probe failed: '+result.stderr);
        return result.stdout;
      }
      if(args.at(-1)===v5.PUBLIC_LLM_RESERVATION_HEADER_PROGRAM){const db=new DB(paths.history,{readonly:true});try{return JSON.stringify({ready:true,historyVersion:db.pragma('user_version',{simple:true})});}finally{db.close();}}
      if(args.at(-1).includes('AS jobs'))return '{"jobs":0,"leases":0,"outbox":0}';
      const selectedModuleApi=c.Config.Env.includes('LLM_PROVIDER=moduleapi');
            const gateways = name === 'api' ? adapterGatewayProbe({version:selectedModuleApi?7:6}) : '';
            assert.ok(['api','worker'].includes(name)&&args.includes('--input-type=module'),'unknown fake exec');
            const worker=name==='worker'&&s.operations?`import * as z from 'node:zlib';import {PUBLIC_IMAGE_RESOURCE_POLICY as policy,PUBLIC_IMAGE_CHECKS_VERSION as checks,PUBLIC_IMAGE_LIMITS as limits} from './src/oci/public-image-policy.ts';import {publicResourceEnvelope} from './src/worker/worker-runtime.ts';if(typeof z.createZstdDecompress!=='function'||policy!=='public-hub-resources-v2'||checks!=='trivy-0.69.3-public-archive-v2'||limits.compressedLayer!==256*1024**2||limits.compressedTotal!==768*1024**2||limits.wireBytes!==800*1024**2||limits.expandedLayer!==512*1024**2||limits.expandedTotal!==1024**3||limits.scratchBytes!==2*1024**3||limits.deadlineMs!==180000||!publicResourceEnvelope())throw Error('RESOURCE_CONTRACT');`:'';
                        assert.ok(args.at(-1)===worker+gateways+ADAPTER_READY_PROBE,'only the exact reviewed readiness program is supported');return '{"ready":true}';
    }
    assert.fail('unsupported fake engine command '+args.slice(0,2).join(' '));
  };
  assert.deepEqual(readPublicLlmBinding(root),s);
  assert.deepEqual(loadPublicLlmSettings(home,{openai:true}).selection,configured);
  capturePublicLlmSource(root,publishedVersion===7?{moduleapi:true}:{openai:true}).verify();
  // Exercise the production process wrapper too: this executor never spawns Docker.
    // execFile's callback has separate stdout/stderr; only stdout reaches the adapter.
    const transport = (args, options) => runIsolatedDocker(args, options, (executable, argv, execution, callback) => {
      assert.equal(executable, 'docker'); assert.deepEqual(argv, args);
      Promise.resolve().then(() => run(argv, { root: execution.cwd, env: execution.env, timeout: execution.timeout }))
        .then(stdout => {
          if(args[0]==='create'||args[0]==='container'&&['start','stop','rm'].includes(args[1]))lifecycleReplies.push({args:[...args],stdout,exitCode:0});
          callback(null, stdout, 'synthetic Docker stderr warning\n');
        }, error => {
          if(args[0]==='container'&&['start','stop','rm'].includes(args[1]))lifecycleReplies.push({args:[...args],stdout:error.stdout??'',exitCode:error.code??1});
          diagnostics.push({fakeEngineFailure:error.message}); callback(error, error.stdout ?? '', 'synthetic fake-engine failure');
        });
    });
    const freshAdapter=()=>createDeployAdapter({root,home,run:transport,now:()=>{clockHook?.();return performance.now();},Database:DB,checkSource:async()=>{qualificationHook?.();return {typescript:true,bundle:true,openai:true,moduleapi:true};},
    http:async (url,options)=>{
      assert.ok(url.startsWith('http://127.0.0.1:8081/'));
      const path=new URL(url).pathname,status=path==='/'?200:401;
      httpCalls.push({path,status,method:options.method??'GET',headers:options.headers??null});
      return {status,body:{cancel:async()=>{}}};
    }});
    const actual=freshAdapter();
  // A separate format-aware facade exposes exactly the same resulting engine
  // census to public CVE/status readers. It never hides the retained :local tag
  // and never supplies fake custody or accepts provider commands itself.
  const publicCalls=[];
  const publicRun=async(args)=>{
    publicCalls.push([...args]);
    if(args[0]==='context'&&args[1]==='inspect')return JSON.stringify('unix:///fixture/docker.sock');
    if(['container','image','network','volume'].includes(args[0])&&args[1]==='inspect'){
      const rows=args.slice(2).map(ref=>lookup(args[0],ref));
      assert.ok(rows.every(Boolean),'unknown public fake inspect identity');return JSON.stringify(rows);
    }
    if(args[1]==='ls'&&['container','network','volume','image'].includes(args[0])){
      const format=args[args.indexOf('--format')+1];
      if(args[0]==='image'){
        assert.equal(format,'{{.Repository}}:{{.Tag}}');
        return [...allImages.values()].flatMap(i=>i.RepoTags).join('\n');
      }
      const rows=args[0]==='container'?f.containers:f[args[0]+'s'];
      const filters=args.filter((_,i)=>args[i-1]==='--filter');
      const selected=rows.filter(item=>filters.every(filter=>{
        assert.ok(args[0]==='container'&&filter.startsWith('volume='),'unsupported public fake filter');
        return item.Mounts.some(m=>m.Name===filter.slice(7));
      }));
      if(format==='{{.ID}}')return selected.map(c=>c.Id).join('\n');
      assert.equal(format,`{{.${args[0]==='container'?'Names':'Name'}}}\t{{.Label "com.docker.compose.project"}}`);
      return selected.map(item=>[args[0]==='container'?item.Name.slice(1):item.Name,
        (args[0]==='container'?item.Config.Labels:item.Labels)['com.docker.compose.project']??''].join('\t')).join('\n');
    }
    if(args[0]==='container'&&args[1]==='stop'){
      assert.deepEqual(args.slice(2,4),['--time','60']);
      const ids=args.slice(4);assert.ok(ids.length>0&&new Set(ids).size===ids.length);
      for(const id of ids){const c=lookup('container',id);assert.ok(c&&c.State.Running);
        c.State={...c.State,Running:false,Status:'exited',Pid:0,ExitCode:0,FinishedAt:timestamp()};
        for(const endpoint of Object.values(c.NetworkSettings.Networks)){endpoint.Aliases=null;endpoint.DNSNames=null;}
      }
      f.attachments();return ids.join('\n')+'\n';
    }
    assert.fail('unsupported public fake command '+args.slice(0,2).join(' '));
  };
  const operationNonces=[];
  // Keep the real implementation and its finite diagnostics, translating exactly
  // at the same boundary as createAdapter without hiding the diagnostic from tests.
  const codes={acquireLock:'LOCKED',releaseLock:'UNLOCK',preflight:'PREFLIGHT',build:'BUILD',validateCandidate:'CANDIDATE',verify:'VERIFY',waitForIdle:'DRAIN',prepareRecovery:'RECOVERY',fenceAdmissions:'FENCE',snapshot:'SNAPSHOT',qualifyState:'QUALIFY',switchServices:'SWITCH',health:'HEALTH',publishReceipt:'RECEIPT',restoreOld:'RESTORE'};
  const adapter=Object.fromEntries(Object.entries(codes).map(([name,code])=>[name,async ctx=>{
    try{const value=await actual[name](ctx);if(name==='acquireLock'){assert.match(value.nonce,/^[a-f0-9]{32}$/);operationNonces.push(value.nonce);}return value;}catch(error){diagnostics.push({method:name,...deployAdapterDiagnostic(error),fixtureStack:error.stack});throw Object.assign(Error('withheld'),{code:'DEPLOY_'+code});}
  }]));
  return {adapter,operationNonces,publicRun,publicCalls,rawAdapter:actual,freshAdapter,releaseSupervisor,acquireSupervisor,root,home,settings,desired,stand:f.stand,paths,images:allImages,networks:f.networks,volumes:f.volumes,refreshAttachments:f.attachments,quotaRows,publishedSelection:clone(s),configuredSelection:clone(configured),events,calls,httpCalls,diagnostics,helperTransitions,lifecycleReplies,role,containers:()=>f.containers,locked:()=>fs.existsSync(join(f.stand,'.operation.lock')),

        pins:()=>JSON.parse(fs.readFileSync(join(f.stand,'compose.images.json'))),verifyStores(){for(const [kind,path]of Object.entries(paths))assert.deepEqual(fs.readFileSync(path),original[kind],kind+' live bytes changed');}};
}
