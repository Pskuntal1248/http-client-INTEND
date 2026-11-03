import subprocess,os,time,json,secrets,pathlib,signal
import tempfile,sys
root=pathlib.Path(__file__).resolve().parents[2];output=pathlib.Path(tempfile.mkdtemp(prefix='intend-validation-'));data=output/'data';data.mkdir();print('Validation evidence:',output,flush=True)
def req(id,name,method,url,collection='Project API',protocol='http',body=''):
 return dict(id=id,name=name,method=method,url=url,collection=collection,protocol=protocol,headers=[],params=[],body=body,variables='{}',auth=dict(kind='none',username='',secret=''),assertions=[dict(target='status',operator='equals',expected='200')],captures=[],notes='Local fixture request. Not user data.')
w=dict(version=1,name='INTEND Development',selectedEnvironment='local',environments=[dict(id='local',name='Local fixture',values=[dict(key='BASE_URL',value='http://127.0.0.1:4320',enabled=True,secret=False)])],requests=[req('list','List projects','GET','{{BASE_URL}}/projects'),req('create','Create a project','POST','{{BASE_URL}}/projects',body='{"name":"My project"}'),req('gql','Explore GraphQL','POST','{{BASE_URL}}/graphql',protocol='graphql',body='query { projects { id name } }'),req('ws','Live notifications','GET','ws://127.0.0.1:4320/ws',collection='Realtime',protocol='websocket'),req('events','Project events','GET','{{BASE_URL}}/events',collection='Realtime',protocol='sse')])
(data/'workspace-v3.json').write_text(json.dumps(w))
env=os.environ.copy();env['INTEND_DEV_TOKEN']=secrets.token_hex(24);env['INTEND_DEV_DATA']=str(data);env['INTEND_TEST_OUTPUT']=str(output)
procs=[]
try:
 for args,name in [([str(root/('src-tauri/target/debug/intend-dev-gateway.exe' if os.name=='nt' else 'src-tauri/target/debug/intend-dev-gateway'))],'gateway'),(['npm','run','dev'],'vite'),([sys.executable,str(root/'scripts/validation/fixture-server.py')],'fixture')]:
  log=open(output/(name+'.log'),'w');procs.append(subprocess.Popen(args,cwd=root,env=env,stdout=log,stderr=subprocess.STDOUT,start_new_session=True))
 time.sleep(3)
 subprocess.run(['node',str(root/'scripts/validation'/(sys.argv[1] if len(sys.argv)>1 else 'interaction.mjs'))],env=env,check=True,timeout=60)
finally:
 for p in procs:
  try:os.killpg(p.pid,signal.SIGTERM)
  except ProcessLookupError:pass
 for p in procs:p.wait(timeout=10)
