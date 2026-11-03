from http.server import ThreadingHTTPServer,BaseHTTPRequestHandler
import json,time
class Handler(BaseHTTPRequestHandler):
 def do_GET(self):
  if self.path=='/events':
   data='event: project\ndata: {"id":"prj_001","status":"ready"}\n\n'.encode();self.send_response(200);self.send_header('Content-Type','text/event-stream');self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data);return
  data=json.dumps({'data':[{'id':'prj_001','name':'INTEND Workspace','status':'active','requests':24},{'id':'prj_002','name':'Payments Sandbox','status':'development','requests':12}],'meta':{'total':2,'source':'local fixture'}}).encode();self.send_response(200);self.send_header('Content-Type','application/json');self.send_header('X-Request-Id','fixture-001');self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data)
 def do_POST(self):
  body=self.rfile.read(int(self.headers.get('Content-Length','0')))
  if self.path=='/v1/chat/completions':
   request=json.loads(body);messages=request.get('messages',[]);has_tool=any(m.get('role')=='tool' for m in messages)
   message={'role':'assistant','content':'Fixture-only: inspected the request. No real model was used.'} if has_tool else {'role':'assistant','content':None,'tool_calls':[{'id':'fixture-inspect','type':'function','function':{'name':'inspect_request','arguments':'{}'}},{'id':'fixture-patch','type':'function','function':{'name':'propose_request_patch','arguments':json.dumps({'notes':'Fixture reviewed note. No request was executed.'})}}]}
   data=json.dumps({'choices':[{'message':message}]}).encode();self.send_response(200);self.send_header('Content-Type','application/json');self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data);return
  data=json.dumps({'data':{'projects':[{'id':'prj_001','name':'INTEND Workspace'}]}} if self.path=='/graphql' else {'id':'prj_new','received':json.loads(body or '{}')}).encode();self.send_response(200);self.send_header('Content-Type','application/json');self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data)
ThreadingHTTPServer(('127.0.0.1',4320),Handler).serve_forever()
