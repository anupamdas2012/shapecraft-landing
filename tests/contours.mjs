import assert from 'node:assert/strict';
import {extractPaths} from '../experience/contours.js';
import {Scene} from '../experience/scene.js';

// Analytic boundaries give a reference independent of the edge detector.
const w=240,h=180;
function raster(inside) {
  const p=new Uint8ClampedArray(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++) {
    let fill=0;
    for(let sy=0;sy<4;sy++)for(let sx=0;sx<4;sx++)if(inside(x+(sx+.5)/4,y+(sy+.5)/4))fill++;
    const i=(y*w+x)*4,value=245-fill/16*140;p[i]=p[i+1]=p[i+2]=value;p[i+3]=255;
  }
  return p;
}
const segmentDistance=(p,a,b)=>{
  const dx=b.x-a.x,dy=b.y-a.y,t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1)));
  return Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy);
};
function nearest(paths,p) {
  let best=Infinity;
  for(const path of paths)for(let i=1;i<path.length;i++)best=Math.min(best,segmentDistance(p,path[i-1],path[i]));
  return best;
}
const rectangle=extractPaths(raster((x,y)=>x>=30&&x<210&&y>=30&&y<150),w,h);
for(let x=35;x<=205;x+=5)for(const y of [30,150])assert(nearest(rectangle,{x,y})<.65,'Straight edges must align within a source pixel');
for(let y=35;y<=145;y+=5)for(const x of [30,210])assert(nearest(rectangle,{x,y})<.65);
for(const x of [30,210])for(const y of [30,150])assert(nearest(rectangle,{x,y})<1.5,'Preserve sharp corners');

const circle=extractPaths(raster((x,y)=>Math.hypot(x-120,y-90)<55),w,h);
for(let n=0;n<360;n+=2) {
  const angle=n*Math.PI/180;
  assert(nearest(circle,{x:120+55*Math.cos(angle),y:90+55*Math.sin(angle)})<.8,'Curve must follow the known radius');
}
for(const path of circle)for(const p of path)assert(Math.abs(Math.hypot(p.x-120,p.y-90)-55)<.8,'No wandering contour points');
assert.equal(extractPaths(raster(()=>false),w,h).length,0,'No lines in a blank image');

// The renderer must lift between separate strokes, including partial tails.
const commands=[],scene=Object.create(Scene.prototype);
scene.ctx={beginPath(){},moveTo(x,y){commands.push(['move',x,y]);},lineTo(x,y){commands.push(['line',x,y]);},stroke(){}};
scene.point=p=>p;
scene.target={length:30,segments:[
  {a:{x:0,y:0},b:{x:10,y:0},start:0,length:10,draw:true},
  {a:{x:10,y:0},b:{x:20,y:0},start:10,length:10,draw:false},
  {a:{x:20,y:0},b:{x:30,y:0},start:20,length:10,draw:true}
]};
scene.strokePaths(5/30,25/30);
assert.deepEqual(commands,[['move',5,0],['line',10,0],['move',20,0],['line',25,0]]);
commands.length=0;scene.strokePaths(12/30,18/30);assert.deepEqual(commands,[],'Pen-up travel cannot leave a trail');
console.log('Contour checks passed: straight/curved alignment, corners, blank images, and pen-up trails.');
