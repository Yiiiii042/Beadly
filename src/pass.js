// Only the browser sees the key. Each share has its own key and revocation proof.
const enc=new TextEncoder()
const random=n=>crypto.getRandomValues(new Uint8Array(n))
const hex=b=>Array.from(b,v=>v.toString(16).padStart(2,'0')).join('')
async function digest(s){
 return hex(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(s))))
}
function encode(bytes){
 let raw=''
 for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192))
 return btoa(raw).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
}
function decode(s){
 if(!/^[A-Za-z0-9_-]+$/.test(s))throw Error()
 const bytes=Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0))
 if(encode(bytes)!==s)throw Error()
 return bytes
}
export const hosted=()=>globalThis.document?.querySelector?.('meta[name="beadly-share"]')?.content==='1'
const unavailable='请在豆屿工作室在线版使用口令，或请对方发蓝图文件。'
function check(){
 if(!hosted())throw Error(unavailable)
 if(!globalThis.crypto?.subtle)throw Error('请用新版浏览器通过 HTTPS 打开豆屿工作室。')
}
async function call(action,data){
 const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),15000)
 try{
  const res=await fetch('/api/blueprints/'+action,{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify(data),signal:abort.signal,cache:'no-store'})
  if(res.status===404&&action==='read')throw Error('口令无效、已撤销或已过期，请向分享者确认。')
  if(res.status===401||res.status===403)throw Error('请先登录有权访问此站点的账号。')
  if(!res.ok||!res.headers.get('content-type')?.includes('application/json'))throw Error('口令服务暂不可用，请重试或使用蓝图文件。')
  return await res.json()
 }catch(e){
  if(e.name!=='Error')throw Error('口令服务连接失败，请重试或使用蓝图文件。')
  throw e
 }finally{clearTimeout(timer)}
}
const importKey=bytes=>crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['encrypt','decrypt'])
export async function createPass(code){
 check()
 const key=random(16),pass='BY-'+encode(key),iv=random(12)
 const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv},await importKey(key),enc.encode(code))
 const packet=new Uint8Array(12+ciphertext.byteLength)
 packet.set(iv);packet.set(new Uint8Array(ciphertext),12)
 const lookup=await digest(pass),secret=hex(random(32))
 const {expires}=await call('create',{lookup,ciphertext:encode(packet),revokeHash:await digest(secret)})
 if(!Number.isInteger(expires))throw Error('口令生成失败，请重试。')
 return {pass,expires,revoke:async()=>{
  const res=await call('revoke',{lookup,secret})
  if(!res.revoked)throw Error('口令撤销失败，请重试。')
 }}
}
export async function resolvePass(pass){
 check()
 let key
 try{
  if(!/^BY-[A-Za-z0-9_-]{22}$/.test(pass))throw Error()
  key=decode(pass.slice(3))
 }catch{throw Error('请完整粘贴 BY- 开头的 25 位口令，注意大小写。')}
 const {ciphertext}=await call('read',{lookup:await digest(pass)})
 try{
  const data=decode(ciphertext)
  const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:data.subarray(0,12)},await importKey(key),data.subarray(12))
  const code=new TextDecoder().decode(raw)
  if(!/^BD[134]-[A-Za-z0-9_-]{11,66000}$/.test(code))throw Error()
  return code
 }catch{throw Error('蓝图校验失败，请让对方重新生成口令。')}
}
