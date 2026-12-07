import {animate,createTimeline} from './vendor/anime-5.0.0.esm.min.js';
import {loadDemo,imageURL,markdown,element,duration} from './data.js';
import {Scene,loadSurface} from './scene.js';

const $=id=>document.getElementById(id),scene=new Scene($('stage'));
const media=matchMedia('(prefers-reduced-motion: reduce)');
let data=null,built=-1,requested=0,operation=0,phase='loading',timeline=null,cardAnimation=null,promptAnimation=null,motionEnabled=!media.matches;
let retryAction=null;
const motion={collapse:0,lift:0,trace:0,build:0,returning:0,form:1,orb:0};
const mix=(a,b,t)=>a+(b-a)*t;
const clamp=x=>Math.max(0,Math.min(1,x));
const pending=()=>Math.min(built+1,data.steps.length-1);
const busy=()=>['loading-model','working','paused'].includes(phase);
const promptFor=step=>step.messages.find(m=>m.role==='user');

function state(value){phase=value;$('experience').dataset.state=value;}
function resetMotion() {Object.assign(motion,{collapse:0,lift:0,trace:0,build:0,returning:0,form:1,orb:0});positionShell();}
function positionShell() {
  const h=scene.home,c=motion.collapse,w=mix(h.w,48,c),height=mix(h.h,48,c);
  let x=h.x,y=h.y;
  if(motion.lift>0) {
    const end=scene.agent(motion.trace),t=motion.lift;
    x=mix(h.x,end.x,t);y=mix(h.y,end.y,t)-Math.sin(t*Math.PI)*65;
  }
  if(motion.returning>0) {
    const end=scene.agent(1),t=motion.returning;x=mix(end.x,h.x,t);y=mix(end.y,h.y,t)-Math.sin(t*Math.PI)*45;
  }
  const shell=$('prompt-shell');shell.style.width=w+'px';shell.style.height=height+'px';shell.style.borderRadius=mix(18,24,c)+'px';
  shell.style.transform=`translate(${x-w/2}px,${y-height/2}px)`;
  $('prompt-form').style.opacity=String(motion.form);$('agent-core').style.opacity=String(motion.orb);
  $('agent-label').style.transform=`translate(${Math.max(10,Math.min(scene.w-170,x+40))}px,${Math.max(15,y-15)}px)`;
  $('agent-label').hidden=!busy()||motion.orb<.75||motion.returning>.3;
}
function animationFrame() {
  scene.build=motion.build;scene.trace=motion.trace;scene.time=timeline?.currentTime||0;
  scene.draw();positionShell();
  $('stage').dataset.progress=motion.build.toFixed(3);
  $('progress-fill').style.transform=`scaleX(${motion.build})`;
  let label=motion.lift<.9?'Prompt becoming agent':motion.build<.35?'Tracing the model':motion.build<.85?'Materializing the shape':'Finishing the recorded view';
  if(motion.returning>.2)label='Returning to the conversation';
  if($('agent-task').textContent!==label){$('agent-task').textContent=label;$('activity').textContent=label;}
}
function cancelAnimation() {
  timeline?.cancel();timeline=null;cardAnimation?.cancel();promptAnimation?.cancel();
  $('prompt-form').inert=false;$('build-status').hidden=true;$('agent-label').hidden=true;
  resetMotion();scene.active=false;if(scene.current)scene.target=scene.current;scene.draw();
}
function controls() {
  const working=busy(),step=data?.steps[Math.max(0,working?requested:built)];
  $('previous').disabled=!data||built<=0||working;$('next').disabled=!data||built>=data.steps.length-1||working;
  $('replay').disabled=!data||built<0||working;$('inspect').disabled=!data||built<0||working;
  $('send').disabled=!data||working;$('pause').disabled=phase==='loading-model';$('skip').disabled=phase==='loading-model';
  $('generation-count').textContent=`${String(Math.max(0,(working?requested:built)+1)).padStart(2,'0')} / ${String(data?.steps.length||15).padStart(2,'0')}`;
  $('generation-title').textContent=step&&(built>=0||working)?step.title:'Ready to build';
  for(const button of $('generations').children) {
    if(Number(button.dataset.index)===(working?requested:built))button.setAttribute('aria-current','step');else button.removeAttribute('aria-current');
  }
  $('pause').textContent=phase==='paused'?'Resume':'Pause';$('pause').setAttribute('aria-pressed',String(phase==='paused'));
  $('motion-toggle').textContent=motionEnabled?'Motion on':'Motion off';$('motion-toggle').setAttribute('aria-pressed',String(motionEnabled));
}
function updatePrompt() {
  if(!data)return;const last=built===data.steps.length-1,step=data.steps[last?0:pending()],message=promptFor(step);
  $('prompt').value=message.text;$('prompt-count').textContent=`${String(step.revision).padStart(2,'0')} / ${data.steps.length}`;
  $('prompt-label').textContent=last?'RESTART RECORDED BUILD':built<0?'START WITH A PROMPT':'NEXT CHANGE';
  $('send-label').textContent=last?'Start again':built<0?'Build this step':'Apply change';
  $('annotation').hidden=!message.images.length;$('context').hidden=!step.context.length;
  $('prompt-note').hidden=!!message.images.length||!!step.context.length;
  $('prompt-note').textContent=last?'Replay the recorded sequence.':'Recorded prompt · no live inference';
  controls();
}
function setResult(step) {
  $('result-card').hidden=false;$('result-title').textContent=step.title;
  const response=step.messages.find(m=>m.role==='assistant')?.text||'';
  const paragraphs=response.split(/\n\s*\n/);
  const result=paragraphs.find(p=>/^(?:\*\*)?(Created|Updated|Added|Done|Changed|Corrected|Validated)/i.test(p))||paragraphs.at(-1)||response;
  $('result-text').textContent=result.replaceAll('**','').replace(/^#+\s*/,'');
  $('scene-subtitle').textContent=`Generation ${step.revision} · ${duration(step.durationMs)} recorded generation time`;
  $('stage').setAttribute('aria-label',`Generation ${step.revision}: ${step.title}. Recorded model view.`);
  if(motionEnabled)cardAnimation=animate($('result-card'),{opacity:[0,1],y:[10,0],duration:420,ease:'outQuad'});
  else {$('result-card').style.opacity='1';$('result-card').style.transform='none';}
}
function completeBuild(ticket,model) {
  if(ticket!==operation)return;
  timeline?.cancel();timeline=null;built=requested;scene.finish(model);state('ready');
  $('prompt-form').inert=false;resetMotion();$('build-status').hidden=true;$('agent-label').hidden=true;$('sent-prompt').hidden=true;
  $('stage').dataset.progress='1';setResult(data.steps[built]);updatePrompt();
  history.replaceState(null,'',`#generation-${built+1}`);
  if(document.activeElement===$('pause')||document.activeElement===$('skip'))$('send').focus({preventScroll:true});
  if(built<data.steps.length-1)loadSurface(data.steps[built+1].image).catch(()=>{});
}
function startAnimation(model,ticket) {
  scene.begin(model);state('working');$('prompt-form').inert=true;
  const hadFocus=$('prompt-shell').contains(document.activeElement);
  resetMotion();controls();
  if(!motionEnabled){completeBuild(ticket,model);return;}
  $('build-status').hidden=false;
  timeline=createTimeline({autoplay:false,onUpdate:animationFrame,onComplete:()=>completeBuild(ticket,model)});
  timeline
    .add(motion,{form:[1,0],duration:200,ease:'outQuad'},0)
    .add(motion,{collapse:[0,1],duration:600,ease:'inOutExpo'},0)
    .add(motion,{orb:[0,1],duration:350,ease:'outQuad'},250)
    .add(motion,{lift:[0,1],duration:800,ease:'inOutCubic'},500)
    .add(motion,{trace:[0,1],duration:4800,ease:'linear'},1200)
    .add(motion,{build:[0,1],duration:4800,ease:'linear'},1200)
    .add(motion,{returning:[0,1],duration:850,ease:'inOutCubic'},6000)
    .add(motion,{collapse:[1,0],duration:550,ease:'inOutExpo'},6450)
    .add(motion,{orb:[1,0],duration:250,ease:'outQuad'},6600)
    .add(motion,{form:[0,1],duration:250,ease:'outQuad'},6750);
  timeline.play();if(hadFocus)$('pause').focus({preventScroll:true});
}
function showError(message,retry,title='The model image couldn’t load.') {
  $('error-title').textContent=title;$('error-message').textContent=message;$('scene-error').hidden=false;retryAction=retry;
}
async function build(index) {
  if(!data||index<0||index>=data.steps.length)return;
  const ticket=++operation;cancelAnimation();requested=index;$('scene-error').hidden=true;state('loading-model');
  $('result-card').hidden=true;$('sent-prompt').hidden=false;$('sent-text').textContent=promptFor(data.steps[index]).text;
  $('build-status').hidden=false;$('activity').textContent='Loading the recorded model…';$('progress-fill').style.transform='scaleX(0)';controls();
  if(motionEnabled)promptAnimation=animate($('sent-prompt'),{opacity:[0,1],y:[10,0],duration:350,ease:'outQuad'});
  else {$('sent-prompt').style.opacity='1';$('sent-prompt').style.transform='none';}
  try {const model=await loadSurface(data.steps[index].image);if(ticket!==operation)return;startAnimation(model,ticket);}
  catch(error){if(ticket!==operation)return;cancelAnimation();state('ready');scene.active=false;scene.target=scene.current;scene.draw();controls();showError('Check your connection and retry this generation.',()=>build(index));}
}
async function select(index) {
  if(!data||index<0||index>=data.steps.length)return;
  const ticket=++operation;cancelAnimation();requested=index;state('loading-model');controls();$('scene-error').hidden=true;$('sent-prompt').hidden=true;$('result-card').hidden=true;
  try {
    const model=await loadSurface(data.steps[index].image);if(ticket!==operation)return;
    built=index;scene.finish(model);state('ready');setResult(data.steps[index]);updatePrompt();
    history.replaceState(null,'',`#generation-${index+1}`);
  } catch {if(ticket!==operation)return;state('ready');controls();showError('Check your connection and try again.',()=>select(index));}
}
async function restart() {
  if(!data)return;operation++;cancelAnimation();built=-1;requested=0;state('ready');scene.reset();
  $('scene-error').hidden=true;$('sent-prompt').hidden=true;$('result-card').hidden=true;$('scene-subtitle').textContent='Send a prompt. Watch the part take shape.';
  history.replaceState(null,'',location.pathname);updatePrompt();
  const ticket=operation;try{const model=await loadSurface(data.steps[0].image);if(ticket===operation&&!busy())scene.reset(model);}catch{}
}
function pause() {
  if(!timeline)return;
  if(phase==='paused'){state('working');timeline.resume();}
  else if(phase==='working'){timeline.pause();state('paused');}
  controls();
}
function showImage(src,title) {$('image-detail').src=src;$('image-detail').alt=title;$('image-title').textContent=title;$('image-dialog').showModal();}
function messageNode(message) {
  const article=element('article','message '+message.role);article.append(element('div','message-header',message.role==='user'?'You':'◇ ShapeCraft'),markdown(message.text));
  for(const path of message.images){const button=element('button','message-reference'),img=element('img');img.src=imageURL(path);img.alt='Recorded model annotation';img.loading='lazy';button.setAttribute('aria-label','Enlarge recorded annotation');button.append(img);button.onclick=()=>showImage(img.src,'Recorded model annotation');article.append(button);}
  return article;
}
function openConversation(index=Math.max(0,busy()?requested:built)) {
  if(!data)return;if(phase==='working')pause();
  const root=$('messages');root.replaceChildren();const step=data.steps[index];
  const earlier=[...data.steps.slice(0,index).flatMap(s=>[...s.context,...s.messages]),...step.context];
  if(earlier.length){const details=element('details','previous-discussion');details.append(element('summary','',`Earlier discussion · ${earlier.length} messages`));details.addEventListener('toggle',()=>{if(details.open&&!details.dataset.loaded){details.dataset.loaded='true';details.append(...earlier.map(messageNode));}});root.append(details);}
  root.append(element('p','discussion-label',`GENERATION ${step.revision} · ${step.title}`),...step.messages.map(messageNode));
  if(!$('conversation').open)$('conversation').showModal();root.scrollTop=0;
}
async function init() {
  $('scene-error').hidden=true;
  try {
    data=await loadDemo();$('generations').replaceChildren();
    data.steps.forEach((step,i)=>{const button=element('button');button.dataset.index=i;button.title=`Generation ${step.revision}: ${step.title}`;button.setAttribute('aria-label',button.title);button.onclick=()=>select(i);$('generations').append(button);});
    state('ready');const revision=Number(location.hash.match(/^#generation-(\d+)$/)?.[1]);
    if(revision>=1&&revision<=data.steps.length)await select(revision-1);else await restart();
  } catch {state('error');showError('Check your connection and try again.',init,'The recorded build couldn’t load.');}
}
$('prompt-form').onsubmit=event=>{event.preventDefault();if(!data||busy())return;if(built===data.steps.length-1)restart().then(()=>build(0));else build(built+1);};
$('next').onclick=()=>build(built+1);$('previous').onclick=()=>select(built-1);$('replay').onclick=()=>build(built);
$('pause').onclick=pause;
$('skip').onclick=()=>{if(timeline)completeBuild(operation,scene.target);};
$('motion-toggle').onclick=()=>{motionEnabled=!motionEnabled;if(!motionEnabled&&timeline)completeBuild(operation,scene.target);controls();};
media.addEventListener('change',event=>{if(event.matches){motionEnabled=false;if(timeline)completeBuild(operation,scene.target);controls();}});
$('conversation-toggle').onclick=()=>openConversation();$('read-response').onclick=()=>openConversation();$('context').onclick=()=>{openConversation(built===data.steps.length-1?0:pending());const details=$('messages').querySelector('details');if(details)details.open=true;};
$('annotation').onclick=()=>{const step=data.steps[built===data.steps.length-1?0:pending()];showImage(imageURL(promptFor(step).images[0]),'Recorded model annotation');};
$('inspect').onclick=()=>{if(scene.current)showImage(scene.current.canvas.toDataURL('image/png'),`Generation ${built+1}: ${data.steps[built].title}`);};
$('close-conversation').onclick=()=>$('conversation').close();$('close-image').onclick=()=>$('image-dialog').close();
for(const id of ['conversation','image-dialog'])$(id).addEventListener('click',event=>{if(event.target===$(id))$(id).close();});
$('retry').onclick=()=>{if(retryAction)retryAction();};
new ResizeObserver(()=>{scene.resize();positionShell();}).observe($('experience'));
document.addEventListener('visibilitychange',()=>{if(document.hidden&&phase==='working')pause();});
addEventListener('pagehide',()=>{operation++;cancelAnimation();});
addEventListener('hashchange',()=>{if(data){const n=Number(location.hash.match(/^#generation-(\d+)$/)?.[1]);if(n>=1&&n<=data.steps.length)select(n-1);}});
controls();positionShell();init();
