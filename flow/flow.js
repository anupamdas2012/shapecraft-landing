const API='https://data.shapecraft.ai';
const DEMO='/api/v1/demos/mip-driver-stand';
const $=id=>document.getElementById(id);
let data=null,index=0,renderVersion=0;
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
    const response=await fetch(imageURL(path),{credentials:'omit'});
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
async function updateImage(step,version) {
  $('image-error').hidden=true;$('model-image').hidden=true;$('enlarge').disabled=true;$('model-zoom').disabled=true;
  try {
    const src=await loadModel(step.image);if(version!==renderVersion)return;
    $('model-image').src=src;$('model-image').alt=`Generation ${step.revision}: ${step.title}`;$('model-image').hidden=false;
    $('enlarge').disabled=false;$('model-zoom').disabled=false;
  } catch {if(version===renderVersion)$('image-error').hidden=false;}
}
function closePanels() {
  for(const id of ['history','about']){$(id+'-panel').hidden=true;$(id+'-toggle').setAttribute('aria-expanded','false');}
}
function render() {
  const step=data.steps[index],last=index===data.steps.length-1,version=++renderVersion;
  $('revision-label').textContent=`Generation ${step.revision} · Saved model`;
  $('step-counter').textContent=`Generation ${index+1} of ${data.steps.length}`;
  $('step-title').textContent=step.title;$('chat-revision').textContent=`Generation ${step.revision}`;
  $('generation-status').textContent=`Saved · ${duration(step.durationMs)}`;
  $('previous').disabled=index===0;$('next').disabled=last;$('composer-next').disabled=last;$('composer-next').hidden=last;$('build-own').hidden=!last;
  $('composer-label').textContent=last?'Final recorded generation':'Next prompt';
  $('next-prompt').textContent=last?'The stand and tray are sized for the measured tools.':data.steps[index+1].messages.find(m=>m.role==='user')?.text||'';
  const chat=$('chat-messages');chat.replaceChildren();
  const earlier=[...data.steps.slice(0,index).flatMap(s=>[...s.context,...s.messages]),...step.context];
  if(earlier.length) {
    const details=element('details','earlier');details.append(element('summary','',`${index===0?'Initial request':'Earlier conversation'} · ${earlier.length} messages`));
    details.addEventListener('toggle',()=>{if(details.open&&!details.dataset.loaded){details.dataset.loaded='true';details.append(...earlier.map(messageNode));}});chat.append(details);
  }
  chat.append(...step.messages.map(messageNode));
  const receipt=element('div','generation-receipt');receipt.append(element('strong','',`✓ Generation ${step.revision} saved`),element('span','',`Recorded generation time · ${duration(step.durationMs)}`));
  if(step.activities.length){const details=element('details');details.append(element('summary','','Recorded activity'));const ul=element('ul');for(const name of step.activities)ul.append(element('li','',name));details.append(ul);receipt.append(details);}
  chat.append(receipt);chat.scrollTop=0;
  for(const button of document.querySelectorAll('[data-step]')){
    const active=Number(button.dataset.step)===index;
    if(active)button.setAttribute('aria-current','step');else button.removeAttribute('aria-current');
  }
  closePanels();updateImage(step,version);
  // One ahead, through the same public API. No static models or local fixtures.
  if(!last)loadModel(data.steps[index+1].image).catch(()=>{});
}
function go(next) {
  if(!data||next<0||next>=data.steps.length)return;
  index=next;history.replaceState(null,'',`#generation-${data.steps[index].revision}`);render();
}
function fromHash() {
  const revision=Number(location.hash.match(/^#generation-(\d+)$/)?.[1]);
  return Math.max(0,data.steps.findIndex(s=>s.revision===revision));
}
function buildNavigation() {
  $('revision-rail').replaceChildren();$('history-list').replaceChildren();
  data.steps.forEach((step,i)=>{
    const dot=element('button','revision-dot',String(step.revision));dot.dataset.step=i;dot.title=`Generation ${step.revision}: ${step.title}`;dot.setAttribute('aria-label',dot.title);dot.onclick=()=>go(i);$('revision-rail').append(dot);
    const button=element('button','history-item');button.dataset.step=i;const img=element('img');img.src=imageURL(step.image);img.alt='';img.loading='lazy';
    const label=element('span');label.append(element('small','',`GENERATION ${step.revision}`),document.createTextNode(step.title));button.append(img,label);button.onclick=()=>go(i);$('history-list').append(button);
  });
}
async function init() {
  $('load-error').hidden=true;$('walkthrough').setAttribute('aria-busy','true');
  try {
    const response=await fetch(API+DEMO,{credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(30000)});
    if(!response.ok)throw Error('Demo unavailable');
    data=validate(await response.json());index=fromHash();buildNavigation();render();
  } catch {$('load-error').hidden=false;}
  finally {$('walkthrough').setAttribute('aria-busy','false');}
}
$('previous').onclick=()=>go(index-1);$('next').onclick=$('composer-next').onclick=()=>go(index+1);
$('enlarge').onclick=$('model-zoom').onclick=()=>showImage($('model-image').src,$('model-image').alt);
$('retry-image').onclick=()=>data&&updateImage(data.steps[index],renderVersion);
$('retry').onclick=init;
$('close-image').onclick=()=>$('image-dialog').close();
$('image-dialog').addEventListener('click',event=>{if(event.target===$('image-dialog'))$('image-dialog').close();});
for(const name of ['history','about'])$(name+'-toggle').onclick=()=>{const open=$(name+'-panel').hidden;closePanels();$(name+'-panel').hidden=!open;$(name+'-toggle').setAttribute('aria-expanded',String(open));};
for(const button of document.querySelectorAll('[data-close]'))button.onclick=closePanels;
document.addEventListener('pointerdown',event=>{if(!event.target.closest('.workspace-popover,.studio-rail'))closePanels();});
document.addEventListener('keydown',event=>{
  if(event.key==='Escape')closePanels();
  if(!data||$('image-dialog').open||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||event.target.closest('input,textarea,select,[contenteditable]'))return;
  if(event.key==='ArrowLeft'||event.key==='ArrowRight'){event.preventDefault();go(index+(event.key==='ArrowRight'?1:-1));}
});
addEventListener('hashchange',()=>{if(data){index=fromHash();render();}});
init();
