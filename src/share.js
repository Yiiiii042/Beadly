import {hosted,createPass,resolvePass} from './pass.js'
import {splitCode,partInbox} from './parts.js'
import {edgePacket,readEdges,fromText,fold,unfold,encodePattern,decodePattern} from './compact.js'
import {validateGrid} from './collection.js'
import {palette} from './palette.js'
import {crc} from './gridpng.js'

// The v1 byte order is independent of the order of the visible palette.
const keys=['',...Object.keys(palette).sort()]
const ids=new Map(keys.map((k,i)=>[k,i]))
const prefix='BD1-'
const maxBytes=222*222+2

const oldTextPrefix='BD2-'
const asciiPrefix='BD3-'
const edgePrefix='BD4-'
const recognised=text=>[edgePrefix,asciiPrefix,oldTextPrefix,prefix].some(id=>text.startsWith(id))

// BD3 carries exactly the BD2 compressed packet in a chat-safe alphabet.
// Keep the checksum and padding field identical across both representations.
function ascii(bytes){
 let binary=''
 for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192))
 return btoa(binary).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
}
function parseAscii(str){
 if(!/^[A-Za-z0-9_-]+$/.test(str)||str.length>66000)throw Error()
 const packet=Uint8Array.from(atob(str.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0))
 if(ascii(packet)!==str)throw Error()
 return packet
}

async function deflate(raw){
 if(typeof CompressionStream!=='function')return raw
 const stream=new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))
 return new Uint8Array(await new Response(stream).arrayBuffer())
}
async function compactPacket(raw){
 const [w,h]=raw,{cells,width,flags}=fold(raw.subarray(2),w,h)
 let kind=0,body=cells
 if(cells.every(k=>k===cells[0])){
  kind=3;body=cells.subarray(0,1)
 }else{
  const predicted=encodePattern(cells,width)
  if(predicted.length<body.length){kind=2;body=predicted}
  if(body.length>10){
   const zipped=await deflate(cells)
   if(zipped.length<body.length){kind=1;body=zipped}
  }
 }
 const packet=new Uint8Array(7+body.length)
 const padding=(14-(packet.length*8)%14)%14
 packet.set([(padding<<4)|flags|kind,w,h]);packet.set(body,3)
 new DataView(packet.buffer).setUint32(packet.length-4,crc(packet.subarray(0,-4)))
 return packet
}
async function unpackShort(code){
 const packet=code.startsWith(oldTextPrefix)?fromText(code.slice(oldTextPrefix.length)):parseAscii(code.slice(asciiPrefix.length))
 if(packet.length<8||(packet[0]>>>4)!==(14-(packet.length*8)%14)%14)throw Error()
 if(new DataView(packet.buffer).getUint32(packet.length-4)!==crc(packet.subarray(0,-4)))throw Error()
 const [flags,w,h]=packet,kind=flags&3,body=packet.subarray(3,-4)
 if(!w||!h||w>222||h>222)throw Error()
 const width=flags&4?Math.ceil(w/2):w,size=width*(flags&8?Math.ceil(h/2):h)
 let cells
 if(kind===3){
  if(body.length!==1)throw Error()
  cells=new Uint8Array(size).fill(body[0])
 }else if(kind===2)cells=decodePattern(body,width,size)
 else if(kind===1)cells=await inflate(body)
 else cells=body
 return validateGrid({w,h,data:Array.from(unfold(cells,w,h,flags),k=>keys[k])})
}

function gridBytes(grid){
 const {w,h,data}=validateGrid(grid)
 if(!data.some(Boolean))throw Error('空白图纸无法分享')
 const raw=new Uint8Array(data.length+2)
 raw.set([w,h]);data.forEach((k,i)=>raw[i+2]=ids.get(k))
 return raw
}
async function legacyCode(raw){
 const compressed=await deflate(raw),kind=+(compressed.length<raw.length)
 const bytes=kind?compressed:raw
 const packet=new Uint8Array(5+bytes.length)
 packet[0]=kind;packet.set(bytes,5)
 new DataView(packet.buffer).setUint32(1,crc(raw))
 return prefix+ascii(packet)
}

// Compare the two printable versions. A tiny or high-entropy board can be
// shorter in the original format. Never make the sender pay extra for it.
export async function shareCode(grid){
 const raw=gridBytes(grid)
 const [packet,legacy]=await Promise.all([compactPacket(raw),legacyCode(raw)])
 const printable=asciiPrefix+ascii(packet)
 const previous=printable.length<legacy.length?printable:legacy
 const encoded=edgePacket(raw)
 if(!encoded||4+Math.ceil((encoded.length+4)*4/3)>=previous.length)return previous
 const checked=new Uint8Array(encoded.length+4)
 checked.set(encoded)
 new DataView(checked.buffer).setUint32(encoded.length,crc(encoded))
 return edgePrefix+ascii(checked)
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
 let code=text.replace(/\s/g,'')
 if(code.startsWith('BY-'))code=await resolvePass(code)
 if(!recognised(code))throw Error('请粘贴完整的豆屿工作室蓝图分享码')
 if(/^BD1-A[Q-Za-f]/.test(code)&&typeof DecompressionStream==='undefined')throw Error('请用新版浏览器导入压缩蓝图')
 try{
  if(code.startsWith(edgePrefix)){
   const packet=parseAscii(code.slice(4)),bytes=packet.subarray(0,-4)
   if(packet.length<10||new DataView(packet.buffer).getUint32(bytes.length)!==crc(bytes))throw Error()
   const data=Array.from(readEdges(bytes),k=>keys[k])
   if(!data.some(Boolean))throw Error()
   return validateGrid({w:bytes[1],h:bytes[2],data})
  }
  if(!code.startsWith(prefix)){
   const grid=await unpackShort(code)
   if(!grid.data.some(Boolean))throw Error()
   return grid
  }
  const packet=parseAscii(code.slice(prefix.length))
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
 const online=hosted()
 modal('分享蓝图',`<p>${w} × ${h} 格 · ${filled.length} 颗 · ${new Set(filled).size} 色</p>
 ${online?`<section id="passBox">
 <div class="passTop"><strong>在线口令</strong><span>25 字符 · 7 天有效</span></div>
 <p class="codeHint" id="passNote" role="status">点击生成会上传加密蓝图。对方需有本站访问权限，凭口令即可导入。</p>
 <input id="passText" readonly hidden aria-label="蓝图口令" spellcheck="false">
 <div class="passActions"><button id="makePass" class="primary" disabled>生成短口令</button><button id="revokePass" hidden class="text">撤销口令</button></div>
 </section>`:''}
 <div class="passTop"><strong>离线分享</strong><button class="text" id="saveGrid">下载蓝图文件</button></div>
 <textarea class="blueCode" id="shareText" readonly autocapitalize="off" autocorrect="off" spellcheck="false" aria-label="蓝图分享码" placeholder="正在生成分享码…"></textarea>
 <div id="codeSize" aria-live="polite"></div>
 <div id="chatSettings" hidden>
  <label for="chatLimit">单条字符上限</label>
  <input id="chatLimit" type="number" min="50" max="66000" step="1" inputmode="numeric" value="1000">
  <button class="text" id="wholeCode">不分段</button>
 </div>
 <div id="chatPager" hidden>
  <button id="prevPart" aria-label="上一段">上一段</button>
  <span id="partIndex" aria-live="polite"></span>
  <button id="nextPart" aria-label="下一段">下一段</button>
 </div>
 <button id="copyCode" class="primary large" disabled>复制字母码</button>
 <p class="codeHint" id="copyHint" role="status"></p>`)
 const field=$('shareText'),copy=$('copyCode'),hint=$('copyHint'),size=$('codeSize')
 const settings=$('chatSettings'),limit=$('chatLimit'),pager=$('chatPager')
 const prev=$('prevPart'),next=$('nextPart'),whole=$('wholeCode'),index=$('partIndex')
 const save=$('saveGrid')
 if(save)save.onclick=()=>{
  const file=new Blob([JSON.stringify({w,h,data})],{type:'application/json'})
  const a=document.createElement('a')
 a.href=URL.createObjectURL(file);a.download='豆屿工作室-'+w+'x'+h+'.json'
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
 }
 const make=$('makePass'),revoke=$('revokePass'),note=$('passNote'),key=$('passText')
 field.onclick=()=>field.select()
 shareCode({w,h,data}).then(code=>{
  if(online){
   let active=null
   key.onclick=()=>key.select()
   make.disabled=false
   make.onclick=async()=>{
    make.disabled=true
    if(active){
     try{
      await navigator.clipboard.writeText(active.pass)
      make.textContent='已复制口令'
     }catch{
      key.focus();key.select()
      make.textContent=document.execCommand?.('copy')?'已复制口令':'已选中，请手动复制'
     }finally{make.disabled=false}
     return
    }
    make.textContent='正在生成…'
    try{
     active=await createPass(code)
     key.value=active.pass;key.hidden=revoke.hidden=false
     make.textContent='复制口令'
     const date=new Date(active.expires*1000).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})
     note.textContent='对方在「导入蓝图」粘贴即可。'+date+' 到期，可在关闭此窗口前撤销。'
    }catch(e){note.textContent=e.message;make.textContent='重新生成'}
    finally{make.disabled=false}
   }
   revoke.onclick=async()=>{
    make.disabled=revoke.disabled=true
    try{
     await active.revoke()
     active=null;key.value='';key.hidden=revoke.hidden=true
     note.textContent='口令已撤销。已导入的副本不受影响，再次生成将重新上传加密蓝图。'
     make.textContent='生成短口令'
    }catch(e){note.textContent='未能撤销，请重试。'}
    finally{make.disabled=revoke.disabled=false}
   }
  }
  let parts=[code],current=0
  settings.hidden=code.length<=50
  function show(i){
   current=i
   const multi=parts.length>1
   pager.hidden=!multi
   field.value=parts[i];field.scrollTop=0
   size.textContent=code.length.toLocaleString()+' 个字符'+(multi?' · 本段 '+parts[i].length+' 字符':'')
   index.textContent='第 '+(i+1)+' / '+parts.length+' 段'
   prev.disabled=i===0;next.disabled=i===parts.length-1
   copy.disabled=false
   copy.textContent=multi?'复制第 '+(i+1)+' 段':'复制字母码'
   hint.textContent=multi?'逐段复制发送，保留每段编号。对方在「导入蓝图」中逐段粘贴，或每段一行一起粘贴。':'对方在「自由编辑 → 导入蓝图」中粘贴即可。'+(settings.hidden?'':'聊天发不下时，请调小单条字符上限。')
  }
  function update(){
   try{
    parts=limit.value===''?[code]:splitCode(code,Number(limit.value))
    show(0)
   }catch(e){
    copy.disabled=true;pager.hidden=true;hint.textContent=e.message
   }
  }
  limit.oninput=update
  whole.onclick=()=>{limit.value='';update()}
  prev.onclick=()=>show(current-1);next.onclick=()=>show(current+1)
  update()
  copy.onclick=async()=>{
   const value=field.value,i=current
   try{await navigator.clipboard.writeText(value)}
   catch{
    if(value!==field.value)return
    field.focus();field.select()
    if(!document.execCommand?.('copy')){hint.textContent='已选中，请按 Ctrl / ⌘ + C 或长按复制';return}
   }
   if(value!==field.value)return
   if(parts.length===1)copy.textContent='已复制字母码'
   else if(i+1<parts.length){
    show(i+1)
    hint.textContent='第 '+(i+1)+' 段已复制，请先发送，再复制第 '+(i+2)+' 段。'
   }else copy.textContent='第 '+(i+1)+' 段已复制'
  }
 }).catch(e=>{hint.textContent=e.message})
}
export function bindImport(useGuide,modal){
 const field=$('blueText'),button=$('readCode'),hint=$('blueHint')
 const shorten=$('shortenCode'),clear=$('clearParts'),inbox=partInbox()
 function update(){
  const text=field.value.trim()
  clear.hidden=!inbox.pending()
  shorten.hidden=inbox.pending()||!text||!recognised(text)||(text.startsWith(edgePrefix)&&!hosted())
  if(!shorten.hidden)shorten.textContent=hosted()?'转为短口令或下载文件':'重新压缩 · 保留当前画布'
  button.textContent=text.startsWith('BY-')?'导入口令':text.startsWith('BS-')?'接收分段':text?'导入分享码':inbox.pending()?'读取剪贴板下一段':'从剪贴板一键导入'
 }
 clear.onclick=()=>{inbox.reset();field.value='';hint.textContent='';update();field.focus()}
 async function load(compress=false){
  button.disabled=shorten.disabled=true
  try{
   if(!field.value.trim()){
    let text
    try{text=await navigator.clipboard.readText()}
    catch{throw Error('请把分享码粘贴到上方，再点导入')}
    if(!recognised(text.trim())&&!text.trim().startsWith('BS-')&&!text.trim().startsWith('BY-'))throw Error('剪贴板里没有蓝图分享码')
    field.value=text
   }
   let text=field.value.trim()
   if(text.startsWith('BS-')){
    const part=inbox.add(text)
    field.value='';update()
    if(!part.code){
     hint.textContent='已收到 '+part.received+' / '+part.total+' 段，还需第 '+part.missing+' 段。'
     field.focus();return
    }
    text=part.code
   }else if(inbox.pending())throw Error('还有分段未收齐，要导入其他蓝图请先清除分段')
   const grid=await readCode(text)
   if(!$('modal').open||!field.isConnected)return
   if(compress)return openShare(grid,modal)
   $('modal').close()
   useGuide(grid)
  }catch(e){update();hint.textContent=e.message;field.focus();field.select()}
  finally{button.disabled=shorten.disabled=false}
 }
 button.onclick=()=>load()
 shorten.onclick=()=>load(true)
 field.oninput=()=>{update();if(!inbox.pending())hint.textContent=''}
 field.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();if(!button.disabled)load()}}
}
