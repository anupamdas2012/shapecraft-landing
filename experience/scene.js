import {imageURL} from './data.js';
import {extractPaths} from './contours.js';

const clamp=x=>Math.max(0,Math.min(1,x));
const smooth=x=>{x=clamp(x);return x*x*(3-2*x);};
const hash=n=>{const a=Math.sin(n*127.1+311.7)*43758.5453;return a-Math.floor(a);};
const cache=new Map();

// All surfaces, particles and drawing paths derive from the API screenshot.
// These are display effects, not generated geometry or captured tool paths.
export async function loadSurface(path) {
  if(cache.has(path))return cache.get(path);
  const promise=(async()=>{
    const response=await fetch(imageURL(path),{credentials:'omit',signal:AbortSignal.timeout(20000)});
    if(!response.ok)throw Error('The model image could not load.');
    const bitmap=await createImageBitmap(await response.blob());
    const scale=Math.min(1,800/bitmap.width),canvas=document.createElement('canvas');
    canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);
    const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
    const image=ctx.getImageData(0,0,canvas.width,canvas.height),pixels=image.data,bg=[pixels[0],pixels[1],pixels[2]];
    // Detect lines before background removal changes the original edge colors.
    const paths=extractPaths(pixels,canvas.width,canvas.height);
    if(Math.min(...bg)>230) {
      for(let i=0;i<pixels.length;i+=4) {
        const delta=Math.max(Math.abs(pixels[i]-bg[0]),Math.abs(pixels[i+1]-bg[1]),Math.abs(pixels[i+2]-bg[2]));
        if(delta<=14)pixels[i+3]=0;
        else if(delta<52) {
          const alpha=(delta-14)/38;
          for(let c=0;c<3;c++)pixels[i+c]=Math.max(0,Math.min(255,(pixels[i+c]-bg[c]*(1-alpha))/alpha));
          pixels[i+3]=Math.round(alpha*255);
        }
      }
      ctx.putImageData(image,0,0);
    }
    const {width:w,height:h}=canvas,points=[];
    for(let y=4;y<h;y+=7)for(let x=4;x<w;x+=7){const at=(y*w+x)*4;if(pixels[at+3]>180&&hash(at)>.35)points.push({x,y,r:pixels[at],g:pixels[at+1],b:pixels[at+2],seed:hash(at+1)});}
    const segments=[];let length=0,previous=null;
    for(const path of paths) {
      if(previous){const b=path[0],size=Math.hypot(b.x-previous.x,b.y-previous.y);segments.push({a:previous,b,start:length,length:size,draw:false});length+=size;}
      for(let i=1;i<path.length;i++){const a=path[i-1],b=path[i],size=Math.hypot(b.x-a.x,b.y-a.y);segments.push({a,b,start:length,length:size,draw:true});length+=size;}
      previous=path.at(-1);
    }
    return {canvas,w,h,points,paths,segments,length};
  })();
  cache.set(path,promise);promise.catch(()=>cache.delete(path));return promise;
}

export class Scene {
  constructor(canvas) {
    this.canvas=canvas;this.ctx=canvas.getContext('2d');if(!this.ctx)throw Error('Canvas is unavailable');
    this.current=null;this.target=null;this.old=null;this.build=0;this.trace=0;this.active=false;this.time=0;
    this.resize();
  }
  resize() {
    this.w=this.canvas.clientWidth;this.h=this.canvas.clientHeight;this.dpr=Math.min(devicePixelRatio||1,2);
    this.canvas.width=Math.round(this.w*this.dpr);this.canvas.height=Math.round(this.h*this.dpr);
    const mobile=this.w<600;
    const width=Math.min(this.w*(mobile?.98:.56),this.h*(mobile?.68:.91),850);
    this.rect={x:(this.w-width)/2,y:this.h*(mobile?.36:.40)-width*.375,w:width,h:width*.75};
    this.home={x:this.w/2,y:this.h-(this.w<900?198:160),w:Math.min(640,this.w-40),h:158};
    this.draw();
  }
  point(p) {return {x:this.rect.x+p.x/this.target.w*this.rect.w,y:this.rect.y+p.y/this.target.h*this.rect.h};}
  agent(progress=this.trace) {
    const model=this.target;if(!model||!model.segments.length)return {x:this.w/2,y:this.h*.4};
    const distance=clamp(progress)*model.length;
    const segment=model.segments.find(s=>s.start+s.length>=distance)||model.segments.at(-1);
    const t=segment.length?clamp((distance-segment.start)/segment.length):0;
    const p={x:segment.a.x+(segment.b.x-segment.a.x)*t,y:segment.a.y+(segment.b.y-segment.a.y)*t};
    if(!segment.draw)p.y-=Math.sin(t*Math.PI)*25;
    return this.point(p);
  }
  begin(model) {this.old=this.current;this.target=model;this.active=true;this.build=0;this.trace=0;this.canvas.dataset.particles=String(model.points.length);this.canvas.dataset.paths=String(model.paths.length);}
  finish(model) {this.current=model;this.target=model;this.old=null;this.active=false;this.build=1;this.trace=1;this.draw();}
  reset(model=null) {this.current=null;this.old=null;this.target=model;this.active=false;this.build=0;this.trace=0;this.draw();}
  draw() {
    const {ctx:c,w,h,dpr}=this;c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,w,h);
    this.ground();
    if(!this.target)return;
    const r=this.rect,model=this.target,p=this.build;
    if(!this.active) {
      if(this.current)this.surface(this.current,1);
      else this.paths(.075,1);
      return;
    }
    if(this.old)this.surface(this.old,(1-smooth(p/.4))*.65);
    this.paths(.09,1);
    // Material appears in overlapping strips from the base upwards. Particles
    // approach the same sampled positions; the recorded surface is the result.
    const reveal=smooth((p-.1)/.83);
    if(reveal>0) {
      c.save();c.beginPath();
      for(let x=0;x<model.w;x+=16) {
        const wave=Math.sin(x*.033+p*15)*15*(1-reveal),top=Math.max(0,model.h*(1-reveal)+wave);
        c.rect(r.x+x/model.w*r.w,r.y+top/model.h*r.h,17/model.w*r.w,(model.h-top)/model.h*r.h+1);
      }
      c.clip();c.globalAlpha=.85+reveal*.15;c.drawImage(model.canvas,r.x,r.y,r.w,r.h);c.restore();
    }
    this.particles();
    this.paths((1-smooth((p-.86)/.14))*.85,this.trace);
    this.trail();
  }
  surface(model,alpha) {
    if(alpha<=0)return;const c=this.ctx,r=this.rect;c.save();c.globalAlpha=alpha;
    c.shadowColor='#0008';c.shadowBlur=25;c.shadowOffsetY=18;c.drawImage(model.canvas,r.x,r.y,r.w,r.h);c.restore();
  }
  ground() {
    const c=this.ctx,r=this.rect,x=this.w/2,y=r.y+r.h*.92+30,wide=r.w*.61,deep=r.h*.15;
    c.save();
    const glow=c.createRadialGradient(x,y,0,x,y,wide);glow.addColorStop(0,this.active?'#83c6470b':'#83c64705');glow.addColorStop(1,'#86cf1b00');
    c.fillStyle=glow;c.fillRect(x-wide,y-wide,wide*2,wide*2);
    c.strokeStyle='#a1cb7410';c.lineWidth=.75;
    for(let n=-5;n<=5;n++) {
      c.beginPath();c.moveTo(x+n*wide/6-wide,y+n*deep/6+deep);c.lineTo(x+n*wide/6+wide,y+n*deep/6-deep);c.stroke();
      c.beginPath();c.moveTo(x+n*wide/6-wide,y-n*deep/6-deep);c.lineTo(x+n*wide/6+wide,y-n*deep/6+deep);c.stroke();
    }
    c.strokeStyle='#99bb7016';c.beginPath();c.ellipse(x,y,wide,deep*1.9,0,0,Math.PI*2);c.stroke();
    c.setLineDash([2,9]);c.beginPath();c.ellipse(x,y,wide*1.18,deep*2.25,0,0,Math.PI*2);c.stroke();c.setLineDash([]);
    for(let i=0;i<55;i++) {
      const sx=hash(i+1)*this.w,sy=hash(i+300)*this.h,alpha=.08+hash(i+500)*.15;
      c.fillStyle=`rgba(174,204,146,${alpha})`;c.fillRect(sx,sy,hash(i+100)> .8?1.5:1,1);
    }
    c.restore();
  }
  strokePaths(start,end) {
    const c=this.ctx,model=this.target,from=model.length*start,to=model.length*end;c.beginPath();
    let connected=false;
    for(const s of model.segments) {
      if(s.start>to)break;
      if(!s.draw||s.start+s.length<from){connected=false;continue;}
      const a=this.point(s.a),b=this.point(s.b),lo=clamp((from-s.start)/s.length),hi=clamp((to-s.start)/s.length);
      if(!connected)c.moveTo(a.x+(b.x-a.x)*lo,a.y+(b.y-a.y)*lo);
      c.lineTo(a.x+(b.x-a.x)*hi,a.y+(b.y-a.y)*hi);connected=true;
    }
    c.stroke();
  }
  paths(alpha,progress) {
    if(!this.target||alpha<=0)return;
    const c=this.ctx;c.save();c.strokeStyle=`rgba(181,226,120,${alpha})`;c.lineWidth=this.active?1:.75;
    c.lineJoin='round';c.lineCap='round';
    this.strokePaths(0,progress);c.restore();
  }
  particles() {
    const c=this.ctx,p=this.build,r=this.rect,model=this.target,fade=1-smooth((p-.84)/.16),limit=this.w<600?1100:2400;
    c.save();
    const stride=Math.max(1,Math.ceil(model.points.length/limit));
    for(let i=0;i<model.points.length;i+=stride) {
      const dot=model.points[i],seed=dot.seed,activation=.04+(1-dot.y/model.h)*.49+seed*.09;
      const q=clamp((p-activation+.12)/.32),flight=1-q;
      const visible=smooth((p-activation+.17)/.12)*fade;if(visible<=.005)continue;
      const base=this.point(dot),angle=seed*30+this.time*.0011;
      const distance=(80+seed*200)*flight*flight*(this.w<600?.6:1);
      const x=base.x+Math.cos(angle)*distance,y=base.y+Math.sin(angle)*distance*.5+distance*.65;
      const green=i%7===0;
      c.fillStyle=green?`rgba(192,255,114,${visible})`:`rgba(${dot.r+25},${dot.g+20},${dot.b+8},${visible*.85})`;
      const radius=(.7+seed*1.1)*(this.w<600?.8:1);c.fillRect(x,y,radius*1.5,radius*1.5);
      if(green&&q<.9) {c.strokeStyle=`rgba(160,224,97,${visible*.28})`;c.beginPath();c.moveTo(x,y);c.lineTo(x+Math.cos(angle)*8*flight,y+Math.sin(angle)*6*flight);c.stroke();}
    }
    c.restore();
  }
  trail() {
    if(this.build<.03||this.build>.96)return;
    const c=this.ctx,at=this.agent(),fade=1-smooth((this.build-.8)/.16);
    c.save();const glow=c.createRadialGradient(at.x,at.y,0,at.x,at.y,55);glow.addColorStop(0,`rgba(183,255,117,${.16*fade})`);glow.addColorStop(1,'rgba(183,255,117,0)');c.fillStyle=glow;c.fillRect(at.x-55,at.y-55,110,110);
    c.strokeStyle=`rgba(210,255,170,${.85*fade})`;c.lineWidth=1.25;c.lineJoin='round';c.lineCap='round';
    // The bright tail uses the same edge segments as the agent. Never draw
    // a chord across a curve or a line through a pen-up transfer.
    this.strokePaths(Math.max(0,this.trace-.025),this.trace);
    for(let i=0;i<18;i++){const angle=hash(i+1)*Math.PI*2,age=(this.time*.001+hash(i+20))%1,d=age*35;c.fillStyle=`rgba(196,255,132,${(1-age)*fade*.8})`;c.fillRect(at.x+Math.cos(angle)*d,at.y+Math.sin(angle)*d+age*12,1.3,1.3);}
    c.restore();
  }
}
