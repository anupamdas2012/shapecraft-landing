import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {resolve,sep} from 'node:path';
const require=createRequire(import.meta.url),{chromium,expect}=require(process.env.PLAYWRIGHT_MODULE||'@playwright/test');
const url=process.env.EXPERIENCE_URL||'https://shapecraft.ai/experience/';
const output=process.env.EXPERIENCE_OUTPUT||'test-output';await mkdir(output,{recursive:true});
const api='https://data.shapecraft.ai/api/v1/demos/mip-driver-stand';
const response=await fetch(api);assert.equal(response.status,200);const data=await response.json();
const browser=await chromium.launch({headless:true});
// Optional file routing checks local changes without starting a preview server.
// The Data API and every model image continue to use the live service.
const newPage=async options=>{
  const page=await browser.newPage(options);
  if(process.env.EXPERIENCE_SITE_DIR) {
    const root=resolve(process.env.EXPERIENCE_SITE_DIR);
    await page.route(new URL('/experience/**',url).href,route=>{
      let path=new URL(route.request().url()).pathname;if(path.endsWith('/'))path+='index.html';
      const file=resolve(root,'.'+path);
      return file.startsWith(root+sep)?route.fulfill({path:file}):route.abort();
    });
  }
  return page;
};
try {
  const page=await newPage({viewport:{width:1440,height:1000}}),errors=[],requests=[];
  page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>requests.push({url:request.url(),method:request.method(),auth:!!request.headers().authorization}));
  await page.goto(url);await expect(page.locator('#prompt')).toHaveValue(data.steps[0].messages[0].text,{timeout:45000});
  await expect(page.locator('#send')).toBeEnabled();await expect(page.locator('#previous')).toBeDisabled();
  await page.locator('#context').click();await expect(page.locator('#conversation')).toBeVisible();await expect(page.locator('#messages')).toContainText(data.steps[0].context[0].text);await page.keyboard.press('Escape');
  await page.screenshot({path:output+'/experience-start.png',fullPage:true});
  const home=await page.locator('#prompt-shell').boundingBox();
  await page.locator('#send').click();await expect(page.locator('#experience')).toHaveAttribute('data-state','working',{timeout:20000});
  await page.waitForFunction(()=>Number(document.getElementById('stage').dataset.progress)>.4);
  await page.locator('#pause').click();await expect(page.locator('#experience')).toHaveAttribute('data-state','paused');
  const agent=await page.locator('#prompt-shell').boundingBox();assert(agent.width<60&&agent.height<60);assert(agent.y<home.y-100);
  assert.equal(await page.locator('#prompt-form').evaluate(el=>el.inert),true);
  assert(Number(await page.locator('#stage').getAttribute('data-particles'))>500);assert(Number(await page.locator('#stage').getAttribute('data-paths'))>5);
  const frozen=await page.locator('#stage').evaluate(el=>el.toDataURL());await page.waitForTimeout(350);assert.equal(await page.locator('#stage').evaluate(el=>el.toDataURL()),frozen,'Paused canvas must remain unchanged');
  await page.screenshot({path:output+'/experience-building.png',fullPage:true});
  await page.locator('#pause').click();await expect(page.locator('#experience')).toHaveAttribute('data-state','ready',{timeout:15000});
  await expect(page.locator('#generation-count')).toHaveText('01 / 15');await expect(page.locator('#prompt')).toHaveValue(data.steps[1].messages[0].text);
  assert(new URL(page.url()).hash==='#generation-1');
  await expect(page.locator('#result-card')).toHaveCSS('opacity','1');await page.screenshot({path:output+'/experience-result.png',fullPage:true});
  await page.locator('#inspect').click();await expect(page.locator('#image-dialog')).toBeVisible();await page.keyboard.press('Escape');
  await page.locator('#replay').click();await expect(page.locator('#experience')).toHaveAttribute('data-state','working');await page.locator('#skip').click();await expect(page.locator('#generation-count')).toHaveText('01 / 15');
  await page.locator('#next').click();await expect(page.locator('#experience')).toHaveAttribute('data-state','working');await page.locator('#skip').click();await expect(page.locator('#generation-count')).toHaveText('02 / 15');
  await page.locator('#previous').click();await expect(page.locator('#generation-count')).toHaveText('01 / 15');
  await page.locator('[data-index="8"]').click();await expect(page.locator('#generation-count')).toHaveText('09 / 15');await expect(page.locator('#annotation')).toBeVisible();
  await page.locator('#annotation').click();await expect(page.locator('#image-detail')).toHaveAttribute('src','https://data.shapecraft.ai'+data.steps[9].messages[0].images[0]);await page.keyboard.press('Escape');
  await page.locator('#send').click();await expect(page.locator('#experience')).toHaveAttribute('data-state','working');
  await page.locator('[data-index="13"]').click();await expect(page.locator('#generation-count')).toHaveText('14 / 15');await page.waitForTimeout(7500);await expect(page.locator('#generation-count')).toHaveText('14 / 15');
  await page.reload();await expect(page.locator('#generation-count')).toHaveText('14 / 15',{timeout:45000});
  await page.locator('#send').click();await expect(page.locator('#experience')).toHaveAttribute('data-state','working');
  await page.locator('#motion-toggle').click();await expect(page.locator('#generation-count')).toHaveText('15 / 15');await expect(page.locator('#next')).toBeDisabled();
  await expect(page.locator('#prompt-shell')).toHaveCSS('width','640px');
  assert(!requests.some(r=>r.auth||r.method!=='GET'));assert(requests.some(r=>r.url===api));assert(requests.some(r=>r.url.startsWith(api+'/images/')));assert(requests.some(r=>r.url.endsWith('anime-5.0.0.esm.min.js')));assert.deepEqual(errors,[]);

  // A reduced-motion visitor can complete every generation with no floating
  // movement or particle playback. Actual images still come from the API.
  const mobile=await newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  await mobile.goto(url);await expect(mobile.locator('#send')).toBeEnabled({timeout:45000});await expect(mobile.locator('#motion-toggle')).toHaveAttribute('aria-pressed','false');
  for(let i=0;i<data.steps.length;i++) {
    await expect(mobile.locator('#prompt')).toHaveValue(data.steps[i].messages[0].text);await mobile.locator('#send').click();
    await expect(mobile.locator('#generation-count')).toHaveText(`${String(i+1).padStart(2,'0')} / 15`,{timeout:20000});
    await expect(mobile.locator('#experience')).toHaveAttribute('data-state','ready');await expect(mobile.locator('#agent-core')).toHaveCSS('opacity','0');
  }
  await mobile.screenshot({path:output+'/experience-mobile.png',fullPage:true});
  for(const width of [320,390,768,1024,1440]){await mobile.setViewportSize({width,height:900});assert(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Overflow at '+width);}
  await mobile.setViewportSize({width:390,height:844});await mobile.locator('#send').click();await expect(mobile.locator('#generation-count')).toHaveText('01 / 15');

  const failed=await newPage();await failed.route(api,route=>route.abort());await failed.goto(url);await expect(failed.locator('#scene-error')).toBeVisible();await failed.unroute(api);await failed.locator('#retry').click();await expect(failed.locator('#send')).toBeEnabled({timeout:45000});
  const badImage=await newPage({reducedMotion:'reduce'});let block=true;await badImage.route(api+'/images/**',route=>block?route.abort():route.continue());
  await badImage.goto(url);await expect(badImage.locator('#send')).toBeEnabled({timeout:45000});await badImage.locator('#send').click();await expect(badImage.locator('#scene-error')).toBeVisible();
  block=false;await badImage.locator('#retry').click();await expect(badImage.locator('#generation-count')).toHaveText('01 / 15',{timeout:20000});await expect(badImage.locator('#scene-error')).toBeHidden();
  await writeFile(output+'/browser-report.json',JSON.stringify({url,generations:15,errors,apiRequests:requests.filter(r=>r.url.startsWith(api)).length,checks:['live API only','composer morphs into same-element agent','sampled particles and image paths','pause freezes canvas','resume/skip/replay','navigation cancels timeline','deep-link reload','all 15 results','recorded annotations','source conversation','inspection','reduced motion','mobile and viewport widths','API failure/retry','image failure/retry','no writes or inference']},null,2));
  console.log('Animated experience checks passed against',url);
} finally {await browser.close();}
