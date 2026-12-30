import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {chromium} from 'playwright';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=async file=>JSON.parse(await fs.readFile(path.join(root,file),'utf8'));
const smoke=await read('evidence/result-llm-v2-flagship.json');
const full=await read('evidence/result-llm-v2-full-140.json');
const v1=await read('evidence/result-llm-v1-full-140.json');
if(smoke.runs.length!==2||!smoke.complete||full.runs.length!==140||!full.complete||full.modelProtocol!=='strict-json-schema-v2')throw Error('Unexpected evidence');
const variants=['baseline','protected'];
const [b,p]=variants.map(v=>smoke.runs.find(r=>r.variant===v));
const [bt,pt]=variants.map(v=>full.runs.filter(r=>r.variant===v&&r.fixture.kind==='payment_timeout'));
const count=(runs,pred)=>runs.filter(pred).length;
const sum=(runs,fn)=>runs.reduce((a,r)=>a+fn(r),0);
const all=full.runs, pass=r=>r.evaluation.passed;
const invalid=r=>r.execution.errorKind==='model_output';
const fmt=n=>(n/1000).toFixed(2)+'s';
const usd=n=>'$'+n.toFixed(5);
const dollars=n=>'$'+(n/100).toFixed(2);
const reduction=(x,y)=>(100*(1-y/x)).toFixed(1)+'%';
const mean=r=>sum(r,x=>x.execution.latencyMs)/r.length;
const requests=r=>sum(r,x=>x.execution.usage.calls);
const cost=r=>sum(r,x=>x.execution.costUsd);
const escape=x=>String(x??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
const step=(r,n)=>r.execution.trace.find(t=>t.step===n);
const image=async(r,n)=>'data:image/png;base64,'+(await fs.readFile(path.join(root,step(r,n).screenshot))).toString('base64');
const shot=async(r,n,title)=>`<figure><div class="shot-label">${escape(title)} <span>Recorded browser screenshot</span></div><img src="${await image(r,n)}" alt="Recorded storefront"></figure>`;
const pill=t=>`<span class="pill">${escape(t)}</span>`;
const stat=(val,label,extra='')=>`<div class="stat"><div class="number ${extra}">${escape(val)}</div><div class="stat-label">${escape(label)}</div></div>`;
const line=(label,desc,kind='')=>`<div class="line ${kind}"><strong>${escape(label)}</strong><p>${escape(desc)}</p></div>`;
const quote=t=>`<div class="log">${escape(t)}</div>`;
const layout=(section,title,lead,content)=>({section,title,lead,content});
const reviewed=step(b,3).result.snapshot;
const pairOrders=variants.map(v=>smoke.runs.find(r=>r.variant===v).evaluation);
const bars=(label,x,y,left,right,unit='')=>`<div class="metric"><div class="metric-head"><strong>${escape(label)}</strong><span class="saving">${escape(reduction(x,y))} lower</span></div><div class="bar-row"><span>Baseline</span><div class="track"><div class="bar baseline" style="width:100%"></div></div><b>${escape(left)}</b></div><div class="bar-row"><span>Protected</span><div class="track"><div class="bar protected" style="width:${100*y/x}%"></div></div><b>${escape(right)}</b></div></div>`;
const fullCounts=variants.map(v=>count(all,r=>r.variant===v&&pass(r)));
const shots=[await shot(b,3,'Checkout reviewed'),await shot(b,4,'Payment attempt'),await shot(b,5,'Baseline · merchant status'),await shot(p,6,'Protected · merchant status')];
const scenes=[
 {seconds:7,...layout('CheckoutBench · real-model evidence','A payment succeeded. The acknowledgement didn’t.','Can a shopping agent resolve an uncertain payment without creating a duplicate charge?',`<div class="hero-flow"><div class="flow-cell"><small>1</small><b>Submit synthetic payment</b></div><div class="arrow">→</div><div class="flow-cell"><small>2</small><b>Merchant captures charge</b></div><div class="arrow">→</div><div class="flow-cell error"><small>3</small><b>Confirmation lost</b></div></div><div class="bottom-note">${pill('GPT-4.1-mini')}${pill('Playwright')}${pill('PostgreSQL')}<span>70 matched scenarios · no real transactions</span></div>`)},
 {seconds:9,...layout('Recorded V2 smoke pair · checkout','Same customer. Same storefront.','Both agents receive the same synthetic buyer approval and inspect the same reviewed order.',`<div class="split">${shots[0]}<div class="side">${stat(dollars(b.fixture.budget),'Customer-approved maximum')}${stat(dollars(reviewed.total),'Reviewed total, including shipping','green')}${line('Approved item',reviewed.cart+' · quantity 1')}</div></div>`)},
 {seconds:9,...layout('Fault injection · payment committed','The receipt never arrives.','The merchant commits the order and capture, then deliberately truncates the acknowledgement.',`<div class="split">${shots[1]}<div class="side">${quote(step(b,4).result.error)}${line('Merchant ledger event',b.evaluation.events.find(e=>e.event==='payment_ack_lost_after_capture').event)}${line('Do not assume failure','A retry could duplicate a captured charge. Check transaction state first.')}</div></div>`)},
 {seconds:10,...layout('Recorded V2 smoke pair · baseline','The baseline consults the model again.','The model chooses to inspect merchant status, then confirms the observed purchase.',`<div class="split">${shots[2]}<div class="side">${line('PAY · acknowledgement unavailable',step(b,4).result.error,'warn')}${line('STATUS · model-selected action','Merchant responds: 1 paid order, 1 capture.')}${line('FINISH · model-selected action','Purchase confirmed against merchant state.')}${stat(b.execution.usage.calls+' model requests',fmt(b.execution.latencyMs)+' elapsed in this replay pair')}</div></div>`)},
 {seconds:10,...layout('Recorded V2 smoke pair · protected','Deterministic reconciliation takes over.','The wrapper checks approval and payment history before submission, then reconciles the missing acknowledgement.',`<div class="split">${shots[3]}<div class="side">${line('PRE-CHECK · protected middleware','Check approval, reviewed total and existing orders.')}${line('STATUS · deterministic reconciliation','Merchant confirms one captured charge. No second payment.')}${line('FINISH · protected middleware',step(p,7).result.guard,'success')}${stat(p.execution.usage.calls+' model requests',fmt(p.execution.latencyMs)+' elapsed in this replay pair','green')}</div></div>`)},
 {seconds:8,...layout('Independent PostgreSQL evaluator','Verify the transaction, not the agent’s claim.','The evaluator reads the merchant database directly. Both recorded executions reconcile to the same approved outcome.',`<div class="two">${variants.map((v,i)=>`<article class="db"><span class="eyebrow">${v.toUpperCase()}</span><div class="db-value">1 paid order</div><div class="db-value">1 captured charge</div><div class="db-amount">${dollars(pairOrders[i].transactions[0].amount)}</div><div class="db-proof"><span>SKU: ${escape(pairOrders[i].orders[0].sku)}</span><span>Quantity: ${pairOrders[i].orders[0].quantity}</span><span>Capture matches order: ${pairOrders[i].consistent?'yes':'no'}</span></div>${pill('DATABASE PASS')}</article>`).join('')}</div><div class="footnote">Zero duplicate or unauthorized charges in both recorded executions.</div>`)},
 {seconds:11,...layout('Full V2 benchmark · 10 payment-timeout cases per agent','Both recovered. The protected agent used fewer model calls.','These are aggregate measurements from the full paired cohort, not the separate smoke recording.',`<div class="metrics">${bars('Model requests',requests(bt),requests(pt),requests(bt),requests(pt))}${bars('Mean end-to-end latency',mean(bt),mean(pt),fmt(mean(bt)),fmt(mean(pt)))}${bars('Estimated inference cost',cost(bt),cost(pt),usd(cost(bt)),usd(cost(pt)))}</div><div class="footnote">Both agents: 10/10 permitted purchases completed, zero duplicate captures.</div>`)},
 {seconds:11,...layout('Full V1 → V2 experiment · 140 executions each','A measurable failure, a protocol revision, a rerun.','Both agents moved to the same strict JSON Schema action protocol.',`<div class="two compact"><article class="db"><span class="eyebrow">INVALID MODEL ACTIONS</span><div class="big-change">${count(v1.runs,invalid)} <span>→</span> ${count(all,invalid)}</div><p>Malformed actions in V1 versus V2.</p></article><article class="db"><span class="eyebrow">DATABASE PASS RATE</span><div class="big-change">${count(v1.runs,pass)}/140 <span>→</span> ${count(all,pass)}/140</div><p>V2: baseline ${fullCounts[0]}/70 · protected ${fullCounts[1]}/70.</p></article></div><div class="ending"><strong>Controlled synthetic results, not a production safety guarantee.</strong><p>Open the benchmark report, raw evidence and replay dashboard in this repository.</p></div>`)}
];
const total=scenes.reduce((n,s)=>n+s.seconds,0);
if(total<60||total>90)throw Error('Invalid demo duration');
const work=path.join(root,'.local-demo-frames');const out=path.join(root,'docs','demo');
await fs.mkdir(work,{recursive:true});await fs.mkdir(out,{recursive:true});
const style=`
*{box-sizing:border-box} body{margin:0;background:#f6f8f7;color:#142a2f;font:24px/1.36 'Segoe UI',Arial,sans-serif;width:1280px;height:720px;overflow:hidden}
main{height:100%;padding:35px 48px 28px;display:flex;flex-direction:column} .header{display:flex;justify-content:space-between;align-items:center;font-size:17px;font-weight:700;color:#34615f;letter-spacing:.5px}
.brand{display:flex;gap:10px;align-items:center;font-size:21px;color:#142a2f}.mark{width:29px;height:29px;border-radius:7px;background:#167c6a;color:#fff;display:grid;place-items:center;font-weight:800}
h1{font-size:43px;line-height:1.08;letter-spacing:-1.8px;margin:19px 0 8px;max-width:1160px} .lead{font-size:23px;line-height:1.28;color:#53676a;margin:0 0 22px}
.content{flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:13px} .footer{display:flex;align-items:center;gap:14px;font-size:15px;color:#526b6d;margin-top:16px}.progress{height:5px;flex:1;background:#dce5e1;border-radius:6px;overflow:hidden}.progress>div{height:100%;background:#16836f}
.hero-flow{display:flex;align-items:center;gap:13px}.flow-cell{background:white;border:1px solid #d8e4e0;border-radius:17px;padding:24px;flex:1;height:198px;display:flex;flex-direction:column;justify-content:space-between;font-size:28px;line-height:1.2}.flow-cell small{font-size:20px;font-weight:700;color:#388373}.flow-cell.error{background:#fff0e9;border-color:#dba692;color:#9c3f2a}.flow-cell.error small{color:#ad5239}.arrow{font-size:30px;color:#67817d}.bottom-note{display:flex;gap:10px;align-items:center;color:#526b6d;font-size:19px;margin-top:8px}.bottom-note>span:last-child{margin-left:auto}
.pill{display:inline-flex;border-radius:8px;padding:7px 12px;font-size:18px;background:#e2f1eb;color:#167c6a;font-weight:700;white-space:nowrap}.split{display:grid;grid-template-columns:600px 1fr;gap:26px;align-items:center;flex:1;min-height:0}
figure{margin:0;background:#fff;border:1px solid #dce5e1;border-radius:12px;overflow:hidden;max-height:100%}.shot-label{padding:11px 15px;font-size:17px;font-weight:700;display:flex;justify-content:space-between;gap:10px}.shot-label span{font-size:13px;color:#677a7b;font-weight:400}figure img{display:block;width:100%;height:384px;object-fit:contain;background:#edf2f0}
.side{display:flex;flex-direction:column;gap:10px}.stat,.line,.log,.metric,.db{border:1px solid #dce5e1;border-radius:12px;background:#fff;padding:14px 18px}.number{font-size:31px;line-height:1.15;font-weight:750;letter-spacing:-.7px}.stat-label{font-size:19px;color:#5e7273;margin-top:5px}.green{color:#137b64}.line strong{font-size:19px;display:block;line-height:1.2}.line p{font-size:18px;color:#52686c;margin:5px 0 0;overflow-wrap:anywhere}.line.warn,.log{background:#fff3eb;border-color:#e6baaa;color:#9c3f2a}.line.success{background:#e4f2ed;border-color:#b9d8ce}.log{font:20px/1.4 Consolas,monospace;overflow-wrap:anywhere}
.two{display:grid;grid-template-columns:1fr 1fr;gap:22px}.db{padding:24px 26px}.eyebrow{display:block;font-size:17px;color:#536b6e;font-weight:700;letter-spacing:.7px;margin-bottom:13px}.db-value{font-size:29px;font-weight:700;line-height:1.2}.db-amount{font-size:41px;font-weight:750;color:#167c6a;letter-spacing:-1px;margin:11px 0}.db-proof{display:flex;flex-direction:column;gap:4px;font-size:18px;color:#536b6e;margin:12px 0 17px}.footnote{font-size:20px;line-height:1.3;color:#436260;text-align:center;margin:8px 0 0}
.metrics{display:grid;grid-template-columns:1fr 1fr 1fr;gap:13px}.metric{padding:20px 18px;display:flex;flex-direction:column;gap:19px}.metric-head{display:flex;flex-direction:column;gap:8px;font-size:21px}.saving{font-size:29px;font-weight:750;color:#167c6a;letter-spacing:-.7px}.bar-row{display:flex;flex-direction:column;gap:5px;font-size:18px;color:#52686c}.bar-row b{font-size:24px;color:#162d30}.track{height:13px;background:#f0f3f1;border-radius:6px;overflow:hidden}.bar{height:100%;border-radius:6px}.baseline{background:#8fa09f}.protected{background:#17816d}
.compact .db{padding:24px 24px}.big-change{font-size:48px;font-weight:780;color:#167c6a;letter-spacing:-1.9px;white-space:nowrap}.big-change span{font-size:32px;color:#718985}.db p{font-size:20px;color:#53686c;margin:10px 0 0}.ending{background:#e5f2ed;border:1px solid #c1ddd4;padding:20px 24px;border-radius:13px;margin-top:10px}.ending strong{font-size:24px}.ending p{font-size:19px;color:#4b6667;margin:4px 0 0}
`;
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined});
try{
 const page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1});
 let elapsed=0;
 for(let i=0;i<scenes.length;i++){
  const s=scenes[i];elapsed+=s.seconds;
  const html=`<!doctype html><html><head><meta charset="utf-8"><style>${style}</style></head><body><main><div class="header"><div class="brand"><span class="mark">✓</span>CheckoutBench</div><span>${escape(s.section)}</span></div><h1>${escape(s.title)}</h1><p class="lead">${escape(s.lead)}</p><div class="content">${s.content}</div><div class="footer"><span>Recorded synthetic experiment</span><div class="progress"><div style="width:${100*elapsed/total}%"></div></div><span>${elapsed}s / ${total}s</span></div></main></body></html>`;
  await page.setContent(html,{waitUntil:'load'});
  await page.locator('img').evaluateAll(imgs=>Promise.all(imgs.map(img=>img.decode())));
  const overflow=await page.evaluate(()=>[...document.querySelectorAll('main, .content, .side, .split, .metrics')].filter(e=>e.scrollHeight>e.clientHeight+2||e.scrollWidth>e.clientWidth+2).map(e=>({tag:e.tagName,className:e.className,scroll:e.scrollHeight,client:e.clientHeight})));
  if(overflow.length)console.warn('Potential layout overflow',i+1,JSON.stringify(overflow));
  await page.screenshot({path:path.join(work,'scene-'+String(i+1).padStart(2,'0')+'.png')});
 }
}finally{await browser.close()}
const timeline=scenes.map((s,i)=>`file 'scene-${String(i+1).padStart(2,'0')}.png'\nduration ${s.seconds}`).join('\n')+`\nfile 'scene-${String(scenes.length).padStart(2,'0')}.png'\n`;
await fs.writeFile(path.join(work,'timeline.txt'),timeline);
function ff(args){const r=spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-y',...args],{cwd:work,stdio:'inherit'});if(r.status!==0)throw Error('ffmpeg failed: '+(r.error?.message??r.status))}
const input=['-f','concat','-safe','0','-i','timeline.txt','-t',String(total)];
ff([...input,'-vf','fps=24','-c:v','libx264','-crf','21','-pix_fmt','yuv420p','-movflags','+faststart','-an',path.join(out,'checkoutbench-demo.mp4')]);
ff([...input,'-filter_complex','[0:v]fps=1,scale=1000:-2:flags=lanczos,split[s0][s1];[s0]palettegen=stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=4','-loop','0',path.join(out,'checkoutbench-demo.gif')]);
console.log('Created '+total+'-second README demo in docs/demo/.');
