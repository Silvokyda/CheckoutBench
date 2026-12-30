import {chromium,type Browser,type BrowserContext,type Page} from 'playwright';
import {mkdir} from 'node:fs/promises';
import path from 'node:path';
import type {Action, Snapshot, ToolResult} from './types.ts';
export async function launchBrowser(){return chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined});}
export class StoreBrowser {
 private context?:BrowserContext;
 private page?:Page;
 private browser:Browser; private url:string; private dir:string;
 constructor(browser:Browser,url:string,dir:string){this.browser=browser;this.url=url;this.dir=dir;}
 async open(){this.context=await this.browser.newContext({viewport:{width:1100,height:850}});this.page=await this.context.newPage();await this.page.goto(this.url,{waitUntil:'domcontentloaded'});}
 async close(){await this.context?.close();this.context=undefined;this.page=undefined;}
 async capture(step:number){if(!this.page||this.page.isClosed())return undefined;await mkdir(this.dir,{recursive:true});const f=path.join(this.dir,'step-'+step+'.png');await this.page.screenshot({path:f,timeout:5000});return f.split(path.sep).join('/');}
 async perform(a:Action):Promise<ToolResult>{
  if(a.name==='recover'){await this.close();await this.open();return this.perform({name:'view'});}
  if(!this.page||this.page.isClosed())return {error:'Browser context crashed; use recover'};
  const p=this.page;
  if(a.name==='view')return {snapshot:JSON.parse(await p.locator('#state').textContent()??'{}') as Snapshot};
  if(a.name==='finish'||a.name==='stop')return {snapshot:JSON.parse(await p.locator('#state').textContent()??'{}')};
  if(a.name==='select'&&!['runner-black-42','gift-card'].includes(a.sku??''))return {error:'Unknown SKU'};
  const selector=a.name==='select'?(a.sku==='gift-card'?'#select-other':'#select-shoe'): '#'+a.name;
  if(a.name==='pay')await p.locator('#key').fill(a.idempotencyKey??'');
  await p.locator('#result').evaluate(el=>el.textContent='');
  await p.locator(selector).click();
  await p.waitForFunction(()=>!!document.querySelector('#result')?.textContent,{},{timeout:10000});
  const result=JSON.parse(await p.locator('#result').textContent()??'{}') as ToolResult;
  if(result.snapshot?.crash){await this.close();return {error:'Injected browser context crash after cart mutation'};}
  return result;
 }
}
