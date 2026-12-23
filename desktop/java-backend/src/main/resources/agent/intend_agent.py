"""Bounded local source analysis. Never imports or executes project source."""
import ast,json,re,sys

def _literal_str(node):
    return node.value if isinstance(node,ast.Constant) and isinstance(node.value,str) else None

def _call_name(func):
    if isinstance(func,ast.Name):return func.id
    if isinstance(func,ast.Attribute):return func.attr
    return ''

def _router_tables(tree):
    """Literal module-level APIRouter/Blueprint assignments and include_router/register_blueprint prefix calls. Nothing imported or executed."""
    routers={};includes={}
    for node in getattr(tree,'body',[]):
        if isinstance(node,ast.Assign) and len(node.targets)==1 and isinstance(node.targets[0],ast.Name) and isinstance(node.value,ast.Call):
            kind=_call_name(node.value.func)
            if kind in ('APIRouter','Blueprint'):
                prefix=''
                for k in node.value.keywords:
                    if k.arg==('prefix' if kind=='APIRouter' else 'url_prefix'):
                        v=_literal_str(k.value)
                        prefix=v[:500] if v is not None else None
                routers[node.targets[0].id]=(kind,prefix)
    multi=set()
    for node in ast.walk(tree):
        if isinstance(node,ast.Call) and isinstance(node.func,ast.Attribute) and node.func.attr in ('include_router','register_blueprint') and node.args and isinstance(node.args[0],ast.Name):
            prefix=''
            for k in node.keywords:
                if k.arg in ('prefix','url_prefix'):
                    v=_literal_str(k.value)
                    prefix=v[:500] if v is not None else None
            name=node.args[0].id
            if name not in includes:includes[name]=[]
            if prefix not in includes[name]:includes[name].append(prefix)
            if len(includes[name])>1:multi.add(name)
    return routers,includes,multi

def _join(prefix,path):
    if not prefix or not prefix.startswith('/'):return path[:512]
    return (prefix.rstrip('/')+'/'+path.lstrip('/'))[:512]

def _module_name(name):
    n=name[:-3] if name.lower().endswith('.py') else name
    n=n.replace('\\','/').strip('/').replace('/','.')
    return n[:-9] if n.endswith('.__init__') else n

def _imports(tree,module):
    """from x import y [as z] within the reviewed set only. Plain import chains and attribute access stay unresolved."""
    out={}
    pkg=module.rsplit('.',1)[0] if '.' in module else ''
    for node in ast.walk(tree):
        if not isinstance(node,ast.ImportFrom) or not node.module:continue
        mod=node.module
        if node.level:
            parts=pkg.split('.') if pkg else []
            cut=len(parts)-(node.level-1)
            if cut<0:continue
            mod=('.'.join(parts[:cut])+'.'+mod).strip('.')
        for a in node.names:out[a.asname or a.name]=(mod,a.name)
    return out

RESOLVED='literal decorator with resolved literal router prefix'
UNRESOLVED='literal decorator only; router prefixes/dependencies not resolved'

def _routes_from_tree(tree,resolve=None,include_fallback=None,multi=None):
    routes=[]
    nodes=list(ast.walk(tree))
    if len(nodes)>20000:raise ValueError('Source AST exceeds20k nodes')
    routers,includes,local_multi=_router_tables(tree)
    for node in nodes:
        if not isinstance(node,(ast.FunctionDef,ast.AsyncFunctionDef)):continue
        for decorator in node.decorator_list:
            if not isinstance(decorator,ast.Call) or not isinstance(decorator.func,ast.Attribute):continue
            verb=decorator.func.attr.lower();path=decorator.args[0] if decorator.args else next((k.value for k in decorator.keywords if k.arg in ('path','rule')),None)
            if not isinstance(path,ast.Constant) or not isinstance(path.value,str) or not path.value.startswith('/'):continue
            methods=[verb.upper()] if verb in ('get','post','put','patch','delete','head','options') else []
            if verb in ('route','api_route'):
                methods=['GET'] if verb=='route' else []
                for k in decorator.keywords:
                    if k.arg=='methods' and isinstance(k.value,(ast.List,ast.Tuple)):
                        methods=[n.value.upper() for n in k.value.elts if isinstance(n,ast.Constant) and isinstance(n.value,str) and n.value.upper() in ('GET','POST','PUT','PATCH','DELETE','HEAD','OPTIONS')]
            if not methods:continue
            confidence=UNRESOLVED;prefixes=[''];found=None
            target=decorator.func.value
            if isinstance(target,ast.Name):
                found=routers.get(target.id)
                if found is not None:
                    kind,own=found;registrations=includes.get(target.id) or (include_fallback(target.id) if include_fallback else [])
                elif resolve is not None:
                    found=resolve(target.id)
                    if found is not None:kind,own,registrations=found
                if found is not None:
                    if own is None:
                        confidence='unresolved dynamic router prefix; unprefixed decorator path only'
                    else:
                        prefixes=[]
                        if not registrations:registrations=['']
                        dynamic=False
                        for inc in registrations:
                            if inc is None:dynamic=True;continue
                            prefix=_join(inc,own) if kind=='APIRouter' else (inc or own)
                            if prefix not in prefixes:prefixes.append(prefix)
                        confidence=RESOLVED+' (reviewed literal registration candidates only; receiver and nesting unresolved)'
                        if dynamic:confidence+='; additional dynamic registrations unresolved'
                        if not prefixes:prefixes=[''];confidence='unresolved dynamic registration prefix; unprefixed decorator path only'
            for prefix in prefixes:
                for method in methods:
                    if len(routes)>=30:break
                    routes.append({'method':method,'path':_join(prefix,path.value),'line':node.lineno,'function':node.name[:100],'confidence':confidence})
    return routes

def _routes_from_source(source):
    return _routes_from_tree(ast.parse(source))

LIMITS=['Static literals only. No imports or execution.','Not proof of deployed endpoints, authentication, base URL or full route coverage.']

def analyze(data):
    source=data.get('text','');name=data.get('name','source')
    if not isinstance(source,str) or len(source.encode('utf-8'))>65536:raise ValueError('Source snippet exceeds64KB')
    if not isinstance(name,str) or len(name)>500:raise ValueError('Invalid source name')
    routes=_routes_from_source(source) if name.lower().endswith('.py') else []
    return {'engine':'python-static-source-v1','name':name,'routes':routes,'routesBounded':len(routes)>=30,'limits':LIMITS+['At most30 route candidates; reaching30 marks bounded and may omit candidates.'],'modelCalls':0,'requestsSent':0}

def analyze_tree(data):
    files=data.get('files')
    if not isinstance(files,list) or len(files)>48:raise ValueError('Source tree analysis needs up to48 files')
    routes=[];analyzed=0;skipped=[];bounded=False
    parsed={}
    for f in files:
        if not isinstance(f,dict):raise ValueError('Invalid source file entry')
        name=f.get('name','');text=f.get('text','')
        if not isinstance(name,str) or len(name)>500 or not isinstance(text,str) or len(text.encode('utf-8'))>65536:raise ValueError('Source file exceeds tree analysis bounds')
        if not name.lower().endswith('.py'):
            if len(skipped)<200:skipped.append(name[:500])
            continue
        try:parsed[name]=ast.parse(text)
        except SyntaxError:
            if len(skipped)<200:skipped.append(name[:500]+' (unparseable)')
    registry={};global_includes={}
    tables={}
    for name,tree in parsed.items():
        module=_module_name(name);routers,includes,local_multi=_router_tables(tree);imports=_imports(tree,module)
        tables[name]=(module,routers,includes,imports,local_multi)
        for rname,info in routers.items():
            key=(module,rname)
            if key not in registry:registry[key]=info
    global_multi=set()
    for name,(module,routers,includes,imports,local_multi) in tables.items():
        for rname,prefixes in includes.items():
            if rname in routers:key=(module,rname)
            elif rname in imports:key=imports[rname]
            else:continue
            if key not in global_includes:global_includes[key]=[]
            for prefix in prefixes:
                if prefix not in global_includes[key]:global_includes[key].append(prefix)
            if len(global_includes[key])>1:global_multi.add(key)
            if rname in local_multi:global_multi.add(key)
    for name,(module,routers,includes,imports,local_multi) in tables.items():
        def resolve(rname,imports=imports):
            key=imports.get(rname)
            if key is None or key not in registry:return None
            kind,own=registry[key]
            return (kind,own,global_includes.get(key,[]))
        found=_routes_from_tree(parsed[name],resolve,lambda rname,module=module:global_includes.get((module,rname),[]),lambda rname,module=module,imports=imports,routers=routers,local_multi=local_multi:(rname in local_multi) or ((module,rname) if rname in routers else imports.get(rname)) in global_multi)
        analyzed+=1
        if len(found)>=30:bounded=True
        for r in found:
            if len(routes)>=200:bounded=True;break
            r['file']=name[:500];routes.append(r)
    seen={};duplicates=[]
    for r in routes:
        key=r['method']+' '+r['path']
        if key in seen and len(duplicates)<50:duplicates.append({'method':r['method'],'path':r['path'],'files':sorted({seen[key],r['file']})})
        else:seen[key]=r['file']
    return {'engine':'python-static-source-tree-v1','filesAnalyzed':analyzed,'filesSkipped':skipped,'routes':routes,'routesBounded':bounded,'duplicates':duplicates,'limits':LIMITS+['Read-only folder snapshot the user opened explicitly. No git operations, file watching, writes or execution.','Literal Flask/FastAPI router prefixes resolved within the reviewed set only; each reviewed literal registration prefix is a separate candidate; registration receiver,nesting,Django-style URLconfs,dynamic prefixes and dependencies stay unresolved. At most30 candidates per file/200overall; routesBounded marks a reached limit.'],'modelCalls':0,'requestsSent':0}

def inspect_api(data):
    # Only the Java-owned projection is accepted; no imports,code evaluation or networking.
    context=data.get('context',{});request=context.get('request',{});response=context.get('response')
    if not isinstance(context,dict) or not isinstance(request,dict):raise ValueError('Invalid context')
    method=request.get('method','');protocol=request.get('protocol','');hints=[];checks=[]
    if method in ('GET','HEAD') and request.get('bodyPresent'):hints.append('Body on GET/HEAD may not be accepted consistently;confirm server semantics.')
    if method in ('POST','PUT','PATCH','DELETE'):hints.append('This method may change server data. Review destinations and costs before any explicit send.')
    if request.get('authKind') in ('','none'):hints.append('No request auth configured. This is not proof the endpoint is public or does not require other credentials.')
    names=request.get('headerNames',[])
    if len(names)!=len(set(n.lower() for n in names)):hints.append('Duplicate case-insensitive header names may collapse in transport;review Headers.')
    if request.get('templatePresent'):hints.append('URL contains variables;final destination depends on environment/captures. Report does not resolve them.')
    observed=None
    if response is not None:
        if response.get('state')!='complete':hints.append('Response is not complete;no response-based test suggestions produced.')
        elif protocol not in ('http','graphql') or response.get('eventsPresent'):hints.append('Response suggestions cover completed nonstream HTTP/GraphQL only.')
        else:
            status=response.get('status',0)
            if not isinstance(status,int) or status<100 or status>599:raise ValueError('Invalid status')
            if status>=400:hints.append('Observed HTTP error status. Check authentication,input and server diagnostics;not enough evidence for a cause.')
            checks.append({'kind':'status-review','note':'Choose expected status from contract,not this observation.'})
            text=response.get('body','')
            if not isinstance(text,str) or len(text.encode('utf-8'))>262144:raise ValueError('Response bound256KB')
            try:
                value=json.loads(text);paths=[];work=0
                def walk(v,path,depth):
                    nonlocal work
                    work+=1
                    if work>1000 or depth>16:raise ValueError('Shape bound')
                    typ='null' if v is None else 'boolean' if isinstance(v,bool) else 'number' if isinstance(v,(int,float)) else 'string' if isinstance(v,str) else 'array' if isinstance(v,list) else 'object'
                    paths.append({'pointer':path,'type':typ})
                    if len(paths)>100:raise ValueError('Path bound')
                    if isinstance(v,dict):
                        for k in sorted(v):walk(v[k],path+'/'+k.replace('~','~0').replace('/','~1'),depth+1)
                    elif isinstance(v,list):
                        # Inspect all values within bound,do not imply first item represents entire array.
                        for i,item in enumerate(v):walk(item,path+'/'+str(i),depth+1)
                walk(value,'',0);observed={'json':True,'paths':paths};checks.append({'kind':'schema-review','note':'Observed paths/types are suggestions only. Derive required fields/ranges from contract;no values copied.'})
            except (json.JSONDecodeError,RecursionError,ValueError):
                observed={'json':False,'note':'Not valid JSON or exceeds supported shape bounds. No partial shape or conformance claim.'}
    return {'engine':'python-local-api-inspection-v1','hints':hints,'suggestedChecks':checks,'observed':observed,'limits':['Offline projected request/current response only. No causal diagnosis or API contract proof.','Property names/paths may be private. Values and secrets omitted from report. No automatic model inclusion.','No source edits,network,model calls,request mutation,test application or execution.'],'modelCalls':0,'requestsSent':0}

if __name__=='__main__':
    try:
        raw=sys.stdin.buffer.read(1048577)
        if len(raw)>1048576:raise ValueError('Input too large')
        data=json.loads(raw)
        print(json.dumps(inspect_api(data) if data.get('operation')=='inspect_api' else analyze_tree(data) if data.get('operation')=='analyze_tree' else analyze(data),ensure_ascii=False))
    except Exception:
        print(json.dumps({'error':'Source could not be analyzed safely. Use a bounded valid Python snippet.'}))
        sys.exit(1)
