import { spawn } from 'node:child_process';
if(!process.env.MIDSCENE_MODEL_API_KEY){console.log('SKIP: MIDSCENE_MODEL_API_KEY is not configured');process.exit(0)}
const executable=process.platform==='win32'?'npx.cmd':'npx';const child=spawn(executable,['-y','@midscene/web@1','--help'],{shell:false,stdio:'inherit',env:process.env,windowsHide:true});child.on('close',(code)=>process.exitCode=code??1);
