const {test}=require('node:test');
const assert=require('node:assert/strict');
const {contornos}=require('../app/rutas/static/rutas/zonas.js');
const base=[-36.6,-56.7],sy=111320,sx=sy*Math.cos(base[0]*Math.PI/180);
const point=(x,y)=>[base[0]+y/sy,base[1]+x/sx];
const metres=p=>[(p[1]-base[1])*sx,(p[0]-base[0])*sy];
function inside([y,x],poly){let ok=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){
 const [yi,xi]=poly[i],[yj,xj]=poly[j];if((yi>y)!==(yj>y)&&x<(xj-xi)*(y-yi)/(yj-yi)+xi)ok=!ok;
}return ok}

test('isolated customers do not stretch the main footprint',()=>{
 const points=[point(0,0),point(100,0),point(100,150),point(2000,2000)];
 const polygons=contornos(points);
 assert.equal(polygons.length,2);
 for(const p of points)assert.ok(polygons.some(poly=>inside(p,poly)));
 assert.ok(!polygons.some(poly=>inside(point(1000,1000),poly)));
});
test('coastal footprint has at most fifty metres of additional width',()=>{
 const points=[point(0,0),point(50,200),point(0,400),point(50,600)];
 const polygons=contornos(points);assert.equal(polygons.length,1);
 const x=polygons[0].map(p=>metres(p)[0]);
 assert.ok(Math.min(...x)>=-50.01);assert.ok(Math.max(...x)<=100.01);
 for(const p of points)assert.ok(inside(p,polygons[0]));
});
test('single, duplicated and collinear locations remain bounded and covered',()=>{
 for(const points of [[base,base],[point(0,0),point(0,200),point(0,400)]]){
  const polygons=contornos(points);assert.equal(polygons.length,1);
  assert.ok(polygons[0].length>=3);
  for(const p of points)assert.ok(inside(p,polygons[0]));
 }
 assert.deepEqual(contornos([]),[]);
 assert.deepEqual(contornos([[NaN,1]]),[]);
});
