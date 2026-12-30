import {identity,operation,chain,inverse,remap,transformLayers,fitBox,integerBox,hitBox,moveBox,paintBox} from './framing.js'
import {scaleMask,imageArea,innerSide} from './convert.js'
import {canvas} from './art.js'
import {icon} from './icons.js'
import {palette} from './palette.js'
const $=id=>document.getElementById(id)
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x))
const fonts=[
 ['无衬线','"Microsoft YaHei","PingFang SC","Noto Sans CJK SC",sans-serif'],
 ['宋体','"SimSun","Songti SC","Noto Serif CJK SC",serif'],
 ['楷体','"KaiTi","Kaiti SC","STKaiti",cursive'],
 ['圆体','"YouYuan","Yuanti SC","Hiragino Maru Gothic ProN",ui-rounded,sans-serif'],
 ['等宽','Consolas,"Courier New",monospace']
]
const colors=['#362940','#ffffff','#f34e75','#ff9941','#ffdb5f','#37b999','#479af6','#8950bd']
// Each set bit represents a full square in the stamp.
const stamps=[
 ['爱心',9,[198,495,511,511,254,124,56,16],2],
 ['星星',11,[32,112,112,2047,1022,508,508,476,396,258],4],
 ['花朵',9,[56,56,254,511,495,511,254,56,56],2],
 ['月亮',9,[60,120,240,480,480,497,255,126,60],4],
 ['猫咪',11,[1026,1542,2046,2047,2047,1755,2015,1022,508],7],
 ['蝴蝶结',11,[1539,1999,2047,1911,2047,1999,1539,396,774],2],
 ['闪光',9,[16,16,56,124,511,124,56,16,16],6],
 ['小树',9,[16,56,124,254,56,124,254,511,56,56],5]
]
function stamp(ctx,index,w,h){
 const [,cols,rows]=stamps[index]
 const dx=w/cols,dy=h/rows.length
 ctx.beginPath()
 rows.forEach((row,y)=>{
  for(let x=0;x<cols;x++)if(row&(1<<(cols-x-1)))ctx.rect(x*dx-w/2,y*dy-h/2,dx,dy)
 })
 ctx.fill()
}
const radians=angle=>angle*Math.PI/180
function layout(ctx,l,W,H){
 const size=l.size*Math.min(W,H)/100
 let w=size,h=size,lines
 if(l.type==='text'){
  ctx.letterSpacing=(size*.066)+'px'
  ctx.font=(l.bold?'bold ':'normal ')+size+'px '+fonts[l.font][1]
  lines=l.text.split('\n')
  w=Math.max(size*.32,...lines.map(v=>ctx.measureText(v).width))
  h=lines.length*size*1.18
 }else if(l.type==='stamp')h=size*stamps[l.stamp][2].length/stamps[l.stamp][1]
 else{
  const ratio=l.image.width/l.image.height
  w=size*Math.min(1,ratio);h=size/Math.max(1,ratio)
 }
 return {x:l.x*W,y:l.y*H,w,h,size,lines}
}
export function paintLayers(ctx,layers,selected=-1,unit=1){
 const {width:W,height:H}=ctx.canvas,boxes=[]
 for(const l of layers){
  ctx.save()
  const box=layout(ctx,l,W,H),{x,y,w,h,size,lines}=box
  boxes.push(box)
  ctx.translate(x,y);ctx.rotate(radians(l.angle));if(l.mirror)ctx.scale(-1,1);ctx.fillStyle=l.color
  if(l.type==='text'){
   ctx.textAlign='center';ctx.textBaseline='middle'
   ctx.lineJoin='round';ctx.lineWidth=size*.125;ctx.strokeStyle=l.edge
   lines.forEach((v,i)=>{
    const baseline=(i-(lines.length-1)/2)*size*1.18
    if(l.stroke)ctx.strokeText(v,0,baseline)
    ctx.fillText(v,0,baseline)
   })
  }else if(l.type==='stamp')stamp(ctx,l.stamp,w,h)
  else ctx.drawImage(l.image,-w/2,-h/2,w,h)
  ctx.restore()
 }
 if(boxes[selected]){
  const {x,y,w,h}=boxes[selected],a=w/2+4*unit,b=h/2+4*unit
  ctx.save();ctx.translate(x,y);ctx.rotate(radians(layers[selected].angle))
  ctx.lineWidth=3*unit;ctx.strokeStyle='#ffffffdb';ctx.strokeRect(-a,-b,2*a,2*b)
  ctx.lineWidth=1.5*unit;ctx.strokeStyle='#7940b9';ctx.strokeRect(-a,-b,2*a,2*b)
  for(const i of [-a,a])for(const j of [-b,b]){
   ctx.beginPath();ctx.arc(i,j,5*unit,0,Math.PI*2);ctx.fillStyle='#fff';ctx.fill();ctx.stroke()
  }
  ctx.restore()
 }
 return boxes
}
export function projectPoint(l,box,x,y){
 const c=Math.cos(radians(l.angle)),s=Math.sin(radians(l.angle))
 return [(x-box.x)*c+(y-box.y)*s,(y-box.y)*c-(x-box.x)*s]
}
function raster(grid){
 const img=canvas(grid.w,grid.h),ctx=img.getContext('2d')
 grid.data.forEach((k,i)=>{
  if(k){ctx.fillStyle=palette[k];ctx.fillRect(i%grid.w,Math.floor(i/grid.w),1,1)}
 })
 return img
}
function clone(layers){return layers.map(l=>({...l}))}
export function composer({getWidth,getNoise,getBorder,preview,commit}){
 const dialog=$('composer'),pad=$('cpPad'),stage=$('cpCanvas'),ctx=stage.getContext('2d')
 const width=$('cpWidth'),input=$('cpValue'),font=$('cpFont'),list=$('cpLayers')
 let base,mask,layers=[],index=-1,undo=[],redo=[],drag,boxes=[],pixel=false,cached,timer,session=0,loading=0,lastKey=''
 let source,sourceMask,frame,box=null,ratio=0,keep=null,brush=0,noise=2
 function renderFrame(){
  const {width:w,height:h}=source
  if(frame===startFrame){base=source;mask=sourceMask;return}
  const {a,b,c,d,e,f}=frame
  base=canvas(frame.w,frame.h)
  const g=base.getContext('2d')
  g.setTransform(a,b,c,d,e,f);g.drawImage(source,0,0)
  mask=remap(sourceMask,w,h,frame)
 }
 let startFrame
 function transform(kind){
  const {width:w,height:h}=base
  const t=kind==='reset'?inverse(frame,source.width,source.height):operation(kind,w,h,box&&integerBox(box,w,h))
  remember()
  layers=transformLayers(layers,w,h,t)
  keep=remap(keep,w,h,t)
  frame=kind==='reset'?startFrame:chain(frame,t)
  renderFrame();box=null;cached=null;mode(false);update()
 }
 function panels(){
  $('cpFrame').hidden=$('cpDecor').hidden=pixel||!!box
  $('cpCut').hidden=!box
  $('cpRefine').hidden=!pixel
  $('cpResetFrame').disabled=frame===startFrame
  $('cpClearKeep').disabled=!keep
  $('cpKeep').setAttribute('aria-pressed',brush===1)
  $('cpUnkeep').setAttribute('aria-pressed',brush===-1)
  for(const b of $('cpStrength').children)b.setAttribute('aria-pressed',+b.value===noise)
  for(const b of $('cpRatios').children)b.setAttribute('aria-pressed',+b.value===ratio)
  $('cpGrid').disabled=!!box
  $('cpArt').disabled=!!box
  range($('cpBrush'),' 格')
  buttons()
 }
 function chooseRatio(r){
  ratio=r
  box=fitBox(base.width,base.height,r)
  if(!ratio){
   box={x:box.w*.07,y:box.h*.07,w:box.w*.86,h:box.h*.86}
  }
  panels();draw();stage.style.cursor='crosshair'
 }
 for(const b of $('cpRatios').children)b.onclick=()=>chooseRatio(+b.value)
 for(const b of dialog.querySelectorAll('[data-frame]'))b.onclick=()=>transform(b.dataset.frame)
 $('cpCrop').onclick=()=>{if(!loading){chooseRatio(0);stage.focus({preventScroll:true})}}
 $('cpAbortCut').onclick=()=>{box=null;drag=null;mode(false)}
 $('cpDoCut').onclick=()=>transform('crop')
 $('cpResetFrame').onclick=()=>transform('reset')
 for(const b of $('cpStrength').children)b.onclick=()=>{
  noise=+b.value;panels();redraw()
 }
 for(const [id,value] of [['cpKeep',1],['cpUnkeep',-1]])$(id).onclick=()=>{
  brush=brush===value?0:value;cached=null;panels();draw()
  stage.style.cursor=brush?'crosshair':'default'
 }
 $('cpBrush').oninput=()=>{range($('cpBrush'),' 格');draw()}
 $('cpClearKeep').onclick=()=>{remember();keep=null;panels();redraw()}
 // Keep protection data in image coordinates across rotations and crops.
 function area(){return imageArea(base,+width.value,getBorder())}
 function mark(x,y){
  const {w,h,bits}=keep
  const rect=area()
  const X=Math.floor(x*cached.grid.w/stage.width)-rect.x,Y=Math.floor(y*cached.grid.h/stage.height)-rect.y
  if(X<0||Y<0||X>=w||Y>=h){drag.X=drag.Y=null;draw();return}
  const dx=X-(drag.X??X),dy=Y-(drag.Y??Y),steps=Math.max(1,Math.abs(dx),Math.abs(dy))
  const r=(+$('cpBrush').value-1)/2
  for(let s=0;s<steps;s++){
   const cx=X-Math.round(s*dx/steps),cy=Y-Math.round(s*dy/steps)
   for(let j=Math.max(0,cy-r);j<=Math.min(h-1,cy+r);j++)
   for(let i=Math.max(0,cx-r);i<=Math.min(w-1,cx+r);i++){
    if((i-cx)**2+(j-cy)**2<=(r+.35)**2)bits[j*w+i]=brush===1?1:0
   }
  }
  drag.X=X;drag.Y=Y;draw()
 }
 function paintKeep(){
  const {w,h,x,y}=area(),sx=stage.width/cached.grid.w,sy=stage.height/cached.grid.h
  const bits=scaleMask(keep,w,h)
  ctx.save();ctx.fillStyle='rgba(163,80,250,.43)'
  bits.forEach((v,i)=>{if(v)ctx.fillRect((x+i%w)*sx,(y+Math.floor(i/w))*sy,sx,sy)})
  if(drag?.paint&&drag.X!=null){
   ctx.strokeStyle='#7028a6';ctx.lineWidth=2
   ctx.beginPath();ctx.arc((x+drag.X+.5)*sx,(y+drag.Y+.5)*sy,sx*$('cpBrush').value/2,0,Math.PI*2);ctx.stroke()
  }
  ctx.restore()
 }
 const current=()=>layers[index]
 const capture=()=>({layers:clone(layers),index,frame,keep})
 function notice(msg=''){$('cpMessage').hidden=!msg;$('cpMessage').textContent=msg}
 function buttons(){
  $('cpUndo').disabled=!!box||!undo.length;$('cpRedo').disabled=!!box||!redo.length
  $('cpApply').disabled=!!loading||!!box
  $('cpCrop').disabled=!!loading
  const label=layers.length||keep||frame!==startFrame?'应用并生成':'直接生成'
  if($('cpApply').textContent!==label)$('cpApply').innerHTML=icon('spark')+label
 }
 function remember(key=''){
  if(!key||key!==lastKey){
   undo.push(capture());if(undo.length>50)undo.shift()
  }
  lastKey=key;redo=[];buttons()
 }
 function recall(from,to){
  if(!from.length)return
  const old=frame
  to.push(capture());({layers,index,frame,keep}=from.pop())
  if(frame!==old)renderFrame()
  lastKey='';panels();update()
 }
 function layerName(l){
  return l.type==='text'?l.text.trim().replace(/\s+/g,' ')||'空白文字':l.type==='stamp'?stamps[l.stamp][0]:l.name
 }
 function comp(){
  if(cached)return cached
  let layer=null
  if(layers.length){
   const ratio=clamp(1500/Math.max(base.width,base.height),1,32)
   layer=canvas(Math.max(1,Math.round(base.width*ratio)),Math.max(1,Math.round(base.height*ratio)))
   paintLayers(layer.getContext('2d'),layers)
  }
  const grid=preview(base,layer,+width.value,mask,noise,keep,!!brush)
  cached={grid,layer,img:raster(grid)};return cached
 }
 function suggest(){
  const hint=$('cpSuggest')
  const l=current()
  if(!pixel&&l?.type==='text'){
   const {w,h}=layout(ctx,l,base.width,base.height)
   const angle=radians(l.angle),a=Math.abs(Math.cos(angle)),b=Math.abs(Math.sin(angle))
   const fit=Math.min(base.width/(a*w+b*h),base.height/(b*w+a*h))
   if(fit<1){
    hint.hidden=false;hint.disabled=l.size===1
    hint.textContent=hint.disabled?'文字过长，建议换行或删减':'文字超出画布，缩小并居中'
    hint.onclick=()=>{
     remember();l.x=l.y=.5;l.size=Math.max(1,Math.floor(l.size*fit*.94))
     sliders();redraw()
    }
    return
   }
  }
  let suggested=0
  for(const l of layers)if(l.type==='text'&&l.text.trim()){
   const needed=/[\u3400-\u9fff]/.test(l.text)?22:13
   suggested=Math.max(suggested,Math.ceil(needed*100/l.size*Math.max(base.height/base.width,base.width/base.height)))
  }
  if(suggested)suggested+=+width.value-innerSide(+width.value,getBorder())
  const target=+width.max
  hint.hidden=!pixel||suggested<=Math.min(+width.value,target)
  if(hint.hidden)return
  hint.disabled=+width.value>=target
  const next=Math.min(target,suggested)
  hint.textContent=hint.disabled?'文字较小，建议返回编辑放大字号':'文字较小，试试 '+next+' 格方板'
  hint.onclick=()=>{width.value=next;sliders();redraw()}
 }
 function draw(){
  if(!dialog.open)return
  if(box||brush)$('cpSuggest').hidden=true;else suggest()
  const src=pixel?comp().img:base
  const scale=Math.min(Math.max(1,pad.clientWidth-30)/src.width,Math.max(1,pad.clientHeight-30)/src.height)
  const w=src.width*scale,h=src.height*scale,k=Math.min(devicePixelRatio||1,2)
  stage.style.width=w+'px';stage.style.height=h+'px'
  if(stage.width!==Math.round(w*k)||stage.height!==Math.round(h*k)){
   stage.width=Math.max(1,Math.round(w*k));stage.height=Math.max(1,Math.round(h*k))
  }
  ctx.clearRect(0,0,stage.width,stage.height)
  ctx.imageSmoothingEnabled=!pixel
  ctx.drawImage(src,0,0,stage.width,stage.height)
  if(!pixel)boxes=paintLayers(ctx,layers,box?-1:index,k)
  if(box){
   paintBox(ctx,box,src.width,src.height,k)
   const dims=integerBox(box,src.width,src.height)
   $('cpDimensions').textContent=dims.w+' × '+dims.h+' px'
   $('cpCaption').textContent='拖动四角缩放，拖动框内移动，按回车完成'
   return
  }
  if(pixel&&brush){
   paintKeep()
   $('cpCaption').textContent='在图上涂抹'+(brush>0?'保护细节':'擦除保护')+' · 笔径 '+$('cpBrush').value+' 格 · 暂不显示围边'
   return
  }
  $('cpCaption').textContent=pixel?src.width+' × '+src.height+' 格 · '+cached.grid.data.filter(Boolean).length+' 颗 · '+new Set(cached.grid.data.filter(Boolean)).size+' 色'+(cached.grid.merged?' · 近色合并 '+cached.grid.merged+' 颗':''):
    mask?'编辑原图 · 拼豆预览会应用去背景设置':layers.length?'拖动图层移动 · 拖动边角缩放 · 方向键微调':'可裁剪或旋转画面，也可添加文字和图案'
 }
 function redraw(){
  cached=null;notice();clearTimeout(timer)
  if(pixel)timer=setTimeout(draw,120)
  else draw()
 }
 function mode(value){
  if(brush){brush=0;cached=null}
  pixel=value;panels();$('cpTools').scrollTop=0
  for(const [id,active] of [['cpArt',!pixel],['cpGrid',pixel]]){
   $(id).classList.toggle('active',active);$(id).setAttribute('aria-pressed',active)
  }
  stage.style.cursor=pixel?'default':'grab';clearTimeout(timer);draw()
 }
 function range(r,suffix){
  r.style.setProperty('--v',(r.value-r.min)/(r.max-r.min)*100+'%')
  r.nextElementSibling.textContent=r.value+suffix
 }
 function sliders(){
  range(width,' × '+width.value)
  const l=current()
  if(!l)return
  $('cpSize').max=Math.max(150,Math.ceil(l.size));$('cpSize').value=Math.round(l.size);$('cpAngle').value=l.angle
  range($('cpSize'),'%');range($('cpAngle'),'°')
  $('cpColor').value=l.color;$('cpEdge').value=l.edge;$('cpStroke').checked=l.stroke
  $('cpEdge').disabled=!l.stroke
  for(const b of $('cpColors').querySelectorAll('button'))b.setAttribute('aria-pressed',b.dataset.color===l.color)
  $('cpBold').setAttribute('aria-pressed',!!l.bold)
 }
 function update(){
  const l=current()
  $('cpStack').hidden=!layers.length;$('cpProps').hidden=!l
  $('cpGuide').hidden=!!layers.length
  $('cpWords').hidden=$('cpStrokeBox').hidden=l?.type!=='text'
  $('cpPaint').hidden=l?.type==='image'
  $('cpRaise').disabled=!l||index===layers.length-1;$('cpLower').disabled=index<=0
  $('cpCopy').disabled=$('cpDelete').disabled=!l
  if(l?.type==='text'){
   input.value=l.text;font.value=l.font;input.style.fontFamily=fonts[l.font][1]
  }
  list.replaceChildren()
  for(let i=layers.length-1;i>=0;i--){
   const item=layers[i],b=document.createElement('button')
   b.setAttribute('aria-pressed',i===index);b.dataset.index=i
   b.innerHTML=icon(item.type==='image'?'image':item.type==='stamp'?'spark':'pen')+'<span></span>'
   b.lastChild.textContent=layerName(item)
   b.onclick=()=>{index=i;lastKey='';update();mode(false)}
   list.append(b)
  }
  buttons();sliders();redraw()
 }
 function insert(options){
  remember()
  const offset=layers.length%4*.065
  layers.push({x:.5+offset,y:.5+offset,size:25,angle:0,color:colors[2],stroke:false,edge:'#ffffff',...options})
  index=layers.length-1;pixel=false;update();mode(false);list.scrollTop=0
 }
 function addText(text='你的文字',family=+font.value){
  const count=Math.max(...text.split('\n').map(line=>[...line].length))
  const size=clamp(Math.floor(Math.min(84*Math.max(1,base.width/base.height)/(count*1.07),74*Math.max(1,base.height/base.width)/text.split('\n').length)),1,28)
  insert({type:'text',text,font:family,bold:true,color:colors[0],size})
  input.focus({preventScroll:true});input.select()
 }
 function change(prop,value,group=false){
  const l=current()
  if(!l||l[prop]===value)return
  remember(group?prop:'');l[prop]=value
  if(prop==='font')input.style.fontFamily=fonts[value][1]
  if(prop==='text')list.querySelector('[data-index="'+index+'"] span').textContent=layerName(l)
  sliders();redraw()
 }
 function reorder(delta){
  const dest=index+delta
  if(!current()||!layers[dest])return
  remember();layers.splice(dest,0,layers.splice(index,1)[0]);index=dest;update()
 }
 $('cpRaise').onclick=()=>reorder(1);$('cpLower').onclick=()=>reorder(-1)
 $('cpDelete').onclick=()=>{
  if(!current())return
  remember();layers.splice(index,1);index=Math.min(index,layers.length-1);update()
 }
 $('cpCopy').onclick=()=>{
  const l=current()
  if(l)insert({...l,x:l.x>.86?l.x-.06:l.x+.06,y:l.y>.86?l.y-.06:l.y+.06})
 }
 $('cpUndo').onclick=()=>recall(undo,redo);$('cpRedo').onclick=()=>recall(redo,undo)
 $('cpArt').onclick=()=>mode(false);$('cpGrid').onclick=()=>mode(true)
 $('cpText').onclick=()=>addText()
 input.oninput=()=>change('text',input.value,true)
 $('cpBold').onclick=()=>change('bold',!current().bold)
 $('cpStroke').onchange=e=>change('stroke',e.target.checked)
 font.onchange=()=>change('font',+font.value)
 width.oninput=()=>{sliders();redraw()}
 for(const [id,prop] of [['cpColor','color'],['cpEdge','edge'],['cpSize','size'],['cpAngle','angle']]){
  $(id).oninput=e=>change(prop,e.target.type==='range'?+e.target.value:e.target.value,true)
  $(id).onchange=()=>{lastKey=''}
 }
 input.onblur=()=>{lastKey=''}
 function addOption([name,family],i){
  const option=new Option(name,String(i));option.style.fontFamily=family;font.add(option)
 }
 fonts.forEach(addOption)
 stamps.forEach(([name,cols,rows,c],i)=>{
  const b=document.createElement('button'),img=canvas(cols,rows.length),brush=img.getContext('2d')
  b.title=name;b.setAttribute('aria-label','添加'+name)
  brush.translate(cols/2,rows.length/2);brush.fillStyle=colors[c];stamp(brush,i,cols,rows.length)
  b.append(img);b.onclick=()=>insert({type:'stamp',stamp:i,color:colors[c]})
  $('cpStickers').append(b)
 })
 colors.forEach(color=>{
  const b=document.createElement('button')
  b.dataset.color=color;b.style.backgroundColor=color;b.title=color;b.setAttribute('aria-label','选择颜色 '+color)
  b.onclick=()=>change('color',color);$('cpColors').insertBefore(b,$('cpColor'))
 })
 async function importOne(file,token){
  const name=file.name.replace(/\.[^.]+$/,'')
  if(/\.(otf|ttf|woff2?)$/i.test(file.name)){
   const family='BeadlyLocal'+fonts.length
   const face=await new FontFace(family,await file.arrayBuffer()).load()
   if(token!==session)return
   document.fonts.add(face)
   const record=[name,'"'+family+'",'+fonts[0][1]]
   addOption(record,fonts.length);fonts.push(record)
   if(current()?.type==='text'){font.value=fonts.length-1;change('font',fonts.length-1)}
   else addText('你的文字',fonts.length-1)
   notice('已载入 '+name+'，缺少的字符由系统字体补齐。')
  }else if(/\.txt$/i.test(file.name)){
   const text=(await file.text()).replace(/\r\n?/g,'\n').trim()
   if(!text||text.length>2000)throw Error('请导入 1 到 2000 字的短文本')
   if(token===session)addText(text)
  }else{
   if(!/^image\/(png|jpeg|webp|gif|avif|bmp)$/i.test(file.type))throw Error('支持 PNG、JPG、WebP、GIF、BMP、AVIF、TXT 或字体文件')
   const url=URL.createObjectURL(file),img=new Image()
   try{
    img.src=url;await img.decode()
    if(token!==session)return
    const scale=Math.min(1,2048/Math.max(img.naturalWidth,img.naturalHeight))
    const image=canvas(Math.max(1,Math.round(img.naturalWidth*scale)),Math.max(1,Math.round(img.naturalHeight*scale)))
    image.getContext('2d').drawImage(img,0,0,image.width,image.height)
    insert({type:'image',name,image,size:36})
   }finally{URL.revokeObjectURL(url)}
  }
 }
 async function load(files){
  const token=session
  loading++;buttons()
  const errors=[]
  for(const file of files){
   if(token!==session)break
   try{await importOne(file,token)}
   catch(e){errors.push(e.name==='Error'?e.message:'无法读取 '+file.name+'，请检查文件格式。')}
  }
  if(token!==session)return
  loading--;buttons()
  if(errors.length)notice(errors[0])
 }
 for(const [b,id] of [['cpImport','cpFile'],['cpFontAdd','cpFontFile']]){
  $(b).onclick=()=>$(id).click()
  $(id).onchange=e=>{const files=[...e.target.files];e.target.value='';if(files.length)load(files)}
 }
 for(const event of ['dragover','drop','paste'])window.addEventListener(event,e=>{
  if(!dialog.open)return
  const files=[...(e.dataTransfer||e.clipboardData)?.files||[]]
  if(event==='paste'&&!files.length)return
  e.preventDefault();e.stopImmediatePropagation()
  if(!box&&event!=='dragover'&&files.length)load(files)
 },true)
 function coords(e){
  const rect=stage.getBoundingClientRect()
  return [(e.clientX-rect.left)*stage.width/rect.width,(e.clientY-rect.top)*stage.height/rect.height]
 }
 stage.onpointerdown=e=>{
  if((pixel&&!brush)||drag||e.button!==0)return
  const [x,y]=coords(e),tol=13*stage.width/stage.clientWidth
  if(box){
   const f=base.width/stage.width,X=x*f,Y=y*base.height/stage.height
   drag={id:e.pointerId,crop:true,x:X,y:Y,box,handle:hitBox(box,X,Y,18*f*stage.width/stage.clientWidth)}
   stage.setPointerCapture(e.pointerId);return
  }
  if(pixel&&brush){
   clearTimeout(timer);draw()
   const {w,h,x:left,y:top}=area()
   const u=x*cached.grid.w/stage.width-left,v=y*cached.grid.h/stage.height-top
   if(u<0||v<0||u>=w||v>=h)return
   remember();keep={w,h,bits:scaleMask(keep,w,h)}
   drag={id:e.pointerId,paint:true};stage.setPointerCapture(e.pointerId);mark(x,y);return
  }
  let handle=false,found=-1
  if(current()){
   const box=boxes[index],[a,b]=projectPoint(current(),box,x,y)
   handle=Math.abs(Math.abs(a)-box.w/2)<tol&&Math.abs(Math.abs(b)-box.h/2)<tol
   if(handle)found=index
  }
  for(let i=layers.length-1;i>=0&&found<0;i--){
   const box=boxes[i],[a,b]=projectPoint(layers[i],box,x,y)
   if(Math.abs(a)<=box.w/2&&Math.abs(b)<=box.h/2)found=i
  }
  index=found;lastKey='';update()
  if(!current())return
  const start=boxes[index]
  stage.setPointerCapture(e.pointerId)
  drag={id:e.pointerId,x,y,from:{...current()},handle,box:start,d:Math.max(1,Math.hypot(x-start.x,y-start.y))}
  stage.style.cursor=handle?'nwse-resize':'grabbing'
 }
 stage.onpointermove=e=>{
  if(!drag||drag.id!==e.pointerId)return
  const [x,y]=coords(e),{from,box:start}=drag
  if(drag.paint){mark(x,y);return}
  if(drag.crop){
   box=moveBox(drag,x*base.width/stage.width,y*base.height/stage.height,base.width,base.height,ratio)
   draw();return
  }
  if(!drag.moved){remember();drag.moved=true}
  if(drag.handle)current().size=clamp(Math.round(from.size*Math.hypot(x-start.x,y-start.y)/drag.d),1,Math.max(150,from.size))
  else{
   current().x=clamp(from.x+(x-drag.x)/stage.width,0,1)
   current().y=clamp(from.y+(y-drag.y)/stage.height,0,1)
  }
  sliders();redraw()
 }
 stage.onlostpointercapture=()=>{
  if(!drag)return
  const paint=drag.paint;drag=null
  stage.style.cursor=box||brush?'crosshair':pixel?'default':'grab'
  if(paint&&dialog.open){
   if(!keep.bits.some(Boolean))keep=null
   cached=null;panels();draw()
  }
 }
 dialog.oncancel=e=>{if(box){e.preventDefault();$('cpAbortCut').click()}}
 dialog.onkeydown=e=>{
  if(box){
   if(e.key==='Enter'&&!e.target.matches('button')){e.preventDefault();$('cpDoCut').click()}
   return
  }
  if(e.isComposing||e.target.matches('textarea,input,select'))return
  const k=e.key.toLowerCase()
  if((e.ctrlKey||e.metaKey)&&['z','y'].includes(k)){
   e.preventDefault();$(e.shiftKey||k==='y'?'cpRedo':'cpUndo').click();return
  }
  if(pixel||!current())return
  if(k==='delete'||k==='backspace'){e.preventDefault();$('cpDelete').click();return}
  const delta={arrowup:[0,-1],arrowdown:[0,1],arrowleft:[-1,0],arrowright:[1,0]}[k]
  if(delta){
   e.preventDefault();remember('nudge')
   const step=e.shiftKey?5:1,{w,h}=area()
   current().x=clamp(current().x+delta[0]*step/w,0,1)
   current().y=clamp(current().y+delta[1]*step/h,0,1)
   redraw()
  }
 }
 $('cpClose').onclick=$('cpCancel').onclick=()=>dialog.close()
 $('cpApply').onclick=()=>{
  if(loading||box)return
  if(brush){brush=0;cached=null}
  if(layers.some(l=>l.type==='text'&&!l.text.trim()))return notice('请填写文字，或删除空白文字图层。')
  const {grid,layer}=comp()
  if(!grid.data.some(Boolean))return notice('当前没有可用的拼豆，请增大方板边长或添加内容。')
  commit(base,clone(layers),layer,+width.value,mask,grid,noise,keep)
  dialog.close()
 }
 dialog.onclose=()=>{
  session++;clearTimeout(timer);source=sourceMask=frame=keep=box=null;brush=0;loading=0;drag=null;cached=base=mask=null;undo=[];redo=[];layers=[];boxes=[];input.value='';list.replaceChildren()
  stage.width=stage.height=1
 }
 new ResizeObserver(()=>{if(dialog.open)draw()}).observe(pad)
 return (img,design,cutout,protection=null)=>{
  source=img;sourceMask=cutout;frame=startFrame=identity(img.width,img.height)
  box=null;brush=0;keep=protection;noise=getNoise()
  session++;base=img;mask=cutout;layers=clone(design);index=layers.length-1
  undo=[];redo=[];lastKey='';cached=null;pixel=false;loading=0
  width.value=getWidth()
  dialog.showModal();update();mode(false);$('cpTools').scrollTop=0
 }
}
