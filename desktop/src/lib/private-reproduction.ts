export type PrivateReproduction = {
  version: number;
  url: string;
  method: string;
  headers: Record<string, string>;
  bodyBase64: string;
  observedStatus: number;
};
/** Data is encoded, never interpolated into executable source. The file remains PRIVATE. */
export function privateReproductionScript(snapshot: PrivateReproduction): string {
  const bytes = new TextEncoder().encode(JSON.stringify(snapshot));
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192)
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  const data = btoa(binary);
  return `#!/usr/bin/env python3
"""PRIVATE INTEND reproduction. Contains original URL,headers,credentials and body.
Do not commit or share this file. Delete it when done. Standard library only.
Application-level request only: transport-generated headers/TLS/framing can differ.
Original observed status is metadata,not an assertion or proof of identical outcome.
No cookies,proxy,redirects,retries,certificate reconstruction or response-body output.
Frozen OAuth/bearer values may expire. Server state/time/side effects are not restored.
"""
import base64,json,sys,urllib.request,urllib.error,urllib.parse,time,socket
SNAPSHOT=json.loads(base64.b64decode('${data}'))
def main():
    if sys.argv[1:] != ['--send']:
        print('No traffic. PRIVATE snapshot retained. Run with --send only after reviewing destination and side effects.')
        return 0
    parsed=urllib.parse.urlsplit(SNAPSHOT['url'])
    if parsed.scheme not in ('http','https') or not parsed.hostname or parsed.username or parsed.password:
        print('Invalid target. No traffic.');return 2
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self,*args,**kwargs): return None
    opener=urllib.request.build_opener(urllib.request.ProxyHandler({}),NoRedirect())
    body=base64.b64decode(SNAPSHOT['bodyBase64'],validate=True)
    req=urllib.request.Request(SNAPSHOT['url'],data=body if body else None,headers=SNAPSHOT['headers'],method=SNAPSHOT['method'])
    deadline=time.monotonic()+30
    try:
        try: response=opener.open(req,timeout=10)
        except urllib.error.HTTPError as result: response=result
        with response:
            total=0
            while True:
                if time.monotonic()>deadline: raise TimeoutError()
                part=response.read(8192)
                total+=len(part)
                if total>2097152: raise ValueError('limit')
                if not part: break
            print('HTTP',response.status,'bytes',total,'original observed status',SNAPSHOT['observedStatus'])
        return 0
    except (Exception,KeyboardInterrupt):
        print('Reproduction stopped. Delivery may have occurred. No retry. Details and private response omitted.')
        return 2
if __name__=='__main__': sys.exit(main())
`;
}
