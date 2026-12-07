const API='https://data.shapecraft.ai';
const DEMO='/api/v1/demos/mip-driver-stand';
const $=id=>document.getElementById(id);
let data=null,index=0,phase="draft",version=0,annotationAttached=false;
const imageCache=new Map();

function imageURL(path) {
  if(typeof path!=='string'||!/^\/api\/v1\/demos\/mip-driver-stand\/images\/[a-f0-9]{64}\/[a-f0-9]{64}\/(screenshot|reference-\d+)$/.test(path))throw Error('Invalid demo image');
  return API+path;
}
function validate(value) {
  if(value?.schemaVersion!==1||!Array.isArray(value.steps)||!value.steps.length)throw Error('Invalid recorded build');
  for(const step of value.steps) {
    imageURL(step.image);
    if(!Number.isInteger(step.revision)||typeof step.title!=='string'||!Array.isArray(step.messages)||!Array.isArray(step.context)||!Array.isArray(step.activities))throw Error('Invalid generation');
    for(const message of [...step.messages,...step.context]) {
      if(!['user','assistant'].includes(message.role)||typeof message.text!=='string'||!Array.isArray(message.images))throw Error('Invalid recorded message');
      message.images.forEach(imageURL);
    }
  }
  return value;
}
function duration(ms) {
  if(!Number.isFinite(ms))return 'Time not recorded';
  const seconds=Math.round(ms/1000);
  return seconds<60?`${seconds}s`:`${Math.floor(seconds/60)}m ${seconds%60}s`;
}
function element(tag,className,text) {
  const el=document.createElement(tag);
  if(className)el.className=className;
  if(text!==undefined)el.textContent=text;
  return el;
}

// Recorded text is untrusted. Build DOM nodes, never interpolate it into HTML.
function inline(parent,text) {
  for(const token of text.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^\s)]+\))/g)) {
    if(token.startsWith('**'))parent.append(element('strong','',token.slice(2,-2)));
    else if(token.startsWith('`'))parent.append(element('code','',token.slice(1,-1)));
    else {
      const match=token.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
      if(match){const a=element('a','',match[1]);a.href=match[2];a.target='_blank';a.rel='noopener noreferrer';parent.append(a);}
      else parent.append(document.createTextNode(token));
    }
  }
}
function markdown(text) {
  const root=element('div','message-body'),lines=text.split('\n');
  for(let i=0;i<lines.length;i++) {
    const line=lines[i].trim();if(!line)continue;
    if(line.startsWith('```')) {
      const content=[];while(++i<lines.length&&!lines[i].startsWith('```'))content.push(lines[i]);
      const pre=element('pre');pre.append(element('code','',content.join('\n')));root.append(pre);
    } else if(line.startsWith('|')&&lines[i+1]?.match(/^\s*\|[- :|]+\|\s*$/)) {
      const wrap=element('div','table-wrap'),table=element('table');let header=true;
      while(i<lines.length&&lines[i].trim().startsWith('|')) {
        if(!/^\s*\|[- :|]+\|\s*$/.test(lines[i])) {
          const tr=element('tr');
          for(const cell of lines[i].trim().replace(/^\||\|$/g,'').split('|')){const td=element(header?'th':'td');inline(td,cell.trim());tr.append(td);}
          table.append(tr);header=false;
        }
        i++;
      }
      i--;wrap.append(table);root.append(wrap);
    } else if(/^[-*] /.test(line)) {
      const ul=element('ul');
      while(i<lines.length&&/^[-*] /.test(lines[i].trim())){const li=element('li');inline(li,lines[i].trim().slice(2));ul.append(li);i++;}
      i--;root.append(ul);
    } else {
      const p=element(/^#{1,4} /.test(line)?'h4':'p');inline(p,line.replace(/^#{1,4} /,''));root.append(p);
    }
  }
  return root;
}
function showImage(src,alt) {
  $('dialog-image').src=src;$('dialog-image').alt=alt;$('dialog-title').textContent=alt;
  if(!$('image-dialog').open)$('image-dialog').showModal();
}
function messageNode(message) {
  const article=element('article','message '+message.role),head=element('div','message-header');
  head.append(element('span','message-avatar',message.role==='user'?'Y':'◇'),document.createTextNode(message.role==='user'?'You':'ShapeCraft'));
  article.append(head,markdown(message.text));
  for(const path of message.images) {
    const button=element('button','reference'),img=element('img');img.src=imageURL(path);img.alt='Recorded model annotation';img.loading='lazy';
    button.type='button';button.setAttribute('aria-label','Enlarge annotation image');button.append(img,element('span','','Annotation · Click to enlarge'));
    button.onclick=()=>showImage(img.src,'Recorded model annotation');article.append(button);
  }
  return article;
}

// Fetch the actual screenshot from the Data API. Only its flat background is
// removed for the dark site; the model pixels and camera view remain recorded.
function loadModel(path) {
  if(imageCache.has(path))return imageCache.get(path);
  const promise=(async()=>{
    const response=await fetch(imageURL(path),{credentials:'omit',signal:AbortSignal.timeout(20000)});
    if(!response.ok)throw Error('Image unavailable');
    const blob=await response.blob(),original=URL.createObjectURL(blob);
    try {
      const bitmap=await createImageBitmap(blob),canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;
      const context=canvas.getContext('2d',{willReadFrequently:true});context.drawImage(bitmap,0,0);bitmap.close();
      const pixels=context.getImageData(0,0,canvas.width,canvas.height),p=pixels.data,bg=[p[0],p[1],p[2]];
      if(Math.min(...bg)>230) {
        for(let i=0;i<p.length;i+=4)if(Math.max(Math.abs(p[i]-bg[0]),Math.abs(p[i+1]-bg[1]),Math.abs(p[i+2]-bg[2]))<=14)p[i+3]=0;
        context.putImageData(pixels,0,0);
        const result=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
        if(result){URL.revokeObjectURL(original);return URL.createObjectURL(result);}
      }
      return original;
    } catch { return original; }
  })();
  imageCache.set(path,promise);promise.catch(()=>imageCache.delete(path));return promise;
}

const chapters=[
  {key:'describe',label:'Describe the part',revision:null,base:null,target:'composer',targetLabel:'Send the recorded prompt',title:'Start with what you want to make',body:'A short description is enough to begin. Send this saved request for a screwdriver holder.',resultTitle:'ShapeCraft asks a follow-up',resultBody:'The response asks how many tools you have and what kind of holder you need. Answer in the same conversation.',resultTarget:'conversation',next:'Answer the follow-up'},
  {key:'details',label:'Answer a follow-up',revision:1,base:null,target:'composer',targetLabel:'Reply in the composer',title:'Give it the missing details',body:'This reply specifies two drivers, three loose bits, and a benchtop stand. Send it to replay the first generation.',resultTitle:'The first model appears here',resultBody:'The stand has two driver cups and three bit sockets. Click the model to inspect the saved view, then ask for a change.',resultTarget:'model-frame',next:'Ask for a change'},
  {key:'refine',label:'Ask for a change',revision:2,base:1,target:'composer',targetLabel:'Send a follow-up request',title:'Keep building in the same chat',body:'You can change the design without describing it again. This prompt adds one more driver cup and one more bit socket.',resultTitle:'Compare the revision',resultBody:'Switch between Before and After to see the extra cup and bit socket. The model updates within the same project.',resultTarget:'compare',next:'Adjust the fit'},
  {key:'fit',label:'Adjust the fit',revision:3,base:2,target:'composer',targetLabel:'Ask for more clearance',title:'Describe how it needs to fit',body:'Here the user wants the tools to drop in easily. Send the request to see the socket clearances increase.',resultTitle:'The clearances are updated',resultBody:'The driver cups are now 30 mm wide, with more room around the hex bits. ShapeCraft lists the changes in its response.',resultTarget:'conversation',next:'Add a parts tray'},
  {key:'tray',label:'Change the storage',revision:5,base:4,target:'composer',targetLabel:'Correct the design in chat',bridge:'Skipping ahead: generation 4 added storage under the stand.',title:'Correct the result when needed',body:'The previous result added a drawer. This prompt asks for an open parts tray instead. Send it to see the change.',resultTitle:'The drawer becomes a tray',resultBody:'The recorded result is a separate open tray beneath the stand. You can keep refining the design with another message.',resultTarget:'model-frame',next:'Annotate a face'},
  {key:'annotate',label:'Annotate a face',revision:10,base:9,target:'annotate',targetLabel:'Select Annotate',bridge:'Later in the build: the tray has a fitted rim and the cups are centered.',title:'Point to the area you mean',body:'Select Annotate to attach the recorded marked view of the tray. Then send the prompt asking for lettering in that area.',resultTitle:'The annotation locates the change',resultBody:'“ShapeCraft” is added on the marked front face of the tray. The image and prompt stay together in the conversation.',resultTarget:'model-frame',next:'Use real measurements'},
  {key:'measure',label:'Use measurements',revision:14,base:13,target:'composer',targetLabel:'Send the measured dimensions',bridge:'Later in the build: the cup supports are blended into the deck.',title:'Give it the measured dimensions',body:'The handles measure 19 mm and the bits are 7 mm corner to corner. Send those measurements to update the fit.',resultTitle:'The sockets fit the measurements',resultBody:'The cups are resized to 21 mm inside diameter, allowing clearance around the 19 mm handles. The response explains the bit sizing too.',resultTarget:'compare',next:'Compact the base'},
  {key:'compact',label:'Compact the base',revision:15,base:14,target:'composer',targetLabel:'Refine the remaining dimensions',title:'Adjust the rest of the design',body:'With smaller cups, the base can be smaller too. Send the final request to reduce the stand and tray footprint.',resultTitle:'The recorded build is complete',resultBody:'The deck is now 119 × 66 mm. The fitted tray, lettering, and reinforced cups are retained. You’ve tried the main steps of a ShapeCraft build.',resultTarget:'model-frame',next:'Restart tour'},
];
const completed=new Set();
let imageVersion=0,showingAnnotation=false,displayRevision=null;
const chapter=()=>chapters[index];
const generation=revision=>data.steps.find(s=>s.revision===revision);
const currentMessages=()=>chapter().revision?generation(chapter().revision).messages:data.steps[0].context;
const promptMessage=()=>currentMessages().find(m=>m.role==='user');
const initialMessages=()=>data.steps[0].context;
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const reducedMotion=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;

function tourMessage(message) {
  const node=messageNode(message);
  if(message.role==='assistant'&&message.text.length>450) {
    const body=node.querySelector('.message-body');
    const preview=message.text.split(/\n\s*\n/).slice(0,2).join('\n\n');
    if(preview.length<message.text.length) {
      const more=element('details','response-more');more.append(element('summary','','Full recorded response'),markdown(message.text));
      body.replaceWith(markdown(preview),more);
    }
  }
  return node;
}
function renderChat() {
  const chat=$('chat-messages');chat.replaceChildren();
  const prior=index===1?initialMessages():chapter().base?generation(chapter().base).messages:[];
  if(prior.length) {
    if(phase==='draft')chat.append(...prior.map(tourMessage));
    else {
      const details=element('details','previous-context');details.append(element('summary','',chapter().base?`Before this step · Generation ${chapter().base}`:'The initial request'));
      details.addEventListener('toggle',()=>{if(details.open&&!details.dataset.loaded){details.dataset.loaded='true';details.append(...prior.map(tourMessage));}});chat.append(details);
    }
  }
  if(phase==='draft') {
    if(!prior.length)chat.append(element('p','chat-empty','Your messages and ShapeCraft’s responses appear here.'));
  } else if(phase==='replaying') {
    chat.append(tourMessage(promptMessage()));
    const working=element('p','chat-working');working.append(element('span','replay-dot'),document.createTextNode('Replaying the recorded response…'));chat.append(working);
  } else {
    chat.append(...currentMessages().map(tourMessage));
    if(chapter().revision) {
      const receipt=element('div','generation-receipt');receipt.append(element('strong','',`✓ Generation ${chapter().revision} saved`),element('span','',`Original generation time · ${duration(generation(chapter().revision).durationMs)}`));chat.append(receipt);
    }
  }
  chat.scrollTop=0;
  $('chat-revision').textContent=phase==='result'&&chapter().revision?`Generation ${chapter().revision}`:'Recorded conversation';
}
async function setView(revision,annotation=false) {
  const ticket=++imageVersion;displayRevision=revision;showingAnnotation=annotation;
  $('image-error').hidden=true;$('enlarge').disabled=true;$('model-zoom').disabled=true;
  $('empty-model').hidden=!!revision||annotation;$('model-zoom').hidden=true;
  $('design-title').textContent=revision||index>0?'MIP driver stand':'New design';
  $('revision-label').textContent=annotation?'Recorded annotation':revision?`Generation ${revision} · Saved model`:'Start with a prompt';
  $('generation-status').textContent=annotation?'Marked area attached':revision?`Saved · ${duration(generation(revision).durationMs)}`:'No model yet';
  $('view-label').textContent=annotation?'Recorded marked view':'Recorded model view';
  if(!revision&&!annotation)return;
  try {
    const src=annotation?imageURL(promptMessage().images[0]):await loadModel(generation(revision).image);
    if(ticket!==imageVersion)return;
    const img=$('model-image');img.src=src;img.alt=annotation?'Recorded annotation marking the tray’s front face':`Generation ${revision}: ${generation(revision).title}`;
    await img.decode();if(ticket!==imageVersion)return;
    $('model-zoom').hidden=false;$('enlarge').disabled=false;$('model-zoom').disabled=false;
  } catch {if(ticket===imageVersion)$('image-error').hidden=false;}
}
function highlight(id) {
  for(const node of document.querySelectorAll('.is-target'))node.classList.remove('is-target');
  const target=id==='conversation'?document.querySelector('.conversation'):$(id);
  if(target){target.classList.add('is-target');target.dataset.tourNumber=String(index+1);}
}
function paintGuide() {
  const c=chapter(),playing=phase==='replaying',done=phase==='result';
  $('progress-label').textContent=`Step ${index+1} of ${chapters.length}`;
  $('target-number').textContent=String(index+1);
  $('coach-label').textContent=playing?'RECORDED PLAYBACK':done?'WHAT CHANGED':'TRY THIS';
  $('coach-title').textContent=playing?'Replaying this step':done?c.resultTitle:annotationAttached?'Send the marked view with the prompt':c.title;
  $('coach-body').textContent=playing?'These are the activities captured during the original generation. Playback is sped up; no inference is running.':done?c.resultBody:annotationAttached?'The recorded annotation is attached below. Send it with the prompt so the marked area identifies where the text belongs.':c.body;
  const target=playing?'replay-status':done?c.resultTarget:annotationAttached?'composer':c.target;
  const targets={'replay-status':'Recorded activity',conversation:'Read the response','model-frame':'Click to inspect the result',compare:'Try Before and After'};
  $('target-label').textContent=done||playing?targets[target]:annotationAttached?'Send the prompt and image':c.targetLabel;
  $('mobile-guidance').textContent=`${index+1}. ${$('coach-title').textContent}. ${$('target-label').textContent}.`;
  highlight(target);
  $('back').disabled=index===0;
  $('continue').disabled=!done;
  $('continue').textContent=done?c.next+' →':playing?'Replaying…':c.key==='annotate'&&!annotationAttached?'Attach the annotation first':'Send the prompt to continue';
  $('replay-step').hidden=!done;
  $('step-state').textContent=`Step ${index+1} / ${chapters.length} · ${playing?'Replaying':done?'Complete':'Your turn'}`;
  for(const button of document.querySelectorAll('[data-chapter]')) {
    const at=Number(button.dataset.chapter);button.classList.toggle('done',completed.has(at));
    button.firstElementChild.textContent=completed.has(at)&&at!==index?'✓':String(at+1);
    if(at===index)button.setAttribute('aria-current','step');else button.removeAttribute('aria-current');
  }
  document.querySelector('.tour-complete-links')?.remove();
  if(done&&index===chapters.length-1) {
    const links=element('div','tour-complete-links');
    for(const [label,href] of [['Get early access','/#cta'],['Full recorded build','/flow/']]){const a=element('a','',label+' ↗');a.href=href;links.append(a);}
    $('coach').append(links);
  }
}
function paintComposer() {
  const done=phase==='result',playing=phase==='replaying',needsAnnotation=chapter().key==='annotate';
  $('prompt').value=promptMessage().text;
  $('prompt-note').textContent=playing?'Recorded playback · sped up':done?'Saved response shown. Continue when you’re ready.':needsAnnotation&&!annotationAttached?'Attach the marked view before sending.':'This saved prompt matches the recorded result.';
  $('send').disabled=playing||(needsAnnotation&&!annotationAttached&&!done);
  $('send').textContent=playing?'Replaying…':done?(index===chapters.length-1?'Restart tour ↺':'Next step →'):'Send ↑';
  $('attached-reference').hidden=!needsAnnotation||(!annotationAttached&&!done);
  if(needsAnnotation){$('reference-image').src=imageURL(promptMessage().images[0]);}
  $('annotate').hidden=!needsAnnotation||done||playing;
  $('annotate').disabled=annotationAttached;
  $('annotate').setAttribute('aria-pressed',String(annotationAttached));
  $('replay-status').hidden=!playing;
}
function render() {
  const c=chapter(),done=phase==='result';
  $('bridge').hidden=!c.bridge||done;$('bridge').textContent=c.bridge||'';
  $('compare').hidden=!done||!c.base;
  $('before').setAttribute('aria-pressed','false');$('after').setAttribute('aria-pressed','true');
  paintComposer();renderChat();paintGuide();
  setView(done?c.revision:c.base,annotationAttached&&!done&&phase==='draft');
  if(c.revision)loadModel(generation(c.revision).image).catch(()=>{});
}
function go(next,done=false) {
  if(!data||next<0||next>=chapters.length)return;
  version++;index=next;phase=done?'result':'draft';annotationAttached=false;
  if(done)completed.add(index);
  history.replaceState(null,'','#'+chapter().key);render();
}
function finish(ticket) {
  if(ticket!==version||phase!=='replaying')return;
  phase='result';completed.add(index);render();
}
async function sendPrompt() {
  if(!data)return;
  if(phase==='result'){advance();return;}
  if(phase!=='draft'||chapter().key==='annotate'&&!annotationAttached)return;
  const ticket=++version;phase='replaying';render();
  const activities=chapter().revision?generation(chapter().revision).activities:['Recorded response'];
  const labels=activities.length?activities:['Recorded response'];
  for(const label of labels) {
    if(ticket!==version)return;
    $('replay-label').textContent=label;
    if(!reducedMotion())await delay(700);
  }
  finish(ticket);
}
function attachAnnotation() {
  if(!data||phase!=='draft'||chapter().key!=='annotate')return;
  annotationAttached=true;paintComposer();paintGuide();setView(chapter().base,true);
}
function advance() {
  if(phase!=='result')return;
  if(index===chapters.length-1){completed.clear();go(0);}
  else go(index+1);
}
function makeNavigation() {
  $('chapters').replaceChildren();
  chapters.forEach((c,i)=>{
    const button=element('button','chapter');button.dataset.chapter=i;button.setAttribute('aria-label',`Step ${i+1}: ${c.label}`);
    button.append(element('span','',String(i+1)),element('span','',c.label));button.onclick=()=>go(i);$('chapters').append(button);
  });
}
function indexFromHash(){return Math.max(0,chapters.findIndex(c=>'#'+c.key===location.hash));}
async function init() {
  $('load-error').hidden=true;$('walkthrough').setAttribute('aria-busy','true');
  try {
    const response=await fetch(API+DEMO,{credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(30000)});
    if(!response.ok)throw Error('Demo unavailable');
    data=validate(await response.json());
    for(const c of chapters)if(c.revision&&!generation(c.revision))throw Error('Missing tour generation');
    if(!initialMessages().some(m=>m.role==='user')||!initialMessages().some(m=>m.role==='assistant')||!generation(10).messages.some(m=>m.role==='user'&&m.images.length))throw Error('Missing recorded interaction');
    makeNavigation();$('restart').disabled=false;go(indexFromHash());
  } catch {$('load-error').hidden=false;}
  finally {$('walkthrough').setAttribute('aria-busy','false');}
}
$('composer').onsubmit=event=>{event.preventDefault();sendPrompt();};
$('continue').onclick=advance;
$('back').onclick=()=>go(index-1,true);
$('restart').onclick=()=>{completed.clear();go(0);};
$('replay-step').onclick=()=>go(index);
$('skip-replay').onclick=()=>{const ticket=++version;finish(ticket);};
$('annotate').onclick=attachAnnotation;
$('before').onclick=()=>{if(phase!=='result')return;setView(chapter().base);$('before').setAttribute('aria-pressed','true');$('after').setAttribute('aria-pressed','false');};
$('after').onclick=()=>{if(phase!=='result')return;setView(chapter().revision);$('before').setAttribute('aria-pressed','false');$('after').setAttribute('aria-pressed','true');};
$('enlarge').onclick=$('model-zoom').onclick=()=>showImage($('model-image').src,$('model-image').alt);
$('open-reference').onclick=()=>showImage(imageURL(promptMessage().images[0]),'Recorded annotation on the tray’s front face');
$('retry-image').onclick=()=>setView(displayRevision,showingAnnotation);
$('retry').onclick=init;
$('close-image').onclick=()=>$('image-dialog').close();
$('image-dialog').addEventListener('click',event=>{if(event.target===$('image-dialog'))$('image-dialog').close();});
$('tour-help').onclick=()=>$('help-dialog').showModal();$('close-help').onclick=()=>$('help-dialog').close();
addEventListener('hashchange',()=>{if(data)go(indexFromHash());});
init();
