import { chromium } from 'playwright';
const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-webgl','--ignore-gpu-blocklist','--disable-audio-output']
});
const page = await browser.newPage({viewport:{width:1440,height:900}});
const errors=[];
page.on('pageerror', e=>errors.push('pageerror:'+e.message));
page.on('console', m=>{ if(m.type()==='error') errors.push('console:'+m.text()); });
await page.goto('http://127.0.0.1:4173/?testMode=1&act=surface-sky&lang=en&depth=L2&clean=1', {waitUntil:'domcontentloaded', timeout:30000});
await page.waitForTimeout(8000);
await page.screenshot({path:'/tmp/opencode/act03-verify/initial.png'});
const state = await page.evaluate(() => ({
  title: document.title,
  canvas: !!document.querySelector('canvas'),
  audit: window.__EPHEMERIS_OBS__ ? window.__EPHEMERIS_OBS__() : null,
  auditGlobal: window.__EPHEMERIS_AUDIT__ ?? null,
  testIds: [...document.querySelectorAll('[data-testid]')].map(e=>e.getAttribute('data-testid')).slice(0,160),
  bodyText: document.body.innerText.slice(0,3000),
}));
console.log(JSON.stringify({state,errors},null,2));
await browser.close();
