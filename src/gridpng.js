import {validateGrid} from './collection.js'
// A standard PNG tEXt chunk allows a labelled sheet to round-trip without
// treating its legend, coordinates or overlaid codes as new bead colours.
const name='BeadlyGrid\0'
const header=new TextEncoder().encode('tEXt'+name)
export function crc(bytes){
 let c=0xffffffff
 for(const b of bytes){
  c^=b
  for(let k=0;k<8;k++)c=(c>>>1)^((c&1)?0xedb88320:0)
 }
 return (c^0xffffffff)>>>0
}
export function withGrid(png,grid){
 const data=new TextEncoder().encode(JSON.stringify(validateGrid(grid)))
 const part=new Uint8Array(8+header.length+data.length),view=new DataView(part.buffer)
 view.setUint32(0,part.length-12);part.set(header,4);part.set(data,4+header.length)
 view.setUint32(part.length-4,crc(part.subarray(4,-4)))
 return new Blob([png.slice(0,33),part,png.slice(33)],{type:'image/png'})
}
export async function pngGrid(file){
 const bytes=new Uint8Array(await file.slice(0,350000).arrayBuffer())
 if(bytes.length<60||bytes[0]!==137||bytes[1]!==80||bytes[2]!==78||bytes[3]!==71)return null
 const view=new DataView(bytes.buffer)
 for(let i=8;i+12<=bytes.length;){
  const size=view.getUint32(i),end=i+8+size
  if(end+4>bytes.length)return null
  if(header.every((b,j)=>bytes[i+4+j]===b)&&crc(bytes.subarray(i+4,end))===view.getUint32(end)){
   return validateGrid(JSON.parse(new TextDecoder().decode(bytes.subarray(i+4+header.length,end))))
  }
  i=end+4
 }
 return null
}
