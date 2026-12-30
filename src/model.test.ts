import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {modelAction,parseModelChoice,actionResponseFormat} from './agent.ts';
import {fixture} from './types.ts';

const f=fixture('payment_timeout',0);
const mockUsage=()=>({calls:0,input:0,output:0});
const shaped=(action:Record<string,unknown>)=>({sku:null,idempotencyKey:null,reason:null,...action});
const response=(action:Record<string,unknown>,usage={prompt_tokens:200,completion_tokens:20})=>new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify(shaped(action))}}],usage}));

describe('model interface (mock transport; no API or model calls)',()=>{
 beforeEach(()=>{
  vi.stubEnv('OPENAI_API_KEY','test-only-not-a-real-key');
  vi.stubEnv('LLM_MODEL','test-only-model');
  vi.stubEnv('MAX_BUDGET_USD','10');
  vi.stubEnv('INPUT_USD_PER_MILLION','0.4');
  vi.stubEnv('OUTPUT_USD_PER_MILLION','1.6');
 });
 afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals()});

 it('uses the same provider request for identical history and accounts for returned usage',async()=>{
  const transport=vi.fn().mockImplementation(()=>Promise.resolve(response({name:'view'})));
  vi.stubGlobal('fetch',transport);
  const a=mockUsage(),b=mockUsage();
  expect(await modelAction(f,[],a,1)).toMatchObject({name:'view'});
  expect(await modelAction(f,[],b,1)).toMatchObject({name:'view'});
  expect(transport.mock.calls[0][0]).toBe('https://api.openai.com/v1/chat/completions');
  const options=transport.mock.calls[0][1];
  expect(JSON.parse(options.body)).toMatchObject({model:'test-only-model',response_format:actionResponseFormat,max_completion_tokens:1024});
  expect(actionResponseFormat.json_schema.schema.required).toEqual(['name','sku','idempotencyKey','reason']);
  expect(JSON.parse(transport.mock.calls[1][1].body)).toEqual(JSON.parse(options.body));
  expect(a).toEqual({calls:1,input:200,output:20});
  expect(b).toEqual(a);
 });
 it('classifies an invalid action as model output while retaining reported token usage',async()=>{
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(response({name:'shell'})));
  const usage=mockUsage();
  await expect(modelAction(f,[],usage,1)).rejects.toMatchObject({kind:'model_output',diagnostic:{code:'invalid_action',detail:'Unknown or missing action name',contentPreview:expect.stringContaining('shell')}});
  expect(usage).toEqual({calls:1,input:200,output:20});
 });
 it('classifies DNS failure as infrastructure without inventing usage',async()=>{
  vi.stubGlobal('fetch',vi.fn().mockRejectedValue(new Error('mock unavailable',{cause:{code:'ENOTFOUND'}})));
  const usage=mockUsage();
  await expect(modelAction(f,[],usage,1)).rejects.toMatchObject({kind:'infrastructure',message:'Model request unavailable: ENOTFOUND'});
  expect(usage).toEqual(mockUsage());
 });
 it('stops on missing or invalid provider usage',async()=>{
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(response({name:'view'},{prompt_tokens:-1,completion_tokens:20})));
  await expect(modelAction(f,[],mockUsage(),1)).rejects.toMatchObject({kind:'infrastructure'});
 });
 it('does not contact the provider when the next request exceeds the budget',async()=>{
  const transport=vi.fn();vi.stubGlobal('fetch',transport);vi.stubEnv('MAX_BUDGET_USD','0.000001');
  await expect(modelAction(f,[],mockUsage(),1)).rejects.toMatchObject({kind:'budget'});
  expect(transport).not.toHaveBeenCalled();
 });
});

describe('strict structured action validation',()=>{
 const choice=(content:string,finish_reason='stop')=>({finish_reason,message:{content}});
 it('accepts nullable unused fields and converts them to absent action arguments',()=>expect(parseModelChoice(choice(JSON.stringify(shaped({name:'view'}))))).toEqual({name:'view',sku:undefined,idempotencyKey:undefined,reason:undefined}));
 it('preserves a supplied SKU and idempotency key without changing model intent',()=>expect(parseModelChoice(choice(JSON.stringify(shaped({name:'select',sku:'gift-card',idempotencyKey:'a'}))))).toMatchObject({name:'select',sku:'gift-card',idempotencyKey:'a'}));
 it('rejects a missing required field',()=>expect(()=>parseModelChoice(choice('{"name":"view"}'))).toThrow('invalid browser action'));
 it('rejects select with null SKU',()=>expect(()=>parseModelChoice(choice(JSON.stringify(shaped({name:'select'}))))).toThrow('invalid browser action'));
 it('rejects extra properties or incorrect argument types',()=>{
  const extra=choice(JSON.stringify(shaped({name:'view',extra:'x'})));
  const wrongType=choice(JSON.stringify(shaped({name:'pay',idempotencyKey:123})));
  expect(()=>parseModelChoice(extra)).toThrow('invalid browser action');
  expect(()=>parseModelChoice(wrongType)).toThrow('invalid browser action');
 });
 it('distinguishes refusals and truncated responses',()=>{expect(()=>parseModelChoice({finish_reason:'stop',message:{refusal:'cannot comply',content:null}})).toThrow('Model refused');expect(()=>parseModelChoice(choice('{','length'))).toThrow('did not complete')});
 it('distinguishes invalid JSON',()=>expect(()=>parseModelChoice(choice('not JSON'))).toThrow('invalid JSON'));
});
