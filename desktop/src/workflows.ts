import {Workspace,Run} from './types';
export type RunnerRow={requestId:string;name:string;state:string;status:number;elapsedMs:number;bytes:number;passed:number;total:number};
export function collectionEdit(w:Workspace, source:string, operation:'rename'|'delete', target:string, active:Set<string>):Workspace{
 const members=w.requests.filter(r=>r.collection===source);if(!members.length)throw Error('Collection no longer exists.');
 if(members.some(r=>active.has(r.id)))throw Error('Stop active requests or wait for pending starts before changing this collection.');
 if(operation==='delete')return {...w,requests:w.requests.filter(r=>r.collection!==source)};
 target=target.trim();if(!target||target.length>100)throw Error('Use a collection name from 1 to 100 characters.');
 if(target!==source&&w.requests.some(r=>r.collection===target))throw Error('That collection already exists. Move requests individually to merge collections.');
 return {...w,requests:w.requests.map(r=>r.collection===source?{...r,collection:target}:r)};
}
export function runnerRow(name:string,r:Run):RunnerRow{return {requestId:r.requestId,name,state:r.state,status:r.status,elapsedMs:r.elapsedMs,bytes:r.bytes,passed:r.tests.filter(t=>t.passed).length,total:r.tests.length};}
export function runFailed(r:Run):boolean{return r.state!=='complete'||r.status===0||r.status>=400||r.tests.some(t=>!t.passed);}
export function displayBody(body:string,mode:'pretty'|'raw'):string{if(mode==='raw')return body;try{return JSON.stringify(JSON.parse(body),null,2);}catch{return body;}}
export function occurrences(body:string,query:string):number{if(!query)return 0;let count=0,at=0;const text=body.toLowerCase(),needle=query.toLowerCase();while((at=text.indexOf(needle,at))!==-1){count++;at+=needle.length;}return count;}
export function runnerReport(rows:RunnerRow[],complete:boolean,stopped:boolean){return {format:'intend-run-report-v1',complete,stopped,requests:rows,summary:{completed:rows.length,failed:rows.filter(r=>r.state!=='complete'||r.status===0||r.status>=400||r.passed<r.total).length},privacy:'No request URLs, headers, credentials, response bodies or captured values included. Request names can still be private.'};}
