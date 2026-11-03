import {ApiRequest,Workspace,blankRequest,emptyWorkspace,pair} from './types';
/** Parses data only. Shell expansions, pipes, file reads and scripts are never evaluated. */
export function fromCurl(source:string):ApiRequest{
 if(source.length>1024*1024)throw Error('cURL command too large');
 const tokens:string[]=[];let current='',quote='',escaped=false;
 for(const char of source.trim()){if(escaped){current+=char;escaped=false;continue;}if(char==='\\'&&quote!=="'"){escaped=true;continue;}if(quote){if(char===quote)quote='';else current+=char;continue;}if(char==='"'||char==="'"){quote=char;continue;}if(/\s/.test(char)){if(current){tokens.push(current);current='';}continue;}if(['|',';','`','<','>'].includes(char)||char==='$')throw Error('Shell operators and expansions are not supported');current+=char;}
 if(quote||escaped)throw Error('Unclosed quote or escape');if(current)tokens.push(current);
 if(tokens.shift()!=='curl')throw Error('Paste a cURL command beginning with curl');
 const r=blankRequest('Imported cURL');r.name='Imported cURL';let url='';let explicit=false;
 const next=(i:number)=>{if(!tokens[i+1])throw Error(`Missing value for ${tokens[i]}`);return tokens[i+1];};
 for(let i=0;i<tokens.length;i++){const t=tokens[i];if(t==='-X'||t==='--request'){r.method=next(i++).toUpperCase();explicit=true;}else if(t==='-H'||t==='--header'){const text=next(i++),colon=text.indexOf(':');if(colon<1)throw Error('Header needs Key: Value');r.headers.push({...pair(),key:text.slice(0,colon).trim(),value:text.slice(colon+1).trim()});}else if(['-d','--data','--data-raw','--data-binary'].includes(t)){const data=next(i++);if(data.startsWith('@'))throw Error('cURL file reads are not supported. Attach the file explicitly.');r.body=data;if(!explicit)r.method='POST';}else if(t==='--url'){url=next(i++);}else if(t==='-I'||t==='--head'){r.method='HEAD';explicit=true;}else if(t==='--compressed'){}else if(t.startsWith('-'))throw Error(`Unsupported cURL option: ${t}. No command was executed.`);else{if(url)throw Error('Only one URL is supported');url=t;}}
 if(!url)throw Error('Missing URL');const parsed=new URL(url);if(!['http:','https:'].includes(parsed.protocol)||parsed.username||parsed.password)throw Error('Use an HTTP(S) URL without embedded credentials');
 if(!['GET','POST','PUT','PATCH','DELETE','HEAD','OPTIONS'].includes(r.method))throw Error('Unsupported method');r.url=url;return r;
}
export function fromOpenApi(text:string):Workspace{
 const doc=JSON.parse(text);if(typeof doc.openapi!=='string'||!doc.openapi.startsWith('3.')||!doc.paths||typeof doc.paths!=='object')throw Error('Expected OpenAPI 3.x JSON with paths. YAML and external $ref resolution are not supported.');
 const base=doc.servers?.[0]?.url||'{{BASE_URL}}';const requests:ApiRequest[]=[];
 for(const [path,item]of Object.entries(doc.paths as Record<string,unknown>)){if(!item||typeof item!=='object')continue;for(const [method,value]of Object.entries(item)){if(!['get','post','put','patch','delete','head','options'].includes(method))continue;const operation=value as Record<string,unknown>;const r=blankRequest(String(doc.info?.title||'OpenAPI import'));r.name=String(operation.summary||operation.operationId||`${method.toUpperCase()} ${path}`);r.method=method.toUpperCase();r.url=`${base.replace(/\/$/,'')}${path.replace(/\{([^}]+)\}/g,'{{$1}}')}`;r.notes='Imported OpenAPI operation. Review server, path variables, security and request schema before sending. External references are not resolved.';requests.push(r);}}
 if(!requests.length)throw Error('No supported operations found');return{...structuredClone(emptyWorkspace),name:String(doc.info?.title||'OpenAPI import'),requests};
}
export function fromPostman(text:string):Workspace{
 const doc=JSON.parse(text);if(!doc.info?.schema?.includes('schema.getpostman.com/json/collection/v2')||!Array.isArray(doc.item))throw Error('Expected a Postman v2.x collection');
 const requests:ApiRequest[]=[];
 const visit=(items:unknown[],folder:string)=>{for(const raw of items){const item=raw as Record<string,any>;if(Array.isArray(item.item)){visit(item.item,String(item.name||folder));continue;}if(!item.request)continue;const source=item.request;const r=blankRequest(folder);r.name=String(item.name||'Imported request');r.method=String(source.method||'GET');r.url=typeof source.url==='string'?source.url:String(source.url?.raw||'');if(!r.url)continue;r.headers=(source.header||[]).map((h:any)=>({...pair(),key:String(h.key),value:String(h.value||''),enabled:!h.disabled}));r.body=source.body?.mode==='raw'?String(source.body.raw||''):'';r.notes='Imported from Postman. Scripts, cookies, external files, inherited auth and unsupported body modes are not imported or executed. Review before sending.';if(!['GET','POST','PUT','PATCH','DELETE','HEAD','OPTIONS'].includes(r.method))continue;requests.push(r);}};
 visit(doc.item,String(doc.info.name||'Postman import'));if(!requests.length)throw Error('No supported HTTP requests found');return{...structuredClone(emptyWorkspace),name:String(doc.info.name||'Postman import'),requests};
}
