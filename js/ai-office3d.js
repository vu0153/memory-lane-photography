/* Memory Lane "Studio HQ": 3D isometric office for the owner dashboard (Preview only).
 * Six rooms (AI Manager + five departments) with cartoon department heads. Click a room or its
 * chip to hear that head's report (deterministic data from /api/ai/admin/reports).
 * Live departments type at their desks; planned departments doze, so the picture never
 * pretends work is happening. Respects prefers-reduced-motion, pauses off-screen, and falls
 * back to the existing org chart when WebGL is unavailable.
 */
const stage=document.getElementById("aiDashboardStage");
if(stage&&window.memoryLaneIsBranchPreview){
 boot().catch(()=>{});
}

async function boot(){
 const host=document.getElementById("mlOffice");
 if(!host)return;
 const canvasProbe=document.createElement("canvas");
 if(!(canvasProbe.getContext("webgl2")||canvasProbe.getContext("webgl"))){host.hidden=true;return;}
 const THREE=await import("./vendor/three-0.170.0.module.min.js");
 stage.classList.add("ml-has-office");
 const reduce=window.matchMedia("(prefers-reduced-motion: reduce)");
 const finePointer=window.matchMedia("(hover: hover) and (pointer: fine)");

 const ROOMS=[
  {slug:"customer_service",col:0,row:0,floor:"#ffe6d3",accent:"#f08a5d",shirt:"#f08a5d",hair:"#3b2a20",skin:"#f2c9a4",prop:"headset"},
  {slug:"manager",col:1,row:0,floor:"#d9e6ff",accent:"#1f2c3f",shirt:"#1f2c3f",hair:"#c9d6ea",skin:"#c8d8f0",prop:"holo",robot:true},
  {slug:"booking",col:2,row:0,floor:"#dcf2e3",accent:"#3f9a68",shirt:"#3f9a68",hair:"#5a3a22",skin:"#e9b98f",prop:"calendar"},
  {slug:"studio_operations",col:0,row:1,floor:"#ece2ff",accent:"#7c5cd6",shirt:"#7c5cd6",hair:"#1d1d1d",skin:"#d9a77f",prop:"camera"},
  {slug:"marketing",col:1,row:1,floor:"#ffe1ec",accent:"#e0608f",shirt:"#e0608f",hair:"#8a4b2b",skin:"#f5d2b5",prop:"easel"},
  {slug:"finance",col:2,row:1,floor:"#fff2c2",accent:"#d4a017",shirt:"#d4a017",hair:"#2c2c2c",skin:"#c99772",prop:"chart"}
 ];
 const SIZE=6,GAP=1.2;
 const roomPos=r=>new THREE.Vector3((r.col-1)*(SIZE+GAP),0,(r.row-0.5)*(SIZE+GAP));

 // Renderer, camera, lights
 const canvas=host.querySelector("canvas");
 const renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:true});
 renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
 renderer.outputColorSpace=THREE.SRGBColorSpace;
 const scene=new THREE.Scene();
 const camera=new THREE.OrthographicCamera(-10,10,10,-10,0.1,200);
 const camHome={pos:new THREE.Vector3(24,22,24),target:new THREE.Vector3(0,0.8,0),zoom:1};
 camera.position.copy(camHome.pos);camera.lookAt(camHome.target);
 scene.add(new THREE.HemisphereLight(0xffffff,0xc9d4e6,1.6));
 const sun=new THREE.DirectionalLight(0xffffff,1.9);
 sun.position.set(14,26,8);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);
 Object.assign(sun.shadow.camera,{left:-22,right:22,top:22,bottom:-22,near:1,far:70});sun.shadow.bias=-0.0006;
 scene.add(sun);

 // Cartoon (toon) materials with a 3-step ramp
 const ramp=new THREE.DataTexture(new Uint8Array([120,120,120,255, 200,200,200,255, 255,255,255,255]),3,1,THREE.RGBAFormat);
 ramp.minFilter=ramp.magFilter=THREE.NearestFilter;ramp.needsUpdate=true;
 const mats=new Map();
 const toon=(color,extra={})=>{const k=color+JSON.stringify(extra);if(!mats.has(k))mats.set(k,new THREE.MeshToonMaterial({color,gradientMap:ramp,...extra}));return mats.get(k);};
 const mesh=(geo,mat,{x=0,y=0,z=0,cast=true,receive=true}={})=>{const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);m.castShadow=cast;m.receiveShadow=receive;return m;};
 const box=(w,h,d,c,o)=>mesh(new THREE.BoxGeometry(w,h,d),toon(c),o);

 // Base platform
 const W=3*SIZE+2*GAP+2.4,D=2*SIZE+GAP+2.4;
 scene.add(box(W,0.6,D,"#f3f6fb",{y:-0.36,cast:false}));
 scene.add(box(W+0.4,0.25,D+0.4,"#1f2c3f",{y:-0.72,cast:false}));

 const rooms=new Map();
 const textSprite=(text,color="#1f2c3f",size=64)=>{
  const c=document.createElement("canvas");c.width=256;c.height=128;const g=c.getContext("2d");
  g.font="700 "+size+"px system-ui, sans-serif";g.fillStyle=color;g.textAlign="center";g.textBaseline="middle";g.fillText(text,128,64);
  const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;
  const s=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,transparent:true,depthWrite:false}));s.scale.set(1.6,0.8,1);return s;
 };

 function buildCharacter(r){
  const g=new THREE.Group();
  const body=mesh(new THREE.CapsuleGeometry(0.42,0.5,6,14),toon(r.shirt),{y:1.25});
  const head=new THREE.Group();head.position.y=2.15;
  head.add(mesh(new THREE.SphereGeometry(0.42,24,18),toon(r.skin)));
  if(r.robot){
   const ant=mesh(new THREE.CylinderGeometry(0.03,0.03,0.35,8),toon("#1f2c3f"),{y:0.55});
   const bulb=mesh(new THREE.SphereGeometry(0.09,12,10),toon("#5aa9ff",{emissive:"#2b6cff",emissiveIntensity:0.9}),{y:0.75});
   head.add(ant,bulb);head.userData.bulb=bulb;
  }else{
   const hair=mesh(new THREE.SphereGeometry(0.45,24,12,0,Math.PI*2,0,Math.PI/2.1),toon(r.hair),{y:0.04});
   hair.rotation.x=-0.25;head.add(hair);
  }
  for(const sx of[-0.15,0.15])head.add(mesh(new THREE.SphereGeometry(0.055,10,8),toon("#1b1b1b"),{x:sx,y:0.05,z:0.38,cast:false}));
  for(const sx of[-0.25,0.25])head.add(mesh(new THREE.SphereGeometry(0.06,10,8),toon("#ff9fa8"),{x:sx,y:-0.09,z:0.33,cast:false}));
  const arms=[];
  for(const side of[-1,1]){
   const pivot=new THREE.Group();pivot.position.set(0.48*side,1.55,0);
   const arm=mesh(new THREE.CapsuleGeometry(0.11,0.45,4,8),toon(r.shirt),{y:-0.32});
   pivot.add(arm);pivot.rotation.x=-1.0;pivot.rotation.z=0.12*side;g.add(pivot);arms.push(pivot);
  }
  g.add(body,head);
  g.userData={head,arms,body};
  return g;
 }

 function buildProp(r,live){
  const g=new THREE.Group();
  switch(r.prop){
   case "headset":{g.add(box(0.9,0.05,0.6,"#ffffff",{x:-0.8,y:1.1,z:0.95}));g.add(mesh(new THREE.TorusGeometry(0.16,0.04,8,16),toon(r.accent),{x:-0.8,y:1.25,z:0.95}));break;}
   case "calendar":{
    const c=document.createElement("canvas");c.width=128;c.height=128;const x=c.getContext("2d");
    x.fillStyle="#ffffff";x.fillRect(0,0,128,128);x.fillStyle=r.accent;x.fillRect(0,0,128,30);
    x.fillStyle="#cfd8e3";for(let i=0;i<4;i++)for(let j=0;j<5;j++)x.fillRect(8+j*24,38+i*22,18,16);
    x.fillStyle=r.accent;x.fillRect(8+2*24,38+1*22,18,16);
    const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;
    const p=new THREE.Mesh(new THREE.PlaneGeometry(1.4,1.4),new THREE.MeshBasicMaterial({map:tex}));
    p.position.set(-1.2,2.3,-SIZE/2+0.13);g.add(p);break;}
   case "camera":{
    for(const a of[0,2.1,4.2]){const leg=mesh(new THREE.CylinderGeometry(0.03,0.03,1.6,6),toon("#2b2b2b"),{x:-1.8+Math.cos(a)*0.3,y:0.75,z:1.2+Math.sin(a)*0.3});leg.rotation.z=Math.cos(a)*0.18;leg.rotation.x=Math.sin(a)*0.18;g.add(leg);}
    g.add(box(0.5,0.35,0.3,"#2b2b2b",{x:-1.8,y:1.65,z:1.2}));g.add(mesh(new THREE.CylinderGeometry(0.12,0.12,0.3,12),toon("#444"),{x:-1.8,y:1.65,z:1.42}).rotateX(Math.PI/2));break;}
   case "easel":{
    g.add(box(1.1,1.3,0.06,"#ffffff",{x:-1.8,y:1.6,z:0.9}));
    g.add(box(0.9,0.5,0.07,r.accent,{x:-1.8,y:1.75,z:0.92}));
    g.add(box(0.08,1.6,0.08,"#a7744b",{x:-1.8,y:0.8,z:0.8}));break;}
   case "chart":{[0.6,1.0,1.5].forEach((h,i)=>g.add(box(0.3,h,0.3,i===2?r.accent:"#e7cf7a",{x:-2.1+i*0.42,y:h/2,z:1.4})));break;}
   case "holo":{
    const ring=mesh(new THREE.TorusGeometry(0.7,0.05,10,40),toon("#5aa9ff",{emissive:"#2b6cff",emissiveIntensity:0.8,transparent:true,opacity:0.9}),{x:0,y:2.9,z:-1.2,cast:false});
    ring.rotation.x=Math.PI/2;const core=mesh(new THREE.IcosahedronGeometry(0.28,0),toon("#9cc8ff",{emissive:"#2b6cff",emissiveIntensity:0.6}),{x:0,y:2.9,z:-1.2,cast:false});
    g.add(ring,core);g.userData.spin=[ring,core];break;}
  }
  return g;
 }

 for(const r of ROOMS){
  const room=new THREE.Group();room.position.copy(roomPos(r));
  const floor=box(SIZE,0.16,SIZE,r.floor,{y:0.0,cast:false});floor.userData.slug=r.slug;room.add(floor);
  room.add(box(SIZE,2.6,0.22,"#ffffff",{y:1.38,z:-SIZE/2+0.01}));
  room.add(box(0.22,2.6,SIZE,"#f7f9fc",{x:-SIZE/2+0.01,y:1.38}));
  room.add(box(SIZE,0.12,0.24,r.accent,{y:2.74,z:-SIZE/2+0.01,cast:false}));
  // desk, monitor, chair, plant
  room.add(box(2.6,0.12,1.2,"#c79a6b",{y:1.0,z:0.9}));
  for(const [x,z] of[[-1.15,0.4],[1.15,0.4],[-1.15,1.4],[1.15,1.4]])room.add(box(0.1,0.95,0.1,"#a47b52",{x,y:0.5,z}));
  const screen=mesh(new THREE.BoxGeometry(1.2,0.75,0.06),toon("#1f2c3f"),{x:0.35,y:1.55,z:1.25});screen.rotation.y=-0.25;room.add(screen);
  const glow=new THREE.Mesh(new THREE.PlaneGeometry(1.08,0.62),new THREE.MeshBasicMaterial({color:"#3a4658",side:THREE.DoubleSide}));
  glow.position.set(0.34,1.55,1.215);glow.rotation.y=-0.25+Math.PI;room.add(glow);
  room.add(box(0.5,0.08,0.3,"#1f2c3f",{x:-0.2,y:1.12,z:0.75}));
  room.add(box(1.0,0.12,1.0,"#5a6b85",{y:0.55,z:-0.75}));
  room.add(box(1.0,0.9,0.12,"#5a6b85",{y:1.05,z:-1.2}));
  room.add(mesh(new THREE.CylinderGeometry(0.28,0.22,0.5,12),toon("#e9e2d6"),{x:2.2,y:0.33,z:-2.2}));
  room.add(mesh(new THREE.IcosahedronGeometry(0.5,0),toon("#5d9c59"),{x:2.2,y:0.95,z:-2.2}));
  const char=buildCharacter(r);char.position.set(0,0.0,-0.55);char.rotation.y=0.12;room.add(char);
  const prop=buildProp(r);room.add(prop);
  const zzz=textSprite("Zzz","#7b8aa3",56);zzz.position.set(0.6,3.1,-0.5);zzz.visible=false;room.add(zzz);
  scene.add(room);
  rooms.set(r.slug,{cfg:r,group:room,floor,char,prop,zzz,glow,lift:0,liftTarget:0,live:false});
 }
 // Glass link from manager to departments: little lit path dots
 for(const r of ROOMS.filter(x=>x.slug!=="manager")){
  const a=roomPos(ROOMS[1]),b=roomPos(r);
  for(let i=1;i<6;i++){const p=a.clone().lerp(b,i/6);scene.add(mesh(new THREE.CylinderGeometry(0.07,0.07,0.04,10),toon("#9cc8ff",{emissive:"#5aa9ff",emissiveIntensity:0.5}),{x:p.x,y:0.1,z:p.z,cast:false}));}
 }

 // HTML overlay labels + accessible chips
 const labelLayer=host.querySelector(".ml-office-labels");
 const chipRow=host.querySelector(".ml-office-chips");
 const labels=new Map();
 function makeLabel(slug){
  const el=document.createElement("button");el.type="button";el.className="ml-office-label";el.dataset.slug=slug;
  el.addEventListener("click",()=>select(slug));labelLayer.appendChild(el);labels.set(slug,el);return el;
 }
 for(const r of ROOMS){makeLabel(r.slug);const chip=document.createElement("button");chip.type="button";chip.className="ml-office-chip";chip.dataset.slug=r.slug;chip.addEventListener("click",()=>select(r.slug));chipRow.appendChild(chip);}

 // Data
 let data=null,locale="en-AU";
 const t=(en,vi)=>locale==="vi-VN"?vi:en;
 async function token(){const {data:s}=await supabaseClient.auth.getSession();if(!s.session)throw Error("signed out");return s.session.access_token;}
 async function load(){
  try{
   const r=await fetch("/api/ai/admin/reports",{headers:{Authorization:"Bearer "+await token(),Accept:"application/json"},cache:"no-store"});
   if(!r.ok)throw Error("reports "+r.status);
   data=await r.json();locale=data.locale||"en-AU";applyData();
  }catch(_){host.querySelector(".ml-office-status").textContent="Reports unavailable right now.";}
 }
 function applyData(){
  host.querySelector(".ml-office-status").textContent=t("Click a room to hear that department's report.","Bấm vào một phòng để nghe trưởng phòng báo cáo.");
  host.querySelector(".ml-office-title").textContent=t("Studio HQ","Văn phòng Studio");
  for(const [slug,room] of rooms){
   const rep=data.reports[slug];if(!rep)continue;
   room.live=rep.state==="preview"||rep.state==="live";
   room.zzz.visible=!room.live;
   room.glow.material.color.set(room.live?"#8fd3ff":"#3a4658");
   const label=labels.get(slug);
   label.innerHTML="";const dot=document.createElement("span");dot.className="ml-office-dot "+(room.live?"live":"planned");
   const name=document.createElement("strong");name.textContent=rep.head;
   const role=document.createElement("small");role.textContent=rep.role;
   label.append(dot,name,role);label.setAttribute("aria-label",rep.head+", "+rep.role+(room.live?"":" ("+t("not running yet","chưa hoạt động")+")"));
   const chip=chipRow.querySelector('[data-slug="'+slug+'"]');chip.textContent=rep.head+" · "+rep.role;
  }
  if(selected)renderDrawer(selected);
  requestRender();
 }

 // Drawer (report panel)
 const drawer=host.querySelector(".ml-office-drawer");
 let selected=null;
 function el(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;}
 function renderDrawer(slug){
  const rep=data?.reports?.[slug];if(!rep)return;
  const room=rooms.get(slug);
  drawer.textContent="";
  const top=el("div","ml-office-drawer-top");
  const badge=el("span","ml-office-avatar");badge.style.background=room.cfg.accent;badge.textContent=rep.head.charAt(0);
  const who=el("div");const h=el("h3",null,rep.head);h.tabIndex=-1;who.append(h,el("small",null,rep.role));
  const close=el("button","ml-office-close","×");close.type="button";close.setAttribute("aria-label",t("Close report","Đóng báo cáo"));close.addEventListener("click",deselect);
  top.append(badge,who,close);drawer.appendChild(top);
  const status=el("span","ml-office-state "+(room.live?"live":"planned"),room.live?t("Working","Đang làm việc"):t("Not running yet","Chưa hoạt động"));
  drawer.appendChild(status);
  const bubble=el("div","ml-office-speech");
  for(const line of rep.lines)bubble.appendChild(el("p",null,line));
  drawer.appendChild(bubble);
  for(const a of rep.alerts||[])drawer.appendChild(el("p","ml-office-alert",a));
  if(rep.upcoming?.length){
   drawer.appendChild(el("h4",null,t("Upcoming sessions","Buổi chụp sắp tới")));
   const ul=el("ul","ml-office-list");
   for(const u of rep.upcoming)ul.appendChild(el("li",null,[u.ref,u.name,u.date,u.time,u.location,u.note].filter(Boolean).join(" · ")));
   drawer.appendChild(ul);
  }
  if(rep.recent?.length){
   drawer.appendChild(el("h4",null,t("Latest enquiries","Yêu cầu gần nhất")));
   const ul=el("ul","ml-office-list");
   const QS={pending_review:t("new","mới"),reviewing:t("drafting","đang soạn"),approved:t("approved","đã duyệt"),sent:t("quote sent","đã gửi báo giá"),negotiating:t("following up","đang trao đổi"),needs_owner:t("needs you","cần bạn"),booked:t("booked","đã chốt"),lost:t("lost","không chốt"),cancelled:t("cancelled","đã huỷ"),booking_drafted:t("booking drafted","đã soạn booking")};
   for(const q of rep.recent)ul.appendChild(el("li",null,q.name+" · "+(QS[q.status]||q.status)+" · "+new Date(q.at).toLocaleDateString(locale)));
   drawer.appendChild(ul);
  }
  if(rep.checked_at)drawer.appendChild(el("p","ml-office-meta",t("Last calendar check: ","Lần kiểm tra lịch gần nhất: ")+new Date(rep.checked_at).toLocaleString(locale)));
  if(rep.tasks?.length){
   const TS={proposed:t("waiting for you","chờ bạn duyệt"),approved:t("queued","đã giao"),in_progress:t("working","đang làm"),blocked:t("needs you","cần bạn"),completed:t("done","xong")};
   drawer.appendChild(el("h4",null,t("Tasks from Atlas","Việc Atlas giao")));
   const ul=el("ul","ml-office-list");
   for(const x of rep.tasks)ul.appendChild(el("li",null,x.title+" · "+(TS[x.status]||x.status)+(x.result?" · "+x.result:"")));
   drawer.appendChild(ul);
  }
  if(slug==="manager")renderChanges();
  if(rep.open){
   const open=el("button","ml-action",t("Open Finance & Reports","Mở Tài chính & Báo cáo"));open.type="button";
   open.addEventListener("click",()=>{deselect();window.memoryLaneAIDashboard?.openSection(rep.open);});
   drawer.appendChild(open);
  }
  const ask=el("button","ml-action",slug==="manager"?t("Talk to Atlas (quick assistant)","Trò chuyện với Atlas (trợ lý nhanh)"):t("Ask the AI Manager about this team","Hỏi AI Manager về phòng này"));
  ask.type="button";ask.addEventListener("click",()=>document.querySelector('[data-ml-go="manager"]')?.click());
  drawer.appendChild(ask);
 }
 function renderChanges(){
  drawer.appendChild(el("h4",null,t("Change requests","Đề xuất thay đổi hệ thống")));
  const list=el("ul","ml-office-changes");
  const open=(data.changes||[]).slice(0,8);
  if(!open.length)list.appendChild(el("li","ml-office-meta",t("No change requests yet.","Chưa có đề xuất nào.")));
  for(const c of open){
   const li=el("li");li.appendChild(el("strong",null,c.title));
   const STATUS={proposed:t("waiting for you","chờ bạn duyệt"),approved:t("approved, queued","đã duyệt, chờ làm"),in_progress:t("being built","đang thực hiện"),done:t("done","hoàn thành"),failed:t("failed","thất bại"),rejected:t("rejected","đã từ chối")};
   li.appendChild(el("span","ml-office-chip-status s-"+c.status,STATUS[c.status]||c.status));
   li.appendChild(el("p",null,c.description.slice(0,280)));
   if(c.result)li.appendChild(el("p","ml-office-meta",c.result.slice(0,280)));
   if(c.status==="proposed"){
    const row=el("div","ml-office-row");
    for(const [action,label] of[["approve",t("Approve","Duyệt")],["reject",t("Reject","Từ chối")]]){
     const b=el("button",action==="approve"?"ml-action":"ml-action secondary",label);b.type="button";
     b.addEventListener("click",()=>decide(c.id,action,b));row.appendChild(b);
    }li.appendChild(row);
   }
   list.appendChild(li);
  }
  drawer.appendChild(list);
  const form=el("form","ml-office-form");
  const input=el("textarea");input.rows=2;input.maxLength=1500;input.placeholder=t("Ask for a change, e.g. add a Reviews department that asks happy clients for a Google review","Yêu cầu thay đổi, ví dụ: thêm phòng Đánh giá để xin khách review Google");
  input.setAttribute("aria-label",t("New change request","Đề xuất thay đổi mới"));
  const send=el("button","ml-action",t("Send to build queue","Gửi vào hàng chờ thực hiện"));send.type="submit";
  form.append(input,send);
  form.addEventListener("submit",async e=>{e.preventDefault();const text=input.value.trim();if(text.length<3)return;send.disabled=true;
   try{const r=await fetch("/api/ai/admin/reports",{method:"POST",headers:{Authorization:"Bearer "+await token(),"Content-Type":"application/json"},
     body:JSON.stringify({title:text.split(/[.\n]/)[0].slice(0,120),description:text})});if(!r.ok)throw Error();input.value="";await load();}
   catch(_){send.textContent=t("Couldn't save, try again","Chưa lưu được, thử lại");}finally{send.disabled=false;}});
  drawer.appendChild(form);
 }
 async function decide(id,action,button){
  button.disabled=true;
  try{const r=await fetch("/api/ai/admin/reports",{method:"PATCH",headers:{Authorization:"Bearer "+await token(),"Content-Type":"application/json"},body:JSON.stringify({id,action})});
   if(!r.ok)throw Error();await load();}catch(_){button.disabled=false;}
 }

 // Selection + camera tween (ease-in-out, instant when reduced motion)
 let tween=null;
 const easeInOut=x=>x<0.5?4*x*x*x:1-Math.pow(-2*x+2,3)/2;
 function flyTo(target,zoom){
  const from={target:camTarget.clone(),zoom:camera.zoom,pos:camera.position.clone()};
  const offset=camHome.pos.clone().sub(camHome.target);
  const to={target,zoom,pos:target.clone().add(offset)};
  if(reduce.matches){applyCam(to.target,to.pos,to.zoom);return;}
  tween={from,to,t0:performance.now(),dur:650};kick();
 }
 const camTarget=camHome.target.clone();
 function applyCam(target,pos,zoom){camTarget.copy(target);camera.position.copy(pos);camera.zoom=zoom;camera.lookAt(camTarget);camera.updateProjectionMatrix();requestRender();}
 function select(slug){
  selected=slug;const room=rooms.get(slug);
  for(const r of rooms.values())r.liftTarget=r===room?0.35:0;
  host.classList.add("has-drawer");drawer.hidden=false;renderDrawer(slug);
  drawer.querySelector("h3")?.focus({preventScroll:true});
  room.waveT=performance.now();
  flyTo(room.group.position.clone().add(new THREE.Vector3(0,1,0)),1.55);
  for(const c of chipRow.children)c.setAttribute("aria-pressed",c.dataset.slug===slug?"true":"false");
 }
 function deselect(){
  const prev=selected;selected=null;drawer.hidden=true;host.classList.remove("has-drawer");
  for(const r of rooms.values())r.liftTarget=0;
  flyTo(camHome.target.clone(),1);
  for(const c of chipRow.children)c.setAttribute("aria-pressed","false");
  if(prev)chipRow.querySelector('[data-slug="'+prev+'"]')?.focus({preventScroll:true});
 }
 host.addEventListener("keydown",e=>{if(e.key==="Escape"&&selected){e.stopPropagation();deselect();}});

 // Picking
 const ray=new THREE.Raycaster(),ndc=new THREE.Vector2();
 const floors=[...rooms.values()].map(r=>r.floor);
 const roomGroups=[...rooms.values()].map(r=>r.group);
 function pick(ev){
  const rect=canvas.getBoundingClientRect();
  ndc.set(((ev.clientX-rect.left)/rect.width)*2-1,-((ev.clientY-rect.top)/rect.height)*2+1);
  ray.setFromCamera(ndc,camera);
  const hit=ray.intersectObjects(roomGroups,true)[0];
  if(!hit)return null;
  let o=hit.object;while(o&&!roomGroups.includes(o))o=o.parent;
  for(const [slug,r] of rooms)if(r.group===o)return slug;return null;
 }
 let hovered=null;
 canvas.addEventListener("pointermove",ev=>{
  if(!finePointer.matches)return;
  const s=pick(ev);if(s===hovered)return;hovered=s;canvas.style.cursor=s?"pointer":"default";
  for(const [slug,r] of rooms)r.liftTarget=slug===selected?0.35:slug===s?0.18:0;kick();
 });
 canvas.addEventListener("pointerleave",()=>{hovered=null;for(const [slug,r] of rooms)r.liftTarget=slug===selected?0.35:0;kick();});
 canvas.addEventListener("click",ev=>{const s=pick(ev);if(s)select(s);else if(selected)deselect();});

 // Sizing
 function resize(){
  const w=host.querySelector(".ml-office-canvas").clientWidth||800,h=host.querySelector(".ml-office-canvas").clientHeight||480;
  renderer.setSize(w,h,false);
  const aspect=w/h,view=Math.max(15.5,22/aspect);
  camera.left=-view*aspect/2;camera.right=view*aspect/2;camera.top=view/2;camera.bottom=-view/2;camera.updateProjectionMatrix();requestRender();
 }
 new ResizeObserver(resize).observe(host.querySelector(".ml-office-canvas"));

 // Labels follow rooms
 const v=new THREE.Vector3();
 function placeLabels(){
  const rect=canvas.getBoundingClientRect();
  for(const [slug,r] of rooms){
   v.copy(r.group.position);v.y+=3.6+r.group.position.y;v.project(camera);
   const el=labels.get(slug);
   el.style.transform="translate(-50%,-100%) translate("+((v.x+1)/2*rect.width).toFixed(1)+"px,"+((1-v.y)/2*rect.height).toFixed(1)+"px)";
   el.classList.toggle("is-active",slug===selected);
  }
 }

 // Loop: runs only when visible; with reduced motion it renders on demand only.
 let running=false,visible=true,needsRender=true,last=performance.now();
 function requestRender(){needsRender=true;kick();}
 function kick(){if(!running&&visible&&!document.hidden){running=true;requestAnimationFrame(frame);}}
 function frame(now){
  const dt=Math.min(0.05,(now-last)/1000);last=now;
  let animating=!reduce.matches;
  if(tween){
   const k=Math.min(1,(now-tween.t0)/tween.dur),e=easeInOut(k);
   const tg=tween.from.target.clone().lerp(tween.to.target,e),ps=tween.from.pos.clone().lerp(tween.to.pos,e);
   applyCam(tg,ps,tween.from.zoom+(tween.to.zoom-tween.from.zoom)*e);
   if(k>=1)tween=null;animating=true;
  }
  const time=now/1000;
  for(const r of rooms.values()){
   const d=r.liftTarget-r.lift;
   if(Math.abs(d)>0.001){r.lift+=d*Math.min(1,dt*10);animating=true;}else r.lift=r.liftTarget;
   r.group.position.y=r.lift;
   if(!reduce.matches){
    const {head,arms,body}=r.char.userData;
    if(r.live){
     body.position.y=1.25+Math.sin(time*2+r.cfg.col)*0.02;
     head.rotation.y=Math.sin(time*0.7+r.cfg.row)*0.25;head.rotation.x=0;
     arms[0].rotation.x=-1.0+Math.sin(time*14)*0.12;arms[1].rotation.x=-1.0+Math.sin(time*14+1.7)*0.12;
    }else{
     body.position.y=1.22+Math.sin(time*1.2)*0.03;head.rotation.x=0.45+Math.sin(time*1.2)*0.04;head.rotation.y=0;
     arms[0].rotation.x=arms[1].rotation.x=-0.9;
     r.zzz.position.y=3.0+((time*0.4+r.cfg.col*0.3)%1)*0.6;r.zzz.material.opacity=1-((time*0.4+r.cfg.col*0.3)%1);
    }
    if(r.waveT&&now-r.waveT<1400){const w=(now-r.waveT)/1400;arms[1].rotation.x=-2.6;arms[1].rotation.z=0.4+Math.sin(w*Math.PI*6)*0.35;head.rotation.x=0;}
    else if(r.waveT){r.waveT=0;arms[1].rotation.z=0.12;}
    for(const s of r.prop.userData.spin||[])s.rotation.z+=dt*0.8;
    if(r.char.userData.head.userData.bulb)r.char.userData.head.userData.bulb.material.emissiveIntensity=0.6+Math.sin(time*3)*0.4;
   }
  }
  renderer.render(scene,camera);placeLabels();needsRender=false;
  if(animating&&visible&&!document.hidden)requestAnimationFrame(frame);else running=false;
 }
 new IntersectionObserver(([e])=>{visible=e.isIntersecting;if(visible)kick();}).observe(host);
 document.addEventListener("visibilitychange",()=>{if(!document.hidden)kick();});
 reduce.addEventListener?.("change",requestRender);

 // Start when the dashboard is shown (owner signed in), refresh with the dashboard button.
 const start=()=>{if(!stage.classList.contains("hidden")){resize();load();requestRender();}};
 new MutationObserver(start).observe(stage,{attributes:true,attributeFilter:["class"]});
 document.getElementById("mlRefresh")?.addEventListener("click",load);
 start();
}
