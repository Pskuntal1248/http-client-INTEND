export type Pair={key:string;value:string;enabled:boolean;secret:boolean};
export type Assertion={target:string;operator:string;expected:string};
export type ApiRequest={id:string;name:string;collection:string;environmentId?:string;protocol:'http'|'graphql'|'websocket'|'sse';method:string;url:string;headers:Pair[];params:Pair[];body:string;variables:string;auth:{kind:string;username:string;secret:string};assertions:Assertion[];captures:Pair[];notes:string;upload?:{name:string;data:string;mime:string}|null};
export type Environment={id:string;name:string;values:Pair[]};
export type Workspace={version:1;name:string;requests:ApiRequest[];environments:Environment[];selectedEnvironment:string};
export type Run={id:string;requestId:string;state:string;status:number;headers:Pair[];body:string;elapsedMs:number;bytes:number;events:string[];error:string;tests:{target:string;operator:string;expected:string;passed:boolean}[]};
export type AgentResult={requestId:string;answer:string;steps:{turn:number;tool:string;result:unknown}[];proposal:Partial<Pick<ApiRequest,'method'|'url'|'body'|'notes'>>|null;provider:string;model:string;modelCalls:number};
export const pair=():Pair=>({key:'',value:'',enabled:true,secret:false});
export function blankRequest(collection='My collection'):ApiRequest{return{id:crypto.randomUUID(),name:'Untitled request',collection,protocol:'http',method:'GET',url:'http://localhost:8080',headers:[],params:[],body:'',variables:'{}',auth:{kind:'none',username:'',secret:''},assertions:[],captures:[],notes:''};}
export const emptyWorkspace:Workspace={version:1,name:'My workspace',requests:[],environments:[{id:'local',name:'Local',values:[]}],selectedEnvironment:'local'};
export const sensitive=(key:string)=>/token|secret|password|authorization|cookie|api[-_]?key|credential/i.test(key);
export function safeContextUrl(value:string):string{
 try{const u=new URL(value);if(!['http:','https:','ws:','wss:'].includes(u.protocol))return '[URL omitted]';u.username='';u.password='';u.search='';u.hash='';return u.toString();}catch{
  // Templated or malformed URLs fail closed. No substring query/userinfo can survive.
  return '[Unresolved or invalid URL omitted; resolve it locally before sharing]';
 }
}
export function portable(w:Workspace):Workspace{
 const clean=structuredClone(w);
 for(const env of clean.environments)for(const v of env.values)if(v.secret||sensitive(v.key)){v.secret=true;v.value='';}
 for(const r of clean.requests){r.upload=null;r.auth.secret='';r.body='';r.variables='{}';r.notes='';r.captures=[];
  r.url=safeContextUrl(r.url);
  for(const p of [...r.headers,...r.params])if(p.secret||sensitive(p.key)){p.secret=true;p.value='';}
 }
 return clean;
}
export function parseWorkspace(text:string):Workspace{
 if(text.length>20*1024*1024)throw Error('Workspace exceeds 20 MB');
 const w:unknown=JSON.parse(text);if(!w||typeof w!=='object')throw Error('Expected workspace object');
 const x=w as Workspace;if(x.version!==1||typeof x.name!=='string'||!Array.isArray(x.requests)||!Array.isArray(x.environments)||x.requests.length>2000||x.environments.length>100)throw Error('Unsupported workspace format');
 const ids=new Set<string>();
 for(const r of x.requests){if(!r||typeof r.id!=='string'||!r.id||ids.has(r.id)||typeof r.name!=='string'||typeof r.collection!=='string'||typeof r.url!=='string'||typeof r.body!=='string'||typeof r.variables!=='string'||!['http','graphql','websocket','sse'].includes(r.protocol)||!['GET','POST','PUT','PATCH','DELETE','HEAD','OPTIONS'].includes(r.method)||!r.auth||typeof r.auth.kind!=='string')throw Error('Invalid request record');ids.add(r.id);
  for(const rows of [r.headers,r.params,r.captures])if(!Array.isArray(rows)||rows.some(p=>!p||typeof p.key!=='string'||typeof p.value!=='string'||typeof p.enabled!=='boolean'||typeof p.secret!=='boolean'))throw Error('Invalid request rows');
  if(!Array.isArray(r.assertions)||r.assertions.some(a=>!a||typeof a.target!=='string'||typeof a.operator!=='string'||typeof a.expected!=='string'))throw Error('Invalid assertions');
 }
 for(const env of x.environments)if(!env||typeof env.id!=='string'||typeof env.name!=='string'||!Array.isArray(env.values)||env.values.some(p=>!p||typeof p.key!=='string'||typeof p.value!=='string'||typeof p.secret!=='boolean'))throw Error('Invalid environment');
 return x;
}
export function localLint(r:ApiRequest):string[]{const issues:string[]=[];if(r.protocol==='http'&&r.body.trim().startsWith('{'))try{JSON.parse(r.body);}catch{issues.push('Body looks like JSON but is invalid.');}if(['GET','HEAD'].includes(r.method)&&r.body.trim())issues.push('GET/HEAD body is not portable.');if(r.url.includes('{{'))issues.push('Resolve environment placeholders before sending.');if(!issues.length)issues.push('No basic lint issues found. This is not an API correctness check.');return issues;}
