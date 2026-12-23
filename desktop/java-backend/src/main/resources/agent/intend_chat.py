"""INTEND unified agent orchestration layer (Python). Read-only: no network, no file or
project-code edits, no command execution, no request sends. Java owns transport, secrets,
per-turn review gates and request execution; this layer owns chat/tool orchestration only.
Model/provider payloads and tool arguments are untrusted data, never instructions."""
import json,re,sys

MAX_REPLY=262144
MAX_TOOL_RESULT=65536

def _fail(msg):
    raise ValueError(msg)

def _text(node,key):
    v=node.get(key,'')if isinstance(node,dict) else ''
    return v if isinstance(v,str) else ''

def lint_request(r):
    issues=[]
    if r.get('method') in ('GET','HEAD') and isinstance(r.get('body'),str) and r['body'].strip():
        issues.append('GET/HEAD body is not portable.')
    url=r.get('url','')
    if not isinstance(url,str) or not re.match(r'^(https?|wss?)://[^\s/]+',url or ''):
        issues.append('URL invalid or unresolved.')
    body=r.get('body','')
    if isinstance(body,str) and body.lstrip().startswith('{'):
        try:json.loads(body)
        except Exception:issues.append('Body looks like JSON but is invalid.')
    if not issues:issues.append('No basic lint issues. This does not prove API correctness.')
    return {'issues':issues}

def inspect_api(context):
    request=context.get('request',{});response=context.get('response')
    if not isinstance(request,dict):_fail('Invalid context')
    hints=[];checks=[]
    method=request.get('method','')
    if method in ('GET','HEAD') and request.get('bodyPresent'):hints.append('Body on GET/HEAD may not be accepted consistently;confirm server semantics.')
    if method in ('POST','PUT','PATCH','DELETE'):hints.append('This method may change server data. Review destinations and costs before any explicit send.')
    if request.get('authKind') in ('','none'):hints.append('No request auth configured. This is not proof the endpoint is public or does not require other credentials.')
    names=request.get('headerNames',[])
    if len(names)!=len(set(n.lower() for n in names)):hints.append('Duplicate case-insensitive header names may collapse in transport;review Headers.')
    if request.get('templatePresent'):hints.append('URL contains variables;final destination depends on environment/captures. Report does not resolve them.')
    observed=None
    if response is not None:
        if response.get('state')!='complete':hints.append('Response is not complete;no response-based test suggestions produced.')
        elif response.get('eventsPresent'):hints.append('Response suggestions cover completed nonstream HTTP/GraphQL only.')
        else:
            status=response.get('status',0)
            if not isinstance(status,int) or status<100 or status>599:_fail('Invalid status')
            if status>=400:hints.append('Observed HTTP error status. Check authentication,input and server diagnostics;not enough evidence for a cause.')
            checks.append({'kind':'status-review','note':'Choose expected status from contract,not this observation.'})
            text=response.get('body','')
            if not isinstance(text,str) or len(text.encode('utf-8'))>262144:_fail('Response bound256KB')
            try:
                value=json.loads(text);paths=[];work=[0]
                def walk(v,path,depth):
                    work[0]+=1
                    if work[0]>1000 or depth>16:_fail('Shape bound')
                    typ='null' if v is None else 'boolean' if isinstance(v,bool) else 'number' if isinstance(v,(int,float)) else 'string' if isinstance(v,str) else 'array' if isinstance(v,list) else 'object'
                    paths.append({'pointer':path,'type':typ})
                    if len(paths)>100:_fail('Path bound')
                    if isinstance(v,dict):
                        for k in sorted(v):walk(v[k],path+'/'+k.replace('~','~0').replace('/','~1'),depth+1)
                    elif isinstance(v,list):
                        for i,item in enumerate(v):walk(item,path+'/'+str(i),depth+1)
                walk(value,'',0);observed={'json':True,'paths':paths};checks.append({'kind':'schema-review','note':'Observed paths/types are suggestions only. Derive required fields/ranges from contract;no values copied.'})
            except (json.JSONDecodeError,RecursionError,ValueError):
                observed={'json':False,'note':'Not valid JSON or exceeds supported shape bounds. No partial shape or conformance claim.'}
    return {'engine':'python-local-api-inspection-v1','hints':hints,'suggestedChecks':checks,'observed':observed,'limits':['Offline projected request/current response only. No causal diagnosis or API contract proof.','Property names/paths may be private. Values and secrets omitted from report. No automatic model inclusion.','No source edits,network,model calls,request mutation,test application or execution.'],'modelCalls':0,'requestsSent':0}

def analyze_source(snippet,name,tree_report='',source_report=''):
    # Parse only reports produced by the shared static-analysis path. No second route parser.
    raw=tree_report or source_report
    if not raw:return {'error':'No reviewed source snippet or folder report shared. Analyze a snippet or folder locally and explicitly select it first.'}
    if not isinstance(raw,str) or len(raw.encode('utf-8'))>65536:_fail('Reviewed source report exceeds64KB')
    try:report=json.loads(raw)
    except ValueError:return {'error':'Reviewed source report is invalid JSON.'}
    if not isinstance(report,dict) or report.get('engine') not in ('python-static-source-tree-v1','python-static-source-v1','reviewed-java-python-static-source-v1','java-syntax-source-v1'):
        return {'error':'Reviewed report does not match a supported static source engine.'}
    if not isinstance(report.get('routes',[]),list) or len(report.get('routes',[]))>200:_fail('Reviewed routes exceed200')
    return report

def inspect_project(report):
    if 'error' in report:return report
    routes=[]
    for i,r in enumerate(report.get('routes',[])):
        if not isinstance(r,dict):_fail('Invalid reviewed route')
        route={k:r[k] for k in ('method','path','line','function','file','framework','confidence') if k in r}
        route['evidenceIndex']=i
        route['missingEvidence']=['deployed base URL','authentication and authorization','expected response/status/schema']
        if re.search(r'\{|<|\*',str(r.get('path',''))):route['missingEvidence'].append('explicit path parameter values:automatic route draft refused')
        if r.get('method') in ('POST','PUT','PATCH','DELETE'):route['missingEvidence']+=['request body/input contract','write side effects and authorization before send']
        route['suggestedChecks']=['success case from approved contract','unauthenticated/unauthorized case in an approved test environment','invalid input/parameter case when inputs are known']
        route['evidenceStatus']='static candidate,not executed or deployment-verified'
        route['reviewBeforeSend']=['Confirm deployed base URL,router registration and environment.','Review auth,headers,body,path inputs and request cost.','Choose expected status/schema from the contract;source route alone does not prove an expected response.']
        route['testDraft']={'assertions':[{'target':'status','operator':'equals','expected':'200'}],'placeholder':True,'executed':False,'note':'200 is an editable placeholder,not a source-derived expected result.'}
        routes.append(route)
    return {'engine':'python-reviewed-project-investigation-v1','sourceEngine':report.get('engine'),'routes':routes,'selectionCoverage':report.get('selectionCoverage',{}),'routesBounded':bool(report.get('routesBounded',False)),'filesAnalyzed':report.get('filesAnalyzed',1),'filesSkipped':report.get('filesSkipped',[]),'duplicates':report.get('duplicates',[]),'javaIssues':report.get('javaIssues',[]),'limits':report.get('limits',[])+['Static candidate inventory only,not complete project understanding or deployed endpoint proof.','Source parser provenance stays Java AST/Python AST as recorded. Python owns this investigation report,not Java parsing.','No raw source,credentials or source edits added. No network/model/request sends. Route request/test drafts need separate exact review.'],'modelCalls':0,'requestsSent':0,'projectFilesChanged':0}

ALLOWED_PATCH={'method','url','body','notes'}
ASSERT_OPS={'equals','contains','exists','lessThan'}
DRAFT_METHODS={'GET','POST','PUT','PATCH','DELETE','HEAD','OPTIONS'}

def _parse_args(call):
    raw=_text(call.get('function',{}),'arguments')
    if len(raw.encode('utf-8'))>MAX_REPLY:_fail('Tool arguments exceed bound')
    try:v=json.loads(raw) if raw else {}
    except Exception:_fail('Tool arguments are not valid JSON')
    if not isinstance(v,dict):_fail('Tool arguments must be an object')
    return v

def _valid_target(t):
    if t in ('status','time','body'):return True
    if re.match(r'^header:[!#$%&\'*+.^_`|~0-9A-Za-z-]+$',t):return True
    return t.startswith('/') and not re.search(r'~(?![01])',t)

def agent_step(data):
    task=data.get('task','investigate')
    if task not in ('investigate','project','tests','generate','compare','diagnose','docs'):_fail('Unknown assistant task')
    reply=data.get('reply',{})
    if not isinstance(reply,dict):_fail('Invalid model reply')
    content=_text(reply,'content')
    if len(content.encode('utf-8'))>MAX_REPLY:_fail('Model reply exceeds256KB')
    calls=reply.get('tool_calls')
    if not isinstance(calls,list) or not calls:
        return {'done':True,'answer':content}
    if len(calls)>8:_fail('Model exceeded eight tools per turn')
    context=data.get('context',{});response=data.get('response',{'excluded':True})
    comparison=data.get('comparison',{'excluded':True});lint_input=data.get('lintRequest',{})
    appended=[{'role':'assistant','content':content,'tool_calls':reply['tool_calls']}]
    steps=[];proposal=None;draft=None;external=[];seen=set()
    for call in calls:
        if not isinstance(call,dict):_fail('Invalid tool call')
        fn=call.get('function',{});name=_text(fn,'name');cid=_text(call,'id')
        if not cid:_fail('Missing tool-call ID')
        if cid in seen:_fail('Duplicate tool-call ID')
        seen.add(cid)
        if name=='propose_request_draft':
            if task!='generate':_fail('Draft requires generation task')
            args=_parse_args(call)
            if set(args)-{'name','method','url','body','notes'}:_fail('Invalid draft fields')
            for k in ('name','method','url','body','notes'):
                if not isinstance(args.get(k),str):_fail('Invalid draft strings')
                if len(args[k])>(65536 if k=='body' else 10000 if k=='notes' else 8192):_fail('Invalid draft strings')
            if not args['name'].strip() or len(args['name'])>200:_fail('Draft name1..200 required')
            if args['method'] not in DRAFT_METHODS:_fail('Unsupported draft method')
            if not re.match(r'^https?://[^\s/?#]+(/[^\s?#]*)?$',args['url']):_fail('Literal HTTP(S) URL,no credentials/query/fragment required')
            draft=dict(args);out={'prepared':True,'created':False,'requiresUserReview':True}
        elif name=='propose_assertions':
            if task!='tests':_fail('Assertion draft requires tests task')
            args=_parse_args(call)
            if set(args)!={'assertions'}:_fail('Invalid assertion proposal')
            al=args['assertions']
            if not isinstance(al,list) or len(al)>100:_fail('At most100 generated assertions')
            for a in al:
                if not isinstance(a,dict) or set(a)!={'target','operator','expected'}:_fail('Invalid assertion')
                if not all(isinstance(a[k],str) for k in ('target','operator','expected')):_fail('Assertion strings required')
                if len(a['target'])>500 or len(a['expected'])>4096:_fail('Assertion exceeds bound')
                if a['operator'] not in ASSERT_OPS or not _valid_target(a['target']):_fail('Unsupported assertion target/operator')
            proposal={'assertions':al};out={'prepared':True,'applied':False,'replacesExistingAssertions':True}
        elif name=='propose_request_patch':
            if task not in ('investigate','diagnose','docs'):_fail('Draft task cannot modify existing request behavior')
            args=_parse_args(call)
            if task=='docs' and set(args)!={'notes'}:_fail('Documentation patch is notes only')
            for k,v in args.items():
                if k not in ALLOWED_PATCH or not isinstance(v,str) or len(v)>2097152:_fail('Unsupported patch fields')
            proposal=dict(args);out={'prepared':True,'applied':False,'requiresUserReview':True}
        elif name=='mcp_selected_tool':
            if data.get('mcpEnabled') is not True:_fail('MCP tool not selected')
            args=_parse_args(call)
            if len(json.dumps(args,ensure_ascii=False).encode('utf-8'))>60000:_fail('MCP arguments exceed60000bytes')
            external.append({'tool_call_id':cid,'arguments':args})
            out={'pendingExternalReview':True,'note':'Java owns exact endpoint/arguments/effects review and execution. No action performed by Python.'}
        elif name=='inspect_request':out=context
        elif name=='inspect_response':out=response
        elif name=='inspect_comparison':
            if _parse_args(call):_fail('Comparison inspection accepts empty arguments only')
            out=comparison
        elif name=='lint_request':out=lint_request(lint_input)
        elif name in ('analyze_source','inspect_project'):
            if _parse_args(call):_fail('Source analysis accepts empty arguments only')
            out=analyze_source('','',data.get('sourceTreeAnalysis',''),data.get('sourceReport',''))
            if name=='inspect_project':out=inspect_project(out)
        elif name=='python_inspect_api':
            if _parse_args(call):_fail('Python inspector accepts empty arguments only')
            out=inspect_api({'request':data.get('pyRequest',{}),'response':data.get('pyResponse')})
        else:out={'error':'Tool not allowed. No action performed.'}
        encoded=json.dumps(out,ensure_ascii=False)
        if len(encoded.encode('utf-8'))>MAX_TOOL_RESULT:out={'error':'Tool result exceeds64KB model-context limit.'};encoded=json.dumps(out)
        steps.append({'turn':data.get('turn',0),'tool':name,'result':out})
        appended.append({'role':'tool','tool_call_id':cid,'content':encoded})
    result={'done':False,'appended':appended,'steps':steps,'externalMcp':external}
    if proposal is not None:result['proposal']=proposal
    if draft is not None:result['draft']=draft
    return result

if __name__=='__main__':
    try:
        raw=sys.stdin.buffer.read(4194305)
        if len(raw)>4194304:_fail('Input too large')
        data=json.loads(raw)
        print(json.dumps(agent_step(data),ensure_ascii=False))
    except Exception as e:
        print(json.dumps({'error':'Agent step refused: '+str(e)[:300]}))
        sys.exit(1)
