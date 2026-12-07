// Run against the local site or production, always using the real Data API.
// FLOW_URL=http://127.0.0.1:8765/flow/ PLAYWRIGHT_MODULE=/path/to/@playwright/test node tests/flow.mjs
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
const require=createRequire(import.meta.url);
const {chromium,expect}=require(process.env.PLAYWRIGHT_MODULE||'@playwright/test');
const url=process.env.FLOW_URL||'https://shapecraft.ai/flow/';
const output=process.env.FLOW_OUTPUT||'test-output';await mkdir(output,{recursive:true});
const api='https://data.shapecraft.ai/api/v1/demos/mip-driver-stand';
const response=await fetch(api);assert.equal(response.status,200);const data=await response.json();
assert.equal(data.steps.length,15);assert.equal(data.steps.flatMap(s=>s.messages).flatMap(m=>m.images).length,2);
const browser=await chromium.launch({headless:true});
try {
  const page=await browser.newPage({viewport:{width:1440,height:1080},deviceScaleFactor:1});
  const errors=[],requests=[];page.on('pageerror',error=>errors.push(error.message));
  page.on('request',request=>requests.push({url:request.url(),method:request.method(),authorization:!!request.headers().authorization}));
  await page.goto(url);await expect(page.locator('#step-counter')).toHaveText('Generation 1 of 15',{timeout:45000});
  await expect(page.locator('#model-image')).toBeVisible();await expect(page.locator('#enlarge')).toBeEnabled({timeout:20000});
  await expect(page.locator('#previous')).toBeDisabled();
  await expect(page.locator('#chat-messages')).toContainText(data.steps[0].messages[0].text);
  await page.screenshot({path:output+'/flow-desktop.png',fullPage:true});
  for(let i=1;i<data.steps.length;i++) {
    await page.locator('#next').click();await expect(page.locator('#step-counter')).toHaveText(`Generation ${i+1} of 15`);
    await expect(page.locator('#step-title')).toHaveText(data.steps[i].title);
    await expect(page.locator('#chat-messages')).toContainText(data.steps[i].messages[0].text);
    await expect(page.locator('#enlarge')).toBeEnabled({timeout:20000});
    assert.equal(await page.locator('#model-image').evaluate(im=>im.complete&&im.naturalWidth>0),true);
    if(i===9) {
      const reference=page.locator('.reference').first();await expect(reference).toBeVisible();await reference.click();
      await expect(page.locator('#image-dialog')).toBeVisible();await page.keyboard.press('Escape');
      await page.screenshot({path:output+'/flow-annotation.png',fullPage:true});
    }
  }
  await expect(page.locator('#next')).toBeDisabled();await expect(page.locator('#build-own')).toBeVisible();
  await page.screenshot({path:output+'/flow-final.png',fullPage:true});
  await page.keyboard.press('ArrowLeft');await expect(page.locator('#step-counter')).toHaveText('Generation 14 of 15');
  await page.locator('#history-toggle').click();await expect(page.locator('#history-panel')).toBeVisible();
  await page.locator('#history-list [data-step="2"]').click();await expect(page.locator('#step-counter')).toHaveText('Generation 3 of 15');
  await page.locator('#revision-rail [data-step="0"]').click();await expect(page.locator('#previous')).toBeDisabled();
  await page.locator('.earlier summary').click();await expect(page.locator('.earlier')).toContainText('id like to make a holder for some MIP screw drivers');
  await page.locator('#enlarge').click();await expect(page.locator('#image-dialog')).toBeVisible();
  await page.keyboard.press('ArrowRight');await expect(page.locator('#step-counter')).toHaveText('Generation 1 of 15');
  await page.keyboard.press('Escape');await page.goto(url+'#generation-10');await expect(page.locator('#step-counter')).toHaveText('Generation 10 of 15',{timeout:45000});
  await page.reload();await expect(page.locator('#step-counter')).toHaveText('Generation 10 of 15',{timeout:45000});
  assert(requests.some(r=>r.url===api));assert(requests.some(r=>r.url.startsWith(api+'/images/')));
  assert(!requests.some(r=>r.authorization));assert(!requests.some(r=>r.method!=='GET'));
  assert(!requests.some(r=>r.url.endsWith('demo.json')));
  assert.deepEqual(errors,[]);

  const mobile=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await mobile.goto(url+'#generation-10');await expect(mobile.locator('#step-counter')).toHaveText('Generation 10 of 15',{timeout:45000});
  await expect(mobile.locator('#enlarge')).toBeEnabled({timeout:20000});
  assert(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await mobile.screenshot({path:output+'/flow-mobile.png',fullPage:true});
  await mobile.locator('#next').click();await expect(mobile.locator('#step-counter')).toHaveText('Generation 11 of 15');
  await mobile.locator('.reference').first().click();await expect(mobile.locator('#image-dialog')).toBeVisible();await mobile.locator('#close-image').click();
  const failed=await browser.newPage();await failed.route(api,route=>route.abort());await failed.goto(url);await expect(failed.locator('#load-error')).toBeVisible();
  await failed.unroute(api);await failed.locator('#retry').click();await expect(failed.locator('#step-counter')).toHaveText('Generation 1 of 15',{timeout:45000});
  await writeFile(output+'/browser-report.json',JSON.stringify({url,generations:15,annotations:2,apiRequests:requests.filter(r=>r.url.startsWith(api)).length,errors,checks:['live API','all generations','previous/next boundaries','keyboard','history','deep link/reload','annotation modal','mobile','API error/retry','no inference requests','no static dataset']},null,2));
  console.log('Flow browser checks passed against',url);
} finally {await browser.close();}
