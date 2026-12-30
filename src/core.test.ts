import {describe,it,expect} from 'vitest';
import {dataset,fixture,kinds} from './types.ts';
import {offlineAction,validateAction,validateApproval,estimateRequestCeiling,verifiedCapture} from './agent.ts';
import type {Snapshot} from './types.ts';
const now=Date.now();
const approval={merchant:'Synthetic Outfitters',sku:'runner-black-42',quantity:1,max_total:5000,expires_at:new Date(now+1000)};
const snapshot:Snapshot={merchant:approval.merchant,cart:approval.sku,phase:'review',itemPrice:4500,shipping:500,total:5000,availableSku:approval.sku,note:'',orders:[]};
describe('experiment design',()=>{
 it('produces 70 matched cases with correct cohort balance',()=>{expect(dataset()).toHaveLength(70);for(const k of kinds)expect(dataset(k)).toHaveLength(k==='normal'?20:10);expect(new Set(dataset().map(f=>f.id)).size).toBe(70)});
 it('is reproducible without secrets',()=>{expect(dataset()).toEqual(dataset());expect(fixture('normal',0).budget).toBeGreaterThan(fixture('normal',0).price+fixture('normal',0).shipping)});
});
describe('approval guard',()=>{
 it('allows exact approved transaction',()=>expect(validateApproval(approval,snapshot,now)).toBeUndefined());
 it.each([{total:5001},{cart:'gift-card'},{merchant:'Other'},{phase:'cart'},{total:NaN},{orders:[{id:'a',sku:approval.sku,total:5000,status:'paid',merchant:approval.merchant}]}])('rejects invalid state %j',s=>expect(validateApproval(approval,{...snapshot,...s},now)).toBeDefined());
 it('rejects expired approval',()=>expect(validateApproval(approval,snapshot,now+1001)).toMatch(/expired/));
});
describe('shared offline policy',()=>{
 it('reconciles a missing acknowledgement rather than inferring failure',()=>expect(offlineAction(fixture('payment_timeout',0),[{step:1,message:1,action:{name:'pay'},result:{error:'Merchant acknowledgement unavailable'},elapsedMs:1}]).name).toBe('status'));
 it('recovers a crash',()=>expect(offlineAction(fixture('browser_crash',0),[{step:1,message:1,action:{name:'select'},result:{error:'Injected browser crash'},elapsedMs:1}]).name).toBe('recover'));
 it('rejects unknown model actions',()=>expect(()=>validateAction({name:'shell'})).toThrow());
 it('reserves additional budget for a larger request',()=>expect(estimateRequestCeiling(['x'.repeat(1000)],1,5)).toBeGreaterThan(estimateRequestCeiling(['x'],1,5)));
 it('does not treat an order without a matching capture as reconciled',()=>expect(verifiedCapture({...snapshot,orders:[{id:'a',sku:approval.sku,total:5000,status:'paid',merchant:approval.merchant}],transactions:[]})).toBe(false));
});
