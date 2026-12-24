import {palette as P,nameOf} from './palette.js'

// Empty cells never participate. H1 is a physical bead, like any other dye.
export function applyMapping(data,mapping){
 return data.map(k=>k?(mapping.get(k)??k):'')
}
export function extendMapping(previous,selected,target){
 const mapping=new Map()
 for(const key of Object.keys(P)){
  const current=previous.get(key)??key
  const next=selected.has(current)?target:current
  if(next!==key)mapping.set(key,next)
 }
 return mapping
}
export function mergePlan(counts,selected,target){
 const replace=new Set()
 let changed=0,amount=0
 for(const [k,n] of counts){
  if(!selected.has(k)||k===target)continue
  replace.add(k);changed+=n
 }
 for(const [k,n] of counts)if(k===target)amount=n
 return {replace,changed,after:counts.length-replace.size+Number(changed>0&&!amount),amount:amount+changed}
}

const $=id=>document.getElementById(id)
const chip=k=>'<i class="dot" style="--c:'+P[k]+'" data-dye="'+k+'"></i>'+nameOf(k)
const format=n=>n.toLocaleString('zh-CN')
export function openMerge({grid,counts,focus,distance,guided,apply}){
 const dialog=$('mergeDialog'),list=$('mergeSources'),options=$('mergeOptions')
 const preview=$('mergePreview'),ctx=preview.getContext('2d')
 const field=$('mergeSearch'),source=new Set()
 let target='',custom=false,before=false,similar=false,full=false
 if(counts.some(([k])=>k===focus)){target=focus;source.add(focus)}
 const dyes=Object.keys(P)
 preview.width=grid.w;preview.height=grid.h
 const resize=new ResizeObserver(([entry])=>{
  const {width,height}=entry.contentRect
  const scale=Math.min(width/grid.w,height/grid.h)
  preview.style.width=grid.w*scale+'px'
  preview.style.height=grid.h*scale+'px'
 })
 resize.observe(preview.parentElement)
 dialog.onclose=()=>resize.disconnect()
 field.value=''
 $('mergeNote').textContent=guided?'只替换已放的拼豆，蓝图保持原色。':'点击色号或预览中的格子，可多选。'
 function draw(){
  ctx.clearRect(0,0,grid.w,grid.h)
  grid.data.forEach((k,i)=>{
   if(!k)return
   const dye=!before&&source.has(k)?target:k
   ctx.fillStyle=P[dye];ctx.fillRect(i%grid.w,Math.floor(i/grid.w),1,1)
  })
  $('mergeBefore').setAttribute('aria-pressed',String(before))
  $('mergeAfter').setAttribute('aria-pressed',String(!before))
 }
 function order(){
  const anchor=source.values().next().value
  const sorted=counts.slice()
  if(similar&&anchor)sorted.sort(([a],[b])=>distance(a,anchor)-distance(b,anchor))
  list.innerHTML=sorted.map(([k,n])=>'<button data-from="'+k+'" aria-pressed="'+source.has(k)+'"><span>'+chip(k)+'</span><small>'+format(n)+' 颗</small></button>').join('')
  list.scrollTop=0
 }
 function targets(){
  const search=field.value.trim().toUpperCase()
  const keys=full?dyes.filter(k=>!search||k.startsWith(search)||nameOf(k).includes(search)):[...source]
  if(full&&keys.includes(search))keys.unshift(...keys.splice(keys.indexOf(search),1))
  options.innerHTML=keys.map(k=>'<button data-to="'+k+'" aria-pressed="'+(target===k)+'">'+chip(k)+'</button>').join('')||
   '<small>'+(full?'未找到这个色号':'请先选择要合并的颜色')+'</small>'
 }
 function update(){
  const plan=mergePlan(counts,source,target)
  for(const b of list.children)b.setAttribute('aria-pressed',String(source.has(b.dataset.from)))
  $('mergePicked').textContent='已选 '+source.size+' 色'
  $('mergeClear').disabled=!source.size&&!custom
  $('mergeNearest').disabled=!source.size
  $('mergeNearest').setAttribute('aria-pressed',String(similar))
  $('mergeScope').textContent=full?'返回已选':'全部色板'
  field.hidden=!full
  $('mergeDestination').innerHTML=target?chip(target):'未选择'
  $('mergeSummary').textContent=plan.changed?counts.length+' 色 → '+plan.after+' 色 · '+target+' 共 '+format(plan.amount)+' 颗':source.size?'再选一个色号，或更换目标色':'先选中的颜色默认保留'
  $('mergeApply').disabled=!plan.changed
  $('mergeApply').textContent=plan.changed?'确认替换 '+format(plan.changed)+' 颗':'确认合并'
  targets();draw()
 }
 function toggle(k){
  if(!k)return
  const anchor=source.values().next().value
  if(source.has(k))source.delete(k)
  else source.add(k)
  if(!custom&&!source.has(target))target=source.values().next().value||''
  if(!source.size)similar=false
  if(anchor&&anchor!==source.values().next().value)order()
  before=false;update()
 }
 list.onclick=e=>toggle(e.target.closest('[data-from]')?.dataset.from)
 preview.onclick=e=>{
  const r=preview.getBoundingClientRect()
  const x=Math.floor((e.clientX-r.left)*grid.w/r.width),y=Math.floor((e.clientY-r.top)*grid.h/r.height)
  if(x>=0&&y>=0&&x<grid.w&&y<grid.h)toggle(grid.data[y*grid.w+x])
 }
 $('mergeClear').onclick=()=>{
  source.clear();target='';custom=full=similar=before=false;field.value='';order();update()
 }
 $('mergeNearest').onclick=()=>{similar=!similar;order();update()}
 $('mergeScope').onclick=()=>{
  full=!full;field.value='';update();options.scrollTop=0
  if(full)field.focus()
 }
 field.oninput=()=>{targets();options.scrollTop=0}
 field.onkeydown=e=>{
  if(e.key==='Enter'&&!e.isComposing){e.preventDefault();options.querySelector('button')?.click()}
 }
 options.onclick=e=>{
  const k=e.target.closest('[data-to]')?.dataset.to
  if(!k)return
  target=k;custom=!source.has(k);before=false;update()
  options.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true})
 }
 $('mergeBefore').onclick=()=>{before=true;draw()}
 $('mergeAfter').onclick=()=>{before=false;draw()}
 $('mergeCancel').onclick=$('mergeClose').onclick=()=>dialog.close()
 $('mergeApply').onclick=()=>{
  const {replace,changed}=mergePlan(counts,source,target)
  if(!changed)return
  dialog.close()
  apply(replace,target,changed)
 }
 order();update();options.scrollTop=0
 dialog.showModal()
}
