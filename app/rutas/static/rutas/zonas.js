/* Approximate customer footprints in metres, not administrative boundaries. */
(function(root){
  function convex(points){
    const p=[...points].sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
    const cross=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]);
    const half=rows=>{const h=[];for(const p of rows){while(h.length>1&&cross(h.at(-2),h.at(-1),p)<=0)h.pop();h.push(p)}return h};
    return half(p).slice(0,-1).concat(half([...p].reverse()).slice(0,-1));
  }
  function contornos(points,{separacion=300,margen=50}={}){
    const unique=[...new Map(points.filter(p=>p.length===2&&p.every(Number.isFinite)).map(p=>[p.join(','),p])).values()];
    if(!unique.length)return [];
    const lat0=unique[0][0],lon0=unique[0][1],sy=111320,sx=sy*Math.cos(lat0*Math.PI/180);
    const pts=unique.map(([lat,lon])=>[(lon-lon0)*sx,(lat-lat0)*sy]);
    const parent=pts.map((_,i)=>i),find=i=>{while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i]}return i};
    // Spatial buckets avoid comparing every customer with every other one.
    const cells=new Map();
    pts.forEach(([x,y],i)=>{
      const cx=Math.floor(x/separacion),cy=Math.floor(y/separacion);
      for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)for(const j of cells.get(`${cx+dx},${cy+dy}`)||[]){
        if(Math.hypot(x-pts[j][0],y-pts[j][1])<=separacion)parent[find(i)]=find(j);
      }
      const key=`${cx},${cy}`;if(!cells.has(key))cells.set(key,[]);cells.get(key).push(i);
    });
    const groups=new Map();pts.forEach((p,i)=>{const key=find(i);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(p)});
    return [...groups.values()].map(group=>{
      // Buffer the perimeter in metric coordinates. This also handles single
      // customers and collinear points without enormous fallback circles.
      const edge=group.length>2?convex(group):group;
      const expanded=edge.flatMap(([x,y])=>Array.from({length:12},(_,i)=>{
        const a=i*Math.PI/6;return [x+margen*Math.cos(a),y+margen*Math.sin(a)];
      }));
      return convex(expanded).map(([x,y])=>[lat0+y/sy,lon0+x/sx]);
    });
  }
  const api={contornos};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  root.RutasZonas=api;
})(typeof globalThis!=='undefined'?globalThis:this);
