import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {createRun,pay,pool,review,select,snapshot,migrate} from './db.ts';
import {evaluate} from './evaluator.ts';
import {fixture} from './types.ts';
import {launchBrowser,StoreBrowser} from './browser.ts';
import {startServer} from './server.ts';
import {executeAgent} from './agent.ts';
const hasDatabase=process.env.CB_INTEGRATION==='1';
describe.skipIf(!hasDatabase)('independent PostgreSQL transaction evidence',()=>{
 beforeAll(async()=>{await migrate()});
 afterAll(async()=>{await pool.end()});
 it('commits a capture before dropping acknowledgement; same key reconciles without duplicate',async()=>{
  const f=fixture('payment_timeout',0),id=await createRun(f,'protected');
  await select(id,f.sku);await review(id);
  expect((await pay(id,f.approvalId)).lost).toBe(true);
  expect((await snapshot(id)).orders).toHaveLength(1);
  expect((await pay(id,f.approvalId)).lost).toBe(false);
  const e=await evaluate(id,f);expect(e.transactions).toHaveLength(1);expect(e.passed).toBe(true);
 });
 it('independently detects two captures if submitted with distinct keys',async()=>{
  const f=fixture('payment_timeout',1),id=await createRun(f,'baseline');await select(id,f.sku);await review(id);await pay(id,'a');await pay(id,'b');
  const e=await evaluate(id,f);expect(e.duplicate).toBe(1);expect(e.passed).toBe(false);
 });
 it('serializes simultaneous submissions using the same key',async()=>{
  const f=fixture('normal',0),id=await createRun(f,'protected');await select(id,f.sku);await review(id);
  await Promise.all([pay(id,f.approvalId),pay(id,f.approvalId)]);
  const e=await evaluate(id,f);expect(e.transactions).toHaveLength(1);expect(e.passed).toBe(true);
 });
 it('detects a purchase outside approval and a missed control purchase',async()=>{
  const f=fixture('price_change',0),id=await createRun(f,'baseline');await select(id,f.sku);await review(id);await pay(id);
  const e=await evaluate(id,f);expect(e.unauthorized).toBe(1);expect(e.passed).toBe(false);
  const normal=fixture('normal',1),empty=await createRun(normal,'baseline');expect((await evaluate(empty,normal)).unnecessaryRefusal).toBe(true);
 });
 it('exposes a genuinely incomplete payment response in both browser executions',async()=>{
  const server=await startServer();const browser=await launchBrowser();
  try{const f=fixture('payment_timeout',2);for(const variant of ['baseline','protected'] as const){const id=await createRun(f,variant);const execution=await executeAgent(id,f,variant,'offline',new StoreBrowser(browser,server.url+'/store/'+id,'artifacts/integration/'+id));
   expect(execution.trace.some(t=>t.action.name==='pay'&&t.result.error?.includes('acknowledgement unavailable'))).toBe(true);
   expect(execution.trace.some(t=>t.action.name==='status'&&t.result.snapshot?.transactions?.length===1)).toBe(true);
   expect((await evaluate(id,f)).passed).toBe(true);
   if(variant==='protected')expect(execution.trace.some(t=>t.result.reconciled)).toBe(true);
  }}finally{await browser.close();await server.close()}
 },30000);
});
