import { chromium } from 'playwright';
import fs from 'node:fs';
const out='/tmp/opencode/act03-verify';
fs.mkdirSync(out,{recursive:true});
const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-webgl','--ignore-gpu-blocklist','--disable-audio-output','--window-size=1440,900']});
const page=await browser.newPage({viewport:{width:1440,height:900}});
const errors=[]; page.on('pageerror',e=>errors.push('pageerror:'+e.message)); page.on('console',m=>{if(m.type()==='error')errors.push('console:'+m.text())});
const audit=()=>page.evaluate(()=>window.__EPHEMERIS_AUDIT__?.diagnostics?.metrics ?? null);
const canvasShot=async(name)=>{ await page.locator('[data-testid="observatory-canvas"]').screenshot({path:`${out}/${name}.png`}); };
const fullShot=async(name)=>{ await page.screenshot({path:`${out}/${name}.png`}); };
const eraText=()=>page.evaluate(()=>{
  const el=[...document.querySelectorAll('div')].find(d=>/Stable Era|Scorching Era|Frozen Era|Эра|寒冷|灼烧/i.test(d.textContent||'') && d.children.length<4);
  return el?.textContent?.trim().slice(0,160) ?? document.body.innerText.match(/Stable Era[^\n]*|Scorching Era[^\n]*|Frozen Era[^\n]*|Эра[^\n]*/)?.[0] ?? '';
});
const waitAudit=async(pred,timeout,label)=>{
  const start=Date.now(); let last=null;
  while(Date.now()-start<timeout){
    last=await audit();
    if(last && pred(last)) return {last,elapsed:Date.now()-start};
    await page.waitForTimeout(1000);
  }
  return {last,elapsed:Date.now()-start,timeout:true};
};
await page.goto('http://127.0.0.1:4173/?testMode=1&act=surface-sky&lang=en&depth=L2',{waitUntil:'domcontentloaded',timeout:30000});
await page.waitForSelector('[data-testid="observatory-canvas"]',{timeout:30000});
await page.waitForFunction(()=>window.__EPHEMERIS_AUDIT__?.ready===true,{timeout:60000});
await page.waitForTimeout(5000);
await fullShot('00-console-closed');
// Dismiss quiet entry if present, then open console.
const cta=page.getByTestId('quiet-primary-cta');
if(await cta.count()) await cta.click().catch(()=>{});
await page.getByTestId('hud-expand-button').click();
await page.waitForSelector('[data-testid="era-event-stable-basin"]',{timeout:20000});
await page.waitForTimeout(1000);
await fullShot('01-console-open');
const controls=await page.evaluate(()=>[...document.querySelectorAll('[data-testid^="era-event-"]')].map(e=>({id:e.getAttribute('data-testid'),text:e.innerText,cls:e.className})));
console.log('controls',JSON.stringify(controls));
// Stable era
await page.getByTestId('era-event-stable-basin').click();
await page.waitForTimeout(4500);
let m=await audit(); console.log('stable',JSON.stringify({m,eraText:await eraText()}));
await canvasShot('02-stable-basin');
// Dual sun scorch
await page.getByTestId('era-event-dual-sun-scorch').click();
let w=await waitAudit(x=>x.era==='scorching',60000,'scorch');
m=await audit(); console.log('scorch-wait',JSON.stringify({w,m,eraText:await eraText()}));
await page.waitForTimeout(2500);
await canvasShot('03-scorch-dual');
// Three flying stars / frozen
await page.getByTestId('era-event-three-flying-stars').click();
w=await waitAudit(x=>x.era==='frozen',45000,'frozen');
m=await audit(); console.log('frozen-wait',JSON.stringify({w,m,eraText:await eraText()}));
await page.waitForTimeout(2500);
await canvasShot('04-frozen-stars');
// Triple syzygy great rip; capture after warm-up and again later.
await page.getByTestId('era-event-triple-sun-syzygy').click();
await page.waitForTimeout(12000);
m=await audit(); console.log('syzygy-12s',JSON.stringify({m,eraText:await eraText()}));
await canvasShot('05-syzygy-12s');
await page.waitForTimeout(18000);
m=await audit(); console.log('syzygy-30s',JSON.stringify({m,eraText:await eraText()}));
await canvasShot('06-syzygy-30s');
await fullShot('07-syzygy-ui');
console.log('errors',JSON.stringify(errors));
await browser.close();
