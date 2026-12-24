import {validateGrid} from './collection.js'
import {palette} from './palette.js'
import {crc} from './gridpng.js'

// The v1 byte order is independent of the order of the visible palette.
const keys=['',...Object.keys(palette).sort()]
const ids=new Map(keys.map((k,i)=>[k,i]))
const prefix='BD1-'
const maxBytes=222*222+2

export async function shareCode(grid){
 const {w,h,data}=validateGrid(grid)
 if(!data.some(Boolean))throw Error('空白图纸无法分享')
 const raw=new Uint8Array(data.length+2)
 raw.set([w,h]);data.forEach((k,i)=>raw[i+2]=ids.get(k))
 let bytes=raw,kind=0
 if(typeof CompressionStream==='function'){
  const stream=new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))
  const compressed=new Uint8Array(await new Response(stream).arrayBuffer())
  if(compressed.length<raw.length){bytes=compressed;kind=1}
 }
 const packet=new Uint8Array(5+bytes.length)
 packet[0]=kind;packet.set(bytes,5)
 new DataView(packet.buffer).setUint32(1,crc(raw))
 let binary=''
 for(let i=0;i<packet.length;i+=8192)binary+=String.fromCharCode(...packet.subarray(i,i+8192))
 return prefix+btoa(binary).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
}

async function inflate(payload){
 const stream=new Blob([payload]).stream().pipeThrough(new DecompressionStream('deflate'))
 const reader=stream.getReader(),out=new Uint8Array(maxBytes)
 let n=0
 while(true){
  const {done,value}=await reader.read()
  if(done)break
  if(n+value.length>out.length){await reader.cancel();throw Error()}
  out.set(value,n);n+=value.length
 }
 return out.subarray(0,n)
}
export async function readCode(text){
 if(text.length>100000)throw Error('分享码过长，请只粘贴完整的蓝图码')
 const code=text.replace(/\s/g,'')
 if(!code.startsWith(prefix))throw Error('请粘贴以 BD1- 开头的豆屿分享码')
 if(/^BD1-A[Q-Za-f]/.test(code)&&typeof DecompressionStream==='undefined')throw Error('请用新版浏览器导入压缩蓝图')
 try{
  const str=code.slice(prefix.length)
  if(!/^[\w-]+$/.test(str)||str.length>66000)throw Error()
  const packet=Uint8Array.from(atob(str.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0))
  if(packet[0]>1||packet.length<8)throw Error()
  const payload=packet.subarray(5)
  const raw=packet[0]?await inflate(payload):payload
  const [w,h]=raw
  if(raw.length!==w*h+2||new DataView(packet.buffer).getUint32(1)!==crc(raw))throw Error()
  const grid=validateGrid({w,h,data:Array.from(raw.subarray(2),i=>keys[i])})
  if(!grid.data.some(Boolean))throw Error()
  return grid
 }catch{throw Error('分享码不完整或已损坏，请重新复制完整内容')}
}

const $=id=>document.getElementById(id)
export function openShare(grid,modal){
 const {w,h,data}=validateGrid(grid),filled=data.filter(Boolean)
 modal('分享蓝图',`<p>${w} × ${h} 格 · ${filled.length} 颗 · ${new Set(filled).size} 色</p>
 <textarea class="blueCode" id="shareText" readonly spellcheck="false" aria-label="蓝图分享码" placeholder="正在生成分享码…"></textarea>
 <button id="copyCode" class="primary large" disabled>复制分享码</button>
 <p class="codeHint" id="copyHint" role="status">只分享格子和色号。对方复制后，在自由编辑里点「导入蓝图」，用分享码导入。</p>`)
 const field=$('shareText'),copy=$('copyCode'),hint=$('copyHint')
 field.onclick=()=>field.select()
 shareCode(grid).then(code=>{
  field.value=code;copy.disabled=false
  copy.onclick=async()=>{
   try{await navigator.clipboard.writeText(code)}
   catch{
    field.focus();field.select()
    if(!document.execCommand?.('copy')){hint.textContent='已选中分享码，请按 Ctrl / ⌘ + C 或长按复制';return}
   }
   copy.textContent='已复制分享码'
  }
 }).catch(e=>{hint.textContent=e.message})
}
export function bindImport(useGuide){
 const field=$('blueText'),button=$('readCode'),hint=$('blueHint')
 async function load(){
  button.disabled=true
  try{
   if(!field.value.trim()){
    let text
    try{text=await navigator.clipboard.readText()}
    catch{throw Error('请把分享码粘贴到上方，再点导入')}
    if(!text.trim().startsWith(prefix))throw Error('剪贴板里没有蓝图分享码，请先复制完整的分享码')
    field.value=text
   }
   const grid=await readCode(field.value)
   if(!$('modal').open||!field.isConnected)return
   $('modal').close()
   useGuide(grid)
  }catch(e){hint.textContent=e.message;field.focus();field.select()}
  finally{button.disabled=false}
 }
 button.onclick=load
 field.oninput=()=>{button.textContent=field.value.trim()?'导入分享码':'从剪贴板一键导入';hint.textContent=''}
 field.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();if(!button.disabled)load()}}
}
