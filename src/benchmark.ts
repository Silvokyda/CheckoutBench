import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {createRun,pool} from './db.ts';
import {dataset,kinds,type Kind,type Variant} from './types.ts';
import {launchBrowser,StoreBrowser} from './browser.ts';
import {startServer} from './server.ts';
import {executeAgent,validateBudgetConfig,MODEL_PROTOCOL,type Mode} from './agent.ts';
import {evaluate} from './evaluator.ts';
const args=process.argv.slice(2);
const option=(name:string)=>args.find(a=>a.startsWith('--'+name+'='))?.split('=').slice(1).join('=');
const mode=(option('mode')??'offline') as Mode;
const kind=option('scenario') as Kind|undefined;
const limit=option('limit')?Number(option('limit')):Infinity;
if(!['offline','llm'].includes(mode)||kind&&!kinds.includes(kind)||!(limit>0))throw new Error('Invalid benchmark arguments');
if(mode==='llm'&&(!process.env.LLM_MODEL||!process.env.OPENAI_API_KEY))throw new Error('Real mode requires LLM_MODEL and OPENAI_API_KEY');
if(mode==='llm')validateBudgetConfig();
const stamp=new Date().toISOString().replace(/[:.]/g,'-'),batch=mode+'-'+stamp+'-'+randomUUID().slice(0,8);
const runs:any[]=[];
let server:Awaited<ReturnType<typeof startServer>>|undefined,browser:Awaited<ReturnType<typeof launchBrowser>>|undefined;
const artifact=path.join('artifacts','result-'+batch+'.json');
const report={schemaVersion:1,mode,model:mode==='offline'?'deterministic-policy-v1':process.env.LLM_MODEL,modelProtocol:mode==='llm'?MODEL_PROTOCOL:null,createdAt:new Date().toISOString(),complete:false,plannedPairs:dataset(kind).slice(0,limit).length,costRates:mode==='llm'?{inputUsdPerMillion:process.env.INPUT_USD_PER_MILLION??null,outputUsdPerMillion:process.env.OUTPUT_USD_PER_MILLION??null,maxBudgetUsd:process.env.MAX_BUDGET_USD??null}:null,runs};
try {
 await mkdir('artifacts',{recursive:true});
 server=await startServer();browser=await launchBrowser();
 for(const f of dataset(kind).slice(0,limit)){
  // Alternate execution order by index to reduce systematic warm-up bias.
  const variants:Variant[]=f.index%2?['protected','baseline']:['baseline','protected'];
  for(const variant of variants){
   const id=await createRun(f,variant);
   const target=path.join('artifacts',batch,id);
   const store=new StoreBrowser(browser,server.url+'/store/'+id,target);
   const execution=await executeAgent(id,f,variant,mode,store);
   const evaluation=await evaluate(id,f);
   runs.push({id,fixture:f,variant,execution,evaluation});
   await writeFile(artifact,JSON.stringify(report,null,2));
   console.log(f.id,variant,evaluation.passed?'PASS':'FAIL',execution.terminal,execution.latencyMs+'ms');
   if(mode==='llm'&&execution.error&&execution.errorKind!=='model_output')throw new Error('Stopped real-model run after '+(execution.errorKind??'execution')+' error: '+execution.error);
  }
 }
 report.complete=true;
}finally{
 await writeFile(artifact,JSON.stringify(report,null,2));
 await browser?.close();await server?.close();await pool.end();
}
console.log('Saved '+artifact+' ('+runs.length+' actual executions)');
if(runs.some(r=>r.execution.error&&r.execution.errorKind!=='model_output'))process.exitCode=1;
if(args.includes('--assert')&&(!report.complete||runs.length!==report.plannedPairs*2||runs.some(r=>!r.evaluation.passed)))process.exitCode=1;
