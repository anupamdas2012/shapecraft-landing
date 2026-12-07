// Exercise the complete tour against the real, anonymous Data API.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url);
const {chromium,expect}=require(process.env.PLAYWRIGHT_MODULE||'@playwright/test');
const url=process.env.TOUR_URL||'https://shapecraft.ai/tour/';
const output=process.env.TOUR_OUTPUT||'test-output';await mkdir(output,{recursive:true});
const api='https://data.shapecraft.ai/api/v1/demos/mip-driver-stand';
const response=await fetch(api);assert.equal(response.status,200);const data=await response.json();
const keys=['describe','details','refine','fit','tray','annotate','measure','compact'],revisions=[null,1,2,3,5,10,14,15];
const browser=await chromium.launch({headless:true});
try {
  const page=await browser.newPage({viewport:{width:1440,height:1040}}),errors=[],requests=[];
  page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>requests.push({url:request.url(),method:request.method(),auth:!!request.headers().authorization}));
  await page.goto(url);await expect(page.locator('#prompt')).toHaveValue(data.steps[0].context[0].text,{timeout:45000});
  await expect(page.locator('#back')).toBeDisabled();await expect(page.locator('#composer')).toHaveClass(/is-target/);
  await page.screenshot({path:output+'/tour-start.png',fullPage:true});
  for(let i=0;i<keys.length;i++) {
    await expect(page.locator('#progress-label')).toHaveText(`Step ${i+1} of 8`);
    const step=revisions[i]?data.steps.find(s=>s.revision===revisions[i]):null;
    const messages=step?step.messages:data.steps[0].context;
    await expect(page.locator('#prompt')).toHaveValue(messages.find(m=>m.role==='user').text);
    await expect(page.locator('#continue')).toBeDisabled();
    if(i===5) {
      await expect(page.locator('#send')).toBeDisabled();await expect(page.locator('#annotate')).toHaveClass(/is-target/);
      await page.locator('#annotate').click();await expect(page.locator('#attached-reference')).toBeVisible();
      await expect(page.locator('#send')).toBeEnabled();await expect(page.locator('#enlarge')).toBeEnabled({timeout:20000});
      await page.locator('#open-reference').click();await expect(page.locator('#image-dialog')).toBeVisible();await page.keyboard.press('Escape');
      await page.screenshot({path:output+'/tour-annotation.png',fullPage:true});
    }
    await page.locator('#send').click();await expect(page.locator('#replay-status')).toBeVisible();
    if(i===1)await page.locator('#skip-replay').click();
    await expect(page.locator('#continue')).toBeEnabled({timeout:10000});
    await expect(page.locator('#chat-messages')).toContainText(messages.find(m=>m.role==='user').text);
    if(step){await expect(page.locator('#enlarge')).toBeEnabled({timeout:20000});await expect(page.locator('#model-image')).toHaveAttribute('alt',new RegExp(`Generation ${step.revision}:`));}
    if(i===1){await page.locator('#model-zoom').click();await expect(page.locator('#image-dialog')).toBeVisible();await page.keyboard.press('Escape');}
    if(i===2||i===6) {
      await page.locator('#before').click();await expect(page.locator('#before')).toHaveAttribute('aria-pressed','true');
      await expect(page.locator('#revision-label')).toHaveText(`Generation ${i===2?1:13} · Saved model`);
      await page.locator('#after').click();await expect(page.locator('#revision-label')).toHaveText(`Generation ${step.revision} · Saved model`);
    }
    if(i===2){await expect(page.locator('#enlarge')).toBeEnabled({timeout:20000});await page.screenshot({path:output+'/tour-compare.png',fullPage:true});}
    if(i===7){await expect(page.locator('.tour-complete-links')).toBeVisible();await page.screenshot({path:output+'/tour-complete.png',fullPage:true});}
    await page.locator('#send').click();
  }
  await expect(page.locator('#progress-label')).toHaveText('Step 1 of 8');assert.equal(await page.locator('.chapter.done').count(),0);
  // Changing steps during a replay must cancel the pending completion.
  await page.locator('#send').click();await page.locator('[data-chapter="6"]').click();
  await page.waitForTimeout(2500);await expect(page.locator('#progress-label')).toHaveText('Step 7 of 8');await expect(page.locator('#continue')).toBeDisabled();
  await expect(page.locator('#prompt')).toHaveValue(data.steps[13].messages[0].text);
  await page.goto(url+'#annotate');await expect(page.locator('#progress-label')).toHaveText('Step 6 of 8',{timeout:45000});await page.reload();await expect(page.locator('#send')).toBeDisabled();
  await page.locator('#back').click();await expect(page.locator('#progress-label')).toHaveText('Step 5 of 8');
  await page.locator('#replay-step').click();await expect(page.locator('#continue')).toBeDisabled();
  await page.locator('#tour-help').click();await expect(page.locator('#help-dialog')).toBeVisible();await page.keyboard.press('Escape');
  assert(requests.some(r=>r.url===api));assert(requests.some(r=>r.url.startsWith(api+'/images/')));assert(!requests.some(r=>r.auth||r.method!=='GET'));assert.deepEqual(errors,[]);

  const mobile=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  await mobile.goto(url+'#annotate');await expect(mobile.locator('#progress-label')).toHaveText('Step 6 of 8',{timeout:45000});
  await mobile.locator('#annotate').click();await expect(mobile.locator('#enlarge')).toBeEnabled({timeout:20000});
  assert(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await expect(mobile.locator('#mobile-guidance')).toBeVisible();
  await mobile.screenshot({path:output+'/tour-mobile.png',fullPage:true});
  await mobile.locator('#send').click();await expect(mobile.locator('#continue')).toBeEnabled();
  await mobile.locator('#send').click();await expect(mobile.locator('#progress-label')).toHaveText('Step 7 of 8');

  const failed=await browser.newPage();await failed.route(api,route=>route.abort());await failed.goto(url);await expect(failed.locator('#load-error')).toBeVisible();
  await failed.unroute(api);await failed.locator('#retry').click();await expect(failed.locator('#send')).toBeEnabled({timeout:45000});
  // Image failures have a working retry; they do not substitute a static model.
  const imagePage=await browser.newPage();let blocked=true;
  await imagePage.route(api+'/images/**',route=>blocked?route.abort():route.continue());await imagePage.goto(url+'#refine');
  await expect(imagePage.locator('#image-error')).toBeVisible({timeout:45000});blocked=false;await imagePage.locator('#retry-image').click();await expect(imagePage.locator('#enlarge')).toBeEnabled({timeout:20000});
  await writeFile(output+'/browser-report.json',JSON.stringify({url,steps:8,apiRequests:requests.filter(r=>r.url.startsWith(api)).length,errors,checks:['actual API prompts and images','eight interactive steps','contextual highlights','annotation attachment','model inspection','before/after','recorded playback','skip/cancellation','restart/back/replay','deep links/reload','mobile','reduced motion','API failure/retry','image failure/retry','GET-only requests']},null,2));
  console.log('Guided tour browser checks passed against',url);
} finally {await browser.close();}
