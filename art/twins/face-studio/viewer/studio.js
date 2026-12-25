import * as T from 'three'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
const get=id=>document.getElementById(id),host=get('stage'),info=get('load'),loader=new GLTFLoader()
function load(id){const raw=atob(get(id).textContent.trim());get(id).remove();const bytes=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);source.push(bytes.buffer);return loader.parseAsync(bytes.buffer,'').then(g=>g.scene)}
async function init(){
const gfx=new T.WebGLRenderer({alpha:true,antialias:true});gfx.setPixelRatio(Math.min(2.25,Math.max(1.65,devicePixelRatio)));host.append(gfx.domElement)
const models=await Promise.all([load('a'),load('b')])
const direction={value:-1}
for(let m of models)m.traverse(o=>{
 if(!o.isMesh)return
 const mat=o.material
 const slot=o.morphTargetDictionary?.['Eye depth']
 if(slot!==undefined)depthMeshes.push([o,slot])
 if(mat.name==='Nestlings Iris')iris.push(mat)
 if(mat.name.startsWith('Base')){
  mat.onBeforeCompile=shader=>{
    shader.uniforms.keyDir=direction
    shader.fragmentShader='uniform float keyDir;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
     vec3 sun=normalize(vec3(keyDir*0.57,0.67,0.78));
     float L=dot(normal,sun);
     float lit=smoothstep(-0.23,0.35,L);
     vec3 shadow=mix(vec3(.79,.62,.61),vec3(1.,.98,.98),lit);
     float edge=pow(1.-max(0.,dot(normal,normalize(vViewPosition))),3.);
     outgoingLight=diffuseColor.rgb*(shadow*(.89+.16*max(0.,L)))+edge*vec3(.065,.06,.048);
     #include <opaque_fragment>`)
  }
 }
})
if(iris.length!==4||depthMeshes.length<14)throw Error('Missing irises')
const scene=new T.Scene(),cam=new T.OrthographicCamera(-1,1,1,-1,1,3)
scene.add(...models,new T.HemisphereLight(0xe5f2ff,0x9b978f,1.36))
const sun=new T.DirectionalLight(0xffedcd,2.18),edge=new T.DirectionalLight(0xb2e5ff,2.65),fill=new T.DirectionalLight(0xe5f3ff,.5)
scene.add(sun,edge,fill)
let who=0,view=0,yaw=0,pitch=0,mag=1,panX=0,panY=0,sign=-1,pending=0
const select=(id,n)=>[...get(id).children].forEach((el,i)=>{el.classList.toggle('on',i===n);el.setAttribute('aria-pressed',String(n===i))})
function draw(){
 pending=0
 const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return
 const ids=who?[who-1]:[0,1],sw=w/ids.length
 gfx.setScissorTest(false);gfx.clear();gfx.setScissorTest(true)
 const rot=new T.Euler(-pitch,yaw,0,'YXZ')
 sun.position.set(sign*3,4,3.2).applyEuler(rot);edge.position.set(-sign*3,2,-3).applyEuler(rot);fill.position.set(-sign*3,1,2).applyEuler(rot)
 for(let j=0;j<ids.length;j++){
  const k=ids[j]
  models.forEach((m,i)=>m.visible=i===k)
  const [x,y,z,height,width]=[[0,.909,-.002,.209,.205],[0,.906,.048,.073,.122],[0,.5,0,1.09,.59]][view]
  const span=Math.max(height,width*h/sw)/mag,half=span*.5
  cam.top=half;cam.bottom=-half;cam.right=half*sw/h;cam.left=-cam.right;cam.updateProjectionMatrix()
  let center=new T.Vector3(x,y,z).add(new T.Vector3(panX,panY,0).applyEuler(rot))
  cam.position.copy(center).add(new T.Vector3(0,0,2).applyEuler(rot));cam.lookAt(center)
  gfx.setViewport(j*sw,0,sw,h);gfx.setScissor(j*sw,0,sw,h);gfx.render(scene,cam)
 }
}
function update(){if(!pending)pending=requestAnimationFrame(draw)}
function reframe(){mag=1;panX=panY=0}
function bind(id,fn){[...get(id).children].forEach((el,i)=>el.onclick=()=>{select(id,i);fn(i);update()})}
colorControls(update)
bind('who',i=>{who=i;get('line').hidden=!!i;[...get('labels').children].forEach((e,j)=>e.hidden=!!i&&i!==j+1);reframe()})
bind('focus',i=>{view=i;reframe();pitch=0;yaw=0;select('angle',0)})
bind('angle',i=>{yaw=[0,.64,Math.PI/2,Math.PI][i];pitch=0;panX=panY=0})
get('reset').onclick=()=>{get('depth').value=get('depth').defaultValue;get('depth').oninput();get('chips').firstElementChild.click();get('focus').children[0].click();get('who').children[0].click();if(sign===1)get('light').click()}
get('light').onclick=()=>{sign=-sign;direction.value=sign;get('light').textContent=sign<0?'Light from right':'Light from left';update()}
let drag
host.onpointerdown=e=>{host.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY]}
host.onlostpointercapture=()=>drag=null
host.onpointermove=e=>{if(!drag)return;let dx=e.clientX-drag[0],dy=e.clientY-drag[1];drag=[e.clientX,e.clientY];if(e.shiftKey||e.buttons===2){let d=2*cam.top/host.clientHeight;panX-=dx*d;panY+=dy*d}else{yaw-=dx*.008;pitch=T.MathUtils.clamp(pitch+dy*.007,-1.42,1.42);select('angle',-1)}update()}
host.oncontextmenu=e=>e.preventDefault();host.onwheel=e=>{e.preventDefault();mag=T.MathUtils.clamp(mag*Math.exp(-e.deltaY*.004),.6,7);update()}
function resize(){gfx.setSize(host.clientWidth,host.clientHeight);update()}
new ResizeObserver(resize).observe(host);resize();draw();info.hidden=true
}
const palette=[['Lagoon','#269f9b'],['Sky','#4797e6'],['Iris','#9564ce'],['Fern','#75ac55'],['Hazel','#a56139'],['Honey','#e19926'],['Rose','#d46179'],['Storm','#627789']]
let iris=[],source=[],depthMeshes=[]
function colorGLB(buf,color){
 const dv=new DataView(buf),len=dv.getUint32(12,true),j=JSON.parse(new TextDecoder().decode(new Uint8Array(buf,20,len)))
 const m=j.materials.find(m=>m.name==='Nestlings Iris')
 m.pbrMetallicRoughness.baseColorFactor=[...new T.Color(color).toArray(),1]
 for(const mesh of j.meshes){
  const i=mesh.extras?.targetNames?.indexOf('Eye depth')??-1
  if(i>=0)mesh.weights[i]=get('depth').valueAsNumber/100
 }
 const raw=new TextEncoder().encode(JSON.stringify(j)),size=Math.ceil(raw.length/4)*4,bytes=new Uint8Array(buf.byteLength+size-len)
 bytes.set(new Uint8Array(buf,0,20));bytes.fill(32,20,20+size);bytes.set(raw,20);bytes.set(new Uint8Array(buf,len+20),size+20)
 const h=new DataView(bytes.buffer);h.setUint32(8,bytes.length,true);h.setUint32(12,size,true)
 return bytes
}
function colorControls(refresh){
 const chips=get('chips'),pick=get('pick'),hex=get('hex')
 const depth=get('depth')
 function applyDepth(){
  get('amount').value=depth.value+'%'
  for(const [o,i] of depthMeshes)o.morphTargetInfluences[i]=depth.valueAsNumber/100
  refresh()
 }
 depth.oninput=applyDepth
 applyDepth()
 function apply(color){
  if(!/^#[0-9a-f]{6}$/i.test(color))return
  iris.forEach(m=>m.color.set(color));hex.value=color.toUpperCase();pick.value=color
  let label='Custom'
  for(let c of chips.children){let on=c.dataset.c===color.toLowerCase();c.setAttribute('aria-pressed',on);if(on)label=c.title}
  get('colorname').textContent=label;refresh()
 }
 for(let [label,c] of palette){
  let b=document.createElement('button');b.style.background=c;b.dataset.c=c;b.title=label;b.setAttribute('aria-label',label);b.onclick=()=>apply(c);chips.appendChild(b)
 }
 pick.oninput=()=>apply(pick.value)
 hex.onchange=()=>{apply('#'+hex.value.trim().replace('#',''));hex.value=pick.value.toUpperCase()}
 hex.onkeydown=e=>{if(e.key==='Enter')hex.blur()}
 for(let [i,name] of ['Hana','Haru'].entries())get('save'+i).onclick=()=>{
  const a=document.createElement('a');const url=URL.createObjectURL(new Blob([colorGLB(source[i],pick.value)],{type:'model/gltf-binary'}))
  a.href=url;a.download=name+'-'+pick.value.slice(1)+'.glb';a.click();setTimeout(()=>URL.revokeObjectURL(url),15000)
 }
 hex.value=pick.value.toUpperCase();chips.firstElementChild.setAttribute('aria-pressed','true')
}

init().catch(e=>{console.error(e);info.innerHTML='3D unavailable in this browser. <a href="portrait.png">Open the render</a>'})
