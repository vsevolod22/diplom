// Shared READ-ONLY completed deployment history. No engine/lifecycle authority,
// import-time filesystem access, receipt rewrite, recovery or cleanup operations.
import * as fs from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { isDeepStrictEqual as equal } from 'node:util';
import { PROJECT, STATE } from './public-image-stand.mjs';
import { DEPLOYMENT_RETAINED_REFERENCE_LIMIT } from './public-llm-deployment-catalog.mjs';
import { completionReferences, retainedReferenceHistory, assertAdapterHistoryCapacity } from './deploy-reference-custody.mjs';
import { captureImageRetirements } from './deploy-image-retirements.mjs';
const RECORDS = 'deploy-adapter-v1';
const diagnostics = new WeakMap();
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const exists = path => fs.lstatSync(path, { throwIfNoEntry: false }) !== undefined;
const safeCode = code => typeof code === 'string' && /^[A-Z][A-Z0-9_]{1,79}$/.test(code);
function refuse(code) {
  if (!safeCode(code)) code = 'ADAPTER_REFUSED';
  const error = new Error(code); diagnostics.set(error, Object.freeze({ code })); throw error;
}
function need(ok, code) { if (!ok) refuse(code); }
export function deploymentHistoryDiagnostic(error) { return diagnostics.get(error) ?? null; }

function protectedDirectory(path) {
  const s = fs.lstatSync(path);
  need(s.isDirectory() && !s.isSymbolicLink() && s.uid === process.getuid() && (s.mode & 0o7777) === 0o700, 'STATE_DIRECTORY_UNSAFE');
  return () => { const next = fs.lstatSync(path); need(next.isDirectory() && !next.isSymbolicLink() && next.dev === s.dev && next.ino === s.ino && next.uid === s.uid && next.mode === s.mode, 'DIRECTORY_CHANGED'); };
}
function captureFile(path, { privateMode = true, limit = 16384 } = {}) {
  const stamp = s => [s.dev,s.ino,s.mode,s.uid,s.nlink,s.size,s.mtimeMs,s.ctimeMs];
  const before = fs.lstatSync(path);
  need(before.isFile() && !before.isSymbolicLink() && before.nlink === 1 && before.uid === process.getuid() && before.size <= limit &&
    (!privateMode || (before.mode & 0o7777) === 0o600), 'FILE_UNSAFE');
  const fd = fs.openSync(path, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  let bytes;
  try { need(equal(stamp(before),stamp(fs.fstatSync(fd))), 'FILE_CHANGED'); bytes = fs.readFileSync(fd); }
  finally { fs.closeSync(fd); }
  const verify = () => {
    const s = fs.lstatSync(path); need(equal(stamp(s),stamp(before)), 'FILE_CHANGED');
    const fd = fs.openSync(path, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
    try { need(equal(stamp(fs.fstatSync(fd)),stamp(before)) && fs.readFileSync(fd).equals(bytes), 'FILE_CHANGED'); }
    finally { fs.closeSync(fd); }
  };
  verify(); return { bytes, verify };
}
export function evidenceIndex(directory, checkDeadline = () => {}) {
  const entries=[];let total=0;
  const walk=(dir,prefix='',depth=0)=>{checkDeadline();need(depth<=5,'EVIDENCE_DEPTH');protectedDirectory(dir);
    for(const name of fs.readdirSync(dir).sort()){
      checkDeadline();need(/^[a-zA-Z0-9_.-]{1,100}$/.test(name),'EVIDENCE_NAME');
      if(!prefix&&['complete.json','operation.lock'].includes(name))continue;
      const path=join(dir,name),relative=prefix+name,s=fs.lstatSync(path);
      need(!s.isSymbolicLink()&&s.uid===process.getuid(),'EVIDENCE_OWNER');
      if(s.isDirectory()){entries.push({path:relative,directory:true});walk(path,relative+'/',depth+1);continue;}
      need(s.isFile()&&s.nlink===1&&(s.mode&0o7777)===0o600&&s.size<=256*1024**2,'EVIDENCE_FILE');
      total+=s.size;need(total<=4*1024**3&&entries.length<256,'EVIDENCE_CAPACITY');
      const fd=fs.openSync(path,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW),h=createHash('sha256'),b=Buffer.alloc(65536);
      try{for(;;){checkDeadline();const n=fs.readSync(fd,b,0,b.length,null);checkDeadline();if(!n)break;h.update(b.subarray(0,n));}}finally{fs.closeSync(fd);}
      const after=fs.lstatSync(path);need(equal([s.dev,s.ino,s.size,s.mtimeMs,s.ctimeMs],[after.dev,after.ino,after.size,after.mtimeMs,after.ctimeMs]),'EVIDENCE_CHANGED');
      entries.push({path:relative,bytes:s.size,sha256:h.digest('hex')});
    }};walk(directory);checkDeadline();return entries;
}
export function captureBuildHistory(root, own = null, legacy = [], checkDeadline = () => {}) {
  checkDeadline();
  const parent=join(root,STATE,RECORDS),present=exists(parent),allNames=present?fs.readdirSync(parent).sort():[];
  checkDeadline();assertAdapterHistoryCapacity(allNames.length);
  need(allNames.every(n=>/^[a-f0-9]{32}$/.test(n)),'ADAPTER_HISTORY_CAPACITY_OR_NAMES');
  const names=allNames.filter(n=>n!==own);
  const guards=[],completions=[];
  if(present)guards.push(protectedDirectory(parent));
  for(const nonce of names){
    checkDeadline();const dir=join(parent,nonce);guards.push(protectedDirectory(dir));
    const proof=captureFile(join(dir,'complete.json'),{limit:262144}),r=JSON.parse(proof.bytes);guards.push(proof.verify);
    need([2,3,4].includes(r.version)&&r.nonce===nonce&&r.project===PROJECT&&['published','old-restored','pre-mutation-aborted'].includes(r.outcome)&&Array.isArray(r.references)&&Array.isArray(r.evidence),'ADAPTER_HISTORY_INCOMPLETE');
    need(equal(evidenceIndex(dir,checkDeadline),r.evidence),'ADAPTER_HISTORY_EVIDENCE_CHANGED');
    const owner=captureFile(join(dir,'operation.lock/deploy-adapter-owner.json'));
    need(equal(JSON.parse(owner.bytes),{version:2,nonce,kind:'preserving-deployment'}),'ADAPTER_HISTORY_OWNER_MISMATCH');guards.push(owner.verify);
    need(equal(fs.readdirSync(join(dir,'operation.lock')),['deploy-adapter-owner.json']),'ADAPTER_HISTORY_LOCK_ARCHIVE_INVALID');
    completionReferences(r,nonce);
        if(r.version>=3&&r.referenceCustody!==null){
          const custody=captureFile(join(dir,'reference-custody.json'),{limit:262144});guards.push(custody.verify);
          need(equal(JSON.parse(custody.bytes),r.referenceCustody),'ADAPTER_HISTORY_CUSTODY_CHANGED');
        }
        completions.push({nonce,sha256:digest(proof.bytes),record:r,dir});
    // Capture metadata after full byte validation; retained history is never changed by this attempt.
    const rootEntries=fs.readdirSync(dir).sort();guards.push(()=>need(equal(fs.readdirSync(dir).sort(),rootEntries),'ADAPTER_HISTORY_CHANGED'));
        const stamps=r.evidence.map(e=>{checkDeadline();const path=join(dir,e.path),s=fs.lstatSync(path);return {path,stamp:[s.dev,s.ino,s.mode,s.nlink,s.size,s.mtimeMs,s.ctimeMs]};});
    guards.push(()=>{for(const {path,stamp} of stamps){checkDeadline();const s=fs.lstatSync(path);need(equal(stamp,[s.dev,s.ino,s.mode,s.nlink,s.size,s.mtimeMs,s.ctimeMs]),'ADAPTER_HISTORY_CHANGED');}});
  }
  const allReferences=retainedReferenceHistory({legacy,completions});
  const retirements=captureImageRetirements(root,allReferences);
  guards.push(retirements.verify);
  const references=retirements.references;
    need(references.length<=DEPLOYMENT_RETAINED_REFERENCE_LIMIT,'IMAGE_REFERENCE_CAPACITY');
  const verify=()=>{checkDeadline();guards.forEach(g=>{checkDeadline();g();checkDeadline();});
      const currentNames=exists(parent)?fs.readdirSync(parent).sort():[];
      checkDeadline();assertAdapterHistoryCapacity(currentNames.length);
      need(equal(currentNames,allNames),'ADAPTER_HISTORY_CHANGED');};
  verify();return {references,allReferences,retiredTags:retirements.retiredTags,verify,completions,count:names.length};
}
export function legacyReferenceOrigins(catalog,retentions) {
  return retentions.receipts.flatMap(receipt=>{
    const entry=catalog.entries.find(e=>e.name===receipt.audit);need(entry,'RETENTION_ORIGIN_MISSING');
    const proof=captureFile(join(entry.path,'image-retention.json'),{limit:262144});
    retentions.verify();const sha256=digest(proof.bytes);proof.verify();
    return Object.entries(receipt.images).map(([name,row])=>({name,tag:row.tag,image:row.image.Id,config:row.image.Config,
      origin:{kind:'llm-retention',audit:receipt.audit,sha256}}));
  });
}
