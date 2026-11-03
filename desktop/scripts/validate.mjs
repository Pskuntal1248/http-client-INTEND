import {spawnSync} from 'node:child_process';
import {dirname,join} from 'node:path';import {fileURLToPath} from 'node:url';
const cwd=join(dirname(fileURLToPath(import.meta.url)),'..');
const npm=process.platform==='win32'?'npm.cmd':'npm';
const steps=[[npm,['test']],[npm,['run','build']],['cargo',['test','--manifest-path','src-tauri/Cargo.toml']]];
if(process.argv.includes('--browser')){
 if(process.platform==='win32'){console.error('Browser fixture runner currently requires Linux/macOS. Native Windows acceptance is open.');process.exit(1);}
 steps.push(['cargo',['build','--manifest-path','src-tauri/Cargo.toml','--features','gateway','--bin','intend-dev-gateway']]);
 for(const script of ['interaction.mjs','projects.mjs','race-tests.mjs','workflows.mjs','updates.mjs','native-ui-guards.mjs'])steps.push(['python3',['scripts/validation/run.py',script]]);
}
for(const [command,args] of steps){console.log('\nChecking:',command,...args);const actual=command===npm&&process.env.npm_execpath?[process.execPath,[process.env.npm_execpath,...args]]:[command,args];const result=spawnSync(actual[0],actual[1],{cwd,stdio:'inherit',shell:false});if(result.error){console.error(result.error.message);process.exit(1);}if(result.status!==0)process.exit(result.status||1);}
console.log('\nDevelopment checks passed. Native desktop and real-model acceptance are separate.');
