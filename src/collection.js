import {palette as P} from './palette.js'
import {icon} from './icons.js'
const $=id=>document.getElementById(id)
const prefix='beadly.album.1.'
const gridKeys=['',...Object.keys(P)]
const codes=new Map(gridKeys.map((k,i)=>[k,String.fromCharCode(256+i)]))
export function validateGrid(g){
 if(!g||!Number.isInteger(g.w)||!Number.isInteger(g.h)||g.w<1||g.h<1||g.w>222||g.h>222||
 !Array.isArray(g.data)||g.data.length!==g.w*g.h||!g.data.every(k=>typeof k==='string'&&codes.has(k)))throw Error('图纸尺寸或色号无效')
 return {w:g.w,h:g.h,data:g.data.slice()}
}
export function parseGrid(str){
 str=str.trim()
 if(str.startsWith('{'))return validateGrid(JSON.parse(str))
 const rows=str.split(/\r?\n/).map(line=>line.split(/[,，;\t]/).map(k=>k.replaceAll('"','').trim().toUpperCase()).map(k=>['0','.','-'].includes(k)?'':k))
 if(rows.some(r=>r.length!==rows[0].length))throw Error('每行格数需要一致')
 return validateGrid({w:rows[0].length,h:rows.length,data:rows.flat()})
}
export function progress(g,guide){
 const target={},correct={}
 let count=0,done=0
 guide?.data.forEach((k,i)=>{
  if(!k)return
  target[k]=(target[k]||0)+1;count++
  if(g.data[i]===k){correct[k]=(correct[k]||0)+1;done++}
 })
 return {target,correct,count,done}
}
export function pack(item){
 function encode(g){return g&&{w:g.w,h:g.h,data:g.data.map(k=>codes.get(k)).join('')}}
 return JSON.stringify({...item,g:encode(item.g),guide:encode(item.guide)})
}
export function unpack(raw){
 const record=JSON.parse(raw)
 function decode(g){return g&&validateGrid({...g,data:Array.from(g.data,c=>gridKeys[c.charCodeAt(0)-256])})}
 record.g=decode(record.g);record.guide=decode(record.guide)
 if(record.guide&&(record.guide.w!==record.g.w||record.guide.h!==record.g.h))throw Error('蓝图尺寸无效')
 return record
}
export function duration(ms){
 const t=Math.floor(ms/1000)
 return [Math.floor(t/3600),Math.floor(t/60)%60,t%60].map(n=>String(n).padStart(2,'0')).join(':')
}
export function stopwatch(now=()=>performance.now()){
 let spent=0,start=null
 const value=()=>spent+(start===null?0:Math.max(0,now()-start))
 return {value,reset(ms=0){spent=ms;start=null},run(on){
  if(on&&start===null)start=now()
  if(!on&&start!==null){spent=value();start=null}
 },running:()=>start!==null}
}
function thumbnail(record){
 const {g,guide}=record
 let left=g.w,right=-1,top=g.h,bottom=-1
 g.data.forEach((k,i)=>{
  if(!k&&!guide?.data[i])return
  const x=i%g.w,y=Math.floor(i/g.w)
  left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y)
 })
 const c=document.createElement('canvas')
 c.width=Math.max(1,right-left+1)*4;c.height=Math.max(1,bottom-top+1)*4
 const ctx=c.getContext('2d')
 for(let i=0;i<g.data.length;i++){
  const k=g.data[i]||guide?.data[i]
  if(!k)continue
  ctx.globalAlpha=g.data[i]?1:.45
  ctx.fillStyle=P[k];ctx.fillRect((i%g.w-left)*4,(Math.floor(i/g.w)-top)*4,4,4)
 }
 return c
}
export function collection({snapshot,open,modal,toast,saveGrid,asGuide}){
 let active=null,paused=false,editing=false,dirty=false,saveTask,failed=false
 const timer=stopwatch()
 const key=()=>prefix+(crypto.randomUUID?.()||Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-'))
 const elapsed=()=>Math.round(timer.value())
 function persist(item){
  try{localStorage.setItem(item.id,pack(item));failed=false;return true}
  catch{if(!failed)toast('图集保存失败，请检查本地存储空间并导出图纸');failed=true;return false}
 }
 function flush(){
  clearTimeout(saveTask)
  if(!active||!editing)return !failed||!dirty
  if(!dirty&&Math.abs(active.ms-elapsed())<1)return true
  const item={...active,...snapshot(),ms:elapsed(),updated:Date.now()}
  if(!persist(item)){dirty=true;return false}
  dirty=false;active=item;return true
 }
 function renderClock(){
  const visible=!!active&&editing
  $('projectClock').hidden=!visible
  $('projectEmpty').hidden=visible
  if(visible){
   $('projectName').textContent=active.name
   $('projectTime').textContent=duration(elapsed())
   $('projectPause').textContent=paused?'继续计时':'暂停计时'
  }
 }
 function sync(){timer.run(!!active&&editing&&!paused&&!document.hidden);renderClock()}
 function enter(on){
  if(editing&&!on){timer.run(false);flush()}
  editing=on;sync()
 }
 function attach(item){
  clearTimeout(saveTask)
  active=item;paused=false;dirty=false;timer.reset(item?.ms||0);sync()
 }
 function changed(){
  if(!editing||!active)return false
  dirty=true;clearTimeout(saveTask);saveTask=setTimeout(flush,300);return true
 }
  function save(){
  if(active&&editing){
   dirty=true
   if(flush())toast('已更新「'+active.name+'」')
   return
  }
  modal('存入拼豆图集','<form id="albumForm"><label>图纸名称<input required maxlength="40" id="albumName" autocomplete="off"></label><p>保存在当前浏览器，可从拼豆图集继续编辑。</p><button class="primary large">保存图纸</button></form>')
  const input=$('albumName')
  input.value='拼豆 '+new Date().toLocaleDateString('zh-CN')+' '+new Date().toTimeString().slice(0,5)
  input.focus();input.select()
  $('albumForm').onsubmit=e=>{
   e.preventDefault()
   if(!input.value.trim())return input.focus()
   const item={...snapshot(),id:key(),name:input.value.trim(),ms:0,updated:Date.now()}
   if(!persist(item))return
   if(editing)attach(item)
   saveGrid(item);$('modal').close();toast('已存入拼豆图集')
  }
 }
 function fitCards(){
  const list=$('albumList'),slider=$('albumZoom'),root=document.documentElement
  if(!list||!slider)return
  const zoom=+slider.value
  if(window.innerWidth<961||zoom<80){root.style.removeProperty('--album-fit');root.style.removeProperty('--album-stack-w');return}
  const cs=getComputedStyle(list),padT=parseFloat(cs.paddingTop)||0,padB=parseFloat(cs.paddingBottom)||0
  // Leave room for the horizontal scrollbar even in browsers that overlay it.
  const bar=Math.max(16,list.offsetHeight-list.clientHeight+2)
  const avail=Math.max(280,list.clientHeight-padT-padB-bar)
  const fit=Math.max(300,Math.min(790,(avail-148.2)/0.6579))
  root.style.setProperty('--album-fit',Math.floor(fit)+'px')
  const scale=zoom>=100?1:0.82+0.18*(zoom-80)/20
  root.style.setProperty('--album-stack-w',Math.floor(fit*scale)+'px')
 }
 function draw(){
  const records=[]
  try{
   for(const id of Object.keys(localStorage).filter(k=>k.startsWith(prefix))){
    try{const item=unpack(localStorage.getItem(id));if(item.id===id)records.push(item)}catch{toast('有图纸无法读取，已保留原记录')}
   }
  }catch{toast('浏览器未开放本地存储')}
  const list=$('albumList')
  const slider=$('albumZoom')
  if(slider&&!slider.dataset.bound){slider.dataset.bound='1';slider.oninput=()=>{document.documentElement.style.setProperty('--albumZoom',slider.value);draw()}}
  if(slider){
   document.documentElement.style.setProperty('--albumZoom',slider.value)
   const zoom=+slider.value
   list.classList.toggle('albumStack',zoom>=80)
   list.classList.toggle('albumMax',zoom>=100)
  }
  list.replaceChildren();$('albumEmpty').hidden=!!records.length
  $('albumCount').textContent=records.length+' 张'
  for(const item of records.sort((a,b)=>b.updated-a.updated)){
   const card=document.createElement('article')
   card.className='albumCard'
   const btn=document.createElement('button')
   btn.className='albumOpen'
   btn.innerHTML='<div class="albumImage"></div><strong></strong><small></small><span>'+icon('clock')+'<time></time></span>'
   btn.querySelector('strong').textContent=item.name
   btn.querySelector('time').textContent=duration(item.ms)
   const {g,guide}=item,{count,done}=progress(g,guide)
   btn.querySelector('small').textContent=g.w+' × '+g.h+' 格 · '+(guide?'已拼 '+done+' / '+count+' 颗':g.data.filter(Boolean).length+' 颗')
   btn.firstChild.append(thumbnail(item))
   btn.onclick=()=>open(item)
   const bar=document.createElement('div');bar.className='albumOps'
   function action(label,type,fn){
    const b=document.createElement('button')
    b.innerHTML=icon(type)+(type==='grid'?label:'');b.title=label;b.setAttribute('aria-label',label)
    b.onclick=fn;bar.append(b)
   }
   action('用作蓝图','grid',()=>asGuide(item.guide||item.g))
   action('重命名','pen',()=>{
    modal('重命名图纸','<form id="renameForm"><input id="renameText" maxlength="40" required aria-label="图纸名称"><button class="primary large">确定</button></form>')
    const input=$('renameText');input.value=item.name;input.select()
    $('renameForm').onsubmit=e=>{
     e.preventDefault();const name=input.value.trim()
     if(!name||!persist({...item,name}))return
     if(active?.id===item.id)active.name=name
     $('modal').close();draw()
    }
   })
   action('删除图纸','trash',()=>{
    modal('从图集删除？','<p>图纸及其累计时长将被删除，毛毡板作品不受影响。</p><button class="primary large" id="removeEntry">确认删除</button>')
    $('removeEntry').onclick=()=>{
     localStorage.removeItem(item.id)
     if(active?.id===item.id)attach(null)
     $('modal').close();draw()
    }
   })
   card.append(btn,bar);list.append(card)
  }
  fitCards();requestAnimationFrame(fitCards)
 }
 $('projectPause').onclick=()=>{paused=!paused;sync();flush()}
 $('albumSave').onclick=save
 setInterval(()=>{if(timer.running()){renderClock();if(elapsed()-active.ms>=10000)flush()}},500)
 document.addEventListener('visibilitychange',()=>{sync();if(document.hidden)flush()})
 window.addEventListener('pagehide',()=>{timer.run(false);flush()})
 window.addEventListener('pageshow',sync)
 window.addEventListener('resize',()=>requestAnimationFrame(fitCards))
 function restore(id,g,guide){
  if(!id?.startsWith(prefix))return null
  try{
   const item=unpack(localStorage.getItem(id))
   if(item.id!==id||JSON.stringify(item.g)!==JSON.stringify(g)||JSON.stringify(item.guide)!==JSON.stringify(guide))return null
   attach(item);return item
  }catch{return null}
 }
 return {draw,enter,attach,changed,flush,restore,current:()=>active}
}
