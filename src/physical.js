import * as T from './three.module.min.js'
import {finishes,normalPixels,smooth,reliefScale} from './texture.js'
import {plastic,CLEAR} from './palette.js'
const normals=new Map()
function normalMap(kind){
 if(kind==='mirror')return null
 if(!normals.has(kind)){
 const {N,data}=normalPixels(kind),map=new T.DataTexture(data,N,N,T.RGBAFormat)
 map.wrapS=map.wrapT=T.RepeatWrapping;map.generateMipmaps=true
 map.minFilter=T.LinearMipMapLinearFilter;map.magFilter=T.LinearFilter
 map.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());map.needsUpdate=true;normals.set(kind,map)
 }
 return normals.get(kind)
}
let clearFlags,renderer,scene,mesh,failed=false,gridKey,shapeKey,albedo
const uniforms={
 lightGain:{value:1},pressure:{value:0},overrun:{value:0},sizeXY:{value:new T.Vector2()},colorsGrid:{value:null}
}
function makeMaterial(){
 const m=new T.MeshStandardMaterial({color:0xffffff,metalness:0,roughness:.72,vertexColors:true})
 // Each geometry group has its own uniforms, even when materials share a program.
 const face={heated:{value:0},density:{value:1},glints:{value:0},flakePitch:{value:1},emboss:{value:0}}
 m.userData.face=face
 m.onBeforeCompile=shader=>{
 Object.assign(shader.uniforms,uniforms,face)
 const shared='varying float filmAlpha; varying vec3 beadXYZ; varying float flatness; uniform float heated,pressure,overrun,density;\n'
 shader.vertexShader='attribute float clearBead;\n'+shared+shader.vertexShader.replace('#include <begin_vertex>',`
 #include <begin_vertex>
 filmAlpha=mix(1.,.54,clearBead);
 beadXYZ=position+instanceMatrix[3].xyz;
 flatness=abs(normal.z);
 #ifdef USE_NORMALMAP
 vNormalMapUv=(beadXYZ.xy+vec2(400.))*density;
 #endif
 if(overrun>0.0){
 vec2 q=beadXYZ.xy;
 transformed.xy+=overrun*heated*abs(position.z)*3.0*vec2(.13*sin(q.y*2.3+q.x*.55)+.07*cos(q.x*3.7+q.y*.45),.11*cos(q.x*2.1-q.y*.6)+.06*sin(q.y*3.4+q.x));
 }
 `)
 shader.fragmentShader=shared+'uniform float lightGain,glints,flakePitch,emboss; uniform vec2 sizeXY; uniform sampler2D colorsGrid;\n'+shader.fragmentShader
 .replace('#include <color_fragment>',`
 #include <color_fragment>
 if(heated*overrun>0.0){
 vec2 xy=beadXYZ.xy*vec2(1.,-1.)/sizeXY+.5;
 vec4 dye=texture2D(colorsGrid,xy);
 diffuseColor.rgb=mix(diffuseColor.rgb,dye.rgb/max(.01,dye.a),overrun*.93*flatness);
 }`)
 .replace('#include <opaque_fragment>',`
 // Broad diffuse bounce lifts the bore and keeps pigments visible at grazing angles.
 outgoingLight=max(totalDiffuse,diffuseColor.rgb*.21)+totalEmissiveRadiance
              +min(totalSpecular,vec3(.065))*(1.-.78*roughnessFactor);
 outgoingLight+=vec3(.0055)*(.25+.75*max(0.,normal.z));
 diffuseColor.a*=filmAlpha;
 if(heated>0.0 && flatness>.5){
 if(pressure>=1.0){
 vec2 grid=beadXYZ.xy*vec2(1.,-1.)+.5*sizeXY;
 vec2 cell=floor(grid),edge=fract(grid);
 vec2 d=step(.5,edge)*2.-1.;
 vec2 bx=cell+vec2(d.x,0.),by=cell+vec2(0.,d.y);
 float ax=bx.x<0.||bx.x>=sizeXY.x?0.:texture2D(colorsGrid,(bx+.5)/sizeXY).a;
 float ay=by.y<0.||by.y>=sizeXY.y?0.:texture2D(colorsGrid,(by+.5)/sizeXY).a;
 vec2 fade=1.-smoothstep(vec2(0.),vec2(.16),min(edge,1.-edge));
 outgoingLight*=1.-.27*dot(fade,1.-vec2(ax,ay));
 }
 #ifdef USE_NORMALMAP
 vec4 detail=texture2D(normalMap,vNormalMapUv);
 vec2 slope=detail.xy*2.-1.;
 if(glints>0.){
 // Independent reflective inclusions: every direction has an active
 // population. Do not fade out highlights with the face's projected area.
 vec2 cell=floor((beadXYZ.xy+vec2(400.))/flakePitch);
 float seed=dot(cell,vec2(.276393,.61803))+.22*detail.a;
 vec3 axis=normalize(vNormal);
 float phase=dot(axis.xy,vec2(.79,.57))+dot(normalize(vViewPosition).xy,vec2(.31,.27));
 float blink=.5+.5*cos(6.283185*(seed+phase));
 float pulse=blink*blink;
 float coverage=smoothstep(.042,.18,detail.a);
 float sparkle=glints*coverage;
 outgoingLight*=1.-sparkle*.27;
 outgoingLight+=vec3(1.,.973,.93)*sparkle*(.23+1.85*pulse*pulse+1.18*pow(max(0.,1.-blink),10.));
 }else if(emboss>0.){
 // A directional micro-shadow in the relief, with the main light on axis.
 float ridge=dot(slope,vec2(.56,-.83));
 float shade=clamp(emboss*(.44*ridge+.24*(detail.a-.5)),-.34,.32);
 outgoingLight*=1.+shade;
 outgoingLight+=vec3(.085)*max(0.,shade);
 }
 #endif
 }
 outgoingLight*=lightGain;
 // Soft roll-off preserves pale dye detail on the lit side of each bevel.
 vec3 high=max(outgoingLight-.82,vec3(0.));
 outgoingLight=min(outgoingLight,vec3(.82))+.18*high/(high+.18);
 #include <opaque_fragment>`)
 }
 return m
}
let mats,frontLight,ambientLight
function init(){
 const c=document.createElement('canvas')
 const gl=c.getContext('webgl2',{antialias:true,alpha:true,preserveDrawingBuffer:true})
 if(!gl){failed=true;return}
 renderer=new T.WebGLRenderer({canvas:c,context:gl,alpha:true,antialias:true,preserveDrawingBuffer:true})
 renderer.debug.onShaderError=(gl,program,vs,fs)=>{failed=true;console.warn('着色器编译失败',gl.getShaderInfoLog(vs),gl.getShaderInfoLog(fs))}
 c.addEventListener('webglcontextlost',()=>{failed=true})
 scene=new T.Scene()
 // The light points along the camera axis, independent of model rotation.
 frontLight=new T.DirectionalLight(0xffffff,2.46)
 ambientLight=new T.AmbientLight(0xffffff,1.75)
 scene.add(frontLight,ambientLight)
 mats=[makeMaterial(),makeMaterial(),makeMaterial()]
}
function grid(g,geo){
 const count=g.data.reduce((n,k)=>n+(k?1:0),0)
 if(mesh){scene.remove(mesh);mesh.dispose();if(mesh.geometry!==geo)mesh.geometry.dispose()}
 mesh=new T.InstancedMesh(geo,mats,count);mesh.frustumCulled=false
 const transform=new T.Matrix4(),col=new T.Color(),buf=new Uint8Array(g.data.length*4)
 clearFlags=new T.InstancedBufferAttribute(new Float32Array(count),1)
 geo.setAttribute('clearBead',clearFlags)
 const clear=g.data.includes(CLEAR)
 for(const m of mats)if(m.transparent!==clear){m.transparent=clear;m.needsUpdate=true}
 let j=0
 g.data.forEach((code,i)=>{
 if(!code)return
 mesh.setMatrixAt(j,transform.makeTranslation(i%g.w-(g.w-1)/2,(g.h-1)/2-Math.floor(i/g.w),0))
 clearFlags.setX(j,code===CLEAR?1:0)
 col.set(plastic(code));mesh.setColorAt(j++,col)
 buf.set([255*col.r,255*col.g,255*col.b,255],4*i)
 })
 scene.add(mesh)
 if(albedo)albedo.dispose()
 albedo=new T.DataTexture(buf,g.w,g.h,T.RGBAFormat)
 albedo.magFilter=albedo.minFilter=T.LinearFilter;albedo.needsUpdate=true
 uniforms.colorsGrid.value=albedo;uniforms.sizeXY.value.set(g.w,g.h)
}
export function physical(ctx,g,geometry,R,S,camera,t,side,faces,light,environment){
 if(failed)return false
 try{
 if(!renderer)init()
 if(failed)return false
 const W=ctx.canvas.width,H=ctx.canvas.height
 if(renderer.domElement.width!==W||renderer.domElement.height!==H)renderer.setSize(W,H,false)
 uniforms.lightGain.value=light*light
 const n=g.data.length>3600?16:S<25?24:48,shape=[t,n,side].join(':')
 let geo=mesh?.geometry
 if(!geo||shape!==shapeKey){
 geo=geometry(t,n,side)
 const vertex=geo.attributes.position,ao=geo.attributes.ambient,color=[],uv=[]
 for(let i=0;i<vertex.count;i++){
 const f=ao.getX(i)**1.62
 color.push(f,f,f);uv.push(vertex.getX(i),vertex.getY(i))
 }
 geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setAttribute('color',new T.Float32BufferAttribute(color,3))
 // Each segment belongs to either the front, the back, or the bore wall.
 geo.addGroup(0,n*6*6,0);geo.addGroup(n*6*6,n*6*6,1);geo.addGroup(n*6*12,n*6*2,2)
 if(mesh){mesh.geometry.dispose();mesh.geometry=geo;geo.setAttribute('clearBead',clearFlags);clearFlags.needsUpdate=true}
 shapeKey=shape
 }
 const id=g.w+':'+g.data.join(',')
 if(id!==gridKey){grid(g,geo);gridKey=id}
 mesh.setRotationFromMatrix(R)
 uniforms.pressure.value=t;uniforms.overrun.value=smooth(1.1,1.2,t)
 mats.forEach((m,i)=>{
 const {mat,strength,rough}=i===1?faces.back:faces.front
 const active=t>0&&i<2&&(side==='both'||(i===0?side==='front':side==='back'))
 const relief=active?smooth(0,.32,t)*strength:0,flakes=mat==='coarse'||mat==='fine'
 const params=m.userData.face
 params.density.value=(flakes?1:.42+strength*.42)/6
 params.heated.value=active?1:0
 params.flakePitch.value=mat==='fine'?.25:.375
 params.glints.value=flakes?relief*(1-rough*.45):0
 params.emboss.value=relief*reliefScale(mat)
 m.roughness=active?rough:.72;m.metalness=active?finishes[mat][2]:0
 const map=active?normalMap(mat):null
 if(m.normalMap!==map){m.normalMap=map;m.needsUpdate=true}
 m.normalScale.setScalar(relief*(flakes?1.34:mat==='smooth'?1.34:1.95))
 })
 ambientLight.color.setRGB(...(environment?.ambient||[1,1,1]))
 camera.getWorldDirection(frontLight.position).negate()
 renderer.render(scene,camera)
 if(failed)return false
 ctx.drawImage(renderer.domElement,0,0);return true
 }catch(e){console.warn('切换到软件渲染',e);failed=true;return false}
}
