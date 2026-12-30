import {chromium} from 'playwright';
const out='/tmp/opencode/act03-verify';
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-webgl','--ignore-gpu-blocklist','--disable-audio-output']});
const p=await b.newPage({viewport:{width:1440,height:900}});
await p.goto('http://127.0.0.1:4173/?testMode=1&act=surface-sky&lang=en&depth=L2',{waitUntil:'domcontentloaded'});
await p.waitForFunction(()=>window.__EPHEMERIS_AUDIT__?.ready===true,{timeout:60000});
await p.waitForTimeout(3500);
await p.getByTestId('quiet-primary-cta').click().catch(()=>{});
await p.getByTestId('hud-expand-button').click();
await p.getByTestId('era-event-stable-basin').click();
await p.waitForTimeout(3000);
await p.keyboard.press('h'); await p.waitForTimeout(800);
await p.screenshot({path:`${out}/stable-presentation.png`});
for(const [name,dth,dph] of [['left',-.65,0],['right',.65,0],['up',0,-.32],['down',0,.32],['farleft',-.9,0],['farright',.9,0]]){
  await p.evaluate(([a,c])=>window.__EPHEMERIS_CAMERA_ORBIT__(a,c),[dth,dph]);
  await p.waitForTimeout(900);
  await p.screenshot({path:`${out}/orbit-${name}.png`});
  console.log(name, await p.evaluate(()=>window.__EPHEMERIS_OBS__().camera));
}
await b.close();
