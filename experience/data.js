export const API='https://data.shapecraft.ai';
export const DEMO='/api/v1/demos/mip-driver-stand';
export function imageURL(path) {
  if(typeof path!=='string'||!/^\/api\/v1\/demos\/mip-driver-stand\/images\/[a-f0-9]{64}\/[a-f0-9]{64}\/(screenshot|reference-\d+)$/.test(path))throw Error('Invalid demo image');
  return API+path;
}
export function validate(value) {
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
export function duration(ms) {
  if(!Number.isFinite(ms))return 'Time not recorded';
  const seconds=Math.round(ms/1000);
  return seconds<60?`${seconds}s`:`${Math.floor(seconds/60)}m ${seconds%60}s`;
}
export function element(tag,className,text) {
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
export function markdown(text) {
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

export async function loadDemo(){const r=await fetch(API+DEMO,{credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error('The recorded build could not load.');return validate(await r.json());}
