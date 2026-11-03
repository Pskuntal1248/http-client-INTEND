import {invoke} from '@tauri-apps/api/core';
export const native=()=>Boolean((window as unknown as {__TAURI_INTERNALS__?:unknown}).__TAURI_INTERNALS__);
let sessionToken:string|undefined;
export async function command<T>(name:string,args:Record<string,unknown>={}):Promise<T>{
 const outgoing=sessionToken;
 let value:unknown;
 if(native())value=await invoke('dispatch',{name,args,sessionToken:outgoing});
 else {
  const token=sessionStorage.getItem('intend-dev-token');
  if(!token)throw Error('Browser preview has no backend. Start the local development gateway and connect a development token, or run the Tauri desktop app.');
  const res=await fetch('http://127.0.0.1:4319/command',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},body:JSON.stringify({command:name,args,sessionToken:outgoing})});
  if(!res.ok)throw Error(await res.text());value=await res.json();
 }
 if(name==='load_workspace'){
  const loaded=value as {sessionToken?:string;workspace?:unknown};
  if(!loaded.sessionToken||!loaded.workspace)throw Error('Invalid project session response');
  sessionToken=loaded.sessionToken;return loaded.workspace as T;
 }
 return value as T;
}
