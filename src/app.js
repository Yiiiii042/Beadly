import {sheetControls,sheetLines} from './sheet.js'
import {openShare,bindImport} from './share.js'
import {mirrorCells} from './framing.js'
import {listening} from './listening.js'
import {collection,validateGrid,parseGrid,progress} from './collection.js'
import {withGrid,pngGrid} from './gridpng.js'
import {composer} from './composer.js'
import {setupStudio,lightNow,savesDraft} from './studio.js'
import {backgroundEditor} from './background.js'
import {palette as P,CLEAR,WHITE,nameOf,readBoard} from './palette.js'
import {icon} from './icons.js'
import {canvas} from './art.js'
import {render,home,topBead,swatch} from './model.js'
import {finishes,restoreFinish} from './texture.js'
import {setupHomeHub} from './home-hub.js'
import {setupDreamUI} from './dream-ui.js'
import {openMerge,applyMapping,extendMapping} from './merge.js'
import {quantize,finishGrid,convert,squareGrid,innerSide,ink,dyeDistance} from './convert.js'
const $=id=>document.getElementById(id),all=q=>[...document.querySelectorAll(q)],on=(id,f)=>$(id).onclick=f
const clamp=(x,min,max)=>Math.min(max,Math.max(min,x))
const emptyBoard=()=>({w:32,h:32,data:Array(1024).fill('')})
const defaults=()=>restoreFinish({side:'front'})
let finish=defaults(),review=false,mode='edit',flipFrame=0
const drafts={}
let original=null,g=emptyBoard(),page='edit',view='flat',zoom=1,rot=home(),dx=0,dy=0,t=0,focus='',labels=false,tool='pen',color='F12',drag,undo=[],redo=[],anim=0,frame,changes=false
let counts=[],total=0,msgTimer,altPick=false,petIdleTimer
function toast(txt,kind=''){ $('toast').dataset.kind=kind;$('toast').innerText=txt;$('toast').className='on';clearTimeout(msgTimer);msgTimer=setTimeout(()=>$('toast').className='',2450)}
function modal(title,html){$('title').innerText=title;$('body').innerHTML=html;$('modal').showModal()}
on('close',()=>$('modal').close())
$('modal').onclick=e=>{if(e.target===$('modal')&&e.offsetX<0)$('modal').close()}
const tap= listening(toast)
let guide=null,showTargets=true,guideImport=false
const hasGuide=()=>page==='edit'&&!!guide
const projects=collection({
 snapshot:()=>({g:validateGrid(g),guide:hasGuide()?guide:null,t,finish}),
 open:item=>replaceEdit(()=>startEdit(item.g,item.guide,item)),
 asGuide:useGuide,modal,toast,saveGrid:()=>{changes=false;if(page==='edit')queueDraft();stats()}
})
function replaceEdit(fn){
 const unsaved=mode==='edit'?changes:drafts.edit?.changes
 if(!projects.current()&&unsaved){
  modal('替换自由编辑画布？','<p>当前画布有未保存的修改。可以取消并先存入图集。</p><button class="primary large" id="replaceEdit">继续替换</button>')
  on('replaceEdit',()=>{$('modal').close();fn()})
 }else fn()
}
function startEdit(grid,blueprint=null,record=null){
 if(!projects.flush())return toast('尚有未能保存的修改，请先返回自由编辑导出图纸')
 projects.attach(null)
 restoredDraft=false
 navigate('edit')
 guide=blueprint;showTargets=true;$('guideOn').checked=$('mirrorGuide').checked=true
 projects.attach(record)
 loadGrid(structuredClone(grid))
 if(record){finish=restoreFinish({...record.finish,version:3});t=record.t||0}
 changes=!record&&!!(total||guide)
 setTool('pen');queueDraft();stats();sync()
 if(guide){
  toggleSidebar('R',false)
  const next=guide.data.find((k,i)=>k&&g.data[i]!==k)
  if(next)pick(next)
 }
 window.scrollTo(0,0)
}
function beginGuide(template){
 const {w,h,data}=validateGrid(template)
 if(!data.some(Boolean))return toast('这张蓝图没有可用色号')
 startEdit({w,h,data:Array(w*h).fill('')},{w,h,data})
 toast('蓝图已铺好，点击右侧色号开始拼豆')
}
function useGuide(grid){replaceEdit(()=>beginGuide(grid))}
on('toGuide',()=>useGuide(g))
on('albumNew',()=>replaceEdit(()=>startEdit(emptyBoard())))
on('albumStart',()=>navigate('edit'))
on('openEditorFromDrawing',()=>navigate('edit'))
on('importGuide',()=>{
 modal('导入蓝图','<p>只铺参考图，不会自动放豆。</p><textarea class="blueCode" id="blueText" maxlength="160000" autocapitalize="off" autocorrect="off" spellcheck="false" aria-label="粘贴蓝图分享码" placeholder="粘贴 BY- 口令、完整分享码或 BS- 分段码"></textarea><button class="primary large" id="readCode">从剪贴板一键导入</button><button hidden id="shortenCode" class="text">重新压缩 · 保留当前画布</button><button hidden id="clearParts" class="text">清除分段</button><p class="codeHint" id="blueHint" role="status"></p><button class="secondary large" id="blueFile">选择图片或图纸文件</button><button id="blueAlbum" class="secondary large">从拼豆图集选择</button>')
 bindImport(useGuide,modal)
 on('blueFile',()=>{$('modal').close();$('guideFile').click()})
 on('blueAlbum',()=>{$('modal').close();navigate('album');toast('点击图纸下方的「用作蓝图」')})
})
$('guideFile').onchange=async e=>{
 const file=e.target.files[0];e.target.value=''
 if(!file)return
 try{
  if(/\.(csv|json)$/i.test(file.name))return useGuide(parseGrid(await file.text()))
  const embedded=await pngGrid(file)
  if(embedded)return useGuide(squareGrid(embedded))
  read(file,true)
 }catch{toast('图纸无法识别，请使用逐格 JSON、色号矩阵 CSV 或图片')}
}
$('guideOn').onchange=draw
on('guideOff',()=>{
 modal('移除蓝图？','<p>已放置的拼豆将全部保留。</p><button id="confirmGuideOff" class="primary large">移除蓝图</button>')
 on('confirmGuideOff',()=>{
  $('modal').close();guide=null;focus='';changes=!projects.changed();queueDraft();stats();draw()
 })
})
on('targetMode',()=>{showTargets=true;focus='';stats();draw()})
on('placedMode',()=>{showTargets=false;focus='';stats();draw()})
on('cancelFocus',()=>{focus='';stats();draw()})
function updateTargets(){
 const use=hasGuide(),targets=use&&showTargets
 $('guideOptions').hidden=$('guideStats').hidden=!use
 mirrorState()
 $('albumSave').disabled=!total&&!use
 $('albumSave').innerHTML=icon('album')+(page==='edit'&&projects.current()?'更新图集':'存入图集')
 $('toGuide').hidden=page!=='convert'||!total
 const head=$('stats').querySelector('.labels')
 head.innerHTML=targets?'<span>色号</span><span>已拼 / 目标</span><span>还差</span>':'<span>色号</span><span>数量</span><span>占比</span>'
 if(use){
  const {count,done,correct,target}=progress(g,guide)
  $('targetMode').classList.toggle('active',showTargets)
  $('placedMode').classList.toggle('active',!showTargets)
  $('guideSummary').textContent='已对齐 '+done+' / '+count+' 颗'+(total>done?' · '+(total-done)+' 颗待检查':'')
  $('guideProgress').max=count;$('guideProgress').value=done
  if(targets){
   $('suggested').hidden=true
   const rows=Object.entries(target).sort((a,b)=>b[1]-a[1])
   $('rows').innerHTML=rows.map(([k,n])=>'<button class="line '+(focus===k?'active':'')+'" data-k="'+k+'" title="点击突出 '+k+'"><span><i class="dot" style="--c:'+P[k]+'"></i>'+nameOf(k)+'</span><span>'+(correct[k]||0)+' / '+n+'</span><span>'+(n-(correct[k]||0))+'</span></button>').join('')
  }
 }
 $('cancelFocus').hidden=!focus
 $('cancelFocus').textContent=focus?'正在突出 '+focus+' · 显示全部':''
}
function guard(fn,always=false){
 if(!changes&&!always)return fn()
 modal('替换当前图纸？','<p>尚未保存的修改会丢失。需要保留时，请先把作品存入图集。</p><button id="confirm" class="primary large">继续替换</button>')
 on('confirm',()=>{$('modal').close();fn()})
}
function preview(){
 const c=$('original'),ctx=c.getContext('2d')
 $('preEdit').hidden=false
 $('sourceTitle').textContent=cutout?'去背景预览':decoration?'合成图片':'原始图片'
 if(cutout){
  c.width=g.w;c.height=g.h
  g.data.forEach((v,i)=>{if(v){ctx.fillStyle=P[v];ctx.fillRect(i%g.w,Math.floor(i/g.w),1,1)}})
  $('cutLabel').textContent='棋盘格为空格 · '+(g.w*g.h-total)+' 格'
 }else{
  c.width=original.width;c.height=original.height;ctx.drawImage(original,0,0);if(decoration)ctx.drawImage(decoration,0,0,c.width,c.height)
 }
 $('drop').classList.remove('vacant');$('choose').innerHTML=icon('upload')+'更换图片'
}
const resolution=$('resolution'),widthButtons=all('#boardWidths button')
function updateWidth(){
 resolution.style.setProperty('--v',100*(resolution.value-resolution.min)/(resolution.max-resolution.min)+'%')
 const dimensions=resolution.value+' × '+resolution.value
 $('resolutionOut').textContent=dimensions
 resolution.setAttribute('aria-valuetext',dimensions+' 格')
 for(const b of widthButtons)b.setAttribute('aria-pressed',String(b.value===resolution.value))
}
for(const b of widthButtons)b.onclick=()=>{
 resolution.value=b.value
 updateWidth()
 refreshConversion()
}
function ranges(){
 for(const id of ['limit','melt']){
 const r=$(id);r.style.setProperty('--v',100*(r.value-r.min)/(r.max-r.min)+'%')
 if(id==='limit')$('limitOut').textContent=r.value+' 色'
 }
}
function params(){return [+resolution.value,+$('limit').value,$('pal').value]}
const BORDER_CUSTOM_DEFAULT='F12'
function borderColorValue(){
 const choice=$('border').value
 return choice==='custom'?($('borderColor').value||BORDER_CUSTOM_DEFAULT):choice
}
function syncBorderControls(){
 const custom=$('border').value==='custom'
 $('borderColorRow').hidden=!custom
 const swatch=$('borderColorSwatch')
 if(swatch)swatch.style.background=P[$('borderColor').value]||''
}
function resetParams(){resolution.value=resolution.defaultValue;updateWidth();$('limit').value=$('limit').defaultValue;$('pal').value='all';$('noise').value=2;$('smooth').value=1;$('border').value='none';syncBorderControls();ranges()}
on('defaults',()=>{
 resetParams()
 if(refreshConversion()!==false)toast('已恢复默认参数')
})
resolution.oninput=updateWidth
resolution.onchange=()=>{updateWidth();refreshConversion()}
$('limit').oninput=ranges
window.addEventListener('pageshow',updateWidth)
function loadGrid(grid){
 if(mode==='edit')queueDraft()
 g=grid;review=false;labels=false;finish=defaults();focus='';undo=[];redo=[];changes=false;stop();t=0;heat(false);fit();stats();sync()
}
let cutout=null,design=[],decoration=null,protection=null
function sourceChanged(){
 lastConversion=null;cutout=null;$('maskState').hidden=true
 $('whiteOnly').disabled=$('adjustMask').disabled=$('remove').disabled=false
}
backgroundEditor(()=>({img:original,width:innerSide(params()[0],borderColorValue()),mask:cutout,decoration}),mask=>generate(mask,null,true))
// Black and transparent rims can share the same inset image samples.
let lastConversion,conversionData=[],conversionMap=new Map()
// Keep remapping separate from the source so changing resolution, cleaning
// settings or the background can never reuse an undo grid of a different size.
function remapConversion(grid){
 conversionData=grid.data
 return {...grid,data:applyMapping(conversionData,conversionMap)}
}
function convertedGrid([side,limit,pal],mask){
 const border=borderColorValue()
 const args=[original,innerSide(side,border),limit,pal,mask,+$('noise').value,+$('smooth').value,decoration,protection]
 if(!lastConversion||args.some((v,i)=>v!==lastConversion.args[i])){
  lastConversion={args,source:quantize(...args)}
 }
 return finishGrid(lastConversion.source,border,side)
}
function generate(mask=cutout,prepared,keepMap=false){
 const settings=params()
 if(!original)return $('file').click()
 const grid=prepared||convertedGrid(settings,mask)
 if(!grid.data.some(Boolean)){toast('没有可用的拼豆，请缩小剔除范围或更换图片');return false}
 cutout=mask;$('maskState').hidden=!mask
 const prior=keepMap?{undo,redo,changes}:null
 if(!keepMap)conversionMap=new Map()
 view='flat';loadGrid(remapConversion(grid))
 if(prior){({undo,redo,changes}=prior);stats()}
 preview();labels=flatBox().s>=10;sync();if(innerWidth<=960)window.scrollTo({top:0,behavior:'smooth'});toast('已生成 '+g.w+' × '+g.h+' 拼豆图','size');return true
}
on('generate',()=>guard(generate))
$('borderColor').innerHTML=Object.keys(P).filter(k=>k!==CLEAR).map(k=>'<option value="'+k+'">'+k+'</option>').join('')
$('borderColor').value=Object.hasOwn(P,BORDER_CUSTOM_DEFAULT)?BORDER_CUSTOM_DEFAULT:Object.keys(P).find(k=>k!==CLEAR)
$('borderColor').onchange=()=>{if($('border').value!=='custom')$('border').value='custom';syncBorderControls();refreshConversion()}
$('border').onchange=()=>{
 if($('border').value==='custom'&&!$('borderColor').value)$('borderColor').value=BORDER_CUSTOM_DEFAULT
 syncBorderControls();refreshConversion()
}
syncBorderControls()
for(const id of ['limit','pal','noise','smooth'])$(id).onchange=refreshConversion
function refreshConversion(){
 if(!original||page!=='convert')return
 const grid=convertedGrid(params(),cutout)
 if(!grid.data.some(Boolean)){
  toast('当前方板没有可用的拼豆，请调整边长或去背景范围')
  return false
 }
 const resize=grid.w!==g.w||grid.h!==g.h
 g=remapConversion(grid)
 if(resize){
  fit();labels=flatBox().s>=10
  if($('toast').dataset.kind==='size')$('toast').className=''
 }
 focus='';stats();preview();sync()
 return true
}
on('bigUpload',()=>$('file').click());on('drop',()=>$('file').click());on('choose',()=>$('file').click())
$('file').onchange=e=>{read(e.target.files[0]);e.target.value=''}
const preEdit=composer({
 getWidth:()=>+resolution.value,
 getNoise:()=>+$('noise').value,
 getBorder:()=>borderColorValue(),
 preview:(img,layer,side,mask,noise,keep,painting)=>convert(img,side,+$('limit').value,$('pal').value,mask,noise,+$('smooth').value,borderColorValue(),layer,keep,painting),
 commit(img,layers,layer,width,mask,grid,noise,keep){
  if(guideImport){guideImport=false;beginGuide(grid);return}
  navigate('convert')
  original=img;design=layers;decoration=layer;protection=keep;$('noise').value=noise
  resolution.value=width;updateWidth()
  sourceChanged();cutout=mask
  generate(mask,grid)
 }
})
on('preEdit',()=>guard(()=>{guideImport=false;preEdit(original,design,cutout,protection)}))
function guardUpload(fn){if(mode==='convert')guard(fn);else fn()}
async function read(file,asGuide=false){
 if(!file||$('toneDialog').open||$('mergeDialog').open||$('composer').open||$('maskEditor').open||$('modal').open)return
 if($('studioPanel').open)$('studioPanel').close()
 const signature=Array.from(new Uint8Array(await file.slice(0,12).arrayBuffer()),x=>x.toString(16).padStart(2,'0')).join('')
 const type=Object.entries({'89504e470d0a1a0a':'png','ffd8ff':'jpeg','47494638':'gif','424d':'bmp'}).find(([sig])=>signature.startsWith(sig))?.[1]||(/^52494646.{8}57454250/.test(signature)?'webp':null)
 if(!type)return toast('请选择 PNG、JPG、WebP、BMP 或 GIF 图片')
 file=file.slice(0,file.size,'image/'+type)
 const url=URL.createObjectURL(file),img=new Image()
 img.onload=()=>{
 URL.revokeObjectURL(url)
 const open=asGuide?replaceEdit:guardUpload
 open(()=>{
  if($('composer').open)return
  const scale=Math.min(1,4096/Math.max(img.width,img.height),Math.sqrt(10000000/(img.width*img.height)))
  const base=canvas(Math.max(1,Math.round(img.width*scale)),Math.max(1,Math.round(img.height*scale)))
  const ctx=base.getContext('2d')
  ctx.imageSmoothingQuality='high';ctx.drawImage(img,0,0,base.width,base.height)
  guideImport=asGuide;preEdit(base,[],null)
 })}
 img.onerror=()=>{URL.revokeObjectURL(url);toast('图片无法读取，请换一张试试')};img.src=url
}
window.ondragover=e=>{e.preventDefault();$('drop').classList.add('drag')}
window.ondragleave=()=>$('drop').classList.remove('drag')
window.ondrop=e=>{e.preventDefault();$('drop').classList.remove('drag');read(e.dataTransfer.files[0])}
window.onpaste=e=>{if(e.clipboardData.files[0])read(e.clipboardData.files[0])}
function stats(){
 let map={};total=0
 for(let k of g.data)if(k){map[k]=(map[k]||0)+1;total++}
 counts=Object.entries(map).sort((a,b)=>b[1]-a[1])
 if(!map[focus]&&!(hasGuide()&&guide.data.includes(focus)))focus=''
 $('total').innerHTML=total.toLocaleString()+'<small>颗</small>';$('ncolors').innerHTML=counts.length+'<small>色</small>'
 $('size').innerHTML='图纸尺寸<b>'+g.w+' × '+g.h+' 颗</b>'
 const notes=mode==='convert'?[g.merged&&'近色合并 '+g.merged+' 颗',g.removed&&'清理 '+g.removed+' 颗',g.links&&(conversionMap.has(CLEAR)?'连接豆 ':'透明连接 ')+g.links+' 颗',g.rim&&'围边 '+g.rim+' 颗'].filter(Boolean):[]
 $('structure').hidden=!notes.length
 $('structure').replaceChildren(...notes.map(note=>{const part=document.createElement('span');part.textContent=note;return part}))
 $('distribution').innerHTML=counts.map(([k,v])=>'<div title="'+nameOf(k)+' · '+v+' 颗" style="background:'+P[k]+';flex:'+v+'"></div>').join('')
 $('rows').innerHTML=counts.map(([k,v])=>'<button data-k="'+k+'" title="'+(k===CLEAR?'H1 透明拼豆':k===WHITE?'H2 白色拼豆':P[k])+' · 点击高亮" class="line '+(focus===k?'active':'')+'"><span><i class="dot" style="--c:'+P[k]+'"></i>'+nameOf(k)+'</span><span>'+v+'</span><span>'+(v/total*100).toFixed(1)+'%</span></button>').join('')
 $('save').disabled=$('csv').disabled=$('iron').disabled=!total
 $('export').disabled=!total&&!hasGuide()
 $('suggested').hidden=!!total
 if(!total&&!(hasGuide()&&showTargets)){
 $('suggested').innerHTML=mode==='edit'?'<h3>快捷配色</h3><div id="quick">'+['H7','H2','F12','E12','A6','A4','B6','C8','D6','M12'].map(k=>'<button data-quick="'+k+'" class="'+(k===color?'active':'')+'"><i class="dot" style="--c:'+P[k]+'"></i>'+k+'</button>').join('')+'</div><p>选一颗喜欢的颜色，点击或拖动拼豆板开始创作。</p>':'<p>导入图片后，这里会按色号列出拼豆数量和占比。</p>'
 if(mode==='convert')$('size').innerHTML='图纸尺寸<b>—</b>'
 }
 updateTargets()
 $('finish').disabled=!total
 $('mergeColors').disabled=!total
 $('mergeHistory').hidden=!(page==='convert'||review)||!(undo.length||redo.length)
 $('mergeUndo').disabled=!undo.length;$('mergeRedo').disabled=!redo.length
 $('undo').disabled=review||!undo.length;$('redo').disabled=review||!redo.length
}
$('rows').onclick=e=>{
 const k=e.target.closest('button')?.dataset.k;if(!k)return
 focus=focus===k?'':k
 if(editing()&&view==='flat'){pick(k);setTool('pen');if(focus&&hasGuide()&&showTargets)$('guideOn').checked=true}
 if(focus)toast('已突出 '+k+'，再次点击显示全部')
 stats();draw()
}
function editing(){return page==='edit'&&!review}
function activeCanvas(){return page==='edit'||(page==='convert'&&total>0)}
const main=$('main'),reduced=matchMedia('(prefers-reduced-motion: reduce)')
function toggleSidebar(id,hide){
 main.classList.toggle('hide'+id,hide)
 const button=$('hide'+id)
 button.title=(hide?'展开':'收起')+(id==='L'?'左':'右')+'侧栏'
 button.setAttribute('aria-label',button.title)
 button.setAttribute('aria-expanded',String(!hide))
 for(const panel of all(id==='L'?'.panel:not(#stats)':'#stats'))panel.inert=hide
}
for(const id of ['L','R'])on('hide'+id,()=>toggleSidebar(id,!main.classList.contains('hide'+id)))
function sync(){
 const flat=view==='flat',edit=page==='edit',board=page==='board',hot=!$('heat').hidden,empty=page==='convert'&&!total
 $('export').title=board?'导出毛毡板':'导出图纸'
 $('export').innerHTML=icon('download')+(board?'导出毛毡板':'导出图纸')
 const album=page==='album'
 main.hidden=board||album;$('gallery').hidden=!board;$('album').hidden=!album;$('export').hidden=album
 $('settings').hidden=edit||hot;$('editor').hidden=!edit||hot
 if(flat||empty||board)$('sparkles').hidden=true
 $('plane').hidden=!flat||empty;$('render').hidden=$('shade').hidden=flat||empty
 $('welcome').hidden=!empty;document.querySelector('.tabs').hidden=$('footer').hidden=empty
 $('iron').hidden=flat;$('iron').classList.toggle('active',hot)
 $('iron').innerHTML=icon('iron')+(hot?'收起熨烫':'熨烫预览')
 $('flip').hidden=$('lighting').hidden=flat||empty;lightUI()
 mirrorState()
 $('finish').hidden=!flat||!editing()
 $('resume').hidden=!flat||editing()||empty
 $('resume').title=edit?'继续编辑':'编辑这张图纸'
 $('resume').innerHTML=icon('pen')+(edit?'继续编辑':'编辑图纸')
 $('codes').hidden=!flat||editing()
 $('codes').classList.toggle('active',labels)
 $('codes').innerHTML=icon('tag')+(labels?'隐藏色号':'显示色号')
 document.querySelector('[data-view="flat"]').innerHTML=icon('grid')+(editing()?'拼豆板':'2D 图纸')
 if(!flat||!editing())altPick=false
 toolFeedback()
 all('nav [data-page]').forEach(b=>b.classList.toggle('active',!document.body.hasAttribute('data-home')&&b.dataset.page===page))
 all('[data-view]').forEach(b=>{b.classList.toggle('active',b.dataset.view===view);b.disabled=b.dataset.view==='model'&&!total})
 for(const id of ['undo','redo','clear','bead'])$(id).disabled=review||(id==='undo'&&!undo.length)||(id==='redo'&&!redo.length)
 if(!board)draw()
}
function navigate(next){
 altPick=false
 document.body.dataset.page=next
 projects.enter(next==='edit')
 $('studioPanel').close()
 if(document.body.hasAttribute('data-home')){
  $('studioPanel').close()
  document.body.removeAttribute('data-home')
  window.scrollTo(0,0)
 }
 main.classList.remove('focus')
 hover=-1
 cancelAnimationFrame(flipFrame);flipFrame=0
 if(page!==next||review||next==='edit'&&view==='model'){
 stop();$('heat').hidden=true
 if(next!=='board'&&next!=='album'&&next!==mode){
 drafts[mode]={g,undo,redo,changes,t,finish}
 mode=next
 const d=drafts[mode]||{g:emptyBoard(),undo:[],redo:[],changes:false,t:0,finish:defaults()}
 ;({g,undo,redo,changes,t,finish}=d)
 }
 page=next;focus='';review=false;labels=next==='convert';view='flat';fit()
 }
 stats();sync();if(page==='board')gallery();if(page==='album')projects.draw()
 if(page==='edit'&&restoredDraft){restoredDraft=false;toast('已恢复本机的自由编辑草稿')}
}
let launchTask
for(const b of all('[data-go]'))b.onclick=()=>{
 // Allow the selected tile to spring back as the studio opens.
 clearTimeout(launchTask)
 if(reduced.matches)return navigate(b.dataset.go)
 launchTask=setTimeout(()=>{if(document.body.hasAttribute('data-home'))navigate(b.dataset.go)},165)
}
on('homeBrand',()=>{
 temporaryPicker(false)
 projects.enter(false)
 $('studioPanel').close()
 stop();cancelAnimationFrame(flipFrame);flipFrame=0
 document.body.dataset.page='home'
 document.body.dataset.home=''
 $('launch').scrollTop=0;window.scrollTo(0,0)
})
all('nav [data-page]').forEach(b=>b.onclick=()=>navigate(b.dataset.page))
function showCodes(show){
 labels=show
 if(show&&flatBox().s<16){
 magnify(zoom*17/flatBox().s)
 const a=flatBox(),j=g.data.findIndex(Boolean)
 if(j>=0&&g.data.every((v,i)=>!v||a.x+(i%g.w+.5)*a.s<0||a.x+(i%g.w+.5)*a.s>stage.clientWidth||a.y+(Math.floor(i/g.w)+.5)*a.s<80||a.y+(Math.floor(i/g.w)+.5)*a.s>stage.clientHeight-110)){
 dx=(g.w/2-j%g.w-.5)*a.s;dy=(g.h/2-Math.floor(j/g.w)-.5)*a.s
 }
 }
 sync()
}
function complete(){
 if(!total)return
 heat(false);view='flat';focus='';review=true;fit();stats();showCodes(true)
}
on('finish',complete)
on('resume',()=>{
 if(page==='edit'){review=false;labels=false;fit();sync();return}
 const copy=structuredClone(g)
 replaceEdit(()=>startEdit(copy))
})
function setView(next){
 if(view===next)return
 view=next;heat(false);fit()
 if(next==='flat'&&!editing())showCodes(true)
 if(next==='model'&&finish.side==='back'&&t)rot.y+=Math.PI
 sync()
}
all('[data-view]').forEach(b=>b.onclick=()=>setView(b.dataset.view))
function fit(){cancelAnimationFrame(flipFrame);flipFrame=0;zoom=1;rot=home();dx=dy=0;draw()}
function magnify(z,x=0,y=0){const f=clamp(z,.25,18)/zoom;dx=x+(dx-x)*f;dy=y+(dy-y)*f;zoom*=f;draw()}
on('plus',()=>magnify(zoom*1.2));on('minus',()=>magnify(zoom/1.2));on('fit',fit);on('scale',fit)
on('expand',()=>{
 if(innerWidth<=960){main.classList.toggle('focus');draw();return}
 const next=!(main.classList.contains('hideL')&&main.classList.contains('hideR'))
 toggleSidebar('L',next);toggleSidebar('R',next)
})
on('codes',()=>showCodes(!labels))
function flatBox(){
 const W=$('stage').clientWidth,H=$('stage').clientHeight,top=W<560?78:111,bottom=H<570?86:144
 let s=Math.max(.2,Math.min((W-68)/g.w,(H-top-bottom)/g.h))*zoom
 return {s,x:W/2-g.w*s/2+dx,y:(H+top-bottom)/2-g.h*s/2+dy}
}
$('bead').onchange=()=>{if(labels)$('codes').click();setView('flat');draw()}
function drawBoard(ctx,x,y,s,w,h){
 ctx.save()
 const dark=document.documentElement.dataset.mode==='dark'
 const r=Math.min(21,s*.93),pad=Math.min(19,s*.94),W=w*s,H=h*s
 function plate(off,fill){
 ctx.fillStyle=fill;ctx.beginPath();ctx.roundRect(x-pad,y-pad+off,W+2*pad,H+2*pad,r);ctx.fill()
 }
 ctx.shadowColor='#48447f31';ctx.shadowBlur=36;ctx.shadowOffsetY=17
 plate(5,dark?'#13151e':'#c9c9e1');ctx.shadowColor='transparent';plate(3,dark?'#303445':'#e5e5f4')
 const surface=ctx.createLinearGradient(x,y,x+W,y+H)
 surface.addColorStop(0,dark?'#393d4f':'#fefeff');surface.addColorStop(1,dark?'#292c3c':'#eff0f9');plate(0,surface)
 ctx.strokeStyle=dark?'#565b70':'white';ctx.lineWidth=2;ctx.stroke()
 ctx.fillStyle=dark?'#c8c9db':'#928fb0';ctx.font='500 '+Math.min(11,s*.56)+'px Arial';ctx.textAlign='center';ctx.textBaseline='middle'
 for(let i=0;i<w;i++)if(i%5===4||!i)ctx.fillText(i+1,x+(i+.5)*s,y-pad*.43)
 for(let i=0;i<h;i++)if(i%5===4||!i)ctx.fillText(i+1,x-pad*.48,y+(i+.5)*s,s*.75)
 ctx.fillStyle='#9696c319'
 for(let i=5;i<w;i+=5)ctx.fillRect(x+i*s,y,1,H)
 for(let i=5;i<h;i+=5)ctx.fillRect(x,y+i*s,W,1)
 const peg=pegImage(dark)
 // The peg sprite is one repeated 80px tile. Filling it as a pattern avoids
 // thousands of drawImage calls on large boards (a 104x104 grid would
 // otherwise issue 10,816 extra canvas operations just for the pegs).
 const tile=ctx.createPattern(peg,'repeat')
 if(tile){
  ctx.save();ctx.translate(x,y);ctx.scale(s/80,s/80)
  ctx.fillStyle=tile;ctx.fillRect(0,0,w*80,h*80);ctx.restore()
 }else{
  for(let i=0;i<w*h;i++){
   const X=x+(i%w)*s,Y=y+Math.floor(i/w)*s
   if(X< -s||Y< -s||X>stage.clientWidth||Y>stage.clientHeight)continue
   ctx.drawImage(peg,X,Y,s,s)
  }
 }
 if(hover>=0&&hover<w*h&&!drag&&!isPicking()){
 const a=x+hover%w*s,b=y+Math.floor(hover/w)*s
 ctx.fillStyle=P[color]+'66';ctx.strokeStyle=getComputedStyle(main).getPropertyValue('--p').trim();ctx.lineWidth=1.5;ctx.beginPath();ctx.roundRect(a,b,s,s,s*.25);ctx.fill();ctx.stroke()
 }
 ctx.restore()
}
let pegCanvas,hover=-1
function pegImage(dark){
 if(pegCanvas)return pegCanvas
 const c=pegCanvas=canvas(80,80),ctx=c.getContext('2d')
 const disk=(x,y,r,fill)=>{ctx.fillStyle=fill;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill()}
 ctx.shadowBlur=6;ctx.shadowColor='#47416d5e';ctx.shadowOffsetY=4
 disk(40,43,16,dark?'#191d2c':'#b7b9d1');ctx.shadowColor='transparent'
 const grad=ctx.createRadialGradient(35,30,1,40,37,16)
 grad.addColorStop(0,dark?'#787e95':'white');grad.addColorStop(.62,dark?'#535a71':'#eeeeff');grad.addColorStop(1,dark?'#383e52':'#c6c9df')
 disk(40,37,16,grad);return c
}
function chart(ctx,g,s,x,y,codes,print=false){
 const {w,h,data}=g
 const peg=!print&&!codes&&editing()&&$('bead').checked
 const dark=!print&&document.documentElement.dataset.mode==='dark'
 const blank=!peg&&data.includes('')
 const showPlan=!print&&hasGuide()&&!review&&$('guideOn').checked
 if(peg)drawBoard(ctx,x,y,s,w,h)
 else{ctx.fillStyle=dark?'#272a38':'#ffffffea';ctx.fillRect(x,y,w*s,h*s)}
 ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='600 '+Math.min(16,s*.42)+'px Arial'
 data.forEach((v,i)=>{
 let X=x+(i%w)*s,Y=y+Math.floor(i/w)*s
 if(!print&&(X+s<0||Y+s<0||X>stage.clientWidth||Y>stage.clientHeight))return
 const planned=showPlan&&guide.data[i]
 if(planned&&!v){
  ctx.save()
  ctx.globalAlpha=focus&&planned!==focus?.07:focus?.88:.53
  ctx.fillStyle=P[planned];ctx.fillRect(X+s*.04,Y+s*.04,s*.92,s*.92)
  ctx.lineWidth=Math.max(.5,s*.045);ctx.strokeStyle='#5b496450'
  ctx.strokeRect(X+s*.05,Y+s*.05,s*.9,s*.9)
  if(s>=14&&(!focus||planned===focus)){
   ctx.globalAlpha=.86;ctx.fillStyle=ink(planned);ctx.fillText(planned,X+s/2,Y+s*.53,s*.95)
  }
  ctx.restore()
 }else if(v){
 ctx.globalAlpha=(!print&&focus&&v!==focus)?.10:1
 if(peg){
 const bead=topBead(v,s);let d=s*bead.width/Math.min(150,Math.max(36,Math.round(s*3)))
 ctx.fillStyle='#4b45583d';ctx.beginPath();ctx.arc(X+s*.53,Y+s*.55,s*.47,0,Math.PI*2);ctx.fill()
 if(v===CLEAR)ctx.globalAlpha*=.64
 ctx.drawImage(bead,X+(s-d)/2,Y+(s-d)/2,d,d)
 }else {ctx.fillStyle=P[v];ctx.fillRect(X,Y,s+.3,s+.3)}
 if(v===CLEAR&&!peg){
  ctx.strokeStyle='#5396ac88';ctx.lineWidth=Math.min(1.5,s*.06)
  ctx.beginPath();ctx.moveTo(X+.06*s,Y+.32*s);ctx.lineTo(X+.32*s,Y+.06*s)
  ctx.moveTo(X+.68*s,Y+.94*s);ctx.lineTo(X+.94*s,Y+.68*s);ctx.stroke()
 }
 if(codes&&s>=10){ctx.fillStyle=ink(v);ctx.fillText(v,X+s/2,Y+s*.53,s*.96)}
 ctx.globalAlpha=1
 if(showPlan&&planned!==v&&(!focus||v===focus||planned===focus)){
  ctx.strokeStyle='#ed477c';ctx.lineWidth=Math.max(1,s*.09);ctx.strokeRect(X+.08*s,Y+.08*s,.84*s,.84*s)
 }
 }else if(blank){
  const odd=(i%w+Math.floor(i/w))%2
  ctx.fillStyle=print?'#eff0f4':dark?(odd?'#383d50':'#2c3040'):(odd?'#e4e4ee':'#f1f1f8')
  ctx.fillRect(X,Y,s+.25,s+.25)
 }
 })
 if(peg)return
 if(print)return sheetLines(ctx,w,h,s,x,y)
 for(let i=0;i<=Math.max(w,h);i++){
 ctx.beginPath();ctx.strokeStyle=i%5?'#3a385128':'#3a38515e';ctx.lineWidth=i%5?.6:1
 if(i<=w){ctx.moveTo(x+i*s,y);ctx.lineTo(x+i*s,y+h*s)}
 if(i<=h){ctx.moveTo(x,y+i*s);ctx.lineTo(x+w*s,y+i*s)}
 ctx.stroke()
 }
}
function draw(){
 if(document.documentElement.classList.contains('blending')){cancelAnimationFrame(frame);paintNow();return}
 if(!frame)frame=requestAnimationFrame(paintNow)
}
let flatRenderKey=''
function flatKey(W,H,dpr){
 const guideData=guide?guide.w+'x'+guide.h+':'+guide.data.join('\u0001'):''
 return [W,H,dpr,page,mode,view,zoom,dx,dy,labels,editing()?1:0,review?1:0,hasGuide()?1:0,guideData,$('guideOn').checked?1:0,$('bead').checked?1:0,document.documentElement.dataset.mode||'',document.fonts?.status||'',focus,hover,color,tool,altPick?1:0,drag?.action||'',g.w,g.h,g.data.join('\u0001')].join('|')
}
function paintNow(){frame=0;if(document.body.hasAttribute("data-home")||!activeCanvas())return
 const W=stage.clientWidth,H=stage.clientHeight,dpr=anim||flipFrame||drag?.action==='rotate'?1:Math.min(2.5,Math.max(1,window.devicePixelRatio||1))
 if(!W||!H)return
 const flat=view==='flat'
 let resized=false
 for(let c of flat?[$('plane')]:[$('render'),$('shade')]){
 if(c.width!==W*dpr||c.height!==H*dpr){c.width=W*dpr;c.height=H*dpr;resized=true}
 }
 $('scale').textContent=Math.round(zoom*100)+'%'
 if(flat){
 const key=flatKey(W,H,dpr)
 if(!resized&&key===flatRenderKey)return
 const ctx=$('plane').getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,W,H)
 const {s,x,y}=flatBox();chart(ctx,g,s,x,y,labels);samplePreview(x,y,s)
 flatRenderKey=key
 }else{
 $('flip').querySelector('span').textContent=frontFacing()?'查看背面':'查看正面'
 if(!$('heat').hidden&&finish.side==='both'&&displayFace!==editingFace())sliders()
 render($('render'),$('shade'),total?crop(g):g,{environment:lightNow(),rot,zoom,t,dx,dy,focus,fast:!!(anim||flipFrame||drag?.action==='rotate'),sparkles:reduced.matches?null:$('sparkles'),...finish})
 }
}
const stage=$('stage');new ResizeObserver(draw).observe(stage);document.addEventListener('pointerdown',()=>{clearTimeout(petIdleTimer);petIdleTimer=setTimeout(()=>petSay(petLines().idle),1000*60*8)},{passive:true})
$('heat').querySelector('.textures').innerHTML=Object.entries(finishes).map(([k,[label]])=>'<button data-mat="'+k+'"><i style="background-image:url('+swatch(k)+')"></i>'+label+'</button>').join('')
function lightUI(){
 const r=$('light');r.value=Math.round(100*finish.light)
 r.style.setProperty('--v',100*(r.value-r.min)/(r.max-r.min)+'%')
 $('lightReset').textContent=r.value+'%'
}
$('light').oninput=e=>{finish.light=+e.target.value/100;lightUI();draw()}
on('lightReset',()=>{finish.light=.9;lightUI();draw()})
function frontFacing(){return Math.cos(rot.x)*Math.cos(rot.y)>=0}
let displayFace,flipTarget
function visibleFace(){return frontFacing()?'front':'back'}
function editingFace(){
 return finish.side==='both'?(flipFrame?flipTarget:visibleFace()):finish.side
}
function turnTo(face){
 if(flipFrame&&flipTarget===face)return
 if(!flipFrame&&visibleFace()===face&&Math.abs(Math.cos(rot.x)*Math.cos(rot.y))>.2)return
 flip(face,true)
}
function flip(target=frontFacing()?'back':'front',align=false){
 flipTarget=target
 cancelAnimationFrame(flipFrame);flipFrame=0
 const start=performance.now(),from=rot.y,tilt=rot.x
 const circle=2*Math.PI,base=target==='front'?0:Math.PI
 const end=align?base+circle*Math.round((from-base)/circle):from+Math.PI
 const level=align?circle*Math.round(tilt/circle):tilt
 function tick(now){
 const f=reduced.matches?1:clamp((now-start)/520,0,1)
 const ease=f*f*(3-2*f)
 rot.y=from+(end-from)*ease;rot.x=tilt+(level-tilt)*ease
 flipFrame=f<1?requestAnimationFrame(tick):0;draw()
 }
 flipFrame=requestAnimationFrame(tick)
}
on('flip',()=>flip())
function stop(){cancelAnimationFrame(anim);anim=0;$('play').innerHTML=icon('play');$('play').title='播放热熔过程'}
function setMelt(p){
 t=p;$('melt').value=p
 const idx=p<.3?0:p<1?1:p<=1.1?2:3
 $('pct').textContent=['轻熔','标准中熔','全熔','过熔'][idx]+' '+p.toFixed(2)
 $('meltHint').textContent=['保留清晰豆孔，边缘逐渐粘连。','相邻边缘融合，孔径缩小，表面变平。','豆孔闭合，相邻豆子熔成连续表面。','熔合程度超过 1.10，出现溢料、形变与颜色晕染。'][idx]
 $('heat').classList.toggle('warning',idx===3)
 all('[data-melt]').forEach((b,i)=>b.classList.toggle('active',i===idx))
 ranges();draw()
}
function sliders(){
 displayFace=editingFace()
 const face=finish.faces[displayFace],mat=face.mat
 $('facePicker').hidden=finish.side!=='both'
 for(const b of all('[data-face]')){
  const k=b.dataset.face
  b.setAttribute('aria-pressed',String(k===displayFace))
  b.querySelector('small').textContent=finishes[finish.faces[k].mat][0]
 }
 for(let id of ['strength','rough']){
 const r=$(id);r.value=face[id];r.style.setProperty('--v',(+r.value*100)+'%')
 $(id+'Out').textContent=(+r.value).toFixed(2)
 }
 $('metal').textContent=({fine:'细密闪粒',coarse:'大颗闪片',smooth:'柔和哑光',mirror:'柔亮表面'})[mat]||'压印塑料'
 all('[data-side]').forEach(b=>b.classList.toggle('active',b.dataset.side===finish.side))
 all('[data-mat]').forEach(b=>{b.classList.toggle('active',b.dataset.mat===mat);b.setAttribute('aria-pressed',String(b.dataset.mat===mat))})
}
function heat(open){
 stop();$('heat').hidden=!open
 if(open){toggleSidebar('L',false);main.classList.remove('focus');sliders()}
 setMelt(t);sync()
}
function play(){
 if(anim){stop();draw();return}
 if(t>=1)t=0
 const start=performance.now()-t*5100;$('play').innerHTML=icon('pause');$('play').title='暂停热熔'
 function tick(ms){
 const p=clamp(Math.round((ms-start)/51)/100,0,1);setMelt(p)
 if(p===1)stop();else anim=requestAnimationFrame(tick)
 }
 anim=requestAnimationFrame(tick)
}
on('iron',()=>{
 if(!$('heat').hidden&&!main.classList.contains('hideL'))return heat(false)
 focus='';stats();heat(true)
 if(finish.side!=='both'&&frontFacing()!==(finish.side==='front'))flip()
 if(!t){if(reduced.matches)setMelt(.50);else play()}
 if(innerWidth<=960)$('heat').scrollIntoView({block:'nearest',behavior:reduced.matches?'instant':'smooth'})
})
function closeControls(){heat(false);if(innerWidth<=960)window.scrollTo({top:0,behavior:reduced.matches?'instant':'smooth'})}
on('play',play);on('closeHeat',closeControls);on('doneHeat',closeControls)
$('melt').oninput=e=>{stop();setMelt(+e.target.value)}
all('[data-melt]').forEach(b=>b.onclick=()=>{stop();setMelt(+b.dataset.melt)})
all('[data-side]').forEach(b=>b.onclick=()=>{
 finish.side=b.dataset.side
 if(finish.side!=='both')turnTo(finish.side)
 sliders();draw()
})
all('[data-face]').forEach(b=>b.onclick=()=>{
 turnTo(b.dataset.face);sliders();draw()
})
all('[data-mat]').forEach(b=>b.onclick=()=>{
 const face=finish.faces[editingFace()]
 face.mat=b.dataset.mat;face.rough=finishes[face.mat][1]
 if(face.mat==='mirror'){stop();setMelt(1)}
 else if(!t&&!anim)setMelt(.50)
 if(finish.side!=='both'&&visibleFace()!==finish.side&&!flipFrame)turnTo(finish.side)
 sliders();draw()
})
for(const id of ['strength','rough'])$(id).oninput=e=>{
 finish.faces[editingFace()][id]=+e.target.value;sliders();draw()
}
updateWidth();ranges();stats();sync()
const toolset={pen:['画笔','B'],eraser:['橡皮','E'],bucket:['填充','G'],pick:['吸管','I'],line:['直线','L'],move:['移动','H']}
$('tools').innerHTML=Object.entries(toolset).map(([k,[name,key]])=>'<button data-tool="'+k+'" title="'+name+' ('+key+')">'+icon(k)+name+'</button>').join('')
document.querySelector('[data-tool="pick"]').title='吸管 (I) · 按住 Alt 临时吸色'
function setTool(k){
 if(page==='edit'&&review){review=false;labels=false;fit()}
 tool=k
 if(page==='edit')setView('flat')
 sync()
}
all('[data-tool]').forEach(b=>b.onclick=()=>setTool(b.dataset.tool))
function pick(k){
 color=k
 $('ink').dataset.k=k
 $('ink').innerHTML='<i class="dot" style="--c:'+P[k]+'"></i>'+nameOf(k)
 all('[data-quick]').forEach(b=>b.classList.toggle('active',b.dataset.quick===k))
 all('[data-color]').forEach(b=>b.classList.toggle('active',b.dataset.color===k))
}
function palette(){
 let s=$('find').value.toUpperCase().trim()
 $('swatches').innerHTML=Object.keys(P).filter(k=>k.startsWith(s)||k===CLEAR&&'透明'.startsWith(s)||k===WHITE&&'白色'.startsWith(s)).map(k=>'<button data-color="'+k+'" style="--c:'+P[k]+';--t:'+ink(k)+'" title="'+(k===CLEAR?'H1 透明拼豆':nameOf(k)+' '+P[k])+'">'+k+'</button>').join('')
 pick(color)
}
$('find').oninput=palette
$('swatches').onclick=e=>{let k=e.target.dataset.color;if(k){focus='';pick(k);stats();draw();if(review||!['line','bucket','pen'].includes(tool))setTool('pen');else setView('flat')}}
$('suggested').onclick=e=>{const k=e.target.closest('button')?.dataset.quick;if(k){pick(k);setTool('pen')}}
palette();setTool(tool)
function mirrorState(){
 const available=editing()&&(total>0||hasGuide()&&$('mirrorGuide').checked)
 $('mirrorLR').disabled=$('mirrorUD').disabled=!available
 $('mirrorOption').hidden=!hasGuide()||review
}
$('mirrorGuide').onchange=mirrorState
function mirrorEditor(axis){
 if(!editing()||drag)return
 const before=g.data,prior=hasGuide()&&$('mirrorGuide').checked?guide:null
 const data=mirrorCells(g,axis)
 const reference=prior&&mirrorCells(prior,axis)
 const guideChanged=prior&&reference.some((k,i)=>k!==prior.data[i])
 if(!guideChanged&&!data.some((k,i)=>k!==before[i]))return toast('图纸已对称，无需翻转')
 if(anim)stop()
 if(guideChanged)guide={...prior,data:reference}
 g.data=data
 hover=-1
 commit(before,true,guideChanged?prior:null)
 toast((axis==='x'?'已左右镜像':'已上下镜像')+(prior?' · 蓝图已同步':''))
}
on('mirrorLR',()=>mirrorEditor('x'))
on('mirrorUD',()=>mirrorEditor('y'))
function commit(before,keepFinish=false,priorGuide=null){
 if(!priorGuide&&!before.some((v,i)=>g.data[i]!==v))return
 undo.push(priorGuide?{data:before,guide:priorGuide}:before)
 if(undo.length>80)undo.shift()
 redo=[]
 if(!keepFinish)t=0
 updateEdit()
}
function updateEdit(){
 queueDraft();changes=!projects.changed();stats()
 if(!total&&view==='model')setView('flat')
 sync()
}
function historyStep(src,dest){
 if(!src.length)return
 const entry=src.pop()
 if(Array.isArray(entry)){
  dest.push(g.data);g.data=entry
 }else{
  // A template deliberately removed afterwards stays removed.
  dest.push(guide?{data:g.data,guide}:g.data)
  if(guide)guide=entry.guide
  g.data=entry.data
 }
 if(view!=='model')t=0
 updateEdit()
}
// Both pages have their own undo stacks. The converter stores colour maps,
// while free editing uses the same single grid snapshot as any brush stroke.
function updateConversion(mapping){
 conversionMap=mapping
 g.data=applyMapping(conversionData,mapping)
 changes=true;focus='';stats();preview();sync()
}
function mergeStep(src,dest){
 if(!src.length)return
 focus=''
 if(page==='convert'){
  dest.push(conversionMap);updateConversion(src.pop())
 }else historyStep(src,dest)
}
on('mergeUndo',()=>mergeStep(undo,redo))
on('mergeRedo',()=>mergeStep(redo,undo))
on('undo',()=>mergeStep(undo,redo));on('redo',()=>mergeStep(redo,undo))
on('mergeColors',()=>{
 if(!total||drag)return
 if(anim)stop()
 temporaryPicker(false)
 const current=g,originalData=g.data
 openMerge({grid:crop(g),counts,focus,distance:dyeDistance,guided:hasGuide(),
  apply(selected,target,n){
   if(g!==current||g.data!==originalData)return toast('图纸已更改，请重新选择颜色')
   focus=''
   if(page==='convert'){
    undo.push(conversionMap);if(undo.length>80)undo.shift();redo=[]
    updateConversion(extendMapping(conversionMap,selected,target))
   }else{
    const before=g.data
    g.data=applyMapping(before,extendMapping(new Map(),selected,target))
    if(hasGuide())showTargets=false
    pick(target);commit(before,true)
   }
   toast('已将 '+n.toLocaleString()+' 颗拼豆替换为 '+nameOf(target))
  }})
})
on('clear',()=>{const prev=g.data;g.data=prev.map(()=>'');commit(prev);setTool('pen')})
on('blank',()=>{
 modal('新建画布','<form id="create"><label>宽度（颗）<input id="cols" type="number" required min="1" max="150" value="32"></label><label>高度（颗）<input id="lines" type="number" required min="1" max="220" value="32"></label><p>新画布会替换当前图纸，需保留的作品可先存入图集。</p><button class="primary large">创建空白画布</button></form>')
 $('create').onsubmit=e=>{e.preventDefault();let w=+$('cols').value,h=+$('lines').value;$('modal').close();startEdit({w,h,data:Array(w*h).fill('')})}
})
function cell(e){
 const {x,y,s}=flatBox(),r=stage.getBoundingClientRect()
 const X=Math.floor((e.clientX-r.left-x)/s),Y=Math.floor((e.clientY-r.top-y)/s)
 return X<0||Y<0||X>=g.w||Y>=g.h?-1:Y*g.w+X
}
function line(a,b,v){
 let x=a%g.w,y=Math.floor(a/g.w),dx=b%g.w-x,dy=Math.floor(b/g.w)-y,n=Math.max(1,Math.abs(dx),Math.abs(dy))
 for(let i=0;i<=n;i++){
  const j=Math.round(y+i*dy/n)*g.w+Math.round(x+i*dx/n)
  if(v&&g.data[j]!==v&&drag.action!=='line')tap((j%g.w+.5)/g.w)
  g.data[j]=v
 }
}
function flood(i){
 const old=g.data[i],q=[i];if(old===color)return
 while(q.length){
 let j=q.pop();if(g.data[j]!==old)continue
 g.data[j]=color
 if(j%g.w)q.push(j-1);if(j%g.w<g.w-1)q.push(j+1)
 if(j>=g.w)q.push(j-g.w);if(j<g.w*(g.h-1))q.push(j+g.w)
 }
}
// Alt is a temporary overlay. Keep the user's selected tool intact.
function isPicking(){return editing()&&view==='flat'&&(altPick||tool==='pick')}
function sampleCode(i){
 if(i<0)return ''
 return g.data[i]||($('guideOn').checked&&guide?.data[i])||''
}
function toolFeedback(){
 const flat=view==='flat',active=isPicking()
 for(const b of all('[data-tool]')){
  const current=b.dataset.tool===(active?'pick':tool)
  b.classList.toggle('active',current);b.setAttribute('aria-pressed',String(current))
 }
 stage.classList.toggle('sampling',active)
 stage.style.cursor=active?'':flat&&editing()&&tool!=='move'?'crosshair':'grab'
 if(!active)$('pickPreview').hidden=true
 $('tip').innerHTML=active?icon('pick')+(altPick?'左键吸色 · 松开 Alt 返回原工具':'点击拼豆或蓝图吸色'):flat&&editing()?'左键放豆 · 右键擦除 · Alt 吸色 · 空格拖动':icon(flat?'move':'rotate')+(flat?'拖动平移':'拖动旋转')+'<span>·</span>'+icon('mouse')+'滚轮缩放'
}
function temporaryPicker(enabled){
 if(altPick===enabled)return
 altPick=enabled;toolFeedback();draw()
}
function samplePreview(x,y,s){
 const tag=$('pickPreview')
 const k=isPicking()&&!drag?sampleCode(hover):''
 tag.hidden=!k
 if(!k)return
 tag.style.setProperty('--sample',P[k])
 tag.textContent=(g.data[hover]?'':'蓝图 · ')+nameOf(k)
 const a=x+(hover%g.w+.5)*s,b=y+(Math.floor(hover/g.w)+.5)*s
 const pad=Math.max(18,s*.55)
 tag.style.left=clamp(a+pad+tag.offsetWidth>stage.clientWidth?a-pad-tag.offsetWidth:a+pad,4,stage.clientWidth-tag.offsetWidth-4)+'px'
 tag.style.top=clamp(b-pad-tag.offsetHeight<4?b+pad:b-pad-tag.offsetHeight,4,stage.clientHeight-tag.offsetHeight-4)+'px'
}
let space=false,pointers=new Map(),pinch=0
stage.oncontextmenu=e=>e.preventDefault()
stage.onwheel=e=>{
 e.preventDefault()
 let r=stage.getBoundingClientRect()
 magnify(zoom*Math.exp(-e.deltaY*.0013),e.clientX-r.left-r.width/2,e.clientY-r.top-r.height/2)
}
function fingerGap(){let [a,b]=pointers.values();return Math.hypot(a.x-b.x,a.y-b.y)||1}
stage.onpointerleave=()=>{hover=-1;draw()}
stage.onpointerdown=e=>{
 cancelAnimationFrame(flipFrame);flipFrame=0;hover=-1
 if(document.activeElement instanceof HTMLElement)document.activeElement.blur()
 e.preventDefault();stage.setPointerCapture(e.pointerId)
 let x=e.clientX,y=e.clientY
 pointers.set(e.pointerId,{x,y})
 if(pointers.size>1){if(drag?.prev)g.data=drag.prev;drag=null;pinch=fingerGap();draw();return}
 const action=space||e.button===1?'pan':view==='model'?(e.button===2?'pan':'rotate'):!editing()?'pan':e.button===2?'eraser':(e.altKey||altPick)?'pick':tool==='move'?'pan':tool
 if(action==='pan'||action==='rotate'){drag={x,y,action};return}
 const i=cell(e);if(i<0)return
 if(action==='pick'){
  const k=sampleCode(i)
  hover=i
  if(k){
   if(focus!==k)focus=''
   pick(k)
   if(!altPick&&!e.altKey)setTool('pen')
   stats();toast('已吸取 '+nameOf(k))
  }else toast('空格没有颜色')
  draw();return
 }
 const prev=g.data.slice()
 if(action!=='eraser'&&g.data[i]!==color)tap((i%g.w+.5)/g.w)
 if(action==='bucket'){flood(i);commit(prev);return}
 drag={action,prev,i,v:action==='eraser'?'':color}
 g.data[i]=drag.v;draw()
}
stage.onpointermove=e=>{
 const x=e.clientX,y=e.clientY
 if(pointers.has(e.pointerId))pointers.set(e.pointerId,{x,y})
 if(pointers.size>1){let next=fingerGap();magnify(zoom*next/pinch);pinch=next;return}
 if(!drag){if(editing()&&view==='flat'&&e.pointerType==='mouse'){const i=cell(e);if(hover!==i){hover=i;draw()}}return}
 if(drag.prev){
 let i=cell(e);if(i<0)return
 if(drag.action==='line')g.data=drag.prev.slice()
 line(drag.i,i,drag.v);if(drag.action!=='line')drag.i=i
 }else{
 let mx=x-drag.x,my=y-drag.y
 if(drag.action==='rotate'){rot.y+=mx*.009;rot.x+=my*.009}
 else {dx+=mx;dy+=my}
 drag.x=x;drag.y=y
 }
 draw()
}
stage.onpointerup=stage.onpointercancel=e=>{pointers.delete(e.pointerId);if(drag?.prev)commit(drag.prev);drag=null;draw()}
window.onkeydown=e=>{
 if(document.body.hasAttribute('data-home'))return
 if($('toneDialog').open||$('mergeDialog').open||$('composer').open||$('studioPanel').open||$('modal').open||$('maskEditor').open||e.target.matches('input:not([type=checkbox]):not([type=range]):not([type=radio]),select,textarea,[contenteditable=true]')&&e.key!=='Escape')return
 if(e.key==='Alt'&&editing()&&view==='flat'&&!e.ctrlKey&&!e.metaKey){
  e.preventDefault()
  if(!drag)temporaryPicker(true)
  return
 }
 if(e.altKey||e.target.matches('input')&&e.key!=='Escape')return
 const k=e.key.toLowerCase()
 if(k==='escape'){if(!$('heat').hidden)heat(false);else if(focus){focus='';stats();draw()}else if(main.classList.contains('focus'))main.classList.remove('focus');else if(main.matches('.hideL,.hideR')){toggleSidebar('L',false);toggleSidebar('R',false)}else if(editing()&&total)complete()}
 if(page==='board'||page==='album')return
 if(e.code==='Space'&&editing()&&e.target.tagName!=='BUTTON'){space=true;e.preventDefault()}
 if((page==='convert'||review)&&(e.ctrlKey||e.metaKey)&&(k==='z'||k==='y')){
  e.preventDefault();$(k==='y'||e.shiftKey?'mergeRedo':'mergeUndo').click();return
 }
 if(!editing())return
 if(e.ctrlKey||e.metaKey){
 if(k==='z'||k==='y'){e.preventDefault();$(k==='y'||e.shiftKey?'redo':'undo').click()}
 }else for(const id in toolset)if(k===toolset[id][1].toLowerCase())setTool(id)
}
window.onkeyup=e=>{
 if(e.code==='Space')space=false
 if(e.key==='Alt'||e.code==='AltLeft'||e.code==='AltRight'){
  if(altPick)e.preventDefault()
  temporaryPicker(false)
 }
}
window.onblur=()=>{temporaryPicker(false);space=false;pointers.clear();if(drag?.prev)commit(drag.prev);drag=null;draw()}
const felt=$('felt'),felts=['#b3a7ce','#91afaa','#aaaebc','#d69b9e','#c5a585','#535163']
let board=readBoard(null),selected=-1,moving=null,turning=null,texture
let feltPreviewCanvas=null,feltPreviewFrame=0,feltPreviewArts=new WeakMap()
try{board=readBoard(JSON.parse(localStorage.getItem('beadly.v1')))}catch{}
function persist(){
 let ok=true
 try{localStorage.setItem('beadly.v1',JSON.stringify(board))}
 catch{toast('未能写入浏览器存储，请先导出作品');ok=false}
 scheduleFeltPreview()
 return ok
}
function fabric(){
 const c=canvas(384,384),ctx=c.getContext('2d')
 let data=ctx.createImageData(384,384)
 for(let i=0;i<data.data.length;i+=4){
 let v=128+50*(Math.random()+Math.random()+Math.random()-1.5)
 data.data[i]=data.data[i+1]=data.data[i+2]=v;data.data[i+3]=138
 }
 ctx.putImageData(data,0,0)
 for(let i=0;i<45000;i++){
 let x=Math.random()*384,y=Math.random()*384,a=Math.random()*Math.PI*2,len=1+Math.random()*8
 ctx.strokeStyle=i%2?'#fff2':'#20182c26';ctx.lineWidth=.6
 ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(x+Math.cos(a)*len*.6,y+Math.sin(a)*len*.6,x+Math.cos(a+.3)*len,y+Math.sin(a+.3)*len);ctx.stroke()
 }
 return c
}
function feltColor(){
 if(!texture)texture=fabric()
 felt.style.backgroundColor=felts[board.bg];felt.style.backgroundImage='url('+texture.toDataURL()+')';felt.style.backgroundBlendMode='overlay'
 all('#felts button').forEach((b,i)=>b.classList.toggle('active',i===board.bg))
}
$('felts').innerHTML=felts.map((v,i)=>'<button title="'+['雾紫','松绿','浅灰','藕粉','驼色','深灰'][i]+'" style="--c:'+v+'"></button>').join('')
all('#felts button').forEach((b,i)=>b.onclick=()=>{board.bg=i;feltColor();persist()})
function crop(grid){
 let l=grid.w,r=0,u=grid.h,d=0
 grid.data.forEach((k,i)=>{if(k){let x=i%grid.w,y=Math.floor(i/grid.w);l=Math.min(x,l);r=Math.max(x,r);u=Math.min(y,u);d=Math.max(y,d)}})
 let data=[]
 for(let y=u;y<=d;y++)data.push(...grid.data.slice(y*grid.w+l,y*grid.w+r+1))
 return {w:r-l+1,h:d-u+1,data}
}
// Size the whole collection in bead units, independent of insertion order.
// Stored per-item scales from earlier versions no longer affect layout.
const dimensions=new WeakMap()
function measure(item){
 if(!dimensions.has(item)){
  const grid=crop(item.g)
  dimensions.set(item,{grid,cols:grid.w+1,rows:grid.h+1})
 }
 return dimensions.get(item)
}
function thumb(item){
 const {grid,cols,rows}=measure(item)
 const pitch=Math.max(4,Math.min(56,Math.floor(1100/Math.max(cols,rows))))
 const c=canvas(cols*pitch,rows*pitch)
 render(c,null,grid,{environment:lightNow(),rot:{x:0,y:item.back?Math.PI:0,z:0},t:item.t??0,...restoreFinish(item),zoom:1,bare:true,boardPitch:pitch})
 return c
}
// One shared scale for the whole collection, including rotated and exported
// artwork. All pieces shrink together by 10% relative to the previous layout.
const feltScale=.75*.9
function boardPitch(){
 const extent=board.items.reduce((max,item)=>{
  const {cols,rows}=measure(item)
  return Math.max(max,Math.hypot(cols,rows))
 },48)
 return feltScale*Math.max(1,Math.min(felt.clientWidth,felt.clientHeight)-38)/extent
}
function placement(item,pitch){
 const {cols,rows}=measure(item),width=cols*pitch,height=rows*pitch
 const a=item.angle*Math.PI/180,c=Math.abs(Math.cos(a)),s=Math.abs(Math.sin(a))
 const W=felt.clientWidth,H=felt.clientHeight
 const ex=Math.min(W/2,16+(width*c+height*s)/2),ey=Math.min(H/2,16+(height*c+width*s)/2)
 return {width,height,x:clamp(item.x*W,ex,W-ex),y:clamp(item.y*H,ey,H-ey)}
}
function place(img,item,pitch=boardPitch()){
 const {width,height,x,y}=placement(item,pitch)
 img.style.width=width+'px';img.style.height=height+'px'
 img.style.left=x+'px';img.style.top=y+'px'
 img.style.transform='translate(-50%,-50%) rotate('+item.angle+'deg) scaleX('+(item.flip?-1:1)+')'
}
function arrange(){
 const pitch=boardPitch()
 all('#felt img').forEach((img,i)=>place(img,board.items[i],pitch))
}
function previewArtwork(item){
 let art=feltPreviewArts.get(item)
 if(!art){art=thumb(item);feltPreviewArts.set(item,art)}
 return art
}
// A live miniature of the felt board is published to the 3D scene entrance.
// The canvas is shared (not re-encoded) so pointer moves and rotations can
// refresh the little velvet display on the very next animation frame.
function drawFeltPreview(){
 const W=640,H=400
 if(!feltPreviewCanvas)feltPreviewCanvas=canvas(W,H)
 const c=feltPreviewCanvas,ctx=c.getContext('2d')
 ctx.clearRect(0,0,W,H)
 ctx.save()
 ctx.beginPath();ctx.roundRect(0,0,W,H,32);ctx.clip()
 ctx.fillStyle=felts[board.bg]||felts[0];ctx.fillRect(0,0,W,H)
 if(!texture)texture=fabric()
 ctx.save();ctx.globalAlpha=.42;ctx.globalCompositeOperation='overlay';ctx.drawImage(texture,0,0,W,H);ctx.restore()
 const vg=ctx.createLinearGradient(0,0,0,H)
 vg.addColorStop(0,'rgba(255,255,255,.12)');vg.addColorStop(.55,'rgba(255,255,255,0)');vg.addColorStop(1,'rgba(42,22,65,.12)')
 ctx.fillStyle=vg;ctx.fillRect(0,0,W,H)
 if(!board.items.length){
  ctx.save();ctx.strokeStyle='rgba(255,255,255,.42)';ctx.lineWidth=3;ctx.setLineDash([12,11]);ctx.beginPath();ctx.roundRect(82,92,W-164,H-166,24);ctx.stroke();ctx.restore()
  ctx.fillStyle='rgba(255,252,255,.78)';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='600 23px "Microsoft YaHei UI","Microsoft YaHei",sans-serif';ctx.fillText('把第一件作品放到毛毡板',W/2,H/2+10)
 }else{
  const extent=Math.max(48,...board.items.map(item=>{const d=measure(item);return Math.hypot(d.cols,d.rows)}))
   const pitch=.82*.9*(Math.min(W,H)-20)/extent
   for(const item of board.items.slice().reverse()){
    const art=previewArtwork(item),d=measure(item),w=d.cols*pitch,h=d.rows*pitch
   ctx.save();ctx.translate(clamp(item.x??.5,.04,.96)*W,clamp(item.y??.5,.04,.96)*H)
   ctx.rotate((item.angle||0)*Math.PI/180);if(item.flip)ctx.scale(-1,1)
   ctx.shadowColor='rgba(43,23,66,.34)';ctx.shadowBlur=12;ctx.shadowOffsetY=7
   ctx.drawImage(art,-w/2,-h/2,w,h);ctx.restore()
  }
 }
 ctx.fillStyle='rgba(255,249,253,.88)';ctx.beginPath();ctx.roundRect(18,18,196,42,21);ctx.fill()
 ctx.fillStyle='#5b3a66';ctx.textAlign='left';ctx.textBaseline='middle';ctx.font='600 21px "Microsoft YaHei UI","Microsoft YaHei",sans-serif'
 ctx.fillText('毛毡板 · '+board.items.length+' 件',34,40)
 ctx.restore()
 ctx.save();ctx.beginPath();ctx.roundRect(5,5,W-10,H-10,28);ctx.strokeStyle='rgba(255,255,255,.68)';ctx.lineWidth=8;ctx.stroke();ctx.restore()
 window.__beadlyFeltPreview=c
 window.dispatchEvent(new CustomEvent('beadly:felt-preview',{detail:{canvas:c}}))
}
function scheduleFeltPreview(){
 if(feltPreviewFrame)return
 feltPreviewFrame=requestAnimationFrame(()=>{feltPreviewFrame=0;drawFeltPreview()})
}
new ResizeObserver(arrange).observe(felt)
function select(i){
 selected=i
 all('#felt img').forEach((el,j)=>el.classList.toggle('selected',j===i))
 $('boardtools').style.visibility=i<0?'hidden':'visible'
 syncBoardTools()
}
function syncBoardTools(){
 const flip=$('boardtools')?.querySelector?.('[data-op=flip]')
 if(!flip)return
 const on=selected>=0&&!!board.items[selected]?.flip
 flip.classList.toggle('active',on);flip.setAttribute('aria-pressed',String(on));flip.title=on?'取消左右镜像':'左右镜像'
}
function gallery(){
 feltColor();feltPreviewArts=new WeakMap();moving=null;turning=null;felt.classList.remove('is-turning');felt.replaceChildren();$('count').textContent=board.items.length+' 件'
 $('add').disabled=!total
 if(!board.items.length){
 felt.innerHTML='<div class="empty">把第一件拼豆作品放在这里<button class="primary" id="start">去自由编辑</button></div>';on('start',()=>navigate('edit'))
 }
 const pitch=boardPitch()
 board.items.forEach((item,i)=>{
 const img=new Image(),c=thumb(item);img.src=c.toDataURL();img.alt='拼豆作品 '+(i+1);img.draggable=false;img.title='拖动摆放 · 中键拖动绕中心旋转 · 滚轮旋转 · Shift + 滚轮微调';felt.append(img);place(img,item,pitch)
 img.onpointerdown=e=>{e.preventDefault();e.stopPropagation();select(i);img.setPointerCapture(e.pointerId)
 if(e.button===1){
  moving=null
  const fr=felt.getBoundingClientRect(),br=img.getBoundingClientRect(),cx=br.left+br.width/2-fr.left,cy=br.top+br.height/2-fr.top
  turning={i,item,id:e.pointerId,cx,cy,a0:Math.atan2(e.clientY-fr.top-cy,e.clientX-fr.left-cx),angle0:item.angle??0}
  img.classList.add('turning');felt.classList.add('is-turning')
  return
 }
 turning=null
 if(e.button!==0)return
 moving={x:e.clientX,y:e.clientY,sx:parseFloat(img.style.left)/felt.clientWidth,sy:parseFloat(img.style.top)/felt.clientHeight,id:e.pointerId}}
 img.onpointermove=e=>{
 if(turning&&turning.id===e.pointerId&&turning.item===item){
  const fr=felt.getBoundingClientRect(),a=Math.atan2(e.clientY-fr.top-turning.cy,e.clientX-fr.left-turning.cx)
  let deg=turning.angle0+(a-turning.a0)*180/Math.PI
  if(e.shiftKey)deg=Math.round(deg/15)*15
  item.angle=Math.round(deg*10)/10%360
  place(img,item);scheduleFeltPreview()
  return
 }
 if(!moving||moving.id!==e.pointerId||i!==selected)return
 item.x=clamp(moving.sx+(e.clientX-moving.x)/felt.clientWidth,.04,.96)
 item.y=clamp(moving.sy+(e.clientY-moving.y)/felt.clientHeight,.04,.96);place(img,item);scheduleFeltPreview()}
 const end=e=>{
  if(turning&&turning.id===e.pointerId){turning=null;img.classList.remove('turning');felt.classList.remove('is-turning')}
  if(moving&&moving.id===e.pointerId)moving=null
  persist()
 }
 img.onpointerup=img.onpointercancel=end
 img.onauxclick=e=>e.preventDefault()
 })
 select(selected)
 $('export').disabled=!board.items.length
 scheduleFeltPreview()
}
felt.onpointerdown=()=>select(-1)
felt.addEventListener('mousedown',e=>{if(e.button===1)e.preventDefault()},{passive:false})
felt.addEventListener('auxclick',e=>{if(e.button===1)e.preventDefault()},{passive:false})
window.addEventListener('blur',()=>{if(turning){turning=null;felt.classList.remove('is-turning');all('#felt img.turning').forEach(el=>el.classList.remove('turning'))}})
function turnArtwork(i,deg){
 const item=board.items[i]
 item.angle=((item.angle??0)+deg)%360
 place(felt.children[i],item)
 scheduleFeltPreview()
}
let turnTimer,turnTarget,turnDelta=0,lastTurn=0
function saveTurns(){
 if(turnTimer==null)return
 clearTimeout(turnTimer);turnTimer=null
 persist()
}
window.addEventListener('pagehide',saveTurns)
felt.addEventListener('wheel',e=>{
 if(e.ctrlKey||e.metaKey)return
 const hover=e.target.closest('img')
 const i=hover&&!moving?Array.prototype.indexOf.call(felt.children,hover):selected
 const item=board.items[i]
 // Shift can map a vertical wheel to deltaX on desktop browsers.
 const delta=e.deltaY||(e.shiftKey?e.deltaX:0)
 if(!item||!delta)return
 e.preventDefault()
 if(i!==selected)select(i)
 // Accumulate small touchpad deltas, but treat a wheel notch as one step.
 if(turnTarget!==item||e.timeStamp-lastTurn>180||turnDelta*delta<0)turnDelta=0
 turnTarget=item;lastTurn=e.timeStamp
 turnDelta+=e.deltaMode===0?delta:Math.sign(delta)*32
 if(Math.abs(turnDelta)<32)return
 turnArtwork(i,Math.sign(turnDelta)*(e.shiftKey?1:5))
 turnDelta=0
 clearTimeout(turnTimer);turnTimer=setTimeout(saveTurns,160)
},{passive:false})
function add(){
 if(!total)return
 stop()
 const n=board.items.length
board.items.push({g:structuredClone(g),...structuredClone(finish),t,back:view==='model'&&!frontFacing(),version:3,flip:false,x:[.5,.22,.78,.23,.77][n%5],y:[.5,.3,.67,.7,.29][n%5],angle:[-6,8,-10,5,13][n%5]})
 const ok=persist();if(ok)changes=false
 selected=n;navigate('board');if(ok)toast('已保存到本机，拖动摆放，滚轮旋转')
}
on('save',add);on('add',add)
const boardOps={rotate:['旋转','rotate'],flip:['镜像','mirrorX'],pet:['设为豆宠','cat'],pen:['继续编辑','pen'],trash:['移除','trash']}
$('boardtools').innerHTML=Object.entries(boardOps).map(([k,[v,ico]])=>'<button data-op="'+k+'" title="'+v+'" aria-label="'+v+'">'+icon(ico)+v+'</button>').join('')
$('boardtools').onclick=e=>{
 let k=e.target.closest('button')?.dataset.op,item=board.items[selected];if(!item||!k)return
 if(k==='trash'){
 modal('移除这件作品？','<p>移除后，毛毡板里不再保留这件作品。</p><button id="delete" class="primary large">确认移除</button>')
 on('delete',()=>{$('modal').close();board.items.splice(selected,1);selected=-1;persist();gallery()});return
 }
 if(k==='pen'){replaceEdit(()=>{startEdit(item.g);finish=restoreFinish(item);t=item.t??0});return}
  if(k==='rotate'){turnArtwork(selected,15);persist()}
  else if(k==='flip'){item.flip=!item.flip;place(felt.children[selected],item);persist();syncBoardTools();toast(item.flip?'已左右镜像作品':'已恢复作品方向')}
  else if(k==='pet')setPetAsArtwork(item)
}
function download(blob,name){
 if(!blob)return toast('导出失败，请尝试较小的尺寸')
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='豆屿工作室-'+name;document.body.append(a);a.click();a.remove()
 setTimeout(()=>URL.revokeObjectURL(a.href),10000)
}
function png(c,name){c.toBlob(b=>download(b,name+'.png'),'image/png')}
function list(){
 const text=['色号,HEX,数量,占比,说明',...counts.map(([k,v])=>[k,k===CLEAR?'':P[k],v,(v/total*100).toFixed(2)+'%',k===CLEAR?'透明':k===WHITE?'白色':''].join(','))].join('\r\n')
 download(new Blob(['\ufeff'+text],{type:'text/csv;charset=utf-8'}),'用豆清单.csv')
}
on('csv',list)
function blueprint(){
 let s=Math.min(45,Math.floor(5400/Math.max(g.w,g.h))),W=Math.max(810,g.w*s+124),cols=Math.floor((W-80)/175),Y=g.h*s+188
 let c=canvas(W,Y+50+Math.ceil(counts.length/cols)*44),ctx=c.getContext('2d')
 ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height)
 ctx.fillStyle='#302940';ctx.font='bold 26px sans-serif';ctx.fillText('豆屿工作室   /   MARD 221',42,55)
 ctx.textAlign='right';ctx.font='21px sans-serif';ctx.fillText(g.w+' × '+g.h+'   ·   '+total+' 颗   ·   '+counts.length+' 色',W-42,55)
 const x=(W-g.w*s)/2,y=126;chart(ctx,g,s,x,y,true,true)
 ctx.font='16px sans-serif';ctx.fillStyle='#464258'
 for(let i=0;i<g.w;i++)ctx.fillText(i+1,x+(i+.5)*s,y-20)
 for(let i=0;i<g.h;i++)ctx.fillText(i+1,x-24,y+(i+.5)*s)
 ctx.textAlign='left';ctx.font='19px sans-serif'
 counts.forEach(([k,v],i)=>{
 let X=44+i%cols*175,row=Y+Math.floor(i/cols)*44
 ctx.fillStyle=P[k];ctx.fillRect(X,row-14,28,28);ctx.strokeStyle='#cbc9d7';ctx.strokeRect(X,row-14,28,28)
 ctx.fillStyle='#373246';ctx.fillText(nameOf(k)+' × '+v,X+39,row+1)
 })
 const grid=validateGrid(g)
 c.toBlob(blob=>download(blob?withGrid(blob,grid):null,'拼豆图纸.png'),'image/png')
}
function exportBoard(){
 let W=felt.clientWidth,H=felt.clientHeight,c=canvas(W*2,H*2),ctx=c.getContext('2d');ctx.scale(2,2)
 ctx.fillStyle=felts[board.bg];ctx.fillRect(0,0,W,H);ctx.globalCompositeOperation='overlay';ctx.fillStyle=ctx.createPattern(texture,'repeat');ctx.fillRect(0,0,W,H);ctx.globalCompositeOperation='source-over'
 ctx.strokeStyle='#ffffff7a';ctx.lineWidth=2;ctx.setLineDash([6,5]);ctx.beginPath();ctx.roundRect(12,12,W-24,H-24,13);ctx.stroke()
 const pitch=boardPitch()
 for(const item of board.items){
 const img=thumb(item),{width,height,x,y}=placement(item,pitch)
 ctx.save();ctx.translate(x,y);ctx.rotate(item.angle*Math.PI/180);if(item.flip)ctx.scale(-1,1);ctx.shadowColor='#17112b66';ctx.shadowBlur=9;ctx.shadowOffsetY=11;ctx.shadowOffsetX=6;ctx.drawImage(img,-width/2,-height/2,width,height);ctx.restore()
 }
 png(c,'毛毡板')
}
on('export',()=>{
 if(page==='board')return exportBoard()
 if(!total&&hasGuide())return openShare(guide,modal)
 modal('导出作品','<p>图纸含网格坐标、逐格色号和用豆清单。</p><button id="sheet" class="primary large">'+icon('grid')+'拼豆图纸 PNG</button><button id="result" class="secondary large">'+icon('cube')+'透明背景作品 PNG</button><button id="materials" class="secondary large">'+icon('download')+'用豆清单 CSV</button><button id="gridFile" class="secondary large">'+icon('grid')+'逐格图纸 JSON</button>')
 sheetControls($('sheet'))
 function shareButton(title,grid){
  const btn=document.createElement('button')
  btn.className='secondary large';btn.textContent=title
  btn.onclick=()=>openShare(grid,modal)
  $('result').before(btn)
 }
 if(hasGuide())shareButton('分享参考蓝图',guide)
 shareButton(hasGuide()?'分享已放置的拼豆':'生成蓝图分享码',g)
 on('gridFile',()=>{$('modal').close();download(new Blob([JSON.stringify(validateGrid(g))],{type:'application/json'}),'逐格图纸.json')})
 on('sheet',()=>{$('modal').close();blueprint()});on('materials',()=>{$('modal').close();list()})
 on('result',()=>{$('modal').close();const c=canvas(2048,2048);render(c,null,crop(g),{environment:lightNow(),rot:view==='model'?rot:{x:0,y:finish.side==='back'?Math.PI:0,z:0},zoom:1,t,...finish,bare:true});png(c,'拼豆作品')})
})
on('help',()=>modal('豆屿工作室使用指南','<p><b>背景工坊与就近面板</b><br>桌面宽屏（≥961px）首页有顶部胶囊导航和左侧气泡工具栏。点击任一功能后，左下角会切换成对应模型的特写：翻开的图纸书本、拼豆板、云朵熨斗或星月毛毡背景板会平滑推近并放大，占据左侧可见栏的大部分；点击顶部导航切换页面时，镜头会平滑移到下一个模型并保持同一观察方向，没有渐隐雾气或遮罩。左侧只保留音乐、番茄钟、更换背景、设置和明暗工具，页面导航统一使用顶部胶囊导航。首页的装饰标题会在打开功能区后移到左上角空缺处，并保留白色柔光底以便在模型前阅读；放大的模型局部会延伸到工作区后方。右侧的大块玻璃区域是独立工作区。按住鼠标拖动可以换个角度观察（不会跳页）。点顶部「首页」或左上角品牌，整座工坊与镜头会在 760ms 内平滑回到首页的完整构图。宽屏首页左下还有「把灵感 / 拼成星星」的装饰标题（≥1200px 显示）。手机和平板保持单列布局，不显示背景工坊与左侧工具栏，功能页顶部仍提供胶囊导航。点「只看场景」会隐藏装饰标题与工具栏，只留下 3D 场景。系统开启“减少动态效果”时，星点、光球、漂浮、背景工坊浮动与镜头平移都会停用。左侧工具栏还能打开音乐、番茄钟、更换背景与设置；这些面板会在对应按钮旁展开，当前按钮会高亮，再点一次可收起，点击别处或按 Esc 关闭；桌面端顶部的时钟面板会在时钟按钮下方展开。它们不会盖住右上角的帮助与导出按钮。设置里的主题配色会同步改变所有按钮的颜色与阴影；选择深色时，背景、玻璃面板、导航、工具栏、弹窗和按钮会一起变暗；所选背景在首页和功能页都保持显示；模型、拼豆和毛毡板的颜色不受影响。</p><p><b>图纸与分享码</b><br>导出作品时可选择每五格的分界线颜色。在线版可生成 25 字符口令，7 天内在同一站点导入，需有访问权限。仅点击生成时上传加密蓝图。离线版可直接分享 JSON 文件或字母码。按聊天软件的单条字数上限分段发送，接收时可逐段粘贴，或每行一段一起导入。粘贴旧码可重新压缩，不影响当前画布。对方可在自由编辑的「导入蓝图」里粘贴或读取剪贴板。分享码只含格子与色号，不含原图和计时。<br><br><b>图片转拼豆</b><br>上传、拖入或粘贴图片。预编辑时可裁剪、按 90° 旋转，还可添加文字、图案，导入本机图片或字体。切换到拼豆预览检查字迹，生成后点图片上的“预编辑”可继续调整。方板边长可选 2.6 mm 方板的小板 52 格、中板 78 格或大板 104 格，也可拖动滑块微调。横图和竖图都按原比例缩放到方板中央，多出的格子留空，不计入用豆量。默认最多 17 色。松开滑块或切换色板后自动重算。去杂色会把用量少、分布零散的近似色归到常用色号，再清理局部杂点。用豆清单中的“近色合并”显示这一步归并的颗数，总用豆量不会因此减少。连续细线和高对比细节会优先保留。在拼豆预览中用保护笔涂抹关键位置，可保留清理前的色号。保护笔无法找回缩图和限色前已经消失的细节。插画推荐标准，想保留更多渐变可选轻度。轮廓平滑参考原图覆盖范围和边缘走向，优先保留线尖、拐角和镂空。强力档会多修整一些半透明边缘。两项均可关闭。限色时会优先考虑细线和小面积重点色，色数太少时仍可能合并相近颜色。点右侧色号可单独查看分布。<br><b>合并颜色</b><br>在用豆统计中打开“合并颜色”，多选图纸色号，点“相近优先”可按与首选色的色差排序。在“合并为”中选一种颜色，也可从全部色板搜索。确认后整张图纸统一替换，可一步撤销。蓝图保持不变。转换时调节参数会保留替换关系，重新生成图纸会清除这些关系。</p><p>一键去背景会在缩图前沿原图四边识别纯色背景。白色底图可直接选“只去白底”。棋盘格表示没有放豆，图案内的白豆仍有色号。手动调整可点选、涂抹或框选。画笔红框表示剔除，绿框表示恢复。用滑块或 [ 和 ] 键调节画笔直径。方板边长可调 8～150 格。<br>转换时清理主体外 1～2 颗的孤点，保留手动恢复的部分。轮廓围边沿外缘加一圈豆，可选“不围边”“黑色一圈”“白色一圈”“透明一圈”或“自定义颜色”（从 MARD 221 色板任选一颗实色豆）；选择自定义颜色后会出现围边颜色色号下拉与色样圆点。任何围边都会在方板内预留一圈，不增加板的尺寸。分离的色块用透明拼豆连接。H1 为透明拼豆，图纸用淡蓝斜纹表示。H2 为白色拼豆。自动配色不使用 H1。透明豆和围边另计用量，不占原图配色上限。</p><p><b>查看与制作</b><br>点击统计行可高亮一种颜色。3D 使用透视相机，默认正视。光线沿相机方向正面照射，点击正面光百分比可恢复默认亮度，点击缩放百分比可摆正。左键旋转，右键平移，滚轮缩放。单面熨烫会保留另一面的颗粒。选“双面”后，点正面或背面可分别选烫纹、调整强度和粗糙度。两面共用熔合程度。超过 1.10为过熔示意，滑块数值只用于视觉模拟。</p><p><b>自由编辑</b><br>B 画笔、E 橡皮、G 填充、I 吸管、L 直线、H 移动。按住 Alt 预览色号，左键吸取拼豆或可见蓝图的颜色，松开 Alt 回到原工具。右键擦除，Ctrl + Z 撤销，Ctrl + Y 重做。左右镜像和上下镜像会翻转整张拼豆板。跟拼时默认同步翻转蓝图，取消勾选后只翻转已放的豆子。点击完成编辑自动显示色号，按 Esc 也可完成。图纸和自由编辑各有一份临时草稿。默认在本机保留最后一张自由编辑网格，可在设置中关闭。</p><p><b>时钟与专注</b><br>点击时间可校时。在线时尝试用本站时间校准，离线时使用设备时间。番茄钟结束后手动开始下一阶段。设置中可更换主题，或选择自动、固定的环境光。环境光会同步影响主入口 3D 场景、桌面、场景毛毡板小窗和模型的明暗与色温，夜晚会出现萤火虫；设置中还可开关场景白色描边。图纸色号不变。</p><p><b>拼豆图集</b><br>存入图集后，打开图纸会自动记录制作时长并保存修改。点番茄钟可查看或暂停。切换页面或隐藏标签页暂停计时。把「卡片大小」拉到最大，卡片会像立体专辑一样左边后退、右边朝前地统一倾斜，每张卡片保持平行叠放，并自动适配到一页完整显示。图集和歌单仅保存在当前浏览器。</p><p><b>蓝图与声音</b><br>自由编辑中可导入新版图纸 PNG、逐格 JSON、色号矩阵 CSV 或普通图片。点击右侧色号突出同色格并选中画笔。粉框标记位置或色号不符的拼豆。点击「音色」可切换放豆音预设，调节音高、清脆度和余音，试听满意后点「应用音色」。音符按钮可添加本地音乐、调整放豆音量。</p><p><b>保存作品</b><br>放到毛毡板后保存在当前浏览器，作品、位置、角度和毛毡底色会实时显示在主入口 3D 场景的毛毡板入口。左键拖动作品可调整位置。按住鼠标中键在作品上拖动，可绕作品中心自由旋转（按住 Shift 可吸附到 15°）；鼠标悬停在作品上或选中作品后，向上滚动逆时针转 5°，向下滚动顺时针转 5°，按住 Shift 滚动可微调 1°。点「旋转」可顺时针转 15°，点「镜像」可左右翻转（再次点击取消），点「设为豆宠」可把选中的拼豆作品作为浮动豆宠；豆宠可在页面上按住鼠标或手指拖到任意位置，位置会记住，窗口变化后仍留在可见范围。在设置面板的「豆宠语句」下方点「换回默认猫meme」可恢复猫meme默认豆宠。点击空白处取消选中。所有作品共用同一豆径并按同一比例同步缩放；重要图纸请另行导出。</p><small>图片仅在本机处理。颜色参考 <a href="https://pd.anqstar.com/colors" target="_blank" rel="noopener">MARD 221 色表</a>，以实物为准。</small>'))

// Only the bead grid is saved. Source images and pixel masks stay in memory.
const draftKey='beadly.editor.grid.1'
let draftTask,draftDirty=false,draftWarned=false,boardTask,boardFrame
function queueDraft(){
 if(!savesDraft())return
 draftDirty=true;clearTimeout(draftTask);draftTask=setTimeout(storeDraft,350)
}
function storeDraft(){
 if(!draftDirty||!savesDraft())return
 const grid=mode==='edit'?g:drafts.edit?.g
 if(!grid)return
 try{
  if(grid.data.some(Boolean)||guide)localStorage.setItem(draftKey,JSON.stringify({w:grid.w,h:grid.h,data:grid.data,guide,albumId:projects.current()?.id}))
  else localStorage.removeItem(draftKey)
  draftDirty=false
 }catch{
  if(!draftWarned)toast('草稿未能自动保存，请及时导出图纸')
  draftWarned=true
 }
}
let restoredDraft=false
function restoreDraft(){
 if(!savesDraft())return
 try{
  const grid=JSON.parse(localStorage.getItem(draftKey))
  if(!grid||!Number.isInteger(grid.w)||!Number.isInteger(grid.h)||grid.w<1||grid.h<1||!Array.isArray(grid.data)||grid.data.length!==grid.w*grid.h||!grid.data.every(k=>k===''||Object.hasOwn(P,k)))return
  g=validateGrid(grid)
  if(grid.guide?.w===grid.w&&grid.guide?.h===grid.h)guide=validateGrid(grid.guide)
  const linked=projects.restore(grid.albumId,g,guide)
  if(linked){finish=restoreFinish(linked.finish);t=linked.t||0}
  changes=!linked;fit();stats();sync();restoredDraft=true
  }catch{}
 }
// Lay out and paint the free-edit workspace once while the home screen is
// still in its loading state. The first real click on the 3D pegboard then
// reuses the cached layout and canvas instead of paying the cold-start cost
// while the stage transition is already running. Observers are paused for the
// synchronous warm-up so the home state and entry animation stay untouched.
function prewarmEditStage(){
 if(page!=='edit'||!document.body.hasAttribute('data-home'))return false
 const body=document.body,html=document.documentElement
 const wasHidden=main.hidden,prev=window.__beadlyPrewarm
 window.__beadlyPrewarm=true
 html.classList.add('prewarm')
 if(wasHidden)main.hidden=false
 body.removeAttribute('data-home')
 try{
  void main.offsetWidth
  paintNow()
 }catch{}
 finally{
  body.setAttribute('data-home','')
  main.hidden=wasHidden
  html.classList.remove('prewarm')
  setTimeout(()=>{window.__beadlyPrewarm=prev},0)
 }
 return true
}
function updateEnvironment(){
 pegCanvas=null
 feltPreviewArts=new WeakMap();scheduleFeltPreview()
 const env=lightNow()
 main.style.setProperty('--skyTint','rgb('+env.ambient.map(c=>Math.round(Math.min(255,c*215))).join(' ')+')')
 if(page!=='board')draw()
 else {
  clearTimeout(boardTask);cancelAnimationFrame(boardFrame)
  boardTask=setTimeout(()=>{
   // Update one artwork per frame so a full felt board stays draggable.
   const images=all('#felt img'),items=board.items.slice()
   function repaint(i){
    if(page!=='board'||!images[i]?.isConnected)return
    images[i].src=thumb(items[i]).toDataURL()
    if(i+1<images.length)boardFrame=requestAnimationFrame(()=>repaint(i+1))
   }
   repaint(0)
  },140)
 }
}
const PET_ART_KEY='beadly.pet.art.1',PET_POS_KEY='beadly.pet.pos.1'
let petDefaultSrc='',petCurrentArt=null
function readPetArt(){
 try{
  const a=JSON.parse(localStorage.getItem(PET_ART_KEY))
  if(a&&typeof a.src==='string'){
   // User artworks are PNG snapshots. An SVG under this key is a stale copy
   // of an older built-in pet (the old kitten) and must fall back to the
   // current default grey-bear artwork instead of overriding it forever.
   if(a.src.startsWith('data:image/png'))return a
   localStorage.removeItem(PET_ART_KEY)
  }
 }catch{try{localStorage.removeItem(PET_ART_KEY)}catch{}}
 return null
}
function paintPetArt(art){
 petCurrentArt=art||null
 const img=$('beadPetImage'),pet=$('beadPet'),reset=$('petReset'),status=$('petArtStatus')
 if(!img)return
 if(petDefaultSrc)img.src=petCurrentArt?.src||petDefaultSrc
 pet?.classList.toggle('has-art',!!petCurrentArt)
 if(reset)reset.disabled=!petCurrentArt
  if(status)status.textContent=petCurrentArt?'当前豆宠：我的拼豆作品':'当前豆宠：猫meme'
}
function petSnapshot(item){
 const src=thumb(item),max=320,s=Math.min(1,max/Math.max(src.width,src.height))
 const c=canvas(Math.max(1,Math.round(src.width*s)),Math.max(1,Math.round(src.height*s))),ctx=c.getContext('2d')
 if(item.flip){ctx.translate(c.width,0);ctx.scale(-1,1)}
 ctx.imageSmoothingQuality='high';ctx.drawImage(src,0,0,c.width,c.height)
 return c.toDataURL('image/png')
}
function setPetAsArtwork(item){
 if(!item)return
 try{
  const art={version:1,src:petSnapshot(item),savedAt:Date.now()}
  localStorage.setItem(PET_ART_KEY,JSON.stringify(art))
  paintPetArt(art)
  toast('已把选中作品设为豆宠')
 }catch{toast('存储空间不足，未能把作品设为豆宠')}
}
function adjustPetBubble(){
 const pet=$('beadPet'),bubble=$('petBubble');if(!pet||!bubble||bubble.hidden)return
 pet.classList.remove('bubble-below','bubble-start')
 let r=bubble.getBoundingClientRect();if(r.top<6)pet.classList.add('bubble-below')
 r=bubble.getBoundingClientRect();if(r.left<6)pet.classList.add('bubble-start')
}
function petSay(text){
 const bubble=$('petBubble'),label=$('petText');if(!bubble)return
 if(label)label.textContent=text;else bubble.textContent=text
 bubble.hidden=false;adjustPetBubble()
 clearTimeout(petSay.timer)
 petSay.timer=setTimeout(()=>{bubble.hidden=true;$('beadPet')?.classList.remove('bubble-below','bubble-start')},4200)
}
const petLines=()=>{try{const x=JSON.parse(localStorage.getItem('beadly.preferences.1'))||{};return {start:x.petStart||'开始拼豆啦，今天也要做出喜欢的作品。',pause:x.petPause||'休息一下，豆宠替你看着桌面。',end:x.petEnd||'这一轮完成，做得很漂亮。',idle:x.petIdle||'还在吗？我想看看你的拼豆。'}}catch{return {start:'开始拼豆啦。',pause:'休息一下。',end:'这一轮完成。',idle:'还在吗？'}}}
function setupPet(){
 const btn=$('beadPetButton'),img=$('beadPetImage'),pet=$('beadPet'),bubble=$('petBubble')
 if(!btn||!img||!pet)return
 petDefaultSrc=img.getAttribute('src')||img.src
 paintPetArt(readPetArt())
 // Drag anywhere inside the viewport; save the free-space ratio so the pet
 // stays in view after reloads, page switches and responsive resizes.
 let petPos=null,petDrag=null,petDragged=false,petDragEnd=0
 try{const p=JSON.parse(localStorage.getItem(PET_POS_KEY));if(p&&Number.isFinite(p.x)&&Number.isFinite(p.y))petPos={x:Math.min(1,Math.max(0,p.x)),y:Math.min(1,Math.max(0,p.y))}}catch{}
 const viewport=()=>({w:document.documentElement.clientWidth||innerWidth,h:innerHeight})
 function applyPetPosition(){
  if(!petPos)return
  const {w,h}=viewport(),pw=pet.offsetWidth||pet.getBoundingClientRect().width,ph=pet.offsetHeight||pet.getBoundingClientRect().height
  pet.style.left=Math.max(0,Math.min(petPos.x*Math.max(0,w-pw),Math.max(0,w-pw)))+'px'
  pet.style.top=Math.max(0,Math.min(petPos.y*Math.max(0,h-ph),Math.max(0,h-ph)))+'px'
  pet.style.right='auto';pet.style.bottom='auto'
 }
 function persistPetPos(){
  const {w,h}=viewport(),pw=pet.offsetWidth||pet.getBoundingClientRect().width,ph=pet.offsetHeight||pet.getBoundingClientRect().height
  const left=parseFloat(pet.style.left)||0,top=parseFloat(pet.style.top)||0
  petPos={x:w>pw?Math.min(1,Math.max(0,left/(w-pw))):0,y:h>ph?Math.min(1,Math.max(0,top/(h-ph))):0}
  try{localStorage.setItem(PET_POS_KEY,JSON.stringify(petPos))}catch{}
 }
 function closePetBubble(){if(bubble){bubble.hidden=true;clearTimeout(petSay.timer)}pet.classList.remove('bubble-below','bubble-start')}
 applyPetPosition()
 window.addEventListener('resize',()=>{if(petPos)applyPetPosition();adjustPetBubble()})
 btn.addEventListener('pointerdown',e=>{
  if(e.pointerType==='mouse'&&e.button!==0)return
  const r=pet.getBoundingClientRect()
  petDrag={id:e.pointerId,x:e.clientX,y:e.clientY,dx:e.clientX-r.left,dy:e.clientY-r.top,moved:false}
  petDragged=false
  try{btn.setPointerCapture(e.pointerId)}catch{}
 })
 btn.addEventListener('pointermove',e=>{
  const d=petDrag;if(!d||d.id!==e.pointerId)return
  const dx=e.clientX-d.x,dy=e.clientY-d.y
  if(!d.moved){if(dx*dx+dy*dy<25)return;d.moved=true;pet.classList.add('is-dragging');closePetBubble()}
  e.preventDefault()
  const {w,h}=viewport()
  pet.style.left=Math.max(0,Math.min(e.clientX-d.dx,Math.max(0,w-pet.offsetWidth)))+'px'
  pet.style.top=Math.max(0,Math.min(e.clientY-d.dy,Math.max(0,h-pet.offsetHeight)))+'px'
  pet.style.right='auto';pet.style.bottom='auto'
 })
 function finishPetDrag(e){
  const d=petDrag;if(!d||d.id!==e.pointerId)return
  petDrag=null;pet.classList.remove('is-dragging')
  if(d.moved){petDragged=true;petDragEnd=performance.now();persistPetPos()}
 }
 btn.addEventListener('pointerup',finishPetDrag)
 btn.addEventListener('pointercancel',finishPetDrag)
 btn.addEventListener('lostpointercapture',finishPetDrag)
 window.addEventListener('blur',()=>{if(petDrag){petDrag=null;pet.classList.remove('is-dragging')}})
 btn.onclick=()=>{
  if(petDragged&&performance.now()-petDragEnd<450){petDragged=false;return}
  petDragged=false
   const lines=petCurrentArt?['我是你用毛毡板作品做成的豆宠。','这件拼豆作品真好看，我会好好陪着它。','想换回默认猫meme，可以在设置里换回来。']:['今天的颜色很好看。','再放一颗，就连起来了。','我会帮你看着这块毛毡板。']
  petSay(lines[Math.floor(Math.random()*lines.length)])
 }
 const reset=$('petReset')
 if(reset)reset.onclick=()=>{
  try{localStorage.removeItem(PET_ART_KEY)}catch{}
  paintPetArt(null)
  closePetBubble()
   toast('已换回默认猫meme')
 }
 document.addEventListener('beadly:timer',e=>petSay(petLines()[e.detail?.state]||petLines().start))
 setTimeout(()=>petSay(petLines().idle),1000*60*8)
}
setupPet()
setupStudio({redraw:updateEnvironment,toast,draftChanged:()=>{
 if(savesDraft())queueDraft()
 else{clearTimeout(draftTask);draftDirty=false}
}})
drawFeltPreview()
setupHomeHub({navigate})
setupDreamUI({navigate})
restoreDraft()
prewarmEditStage()
window.addEventListener('pagehide',storeDraft)
document.addEventListener('visibilitychange',()=>{if(document.hidden)storeDraft()})
