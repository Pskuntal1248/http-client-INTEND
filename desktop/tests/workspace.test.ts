import {describe,it,expect} from 'vitest';
import {blankRequest,emptyWorkspace,portable,parseWorkspace,localLint} from '../src/types';
describe('portable workspace',()=>{
 it('omits arbitrary body, notes, query and named credentials',()=>{const r=blankRequest();r.url='https://user:pass@example.com/path?key=hidden';r.body='private body';r.notes='private notes';r.auth.secret='private auth';r.headers=[{key:'Authorization',value:'private header',enabled:true,secret:false}];const data=JSON.stringify(portable({...emptyWorkspace,requests:[r]}));for(const value of ['user:pass','key=hidden','private body','private notes','private auth','private header'])expect(data).not.toContain(value);});
 it('round-trips structured collections',()=>{const w={...emptyWorkspace,requests:[blankRequest()]};expect(parseWorkspace(JSON.stringify(w))).toEqual(w);});
 it('rejects malformed imports before mutation',()=>{expect(()=>parseWorkspace('{"version":99}')).toThrow();expect(()=>parseWorkspace(JSON.stringify({...emptyWorkspace,requests:[{}]}))).toThrow();});
 it('labels local lint rather than claiming model use',()=>{const r=blankRequest();r.body='{invalid';expect(localLint(r).join()).toContain('invalid');});
});
import {fromCurl,fromOpenApi,fromPostman} from '../src/importers';
describe('safe import parsers',()=>{
 it('parses a quoted JSON cURL body without executing it',()=>{const r=fromCurl(`curl -X POST 'https://example.com/tasks' -H 'Content-Type: application/json' --data-raw '{"name":"test"}'`);expect(r.method).toBe('POST');expect(r.body).toBe('{"name":"test"}');expect(r.headers[0].key).toBe('Content-Type');});
 it('rejects shell execution and file reads',()=>{expect(()=>fromCurl('curl https://example.com; whoami')).toThrow();expect(()=>fromCurl('curl https://example.com -d @secrets.txt')).toThrow();});
 it('imports OpenAPI operations without resolving external references',()=>{const w=fromOpenApi(JSON.stringify({openapi:'3.1.0',info:{title:'Pets'},servers:[{url:'http://localhost'}],paths:{'/pets/{id}':{get:{summary:'Get pet'}}}}));expect(w.requests[0].url).toBe('http://localhost/pets/{{id}}');});
 it('imports Postman raw request but not scripts',()=>{const w=fromPostman(JSON.stringify({info:{name:'Demo',schema:'https://schema.getpostman.com/json/collection/v2.1.0/collection.json'},item:[{name:'Get',request:{method:'GET',url:'http://localhost'},event:[{script:{exec:['dangerous()']}}]}]}));expect(w.requests.length).toBe(1);expect(JSON.stringify(w)).not.toContain('dangerous()');});
});
import {safeContextUrl} from '../src/types';
it('fails closed for templated or malformed URL query secrets',()=>{const values=['{{BASE_URL}}/path?token=actual-secret','https://{{HOST}}/path?secret=actual-secret','not a URL?x=actual-secret'];for(const url of values){const r=blankRequest();r.url=url;expect(safeContextUrl(url)).not.toContain('actual-secret');expect(JSON.stringify(portable({...emptyWorkspace,requests:[r]}))).not.toContain('actual-secret');}});
