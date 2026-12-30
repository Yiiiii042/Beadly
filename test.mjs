import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
const get=name=>import(pathToFileURL(process.cwd()+'/'+name+'.js').href)
const {assemble}=await get('structure'),{convert,rgb}=await get('convert'),{palette:P}=await get('palette'),{autoMask}=await get('edge')
function check(g){
 const {w,h,data}=g
 assert.equal(w*h,data.length)
 const n=data.filter(Boolean).length
 if(!n)return
 const seen=new Set([data.findIndex(Boolean)])
 for(const i of seen)for(const j of [i-w,i+w,i%w?i-1:-1,i%w<w-1?i+1:-1])if(data[j])seen.add(j)
 assert.equal(seen.size,n)
}
let seed=5764
function rand(){seed=seed*16807%2147483647;return seed/2147483647}
for(let trial=0;trial<1000;trial++){
 const w=1+Math.floor(rand()*40),h=1+Math.floor(rand()*40)
 const p=rand()*.75,data=Array.from({length:w*h},()=>rand()<p?'F12':'')
 check(assemble(data,w,h,[],['none','H1','H7'][trial%3]))
}
let g=assemble(['A1','A1','A1','A1','','A1','A1','A1','A1'],3,3,[],'H7')
assert.equal(g.rim,16);assert.equal(g.w,5);assert.equal(g.data[12],'');check(g)
for(const color of ['H2','D8','C15']){
 const rimmed=assemble(['A1','A1','A1','A1','','A1','A1','A1','A1'],3,3,[],color)
 assert.equal(rimmed.rim,16);assert.equal(rimmed.w,5);assert.equal(rimmed.data[12],'')
 assert.equal(rimmed.data.filter(k=>k===color).length,16)
 assert.equal(rimmed.data.filter(k=>k==='A1').length,8)
 check(rimmed)
}
g=assemble(['B4','B4','B4','','','','F12','F12','F12','','','A1'],12,1,[])
assert.equal(g.removed,1);assert.equal(g.links,3);check(g)
g=assemble(['B4','B4','B4','','','A1'],6,1,[0,0,0,0,0,2])
assert.equal(g.links,2);check(g)
console.log('1000 random topology + contour holes, manual restore and link checks PASS')
const w=16,h=10,src=new Uint8ClampedArray(w*h*4)
function raster(rects,bg=''){
 for(let i=0;i<w*h;i++)src.set(bg?[...rgb(P[bg]),255]:[0,0,0,0],4*i)
 for(const [x,y,W,H,k] of rects)for(let j=y;j<y+H;j++)for(let i=x;i<x+W;i++)src.set([...rgb(P[k]),255],4*(j*w+i))
}
const ctx={drawImage(){},getImageData(){return {data:src.slice()}}}
globalThis.document={createElement:()=>({getContext:()=>ctx})}
const img={width:w,height:h,getContext:()=>ctx}
const {readBoard}=await get('palette')
assert.equal(Object.keys(P).length,221)
assert(!('T' in P))
const saved=readBoard({items:[{g:{data:['H1','T','H2','','H7']}}]})
assert.deepEqual(saved.items[0].g.data,['H2','H1','H2','','H7'])
assert.deepEqual(readBoard(JSON.parse(JSON.stringify(saved))),saved)
for(const pal of ['all','soft','gray']){
 for(const hex of ['#FFFFFF','#FEFFFF','#FDFBFF']){
  for(let i=0;i<w*h;i++)src.set([...rgb(hex),255],4*i)
  const plain=convert(img,w,24,pal,null,2,1)
  assert.equal(plain.w,plain.h);assert.equal(plain.data.filter(k=>k==='H2').length,w*h);assert(plain.data.every(k=>!k||k==='H2'))
  const rimmed=convert(img,w+2,24,pal,null,2,1,'H1')
  assert.equal(rimmed.data.filter(k=>k==='H1').length,2*(w+h)+4)
  assert.equal(rimmed.data.filter(k=>k==='H2').length,w*h)
 }
 raster([],'H1')
 assert(!convert(img,w,24,pal,null,2,1).data.includes('H1'))
}
console.log('H1 clear / H2 white, all three palettes, legacy board reload PASS')
const blocks=[[1,3,5,5,'F12'],[11,4,3,3,'B6'],[9,0,1,1,'A6']]
raster(blocks)
const {quantize,finishGrid}=await get('convert')
const rawGrid=quantize(img,w,2,'all',null,2,1),rawCopy=structuredClone(rawGrid)
for(const b of ['none','H7','H1']){
 g=convert(img,b==='none'?w:w+2,2,'all',null,2,1,b)
 assert.deepEqual(finishGrid(rawGrid,b),g)
 assert.deepEqual(rawGrid,rawCopy)
 assert.equal(g.data.filter(k=>k==='F12').length,25);assert.equal(g.data.filter(k=>k==='B6').length,9)
 assert.equal(g.data.filter(k=>k==='H1').length,g.links+(b==='H1'?g.rim:0));assert.equal(g.removed,1);assert.equal(g.links,b==='none'?5:3);check(g)
 console.log(b,JSON.stringify({removed:g.removed,links:g.links,rim:g.rim}))
}
// White rim and any MARD colour for the custom-color picker share the same
// contour ring, including after finishGrid's square padding.
const rimRef=convert(img,w+2,2,'all',null,2,1,'H7').rim
for(const b of ['H2','D8','C15']){
 g=convert(img,w+2,2,'all',null,2,1,b)
 assert.deepEqual(finishGrid(rawGrid,b),g)
 assert.equal(g.rim,rimRef)
 assert.equal(g.data.filter(k=>k===b).length,g.rim+(rawGrid.data.filter(k=>k===b).length))
 assert.equal(g.data.filter(k=>k==='F12').length,25);assert.equal(g.data.filter(k=>k==='B6').length,9)
 check(g)
 console.log('rim '+b,JSON.stringify({rim:g.rim,color:g.data.filter(k=>k===b).length}))
}
raster([...blocks,[3,5,1,1,'H2']],'H2')
const edge=autoMask({w,h,p:src},true)
g=convert(img,w+2,12,'all',{edge,w:1,h:1,bits:[0]},0,0,'H1')
assert.equal(g.data[(5+(g.h-h)/2)*g.w+3+1],'H2');assert.equal(g.data[15],'');check(g)
const big=new Uint8ClampedArray(w*h*4*16)
for(let i=0;i<w*h*16;i++)big.set([...rgb(P[i%4?'F12':'H7']),255],4*i)
raster([[0,0,w,h,'F12']])
for(let i=0;i<src.length;i+=4)for(let j=i;j<i+3;j++)src[j]*=.75
g=convert({width:4*w,height:4*h,getContext:()=>({getImageData:()=>({data:big})})},w,12,'all')
assert.deepEqual([...new Set(g.data.filter(Boolean))],['F12']);assert.equal(g.data.filter(Boolean).length,w*h)
console.log('White mask, internal white detail and dominant source colour PASS')
const matrix=Array(48*32).fill('')
for(let y=6;y<26;y++)for(let x=5;x<26;x++)matrix[y*48+x]='A6'
for(let y=10;y<18;y++)for(let x=36;x<43;x++)matrix[y*48+x]='F12'
const bridged=assemble(matrix,48,32,[],'H7')
assert.equal(bridged.rim,120);assert.equal(bridged.links,8)
assert.equal(Math.floor(bridged.data.indexOf('H1')/48),14)
console.log('Equal length link now at centre of facing sides PASS')
let mock=()=>({getContext(kind){
 if(kind==='webgl2')return null
 return {createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}},putImageData:im=>this.image=im}
}})
globalThis.document.createElement=mock
const {topBead,lens}=await get('model')
for(const code of ['F12','H7','H2','C8','H1']){
 const buf=topBead(code,30).image.data
 let min=255,max=0,n=0,sum=0
 for(let i=0;i<buf.length;i+=4)if(buf[i+3]){
  const val=(buf[i]+buf[i+1]*2+buf[i+2])/4
  min=Math.min(min,val);max=Math.max(max,val);sum+=val;n++
 }
 assert.ok(max-min>10)
 console.log(code,'bead luma min,mean,max',min,(sum/n).toFixed(2),max)
}
assert(lens(500,200,20,250,100,1500).isPerspectiveCamera)

// Mirror symmetry detects a left/right or top/bottom lighting bias.
const stamp=topBead('C8',36), W=stamp.width, pixels=stamp.image.data
function mirrorError(buf,w,h){
 let error=0
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=(y*w+x)*4,a=(y*w+w-x-1)*4,b=((h-1-y)*w+x)*4
  error+=Math.abs(buf[i+2]-buf[a+2])+Math.abs(buf[i+2]-buf[b+2])
 }
 return error/(w*h*2)
}
assert(mirrorError(pixels,W,W)<1)
const {imprint}=await get('texture'),T=await get('three.module.min')
function fused(angle,mat='smooth',strength=0,light=.9,rough=.72){
 const screen={canvas:{width:128,height:128},getImageData(x,y,w,h){return {data:new Uint8ClampedArray(w*h*4)}},putImageData(image){this.buf=image.data}}
 imprint(screen,new T.Matrix4().makeRotationY(angle),52,64,64,{w:2,h:2,data:Array(4).fill('C8')},1,'both',mat,strength,rough,[38,38,90,90],'',8,light)
 return screen.buf
}
const face=fused(0)
assert(face.some(v=>v))
assert(mirrorError(face,128,128)<.5)
assert.deepEqual(fused(Math.PI),face)
for(const mat of ['waffle','scrub','towel','paper','fine','coarse'])assert.notDeepEqual(fused(0,mat,.8),face)
console.log('Frontal light symmetry, double-sided fusion, texture relief PASS')

const {normalPixels}=await get('texture')
const {createHash}=await import('node:crypto')
const fine=normalPixels('fine').data,coarse=normalPixels('coarse').data
assert.equal(createHash('sha256').update(fine).digest('hex'),'6a3ee6b76a7d7d6df633c7494d4b779ef8b554f666260177ceca098f8cc136f9')
function meanFlakeArea(data){
 const occupied=Uint8Array.from({length:data.length/4},(_,i)=>data[4*i+3]>0)
 const width=Math.sqrt(occupied.length)
 let area=0,count=0
 for(let i=0;i<occupied.length;i++)if(occupied[i]){
  const q=[i];occupied[i]=0;count++
  for(const k of q)for(const j of [k%width?k-1:-1,k%width<width-1?k+1:-1,k-width,k+width]){
   if(occupied[j]){occupied[j]=0;q.push(j)}
  }
  area+=q.length
 }
 return area/count
}
const diameterRatio=Math.sqrt(meanFlakeArea(coarse)/meanFlakeArea(fine))
assert(diameterRatio>1.45&&diameterRatio<1.55)
console.log('Fine matches previous coarse, new diameter ratio',diameterRatio.toFixed(3))

const {durations,environment,freshTimer,advance,dayKey,left,countdown,serverOffset}=await get('rhythm')
const local=(h,m=0)=>new Date(2026,11,20,h,m)
const today=dayKey(local(13)),tomorrow=dayKey(local(24))
assert.notEqual(today,tomorrow)
for(const [hour,name] of [[0,'night'],[7,'dawn'],[12,'day'],[18,'dusk'],[23,'night']]){
 assert.equal(environment(local(hour)).name,name)
 assert.equal(environment(local(hour),'day').name,'day')
}
assert.deepEqual(environment(local(12)).tint,[1,1,1])
assert.deepEqual(environment(local(23),'night',0).ambient,[0,0,0])
assert(environment(local(2)).tint[2]>environment(local(2)).tint[0])
assert(environment(local(18)).tint[2]<environment(local(18)).tint[0])
for(let i=0;i<1440;i++){
 const a=environment(local(0,i)),b=environment(local(0,i+1))
 assert(a.ambient.every((x,c)=>Math.abs(x-b.ambient[c])<.01))
}
const start=local(13).getTime(),header=new Date(start+5000).toUTCString()
assert.equal(serverOffset(header,start,start+100),5450)
assert.equal(serverOffset(local(13).toUTCString(),start,start+200),0)
assert.throws(()=>serverOffset(null,start,start+5))
assert.throws(()=>serverOffset(header,start,start+6000))
assert.throws(()=>serverOffset(header,start,start+100,25))
let pom=freshTimer('focus',durations)
assert.equal(countdown(pom.duration),'25:00')
pom.end=start+pom.remaining
assert.equal(countdown(left(JSON.parse(JSON.stringify(pom)),start+60001)),'24:00')
pom.remaining=left(pom,start+65000);pom.end=0
assert.equal(countdown(left(pom,start+90000)),'23:55')
assert.equal(advance(pom,durations,false,today).count,0)
for(let i=1;i<=4;i++){
 pom=advance(pom,durations,true,today)
 assert.equal(pom.count,i)
 assert.equal(pom.minutes,25*i)
 assert.equal(pom.phase,i===4?'long':'short')
 assert.equal(pom.duration,i===4?900000:300000)
 pom=advance(pom,durations,true,today)
 assert.equal(pom.phase,'focus')
}
pom=advance(pom,durations,true,tomorrow)
assert.equal(pom.count,1);assert.equal(pom.minutes,25)
assert.equal(countdown(freshTimer('focus',{focus:120}).duration),'120:00')
console.log('Border reuse, continuous 24 h ambient light, clock sync, Pomodoro recovery, rounds and new day PASS')

// Verify the drawing sizes and bead counts on a solid 2:1 image.
{
 const {readFileSync}=await import('node:fs')
 const html=readFileSync('index.html','utf8')
 const choices=[...html.match(/<div id="boardWidths"[^>]*>([\s\S]+?)<\/div>/)[1].matchAll(/value="(\d+)"/g)].map(m=>+m[1])
 assert.deepEqual(choices,[52,78,104])
 const normal=+html.match(/id="resolution"[^>]*value="(\d+)"/)[1]
 assert.equal(normal,48)
 function solid(w,h){
  const data=new Uint8ClampedArray(w*h*4)
  for(let i=0;i<data.length;i+=4)data.set([232,68,101,255],i)
  return {data}
 }
 const source={width:208,height:104,getContext:()=>({getImageData:()=>solid(208,104)})}
 const old=globalThis.document
 globalThis.document={createElement:()=>({getContext:()=>({drawImage(){},getImageData:(x,y,w,h)=>solid(w,h)})})}
 for(const size of [...choices,103,normal]){
  const result=convert(source,size,24,'all',null,2,1)
  assert.equal(result.w,size)
  assert.equal(result.h,size)
  assert.equal(result.data.filter(Boolean).length,size*Math.round(size/2))
 }
 globalThis.document=old
 console.log('52 / 78 / 104 presets, square presets, custom side and default drawing counts PASS')
}

// Independent synthetic artwork. Use exact area averages for the scaled
// canvas so a browser is not required to exercise source-pixel sampling.
{
 const {projectCutout}=await get('edge'),prev=globalThis.document
 const grid=32
 function picture(scale,pixel){
  const side=scale*grid,p=new Uint8ClampedArray(side*side*4)
  for(let y=0;y<side;y++)for(let x=0;x<side;x++)
   p.set([...pixel(x,y),255],(y*side+x)*4)
  const src={w:side,h:side,p},avg=projectCutout(src,{bits:[]},grid,grid).p
  globalThis.document={createElement:()=>({getContext:()=>({drawImage(){},getImageData:()=>({data:avg.slice()})})})}
  return {width:side,height:side,getContext:()=>({getImageData:()=>({data:p})})}
 }
 const black=rgb(P.H7),white=rgb(P.H2),red=rgb(P.F12)
 for(const scale of [4,8,16]){
  const tile=picture(scale,(x,y)=>{
   const X=Math.floor(x/scale),Y=Math.floor(y/scale)
   if(X===6&&Y===8)return white
   if(X>=4&&X<=9&&Y>=5&&Y<=11)return black
   if(X===22&&Y===9)return black
   if(x===15*scale&&Y>=4&&Y<=26)return black
   return white
  })
  const g=convert(tile,grid,17,'all',null,2,1)
  assert.equal(g.data[8*grid+6],'H2','white catchlight')
  assert.equal(g.data[9*grid+22],'H7','single pupil')
  for(let y=4;y<=26;y++)assert.equal(g.data[y*grid+15],'H7','thin stroke at '+scale)
  assert.equal(g.data[18*grid+14],'H2');assert.equal(g.data[18*grid+16],'H2')
 }
 const noisy=picture(1,(x,y)=>{
  if(x===y&&x>5&&x<25)return black
  if(x===3&&y===11)return red
  const n=((x*17+y*31)%13)-6
  return [230+n,198-n,184+n]
 })
 const colorCount=a=>new Set(a.data.filter(k=>k&&k!=='H1')).size
 const clean=convert(noisy,grid,17,'all',null,2,1)
 assert(clean.data[11*grid+3]!==clean.data[11*grid+4],'saturated accent')
 assert(colorCount(clean)<=3,'flat fill should not be speckled')
 for(let i=6;i<25;i++)assert.equal(clean.data[i*grid+i],'H7')
 for(const limit of [2,4,17,64])for(const noise of [0,1,2,3]){
  const mask={w:grid,h:grid,bits:new Uint8Array(grid*grid)}
  mask.bits[0]=1;mask.bits[1]=2
  const q=quantize(noisy,grid,limit,'all',mask,noise,3)
  assert.equal(q.data[0],'');assert(q.data[1])
  assert(colorCount(q)<=limit)
  assert.deepEqual(q,quantize(noisy,grid,limit,'all',mask,noise,3))
 }
 // Clean fills, subtle adjacent tones and hard edges must keep their codes.
 const patches=picture(1,(x,y)=>rgb(P[['H2','H12','D1','D2','H6','H5','E12','F12'][(x>>3)+4*(y>>4)]]))
 const base=quantize(patches,grid,17,'all',null,0,0)
 for(const level of [1,2,3]){
  const result=quantize(patches,grid,17,'all',null,level,0)
  assert.deepEqual(result.data,base.data,'clean swatches must not be recoloured')
 }
 // A scattered off-colour should still disappear, without new dye codes.
 const speckles=picture(1,(x,y)=>rgb(P[(x%5===2&&y%6===2)?'H9':'H2']))
 const original=quantize(speckles,grid,17,'all',null,0,0)
 assert(original.data.includes('H9'))
 assert(quantize(speckles,grid,17,'all',null,2,0).data.every(c=>c==='H2'))
 const detail=picture(4,(x,y)=>{
  if(x%24===5||y%36===5)return [85,71,89]
  if(y<40)return [243,215,198]
  return [147+((x+y)%13),179,220]
 })
 const luma=g=>g.data.reduce((s,k)=>{
  const [r,g,b]=rgb(P[k]);return s+.2126*r+.7152*g+.0722*b
 },0)/g.data.length
 for(const pal of ['all','gray','soft']){
  const flat=quantize(detail,grid,17,pal,null,0,1)
  for(const level of [1,2,3]){
   const result=quantize(detail,grid,17,pal,null,level,1)
   assert(result.data.every(c=>flat.data.includes(c)))
   assert(Math.abs(luma(result)-luma(flat))<2,'unexpected change in mean brightness')
  }
 }
 console.log('Consistent colour sampling, clean swatches and brightness across denoise strengths PASS')
 globalThis.document=prev
 console.log('Thin contours, highlights, isolated pupils, noisy fills, diagonals, masks and colour limits PASS')
}

const {restoreFinish}=await get('texture')
const twoSided=restoreFinish({side:'both',mat:'fabric',strength:.76,rough:.8,light:1.5})
assert.equal(twoSided.light,.9)
assert.equal(twoSided.faces.front.mat,'waffle')
assert.deepEqual(twoSided.faces.front,twoSided.faces.back)
twoSided.faces.back.mat='coarse'
twoSided.faces.back.rough=.36
assert.equal(twoSided.faces.front.rough,.8)
assert.equal(twoSided.faces.front.mat,'waffle')
assert.deepEqual(restoreFinish(JSON.parse(JSON.stringify(twoSided))),twoSided)
for(const mat of ['fine','coarse']){
 const highlights=[]
 for(const angle of [0,30,-30,55,-55,78,-78,102,125,150,180,210,235,258]){
  const data=fused(angle*Math.PI/180,mat,.65,.9,.66)
  let bright=0,area=0
  for(let j=0;j<data.length;j+=4)if(data[j+3]){area++;if(data[j]>=125)bright++}
  highlights.push(bright/area)
 }
 console.log(mat,highlights.map(a=>(100*a).toFixed(2)))
 assert(Math.min(...highlights)>.003)
}
console.log('Legacy finish, independent settings, light cap and wide-angle glitter PASS')

const {showTime}=await get('dream')
const el={clockFace:{},pixelTime:{}},previousDocument=globalThis.document
globalThis.document={getElementById:id=>el[id]}
const faces=new Set()
for(let k=0;k<1440;k++){
 const label=[Math.floor(k/60),k%60].map(n=>String(n).padStart(2,'0')).join(':')
 showTime(label)
 assert.equal(el.clockFace.dateTime,label)
 assert.equal(el.clockFace.textContent,label)
 faces.add(el.pixelTime.innerHTML)
}
assert.equal(faces.size,1440)
globalThis.document=previousDocument
console.log('Pixel clock: 1440 distinct times, matching accessible text PASS')

// Pre-edit compositing at target bead scale, independent of browser fonts.
{
 const {coverageAt,quantize}=await get('convert')
 const a=Uint8Array.from([0,0,0,60,59,61,0,0,0])
 assert(coverageAt(a,4,3,3))
 a[1]=180;a[7]=180;a[3]=0;a[5]=0
 assert(coverageAt(a,4,3,3))
 a[5]=a[3]=240
 assert(!coverageAt(a,4,3,3))
 const originalDoc=globalThis.document
 const W=20,H=14
 const sample=(w,h,c)=>({width:w,height:h,p:new Uint8ClampedArray(Array(w*h).fill(c).flat()),getContext(){return {getImageData:()=>({data:this.p})}}})
 const base=sample(W,H,[...rgb(P.H2),255]),overlay=sample(W*6,H*6,[0,0,0,0])
 const put=(i)=>{for(let y=0;y<6;y++)for(let x=0;x<6;x++)
  overlay.p.set([...rgb(P.F12),255],4*((Math.floor(i/W)*6+y)*W*6+(i%W)*6+x))}
 for(const i of [51,52,53,54,71,91,111,17])put(i)
 globalThis.document={createElement(){let src;return {getContext:()=>({drawImage(image){src=image},getImageData:()=>({data:src.p.slice()})})}}}
 const edge={w:W,h:H,bits:new Uint8Array(W*H).fill(1)},bits=new Uint8Array(W*H)
 bits[52]=1
 const test=quantize(base,W,3,'all',{w:W,h:H,edge,bits},3,3,overlay)
 assert.equal(test.data[52],'')
 for(const i of [51,53,54,71,91,111,17])assert.equal(test.data[i],'F12')
 assert.equal(test.data.filter(Boolean).length,7)
 const all=quantize(base,W,2,'all',null,3,3,overlay)
 assert.equal(new Set(all.data).size,2)
 assert.equal(all.data[17],'F12')
 const plain=quantize(base,W,2,'all',null,3,3)
 assert.equal(plain.w,W);assert.equal(plain.h,H);assert(plain.data.every(k=>k==='H2'))
 globalThis.document=originalDoc
 console.log('Overlay coverage, locked strokes, auto mask, manual removal and palette limit PASS')
}

// Exercise the real felt wheel listener and layout with a minimal board DOM.
{
 const {readFileSync}=await import('node:fs')
 const {runInNewContext}=await import('node:vm')
 const src=readFileSync('app.js','utf8')
 const items=[{angle:-6,x:.5,y:.5},{angle:8,x:.75,y:.75}]
 const children=items.map(()=>({style:{},classList:{toggle(){}},closest(){return this}}))
 const felt={children,clientWidth:980,clientHeight:650,closest:()=>null,addEventListener(name,fn,opts){assert.equal(opts.passive,false);this[name]=fn}}
 let saved
 const context={felt,board:{items},window:{addEventListener(k,f){this[k]=f}},setTimeout,clearTimeout,
  measure:()=>({cols:16,rows:22}),clamp:(n,a,b)=>Math.min(b,Math.max(a,n)),ResizeObserver:class{observe(){}},
  all:()=>children,$:()=>({style:{}}),selected:-1,moving:null,feltPreviewFrame:0,requestAnimationFrame:()=>0,persist(){saved=items.map(a=>a.angle)}}
 runInNewContext(src.slice(src.indexOf('const feltScale='),src.indexOf('function gallery()'))+
  src.slice(src.indexOf('felt.onpointerdown='),src.indexOf('function add(){',src.indexOf('felt.onpointerdown=')))+'\narrange()',context)
 let time=0
 function wheel(target,deltaY,extra={}){
  let blocked=false
  felt.wheel({target,deltaY,timeStamp:time+=15,deltaMode:0,preventDefault(){blocked=true},...extra})
  return blocked
 }
 const [a,b]=children, width=a.style.width
 assert.equal(wheel(felt,100),false)
 assert.ok(wheel(a,100));assert.equal(items[0].angle,-1)
 assert.equal(context.selected,0)
 assert.ok(wheel(felt,-100));assert.equal(items[0].angle,-6)
 assert.ok(wheel(b,0,{shiftKey:true,deltaX:100}));assert.equal(items[1].angle,9)
 assert.equal(wheel(a,-100,{ctrlKey:true}),false)
 assert.equal(wheel(a,0,{deltaX:100}),false)
 for(let i=0;i<8;i++)wheel(b,-4)
 assert.equal(items[1].angle,4)
 wheel(a,-3,{deltaMode:1});assert.equal(items[0].angle,-11)
 assert.equal(a.style.width,width);assert.equal(a.style.width,b.style.width)
 assert.match(a.style.transform,/rotate\(-11deg\)/)
 await new Promise(r=>setTimeout(r,210));assert.deepEqual(saved,[-11,4])
 wheel(a,100);context.window.pagehide();assert.deepEqual(saved,[-6,4])
 felt.onpointerdown();assert.equal(wheel(felt,100),false)
 console.log('Felt wheel: hover, selection, direction, modifiers, touchpad, scale and saved angles PASS')
}

// Transform masks, overlays and crops in the same source coordinate space.
{
 const {operation,identity,chain,inverse,transformLayers,remap,fitBox,integerBox,hitBox,moveBox}=await get('framing')
 const mask={w:3,h:2,bits:Uint8Array.of(1,2,3,4,5,6)}
 const original=[{x:.2,y:.36,angle:-23,size:32}]
 for(const [kind,expected] of Object.entries({right:[4,1,5,2,6,3],left:[3,6,2,5,1,4],flipX:[3,2,1,6,5,4],flipY:[4,5,6,1,2,3]})){
  const m=operation(kind,3,2),t=chain(identity(3,2),m)
  assert.deepEqual([...remap(mask,3,2,t).bits],expected)
  const inv=inverse(t,3,2)
  const back=transformLayers(transformLayers(original,3,2,t),t.w,t.h,inv)[0]
  for(const key of ['x','y','angle','size'])assert(Math.abs(back[key]-original[0][key])<.00001)
  assert.equal(back.mirror,false)
  assert.deepEqual([...remap(mask,3,2,chain(t,inv)).bits],[1,2,3,4,5,6])
 }
 const crop=operation('crop',3,2,{x:1,y:0,w:2,h:2})
 const cut=remap({...mask,edge:mask},3,2,chain(crop,operation('right',2,2)))
 assert.deepEqual([...cut.bits],[5,2,6,3])
 assert.deepEqual(cut.bits,cut.edge.bits)
 const box=fitBox(480,360,1)
 assert.equal(hitBox(box,420,360,5),3)
 const smaller=moveBox({handle:3,box},365,276,480,360,1)
 assert.equal(smaller.w,smaller.h)
 assert.deepEqual(integerBox(smaller,480,360),{x:60,y:0,w:305,h:305})
 assert.equal(moveBox({handle:'move',box,x:100,y:100},500,220,480,360,1).x,120)
 console.log('Frame rotation, mirrors, crop bounds, layer roundtrip and masks PASS')
}
{
 const {quantize}=await get('convert'),prev=globalThis.document
 const size=64,rgba=new Uint8ClampedArray(4*size*size)
 const image={width:size,height:size,getContext:()=>({drawImage(){},getImageData:()=>({data:rgba.slice()})})}
 globalThis.document={createElement:()=>image}
 let randomSeed=3322
 const random=()=>{randomSeed=randomSeed*16807%2147483647;return randomSeed/2147483647}
 for(const amplitude of [6,12,18]){
  for(let i=0;i<size*size;i++){
   const x=i%size,y=i>>6
   const shade=[218,185,172].map(v=>v+Math.round((random()*2-1)*amplitude))
   rgba.set([...(x===y&&x>10&&x<50?[180,144,140]:shade),255],4*i)
  }
  const run=(level,protection)=>quantize(image,size,17,'all',null,level,1,null,protection).data
  const raw=run(0),out=run(2)
  const dots=data=>data.filter((k,i)=>![-1,1,-size,size,size+1,size-1,-size+1,-size-1].some(d=>data[i+d]===k)).length
  for(let x=11;x<50;x++)assert.equal(out[x*65],raw[x*65])
  assert(dots(out)<Math.max(1,.03*dots(raw)))
  const protectedArea={w:size,h:size,bits:new Uint8Array(size*size)}
  const changed=raw.findIndex((k,i)=>out[i]!==k)
  assert(changed>=0)
  protectedArea.bits[changed]=1
  assert.equal(run(3,protectedArea)[changed],raw[changed])
  console.log('Noisy field',amplitude,'isolated cells',dots(raw),'to',dots(out),'39 diagonal beads and brush protection PASS')
 }
 globalThis.document=prev
}

// Project records retain guide and placed layers independently. Time is
// cumulative, excludes paused periods, and never wraps after 24 hours.
{
 const original=globalThis.document
 globalThis.document={querySelectorAll:()=>[]}
 const {parseGrid,validateGrid,pack,unpack,stopwatch,progress,duration}=await get('collection')
 const {withGrid,pngGrid}=await get('gridpng')
 const {tapSamples}=await get('listening')
 globalThis.document=original
 const guide=parseGrid('H1,H2,F12\n0,.,A6')
 const g={w:3,h:2,data:['','H2','A6','','','A6']}
 const item={id:'preview',ms:7643,name:'测试',g,guide}
 assert.deepEqual(unpack(pack(item)),item)
 const pr=progress(g,guide)
 assert.equal(pr.count,4);assert.equal(pr.done,2);assert.equal(pr.correct.A6,1)
 assert.equal(progress({...g,data:Array(6).fill('')},guide).done,0)
 assert.deepEqual(parseGrid(JSON.stringify(guide)),guide)
 assert.throws(()=>parseGrid('F12,F13\nH1'));assert.throws(()=>parseGrid('色号,数量\nA6,12'))
 assert.throws(()=>validateGrid({...g,data:['H1']}))
 const dyes=Object.keys(P)
 const allDyes={w:17,h:Math.ceil(dyes.length/17),data:dyes}
 while(allDyes.data.length<allDyes.w*allDyes.h)allDyes.data.push('')
 assert.deepEqual(unpack(pack({...item,g:allDyes,guide:null})).g,allDyes)
 const base=new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')])
 assert.equal(await pngGrid(base),null)
 const out=withGrid(base,guide)
 assert.deepEqual(await pngGrid(out),guide)
 const corrupted=new Uint8Array(await out.arrayBuffer());corrupted[57]^=1
 assert.equal(await pngGrid(new Blob([corrupted])),null)
 let now=1
 const clock=stopwatch(()=>now)
 clock.run(true);now+=3000;clock.run(true);now+=2000;clock.run(false);now+=12000
 assert.equal(clock.value(),5000)
 clock.run(true);now+=1250;assert.equal(clock.value(),6250)
 clock.reset(7900);assert.equal(clock.value(),7900)
 assert.equal(duration(3600*1000*27+61400),'27:01:01')
 console.log('Album, all dyes, guide progress, CSV/JSON, labelled PNG and stopwatch PASS')
 for(const rate of [44100,48000]){
  const sound=tapSamples(rate,rand)
  assert(sound.every(Number.isFinite))
  assert(Math.max(...sound.map(Math.abs))<1)
  assert(sound.some(v=>Math.abs(v)>.1))
  assert(sound.slice(-80).every(v=>Math.abs(v)<.001))
 }
 console.log('Placement sound: short decay, valid samples, no clipping at 44.1/48 kHz PASS')
}

{
 const {runInNewContext}=await import('node:vm'), {readFileSync}=await import('node:fs')
 const src=readFileSync('app.js','utf8')
 const code=src.slice(src.indexOf('function isPicking()'),src.indexOf("const felt=$('felt')"))
 const noop=()=>{},els={},$=id=>els[id]??={style:{setProperty:noop},offsetWidth:85,offsetHeight:30}
 const stage={style:{},classList:{toggle(k,v){stage[k]=v}},clientWidth:500,clientHeight:400,setPointerCapture:noop}
 const buttons=['pick','pen','eraser','line','bucket','move'].map(tool=>({dataset:{tool},setAttribute:noop,classList:{toggle(k,v){this[k]=v}}}))
 const w={},ctx={stage,window:w,P,document:{body:{hasAttribute:()=>false}},HTMLElement:class{},$,all:()=>buttons,icon:()=>'',draw:noop,editing:()=>ctx.page==='edit',view:'flat',page:'edit',tool:'bucket',altPick:false,hover:-1,guide:{data:['A6','H1','','H2']},g:{data:['F12','','',''],w:4,h:1},focus:'A6',nameOf:k=>k,clamp:(n,a,b)=>Math.max(a,Math.min(b,n)),drag:null,flipFrame:0,cancelAnimationFrame:noop,cell:e=>e.index,pick:k=>ctx.color=k,setTool:k=>ctx.tool=k,stats:noop,toast:noop}
 $('guideOn').checked=true
 runInNewContext(code,ctx)
 const alt={key:'Alt',code:'AltLeft',altKey:true,preventDefault:noop,target:{matches:()=>false}}
 function click(index,altKey=false){
  const e={index,altKey,button:0,pointerId:1,preventDefault:noop}
  stage.onpointerdown(e);stage.onpointerup(e)
 }
 for(const tool of ['pen','eraser','line','bucket','move']){
  ctx.tool=tool
  w.onkeydown(alt)
  assert(stage.sampling&&buttons[0].classList.active)
  click(0);assert.equal(ctx.color,'F12');assert.equal(ctx.focus,'')
  ctx.samplePreview(0,0,20);assert.equal($('pickPreview').textContent,'F12')
  click(1);assert.equal(ctx.color,'H1')
  ctx.samplePreview(0,0,20);assert.equal($('pickPreview').textContent,'蓝图 · H1')
  click(3);assert.equal(ctx.color,'H2')
  click(2);assert.equal(ctx.color,'H2')
  $('guideOn').checked=false;click(1);assert.equal(ctx.color,'H2')
  ctx.samplePreview(0,0,20);assert($('pickPreview').hidden)
  $('guideOn').checked=true
  w.onkeyup(alt);assert(!stage.sampling);assert.equal(ctx.tool,tool)
  assert(buttons.find(b=>b.dataset.tool===tool).classList.active)
 }
 w.onkeydown(alt);w.onblur();assert(!ctx.altPick)
 ctx.view='model';w.onkeydown(alt);assert(!ctx.altPick);ctx.view='flat'
 ctx.page='board';w.onkeydown(alt);assert(!ctx.altPick);ctx.page='edit'
 w.onkeydown({...alt,target:{matches:()=>true}});assert(!ctx.altPick)
 click(0,true);assert.equal(ctx.color,'F12');assert.equal(ctx.tool,'move')
 ctx.tool='pick';click(1);assert.equal(ctx.tool,'pen');assert.equal(ctx.color,'H1')
 assert.deepEqual(ctx.g.data,['F12','','',''])
 console.log('Alt picker: tool restore, hover, guide, empty, blur, view guards and one-shot pick PASS')
}

// Source coverage, topology, deterministic discrete palette assignment.
{
 const oldDocument=globalThis.document,side=32,at=(x,y)=>side*y+x
 function fixture(pixel,scale=1){
  const width=side*scale,p=new Uint8ClampedArray(width*width*4)
  for(let y=0;y<width;y++)for(let x=0;x<width;x++){
   const [k,alpha=255]=pixel(x,y);p.set([...rgb(P[k]),alpha],4*(y*width+x))
  }
  const source={width,height:width,getContext:()=>({getImageData:()=>({data:p.slice()})})}
  const reduced=new Uint8ClampedArray(side*side*4)
  for(let i=0;i<side*side;i++){
   const v=[0,0,0,0]
   for(let a=0;a<scale;a++)for(let b=0;b<scale;b++){
    const j=4*((Math.floor(i/side)*scale+a)*width+(i%side)*scale+b)
    for(let c=0;c<4;c++)v[c]+=p[j+c]
   }
   reduced.set(v.map(n=>n/(scale*scale)),4*i)
  }
  globalThis.document={createElement:()=>({getContext:()=>({drawImage(){},getImageData:()=>({data:reduced.slice()})})})}
  return source
 }
 const outline=fixture((x,y)=>{
  if(y===9&&x===5)return ['F12']
  if(y===9&&x===10)return ['F12',105]
  if(y===9&&x===15)return ['F12',142]
  if(y===10&&x===20)return ['F12',98]
  if(y===10&&x===25||y===18&&x===20)return ['F12',0]
  if(y===22&&x===4)return ['H2']
  if(x>=3&&x<=6&&y>=20&&y<=25)return ['H7']
  return ['F12',y>=10?255:0]
 })
 const run=(s,mask=null)=>quantize(outline,side,6,'all',mask,2,s).data
 const raw=run(0)
 assert(raw[at(10,9)]&&!raw[at(20,10)])
 for(const level of [1,2,3]){
  const q=run(level)
  assert.equal(q[at(5,9)],'F12','solid one-cell tip')
  assert.equal(q[at(10,9)],'','weak fringe')
  assert.equal(q[at(20,10)],'F12','weak notch')
  assert.equal(q[at(25,10)],'','clear open notch')
  assert.equal(q[at(20,18)],'','enclosed hole')
  assert.equal(q[at(4,22)],'H2','eye glint')
  const mask={w:side,h:side,bits:new Uint8Array(side*side)}
  mask.bits[at(10,9)]=2;mask.bits[at(20,10)]=1
  const manual=run(level,mask)
  assert(manual[at(10,9)]&&!manual[at(20,10)])
 }
 assert(run(1)[at(15,9)]&&!run(3)[at(15,9)],'strength controls ambiguous fringe')
 for(const masked of [false,true]){
  const scale=8,W=side*scale
  const line=(x,y)=>y===89&&x>=32&&x<208
  const tile=fixture((x,y)=>line(x,y)?['H7']:['H2',masked?255:0],scale)
  const edge={w:W,h:W,bits:Uint8Array.from({length:W*W},(_,i)=>+!line(i%W,Math.floor(i/W)))}
  const mask=masked?{w:1,h:1,bits:[0],edge}:null
  const result=quantize(tile,side,6,'all',mask,2,3)
  assert.equal(result.data.filter(Boolean).length,22)
  for(let x=4;x<26;x++)assert.equal(result.data[at(x,11)],'H7')
 }
 const artwork=fixture((x,y)=>{
  if(y===9&&x===5)return ['H2']
  if(y===9&&x===10||y===10&&x===25)return ['H7']
  if(y===9&&x===15)return ['F12']
  if(y===10&&x===20)return ['C11']
  return [['H13','H9','H11','H8','H3','H10','H14','H12'][x>>2]]
 })
 for(const n of [0,1,2,3]){
  const q=quantize(artwork,side,6,'all',null,n,3)
  assert.equal(new Set(q.data).size,6)
  assert.equal(q.data[at(15,9)],'F12')
  assert.equal(q.data[at(20,10)],'C11')
  assert.equal(q.data[at(10,9)],'H7')
  assert.deepEqual(q,quantize(artwork,side,6,'all',null,n,3))
 }
 globalThis.document=oldDocument
 console.log('Contour: solid tips, open notches, holes, glints, area, manual overrides, 1/8-width masked/alpha strokes and 6-dye accents PASS')
}

// A single transaction must change all matching cells and nothing else.
// Replay the converter's mappings after resizing without restoring an old grid.
{
 const {extendMapping,applyMapping,mergePlan}=await get('merge')
 const {dyeDistance}=await get('convert')
 assert.equal(dyeDistance('F12','F12'),0)
 assert(dyeDistance('F12','A14')<dyeDistance('F12','H7'))
 const grid=['F12','A14','H2','H1','','A14','C7','F12']
 const counts=[['F12',2],['A14',2],['H2',1],['H1',1],['C7',1]]
 const sel=new Set(['F12','A14'])
 for(const [target,changed,after,amount] of [['F12',2,4,4],['E12',4,4,4],['C7',4,3,5]]){
  const plan=mergePlan(counts,sel,target)
  assert.deepEqual([plan.changed,plan.after,plan.amount],[changed,after,amount])
  const out=applyMapping(grid,extendMapping(new Map(),plan.replace,target))
  assert.deepEqual(out,[target,target,'H2','H1','',target,'C7',target])
  assert.equal(new Set(out.filter(Boolean)).size,after)
 }
 const noChange=mergePlan(counts,new Set(['F12']),'F12')
 assert.equal(noChange.changed,0)
 const dyes=Object.keys(P),history=[new Map()]
 let expected=grid.slice()
 for(let step=0;step<100;step++){
  const chosen=new Set([expected[(step*5)%8],dyes[step],dyes[(step*13)%221]].filter(Boolean))
  const target=dyes[(step*17)%221]
  expected=expected.map(k=>chosen.has(k)?target:k)
  const map=extendMapping(history.at(-1),chosen,target)
  history.push(map)
  assert.deepEqual(applyMapping(grid,map),expected)
  assert.equal(expected.filter(Boolean).length,7)
 }
 assert.deepEqual(applyMapping(grid,history[0]),grid)
 const {readFileSync}=await import('node:fs'),{runInNewContext}=await import('node:vm')
 const code=readFileSync('app.js','utf8'),noop=()=>{}
 const ctx={applyMapping,extendMapping,conversionMap:new Map(),undo:[],redo:[],page:'convert',stats:noop,preview:noop,sync:noop}
 runInNewContext(code.slice(code.indexOf('function remapConversion'),code.indexOf('function convertedGrid'))+
 code.slice(code.indexOf('function updateConversion'),code.indexOf("on('mergeUndo'")),ctx)
 ctx.g=ctx.remapConversion({data:grid,w:4,h:2})
 ctx.undo.push(ctx.conversionMap)
 ctx.updateConversion(extendMapping(ctx.conversionMap,sel,'E12'))
 ctx.undo.push(ctx.conversionMap)
 ctx.updateConversion(extendMapping(ctx.conversionMap,new Set(['E12']),'C7'))
 const resized=['A14','F12','E12','C7','','H1','H2','C7','A14']
 ctx.g=ctx.remapConversion({data:resized,w:3,h:3})
 assert.deepEqual(ctx.g.data,['C7','C7','C7','C7','','H1','H2','C7','C7'])
 ctx.mergeStep(ctx.undo,ctx.redo)
 assert.deepEqual(ctx.g.data,['E12','E12','E12','C7','','H1','H2','C7','E12'])
 ctx.mergeStep(ctx.undo,ctx.redo)
 assert.deepEqual(ctx.g.data,resized)
 ctx.mergeStep(ctx.redo,ctx.undo)
 assert.equal(ctx.g.data.length,9);assert.equal(ctx.g.data[0],'E12')
 console.log('Merge: selected/existing/new dye, empty/clear cells, 100 mappings, resizing and undo/redo PASS')
}

// Mirror by board coordinates, preserving blank margins, transparent beads,
// and a separate optional guide. Exercise the same history as the editor.
{
 const {mirrorCells}=await get('framing')
 const {runInNewContext}=await import('node:vm'),{readFileSync}=await import('node:fs')
 const src=readFileSync('app.js','utf8'),html=readFileSync('index.html','utf8')
 assert(!html.includes('data-frame="flip'))
 assert(html.includes('data-frame="left"')&&html.includes('data-frame="right"'))
 const raw={w:3,h:2,data:['A6','H1','','H2','','F12']}
 assert.deepEqual(mirrorCells(raw,'x'),['','H1','A6','F12','','H2'])
 assert.deepEqual(mirrorCells(raw,'y'),['H2','','F12','A6','H1',''])
 for(const [w,h] of [[1,1],[1,8],[7,1],[4,5],[7,8],[150,220]]){
  const data=Array.from({length:w*h},(_,i)=>raw.data[i%raw.data.length])
  for(const axis of ['x','y']){
   const reflected=mirrorCells({w,h,data},axis)
   assert.deepEqual(mirrorCells({w,h,data:reflected},axis),data)
  }
 }
 const noop=()=>{},control={checked:true}
 const grid={...raw,data:raw.data.slice()},ref={...raw,data:['A6','H1','F12','H2','H7','F12']}
 const before=grid.data.slice()
 const vm={mirrorCells,g:grid,guide:ref,editing:()=>true,hasGuide:()=>!!vm.guide,$:()=>control,on:noop,
  toast:noop,queueDraft:noop,stats:noop,sync:noop,projects:{changed:()=>true},drag:null,anim:0,
  hover:-1,undo:[],redo:[],changes:false,t:0,total:4,view:'flat',review:false}
 runInNewContext(src.slice(src.indexOf('function mirrorState()'),src.indexOf('// Both pages have their own undo')),vm)
 vm.mirrorEditor('x')
 assert.deepEqual(vm.guide.data,mirrorCells(ref,'x'))
 assert.deepEqual(grid.data,mirrorCells(raw,'x'))
 control.checked=false
 vm.mirrorEditor('y')
 assert.deepEqual(vm.guide.data,mirrorCells(ref,'x'))
 for(let n=0;n<2;n++)vm.historyStep(vm.undo,vm.redo)
 assert.deepEqual(grid.data,before);assert.equal(vm.guide,ref)
 vm.historyStep(vm.redo,vm.undo);assert.deepEqual(vm.guide.data,mirrorCells(ref,'x'))
 vm.guide=null;vm.historyStep(vm.undo,vm.redo)
 assert.equal(vm.guide,null);assert.deepEqual(grid.data,before)
 grid.data=Array(6).fill('');vm.guide=ref;control.checked=true
 vm.mirrorEditor('y');assert.deepEqual(vm.guide.data,mirrorCells(ref,'y'))
 assert(!grid.data.some(Boolean))
 vm.historyStep(vm.undo,vm.redo);assert.equal(vm.guide,ref)
 console.log('Mirror: rectangular, odd, empty and 1-wide grids, guide sync, guide-only, removal, undo and redo PASS')
}
{
 const {toneSettings,tapSamples}=await get('listening')
 assert.deepEqual(toneSettings(),{material:'plastic',pitch:0,crisp:50,tail:100})
 assert.deepEqual(toneSettings({material:'unknown',pitch:200,crisp:-44,tail:Infinity}),{material:'plastic',pitch:12,crisp:0,tail:100})
 const tones=['plastic','wood','glass','felt']
 const voices=tones.map(material=>tapSamples(48000,()=>.5,{material}))
 for(const [i,v] of voices.entries()){
  for(const other of voices.slice(i+1))assert.notDeepEqual(v,other)
  for(const change of [{pitch:4},{crisp:90},{tail:55}])assert.notDeepEqual(v,tapSamples(48000,()=>.5,{material:tones[i],...change}))
 }
 let seed=345,random=()=>{seed=seed*16807%2147483647;return seed/2147483647}
 let peak=0,count=0
 for(const rate of [44100,48000])for(const material of tones)for(const pitch of [-12,0,12])for(const crisp of [0,50,100])for(const tail of [40,100,180]){
  const a=tapSamples(rate,random,{material,pitch,crisp,tail})
  assert(a.every(Number.isFinite));assert.equal(Math.abs(a.at(-1)),0)
  const pk=Math.max(...a.map(Math.abs))
  assert(pk>.05&&pk<=.881);peak=Math.max(peak,pk);count++
 }
 console.log('Timbre: '+count+' parameter sets at 44.1 and 48 kHz, all presets and controls distinct, peak '+peak.toFixed(3)+' PASS')
}

// The raw sampling rectangle is distinct from the physical board. Check
// every row, not only the metadata: padding must be empty and centered.
{
 const {imageArea,innerSide,squareGrid}=await get('convert')
 const {validateGrid,pack,unpack}=await get('collection')
 const {pngGrid,withGrid}=await get('gridpng')
 const old=globalThis.document
 function solid(w,h){
  const data=new Uint8ClampedArray(w*h*4)
  const color=[...rgb(P.F12),255]
  for(let i=0;i<data.length;i+=4)data.set(color,i)
  return {data}
 }
 globalThis.document={createElement:()=>({getContext:()=>({drawImage(){},getImageData:(x,y,w,h)=>solid(w,h)})})}
 let runs=0
 for(const [width,height] of [[120,60],[60,120],[51,51],[1,340],[340,1],[37,59]]){
  const img={width,height,getContext:()=>({getImageData:()=>solid(width,height)})}
  for(const side of [8,49,52,78,104,150])for(const border of ['none','H1','H7']){
   const rim=border!=='none',span=rim?side-2:side
   const r=imageArea(img,side,border)
   assert.equal(innerSide(side,border),span)
   assert.equal(Math.max(r.w,r.h),span)
   assert(Math.abs(r.x*2+r.w-side)<=1&&Math.abs(r.y*2+r.h-side)<=1)
   const w=width>=height?span:Math.max(1,Math.round(width/height*span))
   const h=height>=width?span:Math.max(1,Math.round(height/width*span))
   const x=Math.floor((side-w)/2),y=Math.floor((side-h)/2)
   const q=convert(img,side,17,'all',null,2,1,border)
   assert.equal(q.w,side);assert.equal(q.h,side);assert.equal(q.data.length,side*side)
   assert.equal(q.links,0)
   assert.equal(q.rim,rim?2*(w+h)+4:0)
   for(let i=0;i<q.data.length;i++){
    const u=i%side-x,v=Math.floor(i/side)-y
    const expected=u>=0&&v>=0&&u<w&&v<h?'F12':rim&&u>=-1&&v>=-1&&u<=w&&v<=h?border:''
    assert.equal(q.data[i],expected)
   }
   if(side===52&&border==='H1'){
    const painted=convert(img,side,17,'all',null,2,1,border,null,null,true)
    assert.deepEqual(painted.data,q.data.map(k=>k===border?'':k))
    const expected=validateGrid(q)
    assert.deepEqual(unpack(pack({g:expected})).g,expected)
    const sample=new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')],{type:'image/png'})
    assert.deepEqual(await pngGrid(withGrid(sample,q)),expected)
   }
   runs++
  }
 }
 const src={w:2,h:5,data:['A6','','','H1','F12','','','H7','H2','']}
 const padded=squareGrid(src)
 assert.equal(padded.h,5);assert.equal(padded.w,5)
 assert.deepEqual(padded.data.filter(Boolean),src.data.filter(Boolean))
 assert.equal(padded.data[1],'A6');assert.equal(padded.data[7],'H1')
 globalThis.document=old
 console.log('Square boards: '+runs+' cases, exact counts, centering, margins, both borders, brush view, album and PNG roundtrip PASS')
}

// A protection stroke in the square preview must address the same source
// tile as the cutout mask, never clamp an empty margin to a real edge.
{
 const {readFileSync}=await import('node:fs'),{runInNewContext}=await import('node:vm')
 const {imageArea,innerSide,scaleMask}=await get('convert')
 const js=readFileSync('composer.js','utf8')
 const code=js.slice(js.indexOf('function area()'),js.indexOf(' const current=()=>'))
 for(const base of [{width:24,height:8},{width:8,height:24}])for(const border of ['none','H7','H1']){
  const side=53,rect=imageArea(base,side,border),{w,h,x,y}=rect,drawn=[]
  const noop=()=>{},ctx={save:noop,restore:noop,fillRect:(...r)=>drawn.push(r)}
  const env={ctx,imageArea,innerSide,scaleMask,base,width:{value:side},getBorder:()=>border,
   stage:{width:side*10,height:side*10},cached:{grid:{w:side,h:side}},drag:{},
   keep:{w,h,bits:new Uint8Array(w*h)},$:()=>({value:1}),brush:1,draw:noop}
  runInNewContext(code,env)
  env.mark(5,5)
  assert(!env.keep.bits.some(Boolean))
  env.mark(x*10+5,y*10+5)
  assert.equal(env.keep.bits[0],1)
  env.mark(side*10-5,side*10-5)
  env.mark((x+w)*10-5,(y+h)*10-5)
  assert.equal(env.keep.bits[w*h-1],1)
  assert.equal(env.keep.bits.filter(Boolean).length,2)
  env.paintKeep()
  assert.deepEqual(drawn,[[x*10,y*10,10,10],[(x+w-1)*10,(y+h-1)*10,10,10]])
 }
 console.log('Square board protection: both orientations, odd padding, margin rejection, first/last cell and overlay PASS')
}

// Near dyes can be common elsewhere without touching the rare cells.
{
 const old=globalThis.document,side=48,rgba=new Uint8ClampedArray(4*side*side)
 const img={width:side,height:side,getContext:()=>({drawImage(){},getImageData:()=>({data:rgba.slice()})})}
 globalThis.document={createElement:()=>img}
 const dots=[6,13,20,27,34,41].map(y=>side*y+39)
 const line=dots.map((_,i)=>(5+i)*side+4+i)
 const patch=dots.map((_,i)=>side*(20+(i>>1))+7+i%2)
 const run=(n,protect=null)=>convert(img,side,17,'all',null,n,1,'none',null,protect)
 for(const [main,minor,other] of [['C13','C23','A23'],['H10','H9','A11'],['H22','H11','B20'],['G1','G18','A16']]){
  const fill=marks=>{
   for(let i=0;i<side*side;i++)rgba.set([...rgb(P[marks.includes(i)?minor:i%side<32?main:other]),255],4*i)
  }
  fill(dots)
  const raw=run(0)
  assert.equal(raw.merged,0);assert.equal(new Set(raw.data).size,3)
  for(const n of [1,2,3]){
   const result=run(n)
   assert.equal(result.merged,6)
   assert.deepEqual(result.data,raw.data.map(k=>k===minor?main:k))
   assert.equal(new Set(result.data).size,2)
   assert.equal(result.data.filter(Boolean).length,side*side)
  }
  const keep={w:side,h:side,bits:new Uint8Array(side*side)}
  keep.bits[dots[0]]=1
  const kept=run(3,keep)
  assert.equal(kept.merged,5);assert.equal(kept.data[dots[0]],minor)
  fill([...dots,...line,...patch])
  for(const n of [2,3]){
   const mixed=run(n)
   for(const i of [...line,...patch])assert.equal(mixed.data[i],minor)
   for(const i of dots)assert.equal(mixed.data[i],main)
   assert.equal(mixed.merged,6)
  }
 }
 globalThis.document=old
 console.log('Sparse near dyes: 4 palettes, 3 strengths, 6 isolated beads, 6-bead diagonal and 2x3 patch, brush, totals and off switch PASS')
}

// Portable codes work independently of localStorage and include the full
// grid, including blank positions and clear beads.
{
 const {shareCode,readCode}=await get('share')
 const keys=['',...Object.keys(P)]
 for(const [w,h] of [[1,1],[222,1],[48,48],[150,150],[222,222]]){
  const data=Array.from({length:w*h},(_,i)=>w===222&&h===1?keys[i]:keys[Math.floor(rand()*keys.length)])
  data[data.length-1]=w===222&&h===1?keys.at(-1):'H1'
  const g={w,h,data},code=await shareCode(g)
  assert.deepEqual(await readCode(code.match(/.{1,72}/g).join('\n')),g)
  await assert.rejects(readCode(code.slice(0,-3)))
  await assert.rejects(readCode(code.slice(0,7)+(code[7]==='B'?'A':'B')+code.slice(8)))
 }
 await assert.rejects(shareCode({w:1,h:1,data:['']}))
 await assert.rejects(readCode('nonsense'))
 console.log('Share codes, all palette IDs, clear, empty, damaged, rectangular and max size PASS')
}
{
 const {sheetLines}=await get('sheet')
 for(const color of ['#ff98ef','#000000','#ffffff']){
  const marks=[]
  const ctx={save(){},restore(){},beginPath(){this.lines=[]},moveTo(x,y){this.lines.push([x,y])},lineTo(){},stroke(){marks.push([this.strokeStyle,this.lineWidth,...this.lines])}}
  sheetLines(ctx,14,7,40,30,10,color)
  assert.deepEqual(marks[2],[color,3,[30,10],[30,10],[230,10],[30,210],[430,10]])
  assert(marks[1][1]>marks[2][1]&&marks[0][1]<marks[2][1])
 }
 console.log('PNG grid: 5-cell markers, both axes, colours, thin lines and contrast underlay PASS')
}

{
 const {quantize}=await get('convert')
 const oldDoc=globalThis.document
 function fixture(side,scale,paint){
  const w=side*scale,p=new Uint8ClampedArray(4*w*w),reduced=new Uint8ClampedArray(4*side*side)
  const sums=new Float64Array(4*side*side)
  for(let y=0;y<w;y++)for(let x=0;x<w;x++){
   const i=Math.floor(y/scale)*side+Math.floor(x/scale)
   const c=paint(x,y,i)
   for(let j=0;j<3;j++){p[4*(y*w+x)+j]=c[j];sums[4*i+j]+=p[4*(y*w+x)+j]}
   p[4*(y*w+x)+3]=255
  }
  for(let i=0;i<reduced.length;i++)reduced[i]=i%4===3?255:sums[i]/scale**2
  globalThis.document={createElement:()=>({getContext:()=>({drawImage(){},getImageData:()=>({data:reduced.slice()})})})}
  return {width:w,height:w,getContext:()=>({getImageData:()=>({data:p})})}
 }
 const side=48,white=rgb(P.H2),dark=rgb(P.H6),blue=rgb(P.C8),gold=rgb(P.A4)
 for(const scale of [12,23,40]){
  const img=fixture(side,scale,(x,y)=>{
   if(y>=scale*4&&y<scale*44){
    if(x===scale*8+1)return white
    if(x===scale*22+3)return blue
    if(x===scale*36+2)return dark
   }
   if(Math.abs(x-13.5*scale)<.145*scale&&Math.abs(y-19.5*scale)<.145*scale)return gold
   return x<16*scale?dark:white
  })
  const q=quantize(img,side,17,'all',null,2,1)
  const hits=[8,22,36].map((x,i)=>Array.from({length:40},(_,j)=>q.data[(j+4)*side+x]).filter(k=>k===['H2','C8','H6'][i]).length)
  assert.deepEqual(hits,[40,40,40]);assert.equal(q.data[19*side+13],'A4')
  console.log('HD lines',scale,hits,q.data[19*side+13],new Set(q.data))
 }
 for(const scale of [1,12]){
  const img=fixture(side,scale,(x,y,i)=>{
   const t=(i%side)*.88
   const a=(Math.sin(i*153.3)*8+Math.cos(i*47.95)*5)
   return [201+t+a,167+t+a,158+t+a]
  })
  for(const level of [0,1,2,3]){
   const arr=quantize(img,side,17,'all',null,level,1).data
   const jumps=arr.filter((k,i)=>i>=side&&arr[i-side]!==k).length
   if(level===2){assert(jumps<=20);assert.equal(new Set(arr).size,4)}
   console.log('gradient',scale,level,jumps,new Set(arr))
  }
 }
 globalThis.document=oldDoc
}

// Drive clipboard import, including the ordinary replace guard, without
// touching a real user's draft or depending on browser clipboard grants.
{
 const {readFileSync}=await import('node:fs'),{runInNewContext}=await import('node:vm')
 const {bindImport,shareCode}=await get('share'),{validateGrid}=await get('collection')
 const old=globalThis.document,src=readFileSync('app.js','utf8')
 const nodes={clearParts:{},shortenCode:{},blueText:{value:'',isConnected:true,focus(){},select(){}},readCode:{},blueHint:{},modal:{open:true,close(){this.open=false}}}
 const captured=[]
 const vm={validateGrid,toast(){},startEdit:(...args)=>captured.push(args),replaceEdit:fn=>fn()}
 runInNewContext(src.slice(src.indexOf('function beginGuide('),src.indexOf("on('toGuide'")),vm)
 const grid={w:3,h:2,data:['H1','','H2','F1','H7','']}
 const code=await shareCode(grid)
 globalThis.document={getElementById:k=>nodes[k]}
 const original=Object.getOwnPropertyDescriptor(globalThis,'navigator')
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{clipboard:{readText:async()=>code}}})
 try{
  bindImport(vm.useGuide)
  await nodes.readCode.onclick()
  assert.equal(captured.length,1)
  const [placed,guide]=captured[0]
  assert.deepEqual([...guide.data],grid.data)
  assert.equal(placed.data.length,6);assert(!placed.data.some(Boolean))
  assert.equal(nodes.modal.open,false)
  nodes.modal.open=true;nodes.blueText.value='BD1-truncated'
  await nodes.readCode.onclick()
  assert.equal(captured.length,1);assert(nodes.modal.open)
  console.log('Clipboard to empty board, H1, H2, blanks and rejection of truncated code PASS')
 }finally{
  if(original)Object.defineProperty(globalThis,'navigator',original)
  else delete globalThis.navigator
  globalThis.document=old
 }
}

// Compatibility fixture was generated by the original BD1 encoder.
{
 const {shareCode,readCode}=await get('share')
 const {encodePattern,decodePattern,fold,unfold}=await get('compact')
 const old='BD1-AQDNMb54nOPiCtxBewgANKAz1w'
 const sample={w:10,h:10,data:Array.from({length:100},(_,i)=>i%2?'H1':'C3')}
 assert.deepEqual(await readCode(old),sample)
 assert.deepEqual(await readCode('BD3-igoKAlG4M6eQh9seXw'),sample)
 assert.deepEqual(await readCode('BD2-炂溠坆蘳矤噽穹洀'),sample)
 const codes=['',...Object.keys(P).sort()],prefixes=new Set()
 for(let trial=0;trial<200;trial++){
  const w=trial===0?222:1+Math.floor(rand()*100),h=trial===0?222:1+Math.floor(rand()*100)
  const k=[1,2,3,7,17,64,222][trial%7]
  const raw=new Uint8Array(w*h)
  for(let i=0;i<raw.length;i++){
   const x=i%w,y=(i-x)/w
   const back=trial%4===0?Math.min(x,w-1-x):x
   const top=trial%3===0?Math.min(y,h-1-y):y
   raw[i]=(top<y||back<x)?raw[top*w+back]:trial%13===0?((i%43)+1):1+Math.floor(rand()*k)%221
   if(trial%11===0&&i>1&&rand()<.94)raw[i]=raw[i-1]
  }
  const {cells,width,flags}=fold(raw,w,h)
  const decoded=decodePattern(encodePattern(cells,width),width,cells.length)
  assert.deepEqual(unfold(decoded,w,h,flags),raw)
  const grid={w,h,data:Array.from(raw,k=>codes[k])}
  const english=await shareCode(grid)
  assert(/^BD[134]-[A-Za-z0-9_-]+$/.test(english))
  assert.deepEqual(await readCode(english),grid)
  await assert.rejects(readCode(english.slice(0,-1)))
  assert.equal(await shareCode(grid),english)
  prefixes.add(english.slice(0,4))
  const j=4+Math.floor(rand()*(english.length-4))
  await assert.rejects(readCode(english.slice(0,j)+(english[j]==='a'?'b':'a')+english.slice(j+1)))
 }
 assert(prefixes.size>=2)
 console.log('200 ASCII-only round trips, BD1/BD2 imports, odd/even reflections and damaged text PASS')

}

{
 const {bindImport,readCode}=await get('share')
 const oldDoc=globalThis.document,original=Object.getOwnPropertyDescriptor(globalThis,'navigator')
 const old='BD1-AQDNMb54nOPiCtxBewgANKAz1w'
 const nodes={clearParts:{},chatSettings:{},chatPager:{},chatLimit:{value:'1000'},wholeCode:{},nextPart:{},prevPart:{},partIndex:{},blueText:{value:old,isConnected:true},shortenCode:{hidden:true},readCode:{},modal:{open:true},blueHint:{},shareText:{},copyHint:{},codeSize:{}}
 let ready,text,imports=0
 const loaded=new Promise(resolve=>{ready=resolve})
 nodes.copyCode={set disabled(flag){if(!flag)ready()}}
 globalThis.document={getElementById:k=>nodes[k]}
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{clipboard:{writeText:async t=>{text=t}}}})
 try{
  bindImport(()=>imports++,(title,html)=>{
   assert(!html.includes('shareModes'))
   assert(html.includes('id="chatLimit"')&&html.includes('id="copyCode"'))
  })
  nodes.blueText.oninput()
  assert.equal(nodes.shortenCode.hidden,false)
  await nodes.shortenCode.onclick()
  await loaded
  assert.equal(imports,0)
  await nodes.copyCode.onclick()
  assert.equal(text,nodes.shareText.value)
  assert(/^BD[134]-[A-Za-z0-9_-]+$/.test(text))
  assert.equal(parseInt(nodes.codeSize.textContent),text.length)
  assert.deepEqual(await readCode(text),await readCode(old))
  console.log('Single code, no format switch, old code conversion, lengths and clipboard copy PASS')
 }finally{
  globalThis.document=oldDoc
  if(original)Object.defineProperty(globalThis,'navigator',original)
  else delete globalThis.navigator
 }
}

{
 const {splitCode,partInbox}=await get('parts')
 const {encodeEdges,decodeEdges,edgePacket,readEdges}=await get('compact')
 const {shareCode,readCode,bindImport}=await get('share')
 for(const n of [51,100,200,499,500,931,1000,49300,66000]){
  const code='BD4-'+('aB-_13UZ'.repeat(Math.ceil(n/8))).slice(0,n-4)
  for(const limit of [50,51,80,100,140,200,500,1000,2000]){
   const messages=splitCode(code,limit)
   assert(messages.every(s=>s.length<=limit))
   if(messages.length===1){assert.equal(messages[0],code);continue}
   assert.equal(partInbox().add(messages.slice().reverse().join('\n')).code,code)
   if(n<1000){
    const inbox=partInbox()
    assert.equal(inbox.add(messages[0]).received,1)
    assert.equal(inbox.add(messages[0]).received,1)
    assert.throws(()=>inbox.add(splitCode(code+'A',limit)[0]))
    let r
    for(const part of messages.slice(1).reverse())r=inbox.add(part)
    assert.equal(r.code,code);assert(!inbox.pending())
    const broken=messages.join('\n')
    assert.throws(()=>partInbox().add(broken.slice(0,-1)+(broken.endsWith('A')?'B':'A')))
   }
  }
 }
 for(const w of [1,2,7,32,78,150,222]){
  const raw=new Uint8Array(2+w*39);raw.set([w,39])
  for(let i=2;i<raw.length;i++)raw[i]=rand()<.8&&i>w+1?raw[i-w]:Math.floor(rand()*16)
  const src=raw.slice(2)
  assert.deepEqual(decodeEdges(encodeEdges(src,w),w,src.length),src)
  assert.deepEqual(readEdges(edgePacket(raw)),src)
 }
 const testGrid={w:52,h:52,data:Array.from({length:52*52},(_,i)=>['H1','H2','A2','','C3'][Math.floor(rand()*5)])}
 const code=await shareCode(testGrid),msgs=splitCode(code,200)
 const prev=globalThis.document
 const ui={blueText:{isConnected:true,value:'',focus(){},select(){}},readCode:{},clearParts:{},blueHint:{},shortenCode:{},modal:{open:true,close(){this.open=false}}}
 globalThis.document={getElementById:k=>ui[k]}
 let result
 try{
  bindImport(grid=>{result=grid})
  for(const msg of msgs.reverse()){
   assert(!result)
   ui.blueText.value=msg;ui.blueText.oninput()
   await ui.readCode.onclick()
  }
  assert.deepEqual(result,testGrid)
 }finally{globalThis.document=prev}
 console.log('BD4, partial, duplicate, corrupt, mixed, reordered, maximum-length messages, UI import and character limits PASS')
}
