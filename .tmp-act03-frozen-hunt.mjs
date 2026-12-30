import {chromium} from 'playwright';
const out='/tmp/opencode/act03-verify';
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-webgl','--ignore-gpu-blocklist','--disable-audio-output']});
const p=await b.newPage({viewport:{width:1440,height:900}});
await p.goto('http://127.0.0.1:4173/?testMode=1&act=surface-sky&lang=en&depth=L2',{waitUntil:'domcontentloaded'});
await p.waitForFunction(()=>window.__EPHEMERIS_AUDIT__?.ready===true,{timeout:60000});
await p.waitForTimeout(3000);
await p.getByTestId('quiet-primary-cta').click().catch(()=>{});
await p.getByTestId('hud-expand-button').click();
await p.getByTestId('era-event-dual-sun-scorch').click();
await p.keyboard.press('h');
const audit=()=>p.evaluate(()=>window.__EPHEMERIS_AUDIT__?.diagnostics?.metrics ?? null);
const st=Date.now(); let m, seen=[];
while(Date.now()-st<190000){
 m=await audit(); const e=m?.era; if(!seen.includes(e)) seen.push(e);
 if(e==='frozen'){ await p.waitForTimeout(2500); await p.screenshot({path:`${out}/frozen-natural.png`}); console.log('FOUND',JSON.stringify({m,elapsed:Date.now()-st,seen})); await b.close(); process.exit(0); }
 await p.waitForTimeout(2000);
}
await p.screenshot({path:`${out}/frozen-timeout.png`});
console.log('TIMEOUT',JSON.stringify({m,elapsed:Date.now()-st,seen}));
await b.close();
