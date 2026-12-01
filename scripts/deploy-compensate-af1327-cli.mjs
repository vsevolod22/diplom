#!/usr/bin/env node
// AF1327-only entry. No args/help/usage failures are inert; check is LIVE readonly, not offline.
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { EXACT_FORWARD_AF1327 as INCIDENT } from './deploy-forward-af1327.mjs';
import { prepareAf1327Compensation, compensationDiagnostic } from './deploy-compensate-af1327.mjs';
import { hasDeploySupervisor, DEPLOY_SUPERVISOR_PROGRAM } from './deploy-supervisor.mjs';

const ENTRY=fileURLToPath(import.meta.url),ROOT=dirname(dirname(ENTRY));
export const COMPENSATION_AF1327_HELP='Usage: node scripts/deploy-compensate-af1327-cli.mjs check|apply --audit '+INCIDENT.audit+
  ' [--review <64hex> --ack-degraded-old]\n'+
  'Exact published-OLD API/web compensation for retained AF1327 + failed forward child. '+
  'Check accesses LIVE Docker/state but creates no audit/helper/lock; do not run without independent permission. '+
  'Apply requires a freshly reviewed token and inherited existing supervisor inode. OLD API once, four-store equality, OLD web last; '+
  'explicit CVE-expired/degraded, NOT full readiness/NEW publication or globally read-only API. '+
  'Worker/gateways unchanged. No build/pull, migration/DB rollback, provider/scan request, automatic retry or owner deletion. '+
  'Any uncertainty HOLD; completion is not unlock authority by itself.';

export function parseCompensationAf1327(argv) {
  if(!Array.isArray(argv)||!argv.every(value=>typeof value==='string'))throw Error('COMPENSATION_USAGE');
  if(argv.length===0||argv.length===1&&['--help','-h'].includes(argv[0]))return {help:true};
  const [command,...args]=argv;if(!['check','apply'].includes(command))throw Error('COMPENSATION_USAGE');
  const result={apply:command==='apply'},seen=new Set();
  for(let i=0;i<args.length;i++){
    const flag=args[i];if(seen.has(flag))throw Error('COMPENSATION_USAGE');seen.add(flag);
    if(['--audit','--review'].includes(flag)){
      const value=args[++i];if(!value||value.startsWith('--'))throw Error('COMPENSATION_USAGE');result[flag.slice(2)]=value;
    }else if(flag==='--ack-degraded-old')result.ackDegradedOld=true;
    else throw Error('COMPENSATION_USAGE');
  }
  if(result.audit!==INCIDENT.audit||(result.apply? !/^[a-f0-9]{64}$/.test(result.review??'')||result.ackDegradedOld!==true:
    seen.has('--review')||seen.has('--ack-degraded-old')))throw Error('COMPENSATION_USAGE');
  return result;
}

export async function superviseCompensationAf1327(root,argv,{spawnChild=spawn,log=console.log}={}) {
  const env={...process.env};delete env.DIP_DEPLOY_SUPERVISOR_FD;delete env.DIP_DEPLOY_SUPERVISOR_SESSION;
  return await new Promise(done=>{
    const child=spawnChild('/usr/bin/python3',['-I','-c',DEPLOY_SUPERVISOR_PROGRAM,root,join(root,'.local-public-images'),process.execPath,ENTRY,'recover',...argv],
      {cwd:root,env,stdio:'inherit'});
    child.once('error',()=>{log(JSON.stringify({ok:false,code:'COMPENSATION_SUPERVISOR_UNAVAILABLE',hold:true,retry:false}));done(1);});
    child.once('exit',(code,signal)=>done(!signal&&Number.isInteger(code)?code:1));
  });
}

export async function compensationAf1327Main(argv=process.argv.slice(2),{root=ROOT,prepare=prepareAf1327Compensation,
  hasSupervisor=hasDeploySupervisor,supervise=superviseCompensationAf1327,log=console.log}={}) {
  let options;
  try{options=parseCompensationAf1327(argv);}catch{log(JSON.stringify({ok:false,code:'COMPENSATION_USAGE',lifecycle:false}));return 1;}
  if(options.help){log(COMPENSATION_AF1327_HELP);return 0;}
  if(options.apply&&!hasSupervisor())return await supervise(root,argv,{log});
  try{
    const {audit,...argumentsOnly}=options; // Fixed incident admission lives in the route, never a CLI-selected directory.
    const plan=await prepare({root,...argumentsOnly});
    log(JSON.stringify({ok:true,...(options.apply?await plan.execute():plan.summary)}));return 0;
  }catch(error){
    log(JSON.stringify({ok:false,code:compensationDiagnostic(error),audit:INCIDENT.audit,hold:true,retry:false,
      nextAction:'Preserve original/failed-child/compensation evidence and owned guards. Do not retry, refresh or infer unlock from complete.json.'}));return 1;
  }
}
if(process.argv[1]&&resolve(process.argv[1])===ENTRY)process.exitCode=await compensationAf1327Main();
