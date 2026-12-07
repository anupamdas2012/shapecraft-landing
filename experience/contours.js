// Trace the recorded raster at its native resolution. Gradient suppression
// produces a single edge, then subpixel localization places it between pixels.
// No coarse grid, curve fitting, or invented links between disconnected edges.
export function extractPaths(pixels,w,h) {
  const size=w*h,gray=new Float32Array(size),blur=new Float32Array(size),temp=new Float32Array(size);
  for(let i=0;i<size;i++)gray[i]=pixels[i*4]*.2126+pixels[i*4+1]*.7152+pixels[i*4+2]*.0722;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++) {
    const i=y*w+x;temp[i]=(gray[y*w+Math.max(0,x-2)]+4*gray[y*w+Math.max(0,x-1)]+6*gray[i]+4*gray[y*w+Math.min(w-1,x+1)]+gray[y*w+Math.min(w-1,x+2)])/16;
  }
  for(let y=0;y<h;y++)for(let x=0;x<w;x++) {
    const i=y*w+x;blur[i]=(temp[Math.max(0,y-2)*w+x]+4*temp[Math.max(0,y-1)*w+x]+6*temp[i]+4*temp[Math.min(h-1,y+1)*w+x]+temp[Math.min(h-1,y+2)*w+x])/16;
  }
  const magnitude=new Float32Array(size),gx=new Float32Array(size),gy=new Float32Array(size);
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++) {
    const i=y*w+x;
    gx[i]=(blur[i-w+1]+2*blur[i+1]+blur[i+w+1]-blur[i-w-1]-2*blur[i-1]-blur[i+w-1])/4;
    gy[i]=(blur[i+w-1]+2*blur[i+w]+blur[i+w+1]-blur[i-w-1]-2*blur[i-w]-blur[i-w+1])/4;
    magnitude[i]=Math.hypot(gx[i],gy[i]);
  }
  const sample=(x,y)=>{
    const left=Math.floor(x),top=Math.floor(y),dx=x-left,dy=y-top,i=top*w+left;
    return (magnitude[i]*(1-dx)+magnitude[i+1]*dx)*(1-dy)+(magnitude[i+w]*(1-dx)+magnitude[i+w+1]*dx)*dy;
  };
  const candidates=new Uint8Array(size),edge=new Uint8Array(size),offset=new Float32Array(size),queue=[];
  for(let y=2;y<h-2;y++)for(let x=2;x<w-2;x++) {
    const i=y*w+x,m=magnitude[i];if(m<4)continue;
    const nx=gx[i]/m,ny=gy[i]/m,before=sample(x-nx,y-ny),after=sample(x+nx,y+ny);
    if(m<before||m<=after)continue;
    candidates[i]=1;
    offset[i]=Math.max(-.5,Math.min(.5,(before-after)/(2*(before-2*m+after)||1)));
    if(m>=12){edge[i]=1;queue.push(i);}
  }
  const directions=[[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]];
  for(let head=0;head<queue.length;head++) {
    const i=queue[head];
    for(const [dx,dy] of directions) {
      const j=i+dy*w+dx;
      if(candidates[j]&&!edge[j]){edge[j]=1;queue.push(j);}
    }
  }
  const links=new Uint8Array(size),degree=new Uint8Array(size),visited=new Uint8Array(size);
  for(const i of queue)for(let d=0;d<8;d++) {
    const [dx,dy]=directions[d],j=i+dy*w+dx;
    // Avoid tiny triangular detours in diagonal chains and at intersections.
    if(edge[j]&&(!dx||!dy||(!edge[i+dx]&&!edge[i+dy*w]))) {links[i]|=1<<d;degree[i]++;}
  }
  const point=i=>({x:i%w+.5+gx[i]/magnitude[i]*offset[i],y:Math.floor(i/w)+.5+gy[i]/magnitude[i]*offset[i]});
  const paths=[];
  const walk=(start,d)=>{
    const path=[point(start)];let i=start,length=0;
    while(d>=0) {
      const [dx,dy]=directions[d],j=i+dy*w+dx;
      visited[i]|=1<<d;visited[j]|=1<<((d+4)%8);
      const p=point(j),last=path.at(-1);length+=Math.hypot(p.x-last.x,p.y-last.y);path.push(p);i=j;
      if(degree[i]!==2||i===start)break;
      const remaining=links[i]&~visited[i];d=remaining?Math.log2(remaining&-remaining):-1;
    }
    if(length>=7)paths.push(simplify(path,.45));
  };
  // Stop at junctions instead of weaving through neighboring branches.
  for(const i of queue)if(degree[i]!==2)for(let d=0;d<8;d++)if((links[i]&~visited[i])&(1<<d))walk(i,d);
  for(const i of queue)for(let d=0;d<8;d++)if((links[i]&~visited[i])&(1<<d))walk(i,d);
  // Visit nearby endpoints in order. Travel has its own pen-up segments.
  const ordered=[];let cursor={x:0,y:h};
  while(paths.length) {
    let best=0,reverse=false,distance=Infinity;
    for(let i=0;i<paths.length;i++)for(const end of [0,1]) {
      const p=end?paths[i].at(-1):paths[i][0],d=Math.hypot(p.x-cursor.x,p.y-cursor.y);
      if(d<distance){distance=d;best=i;reverse=!!end;}
    }
    const [path]=paths.splice(best,1);if(reverse)path.reverse();ordered.push(path);cursor=path.at(-1);
  }
  return ordered;
}

// Remove raster stair-steps within less than half a source pixel, preserving
// corners. Unlike averaging neighbors, this cannot round off a sharp feature.
function simplify(points,tolerance) {
  const keep=new Uint8Array(points.length),stack=[[0,points.length-1]];keep[0]=keep[points.length-1]=1;
  while(stack.length) {
    const [first,last]=stack.pop(),a=points[first],b=points[last],dx=b.x-a.x,dy=b.y-a.y,den=dx*dx+dy*dy;
    let far=-1,max=tolerance*tolerance;
    for(let i=first+1;i<last;i++) {
      const p=points[i],t=den?Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/den)):0;
      const d=(p.x-a.x-t*dx)**2+(p.y-a.y-t*dy)**2;
      if(d>max){max=d;far=i;}
    }
    if(far!==-1){keep[far]=1;stack.push([first,far],[far,last]);}
  }
  return points.filter((_,i)=>keep[i]);
}
