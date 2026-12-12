"use strict";
// Ayiti Zombies v13 add-on: "Lavil" faction mode (sides, normal guns, missions), korido alleys, running civilians, things you can destroy.
(()=>{
const cl=(v,a,b)=>Math.max(a,Math.min(b,v)), hyp=Math.hypot;
let FM=false, side="police";
const SIDES={
 police:{n:"POLICE",tint:[.5,.62,1.25],cap:0x1c2f6e,foe:["gang"],load:["pistol","sg","m4"],names:["Insp. Joseph","Ajan Pierre","Ajan Baptiste"]},
 army:{n:"ARMY",tint:[.95,1.05,.62],cap:0x4a5a2a,foe:["gang"],load:["pistol","smg","m4","lmg","sniper"],names:["Sgt. Ramírez","Cabo Peña","Soldado Vargas"]},
 gang:{n:"GANG",tint:[1.2,.5,.45],cap:0xb01818,foe:["police","army"],load:["pistol","uzi","ak","sg","lmg"],names:["Ti Blan","Krache Dife","Barbek"]},
 civ:{n:"CIVILIAN",tint:[1,1,1],cap:0,foe:["gang"],load:["pistol","sg"],names:["Vwazen Dieudonné"]}};
// ------------------------------------------------------------------ menu
const sel=document.createElement("div"); sel.id="fsel"; sel.style.cssText="margin:2px 0 8px;font-size:14px";
sel.innerHTML='Mode: <select id="modeS" style="font-size:14px;padding:3px"><option value="z">Zombies</option><option value="f">Lavil: sides and missions</option></select><span id="sideW" style="display:none"> &nbsp; Side: <select id="sideS" style="font-size:14px;padding:3px"><option value="police">Police</option><option value="army">Army</option><option value="gang">Gang</option><option value="civ">Civilian</option></select></span>';
$("mapsel").after(sel);
const modeS=$("modeS"), sideS=$("sideS");
if(Q.get("mode")==="f") modeS.value="f"; if(SIDES[Q.get("side")]) sideS.value=Q.get("side");
function menuSync(){ const f=modeS.value==="f"; $("sideW").style.display=f?"inline":"none"; $("onl").style.display=f?"none":""; document.querySelector("#menu h1").textContent=f?"AYITI: LAVIL":"AYITI ZOMBIES"; document.querySelector("#menu h2").textContent=f?"Pick a side. Protect or attack: cargo, positions, hostages":"Fight your way through the city"; }
const newGame=()=>{ menuSync(); if(running){ running=false; $("play").textContent="PLAY"; } };
modeS.addEventListener("change",newGame); sideS.addEventListener("change",newGame); menuSync();
$("keys").insertAdjacentHTML("beforeend","<br>Lavil mode: keys 1 to 5 choose a gun &nbsp;&middot;&nbsp; hold right click to aim down the sights &nbsp;&middot;&nbsp; B auto / single shot &nbsp;&middot;&nbsp; Shift steadies a scope<br>Both modes: T changes the grenade type (frag, molotov, smoke) &nbsp;&middot;&nbsp; E uses a mounted gun");
// ------------------------------------------------------------------ extra screen parts
const st=document.createElement("style"); st.textContent="#cross{--g:0px}#cross i:nth-child(1){transform:translateY(calc(-1*var(--g)))}#cross i:nth-child(2){transform:translateY(var(--g))}#cross i:nth-child(3){transform:translateX(calc(-1*var(--g)))}#cross i:nth-child(4){transform:translateX(var(--g))}"+
 "#fcomp{position:absolute;left:50%;top:8px;margin-left:-170px;width:340px;height:30px;display:none}body.touch #fcomp{top:auto;bottom:4px;margin-left:-120px;width:240px}"+
 "#ffeed{position:absolute;right:14px;top:320px;text-align:right;font-size:13px;line-height:1.5;text-shadow:0 1px 3px #000}body.touch #ffeed{top:100px;font-size:11px}"+
 "#fdir{position:absolute;left:50%;top:50%;width:190px;height:190px;margin:-95px 0 0 -95px;border-radius:50%;border-top:7px solid rgba(255,45,35,.95);opacity:0;box-sizing:border-box}"+
 "#scope i{position:absolute;left:50%;top:50%;width:3px;height:3px;margin:-1.5px;border-radius:50%;background:#000}";
document.head.appendChild(st);
$("hud").insertAdjacentHTML("beforeend",'<canvas id="fcomp" width="340" height="30"></canvas><div id="ffeed"></div><div id="fdir"></div>');
{ let s=""; for(let i=1;i<=4;i++) for(const a of [[0,1],[0,-1],[1,0],[-1,0]]) s+='<i style="transform:translate('+(a[0]*i*5.2)+'vh,'+(a[1]*i*5.2)+'vh)"></i>'; $("scope").innerHTML=s; }
const feedL=[]; function feed(t,col){ feedL.push({t,col:col||"#fff",at:time}); if(feedL.length>5) feedL.shift(); drawFeed(); }
function drawFeed(){ $("ffeed").innerHTML=feedL.filter(f=>time-f.at<7).map(f=>'<div style="color:'+f.col+'">'+f.t+"</div>").join(""); }
let dirA=0,dirO=0;
// ------------------------------------------------------------------ guns
const GC=0x15161a, PC=0x0c0c0e, WD=0x6b4423, MT={metalness:.75,roughness:.38};
const FW={
 pistol:{key:"pistol",name:"9 mm pistol",mag:15,res0:60,rate:.14,reload:1.3,auto:false,muzzle:-.67,zoom:60,dmg:27,hip:.011,ads:.004,rv:.017,rh:.006,range:50,sy:.058},
 uzi:{key:"uzi",name:"Uzi",mag:32,res0:128,rate:.062,reload:1.6,auto:true,muzzle:-.7,zoom:58,dmg:17,hip:.024,ads:.010,rv:.008,rh:.008,range:42,sy:.066},
 smg:{key:"smg",name:"MP5",mag:30,res0:120,rate:.075,reload:1.6,auto:true,muzzle:-.74,zoom:56,dmg:20,hip:.016,ads:.006,rv:.006,rh:.004,range:55,sy:.07,sel:true},
 ak:{key:"ak",name:"AK-47",mag:30,res0:120,rate:.1,reload:1.9,auto:true,muzzle:-1.0,zoom:52,dmg:36,hip:.02,ads:.005,rv:.015,rh:.008,range:95,sy:.064,sel:true},
 m4:{key:"m4",name:"M4 + red dot",mag:30,res0:210,rate:.085,reload:1.7,auto:true,muzzle:-1.06,zoom:44,dmg:30,hip:.016,ads:.0022,rv:.009,rh:.004,range:130,sel:true,sy:.117},
 sg:{key:"sgf",name:"Pump shotgun",mag:7,res0:35,rate:.85,reload:2.5,auto:false,muzzle:-.9,zoom:56,dmg:16,pel:9,hip:.05,ads:.04,rv:.045,rh:.012,range:30,sy:.048},
 lmg:{key:"lmg",name:"M249 machine gun",mag:100,res0:200,rate:.068,reload:4.2,auto:true,muzzle:-1.12,zoom:50,dmg:31,hip:.03,ads:.008,rv:.0065,rh:.006,range:110,sy:.072},
 sniper:{key:"sniper",name:"Sniper rifle 8x",mag:5,res0:25,rate:1.3,reload:2.6,auto:false,muzzle:-1.15,zoom:9,scope:true,dmg:135,hip:.05,ads:.0003,rv:.05,rh:.01,range:320,bolt:true}};
let ZW=null, built=false, allM=[];
function buildGuns(){ if(built) return; built=true; ZW=WEAPONS.slice(); const grip=()=>box(.03,.105,.044,PC,0,-.055,-.292);
  const pistol=grp(box(.03,.038,.34,GC,0,.03,-.47,MT),box(.027,.03,.24,PC,0,0,-.42),grip(),box(.03,.04,.11,PC,0,-.032,-.6),cylZ(.008,.008,-.62,-.66,GC,.03,0,MT),box(.006,.012,.012,0xdddddd,0,.055,-.62),box(.02,.012,.012,GC,0,.055,-.32),box(.006,.03,.07,PC,0,-.03,-.35));
  const uzi=grp(box(.046,.075,.32,GC,0,.012,-.38,MT),cylZ(.012,.012,-.52,-.7,GC,.02,0,MT),grip(),box(.03,.22,.04,PC,0,-.16,-.292),box(.03,.08,.04,PC,0,-.04,-.6),box(.02,.02,.26,GC,0,.03,-.14),box(.04,.07,.02,GC,0,0,-.02),box(.008,.03,.012,GC,0,.064,-.5),box(.02,.03,.012,GC,0,.064,-.26));
  const smg=grp(box(.044,.07,.34,GC,0,.012,-.38,MT),cylZ(.011,.011,-.52,-.74,GC,.022,0,MT),box(.048,.05,.2,PC,0,0,-.62),grip(),box(.03,.18,.045,PC,0,-.12,-.4),box(.036,.07,.26,PC,0,-.005,-.1),cylZ(.02,.02,-.44,-.5,GC,.066,0,MT),box(.008,.03,.012,GC,0,.07,-.7),box(.02,.03,.012,GC,0,.07,-.25));
  const ak=grp(box(.045,.07,.36,GC,0,.01,-.31,MT),box(.05,.052,.22,WD,0,0,-.6,{roughness:.7}),cylZ(.011,.011,-.7,-1.0,GC,.012,0,MT),cylZ(.009,.009,-.48,-.84,GC,.042,0,MT),box(.008,.055,.014,GC,0,.05,-.9),box(.02,.02,.03,GC,0,.058,-.42),grip(),box(.03,.11,.06,0x2a2a2e,0,-.08,-.41,MT),box(.04,.085,.3,WD,0,-.02,-.08,{roughness:.7}));
  { const m2=box(.03,.1,.06,0x2a2a2e,0,-.165,-.445,MT); m2.rotation.x=-.38; ak.add(m2); }
  const OL=0x3a4030, sn=grp(box(.046,.06,.38,0x2c3327,0,.01,-.33,MT),cylZ(.012,.012,-.5,-1.15,GC,.02,0,MT),box(.046,.09,.3,OL,0,-.02,-.06,{roughness:.8}),box(.05,.05,.3,OL,0,-.012,-.61,{roughness:.8}),grip(),cylZ(.02,.02,-.2,-.52,GC,.088,0,MT),cylZ(.02,.03,-.52,-.6,GC,.088,0,MT),cylZ(.024,.02,-.16,-.2,GC,.088,0,MT),box(.014,.03,.02,GC,0,.058,-.28),box(.014,.03,.02,GC,0,.058,-.46),box(.012,.2,.012,GC,.04,-.1,-.82),box(.012,.2,.012,GC,-.04,-.1,-.82),box(.03,.08,.05,PC,0,-.05,-.4));
  FW.pistol.model=pistol; FW.uzi.model=uzi; FW.smg.model=smg; FW.ak.model=ak; FW.sniper.model=sn; const DK={roughness:.8,metalness:0,envMapIntensity:.1}, BK=0x0b0b0d, DG=0x17181b, m4=grp(box(.046,.075,.34,DG,0,.012,-.36,DK),box(.05,.052,.3,BK,0,.014,-.68,DK),cylZ(.011,.011,-.83,-1.0,DG,.016,0,DK),cylZ(.016,.014,-1.0,-1.06,BK,.016,0,DK),box(.03,.012,.6,BK,0,.058,-.5,DK),grip(),box(.036,.07,.22,BK,0,0,-.08,DK),box(.04,.1,.05,BK,0,-.01,.02,DK),box(.008,.04,.012,BK,0,.085,-.82,DK),box(.034,.016,.07,BK,0,.078,-.36,DK),box(.006,.06,.05,BK,.024,.116,-.36,DK),box(.006,.06,.05,BK,-.024,.116,-.36,DK),box(.054,.006,.05,BK,0,.148,-.36,DK),box(.054,.006,.05,BK,0,.087,-.36,DK),box(.05,.03,.04,BK,0,-.02,-.56));
  for(let i=0;i<14;i++) m4.add(box(.034,.008,.012,DG,0,.067,-.23-i*.042)); for(let i=0;i<5;i++){ m4.add(box(.058,.02,.03,DG,0,.014,-.57-i*.05)); m4.add(box(.02,.058,.03,DG,0,.014,-.57-i*.05)); }
  { const mg=box(.03,.16,.06,DG,0,-.1,-.43,DK); mg.rotation.x=-.16; m4.add(mg); const gl=new THREE.Mesh(new THREE.PlaneGeometry(.042,.055),new THREE.MeshBasicMaterial({color:0xff5577,transparent:true,opacity:.14,side:THREE.DoubleSide,depthWrite:false})); gl.position.set(0,.117,-.345); m4.add(gl); const dot=new THREE.Mesh(new THREE.CircleGeometry(.0024,10),new THREE.MeshBasicMaterial({color:0xff1818})); dot.position.set(0,.117,-.344); dot.visible=false; FW.m4.dot=dot; m4.add(dot); }
  FW.m4.model=m4; m4.visible=false; m4.traverse(o=>{ o.castShadow=false; if(o.material&&o.material.isMeshStandardMaterial){ o.material=o.material.clone(); o.material.envMapIntensity=.1; o.material.roughness=.8; o.material.metalness=0; } }); rig.add(m4); FW.sg.model=ZW[5].model;
  for(const g of [pistol,uzi,smg,ak,sn]){ g.visible=false; g.traverse(o=>{o.castShadow=false;}); rig.add(g); }
  const lmg=grp(box(.05,.085,.42,DG,0,.012,-.36,DK),box(.04,.04,.3,BK,0,.02,-.72,DK),cylZ(.013,.013,-.86,-1.12,DG,.02,0,DK),box(.09,.11,.13,0x3d4a2a,-.045,-.09,-.42,{roughness:.9}),box(.05,.02,.2,BK,0,.062,-.36,DK),box(.008,.045,.012,BK,0,.075,-.95,DK),box(.03,.04,.012,BK,0,.085,-.2,DK),grip(),box(.04,.08,.24,BK,0,0,-.06,DK),box(.012,.16,.012,BK,.03,-.07,-.92,DK),box(.012,.16,.012,BK,-.03,-.07,-.92,DK)); lmg.visible=false; lmg.traverse(o=>{o.castShadow=false;}); rig.add(lmg); FW.lmg.model=lmg;
  allM=ZW.map(w=>w.model).concat([pistol,uzi,smg,ak,sn,m4,lmg]);
  if(!Q.has("boxg")){ gunGLB("m4","gun_m4.glb",.182,true); gunGLB("ak","gun_ak.glb",.12); gunGLB("lmg","gun_lmg.glb",.1825); } }
// detailed gun models made on Tripo replace the box guns once they are loaded
function gunGLB(k,file,sy,dot){ loader.load(file,g=>{ const m=FW[k].model; m.children.forEach(c=>{ c.visible=false; }); g.scene.traverse(o=>{ if(o.isMesh){ o.castShadow=false; o.frustumCulled=false; if(o.material){ o.material.envMapIntensity=.3; o.material.roughness=Math.max(.7,o.material.roughness); o.material.metalness=Math.min(.25,o.material.metalness); } } }); const GS=.62; g.scene.scale.setScalar(GS); g.scene.position.set(0,0,-.29*(1-GS)); m.add(g.scene); sy*=GS; FW[k].sy=sy; FW[k].muzzle=-.29+(FW[k].muzzle+.29)*GS;
    if(dot){ // cut the lumpy sight off the model and put a clean open red-dot sight in its place
      m.updateMatrixWorld(true); const inv=new THREE.Matrix4().copy(m.matrixWorld).invert(), v=new THREE.Vector3();
      g.scene.traverse(o=>{ if(!o.isMesh) return; const ge=o.geometry=o.geometry.clone(), p=ge.attributes.position, mt=new THREE.Matrix4().multiplyMatrices(inv,o.matrixWorld), cut=new Uint8Array(p.count);
        for(let i=0;i<p.count;i++){ v.fromBufferAttribute(p,i).applyMatrix4(mt); cut[i]=(v.y>.089&&v.z>-.47&&v.z<-.29)?1:0; }
        const ix=ge.index?Array.from(ge.index.array):Array.from({length:p.count},(_,i)=>i), out=[];
        for(let i=0;i<ix.length;i+=3) if(!(cut[ix[i]]&&cut[ix[i+1]]&&cut[ix[i+2]])) out.push(ix[i],ix[i+1],ix[i+2]); ge.setIndex(out); });
      const SC=0x0b0c0e, SM={metalness:0,roughness:.85}, sg=grp(box(.04,.014,.19,SC,0,.09,-.38,SM),box(.004,.05,.05,SC,.021,.126,-.40,SM),box(.004,.05,.05,SC,-.021,.126,-.40,SM),box(.046,.004,.05,SC,0,.152,-.40,SM),box(.03,.012,.03,SC,.034,.098,-.40,SM));
      sg.traverse(o=>{ o.castShadow=false; if(o.material){ o.material.envMapIntensity=.08; } }); m.add(sg);
      const gl=new THREE.Mesh(new THREE.PlaneGeometry(.038,.046),new THREE.MeshBasicMaterial({color:0x9fd0ff,transparent:true,opacity:.07,side:THREE.DoubleSide,depthWrite:false})); gl.position.set(0,.1265,-.40); m.add(gl);
      sy=.1265; FW[k].sy=sy; FW[k].sx=0; FW[k].az=.15; const d=new THREE.Mesh(new THREE.CircleGeometry(.0014,14),new THREE.MeshBasicMaterial({color:0xff1818,depthTest:false,depthWrite:false})); d.position.set(0,sy,-.40); d.renderOrder=20; d.visible=false; FW[k].dot=d; m.add(d); } else FW[k].keepX=true; },undefined,()=>{}); }
function useList(list){ allM.forEach(m=>m.visible=false); WEAPONS.length=0; list.forEach(w=>WEAPONS.push(w)); wi=0; reloadT=0; }
const setWeapon0=setWeapon; setWeapon=function(i){ if(!WEAPONS[i]) return; if(FM) allM.forEach(m=>m.visible=false); setWeapon0(i); };
let bloom=0, rec=0, swT=0, swx=0, swy=0, breath=4, adsK=0, moveV=0, lastHurt=-99, lastPx=0, lastPz=0;
const holes=[]; let holeI=0; const holeG=new THREE.CircleGeometry(.045,7), holeM=new THREE.MeshBasicMaterial({color:0x111111,transparent:true,opacity:.85,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4,side:THREE.DoubleSide});
function impact(p,d){ puff(p,0xc8c2b4,3,1.6,.045); const m=holes[holeI]||(holes[holeI]=new THREE.Mesh(holeG,holeM)); if(!m.parent) scene.add(m); holeI=(holeI+1)%(LITE?24:70); m.position.copy(p).addScaledVector(d,-.03); m.lookAt(p.x-d.x,p.y-d.y,p.z-d.z); chip(p,1); }
const fire0=fire;
function fFire(){ const w=W(); if(reloadT>0||switchT>0) return;
  if(w.ammo<=0){ if(fireCD<=0){ SFX.dry(); fireCD=.3; startReload(); } return; }
  if(fireCD>0) return; fireCD=w.rate; w.ammo--; noiseT=.6;
  const [o,d]=aimRay(), mz=muzzlePos(), air=!player.onG&&!player.vault;
  const sp=((scoped?w.ads:w.hip)*(1+bloom)+(scoped?0:moveV*.0035))*(player.crouch?.7:1)*(air?2.6:1), n=w.pel||1, hitZ=new Map(); let any=false;
  for(let i=0;i<n;i++){ const e=d.clone(); e.x+=R(-sp,sp); e.y+=R(-sp,sp)*(w.pel?.7:1); e.z+=R(-sp,sp); e.normalize();
    let wd=wallDist(o,e,w.range*1.6), tk=false; if(MS.truck&&MS.atk){ const tt=raySphere(o,e,MS.truck.x,1.4,MS.truck.z,2.3); if(tt>0&&tt<wd){ wd=tt; tk=true; } } let hv=null; for(const v of VEH){ if(v.dead) continue; const vx=v.gx-o.x, vz=v.gz-o.z; if(vx*vx+vz*vz>wd*wd+9||vx*e.x+vz*e.z<0) continue; const tt=raySphere(o,e,v.gx,.75,v.gz,1.15); if(tt>0&&tt<wd){ wd=tt; hv=v; tk=false; } }
    const h=rayZombies(o,e,wd), end=o.clone().addScaledVector(e,h?h.t:wd); if(n===1||i%2===0) tracer(mz,end,0xffe6a0,.05,w.pel?.008:.01);
    if(h){ const k=cl(1.15-h.t/w.range,.35,1), c=hitZ.get(h.z)||{d:0,head:false}; c.d+=w.dmg*k*(n>1&&h.head?2:1); c.head=n===1&&h.head; hitZ.set(h.z,c); any=true; }
    else if(hv){ puff(end,0xffd060,3,3,.05); hv.hp=(hv.hp===undefined?130:hv.hp)-w.dmg*.3; if(hv.hp<=0) burn(hv); } else if(tk){ MS.truck.hp-=w.dmg*.5; puff(end,0xffd060,4,3,.05); any=true; } else if(wd<w.range*1.6) impact(end,e); }
  for(const [z,c] of hitZ) damage(z,c.d,c.head,d);
  if(w.pel){ SFX.shotgun(); pumpT=.55; shake=Math.max(shake,.14); } else { SFX.shot(); if(w.bolt){ pumpT=.7; shake=Math.max(shake,.1); setTimeout(()=>noise(.06,.3,2600,1200,"highpass"),420); } }
  muzzleFlash(w.pel||w.bolt?1.7:1); player.kick=w.pel||w.bolt?3:1.2;
  const k=(scoped?.75:1)*(player.crouch?.8:1)*(1+Math.min(bloom,1.5)*.5), rv=w.rv*k, rh=R(-w.rh,w.rh)*k; player.pitch=Math.min(1.45,player.pitch+rv); player.yaw+=rh; rec+=rv*.6; bloom=Math.min(3,bloom+(w.pel||w.bolt?.2:.34));
  if(w.ammo<=0) setTimeout(()=>{ if(W()===w&&w.ammo<=0) startReload(); },300); hud(); }
fire=function(){ if(FM||onM) fFire(); else fire0(); };
addEventListener("keydown",e=>{ if(!FM||paused||e.code!=="KeyB") return; const w=W(); if(w.sel){ w.auto=!w.auto; SFX.pin(); showMsg(w.auto?"AUTO":"SINGLE SHOT",700); hud(); } });
const hud0=hud; hud=function(){ hud0(); const gkk=GK[gk], gs=gkk==="frag"?"":"  |  "+GN[gkk]+" grenade x"+gcnt[gkk]; if(!FM){ if(gs) $("wname").textContent+=gs; return; } $("wave").textContent=SIDES[side].n; $("left").textContent=zombies.reduce((n,z)=>n+(z.dead?0:1),0); const w=W(); $("wname").textContent=w.name+(w.sel?(w.auto?"  [AUTO]":"  [SINGLE]"):"")+(reloadT>0?"  — reloading":"")+gs; $("ammo").style.color=w.ammo<=w.mag*.25?"#ff5a4a":""; };
const hurt0=hurtPlayer; hurtPlayer=function(d,fx,fz,f){ if(FM&&player.alive){ lastHurt=time; if(fx||fz){ const ax=-fx,az=-fz,s=Math.sin(player.yaw),c=Math.cos(player.yaw); dirA=Math.atan2(ax*c-az*s,-ax*s-az*c); dirO=1; } } hurt0(d,fx,fz,f); };
const dmg0=damage; damage=function(z,a,h,d){ const was=z.dead; dmg0(z,a,h,d); if(FM&&z.fu){ z.alert=1; if(!was&&z.dead) feedK(who||"You",(z.nm||(z.nm=pick(ENM))),true,h); } };
// ------------------------------------------------------------------ fighters (enemies sit in the zombie list so every gun, map and explosion works on them)
const UT={hp:100,spd:3.5,dmg:0,reach:0,sc:1,aim:1.25,push:0}, allies=[], FOBJ=new Int16Array(CN*CN); let fobjT=0, MAXE=LITE?7:14;
function uPlay(g,name){ const u=g.userData, a=u.actions[name]||u.actions.idle||u.actions.walk; if(a&&u.curA!==a){ a.reset().fadeIn(.2).play(); if(u.curA) u.curA.fadeOut(.2); u.curA=a; u.cur=name; } }
const CM={}, CIV_H={man:1.86,woman:1.72,man2:1.8,woman2:1.63,woman3:1.7}; for(const n of ["man","woman","man2","woman2","woman3"]) loader.load("civ_"+n+".glb",g=>{ const c={}; g.animations.forEach(a=>c[a.name]=a); g.scene.updateMatrixWorld(true); const bb=new THREE.Box3().setFromObject(g.scene); CM[n]={scene:g.scene,clips:c,k:CIV_H[n]/Math.max(.01,bb.max.y-bb.min.y)}; },undefined,()=>{});
function civRig(kind){ const k=kind==="man"?"man":"woman", opts=(k==="man"?["man","man2"]:["woman","woman2","woman3"]).filter(n=>CM[n]); if(!opts.length) return null; const M=CM[pick(opts)]; const sv=HM[k]; HM[k]=M; let g=null; try{ g=buildHeroRig(k,false,true); } finally { HM[k]=sv; } return g; }
const bh0=buildHero; buildHero=function(kind,civ){ if(civ&&!Q.has("boxh")){ const g=civRig(kind); if(g){ g.userData.mats=[]; return g; } } return bh0(kind,civ); };
function mkBody(sd,civ){ const kd=Math.random()<(civ?.5:.3)?"woman":"man", cg=civ?civRig(kd):null, g=cg||buildHeroRig(kd,false,!!civ); if(!g) return null; const S=SIDES[sd], u=g.userData, mats=[], v=R(.95,1.3), t=cg?new THREE.Color(v,v,v):civ?new THREE.Color(R(.65,1),R(.65,1),R(.65,1)):new THREE.Color(S.tint[0],S.tint[1],S.tint[2]);
  u.inner.traverse(o=>{ if(o.isMesh){ o.material=o.material.clone(); o.material.color.multiply(t); mats.push(o.material); } }); u.mats=mats; if(civ) g.scale.multiplyScalar(R(.93,1.06));
  const hb=u.bones.Head; if(!civ&&S.cap&&hb){ g.updateMatrixWorld(true); const ws=new V3(); hb.getWorldScale(ws); const hold=new THREE.Group(); hold.scale.setScalar(1/Math.max(1e-6,ws.x)); hold.add(box(.21,.07,.23,S.cap,0,.2,.01)); if(sd!=="gang") hold.add(box(.19,.02,.1,S.cap,0,.17,.15)); hb.add(hold); }
  return g; }
function freeBody(g){ scene.remove(g); const u=g.userData; if(u.mixer) u.mixer.stopAllAction(); (u.mats||[]).forEach(m=>m.dispose()); }
function spawnE(x,z,o){ const alive=zombies.reduce((n,q)=>n+(q.dead?0:1),0); if(alive>=MAXE) return null; const sd=pick(SIDES[side].foe), g=mkBody(sd); if(!g) return null; g.position.set(x,0,z); g.rotation.y=R(0,6.28); scene.add(g);
  const z0=Object.assign({id:nextId++,type:"human",T:UT,m:g,hp:100,sc:1,ph:0,atk:0,dead:false,dt:0,vx:0,vz:0,hitT:0,fall:0,side:sd,fu:true,ai:aiEnemy,cd:R(.6,1.6),burst:3,tt:R(0,.4),tg:null,rng:R(24,34),goal:"p",guard:false,alert:0,str:R(-1,1)},o||{}); tac(z0); zombies.push(z0); zById.set(z0.id,z0); return z0; }
function shotFx(ax,az,bx,by,bz,vol){ tracer(new V3(ax,1.35,az),new V3(bx,by,bz),0xffd9a0,.05,.012); const d=hyp(ax-player.pos.x,az-player.pos.z); if(d<90) noise(.12,cl(.5-d/200,.05,.45)*(vol||1),4500,400); }
function seeP(p,x,z){ return clearLine(p.x,p.z,x,z); }
function turn(m,yaw,dt){ let dy=yaw-m.rotation.y; while(dy>Math.PI)dy-=2*Math.PI; while(dy<-Math.PI)dy+=2*Math.PI; m.rotation.y+=dy*Math.min(1,dt*9); }
function pickTarget(p){ let b=null,bs=1e9; const add=(x,z,k,ref)=>{ const d=hyp(x-p.x,z-p.z); if(d>70) return; const v=seeP(p,x,z)&&!smoked(p.x,p.z,x,z), s=d+(v?0:60); if(s<bs){ bs=s; b={x,z,k,ref,vis:v,d}; } };
  if(player.alive) add(player.pos.x,player.pos.z,"p"); for(const a of allies) if(!a.dead) add(a.g.position.x,a.g.position.z,"a",a); if(MS.truck&&!MS.atk&&MS.st===2) add(MS.truck.x,MS.truck.z,"t"); return b; }
function aiEnemy(z,dt){ const m=z.m,p=m.position; z.tt-=dt; if(z.tt<=0){ z.tt=R(.25,.45); z.tg=pickTarget(p); } const tg=z.tg, dP=hyp(player.pos.x-p.x,player.pos.z-p.z);
  if(z.guard&&!z.alert){ if((tg&&tg.vis&&tg.d<40)||(noiseT>0&&dP<55)) { z.alert=1; for(const q of zombies) if(q.mis===z.mis&&q.guard) q.alert=1; } uPlay(m,"idle"); return; }
  let moving=false;
  if(z.cov&&!z.hid&&z.hp<45){ z.hid=1; z.hide=R(3,5); }
  if(z.hide>0&&tg){ z.hide-=dt; const L=hyp(p.x-tg.x,p.z-tg.z)||1, ox=p.x, oz=p.z; moveWithCollision(p,(p.x-tg.x)/L*4.8*dt,(p.z-tg.z)/L*4.8*dt,.28); turn(m,Math.atan2(p.x-tg.x,p.z-tg.z),dt); if(!tg.vis&&z.hide>1.2) z.hide=1.2; uPlay(m,hyp(p.x-ox,p.z-oz)>dt?"run":"idle"); return; }
  if(tg&&tg.vis&&tg.d<z.rng){ turn(m,Math.atan2(tg.x-p.x,tg.z-p.z),dt); z.cd-=dt;
    if(z.role==="flank"||z.role==="rush"){ z.sT=(z.sT||0)-dt; if(z.sT<=0){ z.sT=R(.8,1.9); z.sd=Math.random()<.5?-1:1; } const L=hyp(tg.x-p.x,tg.z-p.z)||1, fx=(tg.x-p.x)/L, fz=(tg.z-p.z)/L, s=z.role==="rush"?3:2.1, k=z.role==="rush"&&L>5?3.4:0; moveWithCollision(p,(-fz*z.sd*s+fx*k)*dt,(fx*z.sd*s+fz*k)*dt,.28); moving=true; }
    if(z.role==="gren"){ z.gcd-=dt; if(z.gcd<=0&&tg.d>9&&tg.d<28){ z.gcd=R(7,11); eGren(p,tg); } }
    if(z.cd<=0){ z.burst--; z.cd=z.burst>0?R(.11,.16):R(.8,1.7); if(z.burst<=0) z.burst=3+((Math.random()*3)|0); if(z.role==="snipe"){ z.cd=R(2.2,3.2); z.burst=1; }
      let ch=z.role==="snipe"?cl(.62-tg.d/220,.3,.62):cl(.34*(1.3-tg.d/50),.05,.5)*(z.acc||1); const dk=z.role==="snipe"?2.8:z.role==="rush"?1.5:1; if(tg.k==="p"){ if(player.crouch) ch*=.65; if(moveV>6) ch*=.7; } const hit=Math.random()<ch, ty=tg.k==="p"?player.pos.y+(player.crouch?.8:1.25):1.2, mx=hit?0:R(-1.3,1.3), my=hit?0:R(-.3,.9);
      shotFx(p.x+Math.sin(m.rotation.y)*.6,p.z+Math.cos(m.rotation.y)*.6,tg.x+mx,ty+my,tg.z+mx*.7);
      if(hit){ if(tg.k==="p"){ if(Math.abs(player.pos.y-0)<4) hurtPlayer(R(6,10)*dk,player.pos.x-p.x,player.pos.z-p.z,0); } else if(tg.k==="a"){ tg.ref.hp-=R(10,16)*dk; } else if(MS.truck){ MS.truck.hp-=R(6,10); } } } }
  else { const F=(z.goal==="obj"&&MS.fx!==null)?FOBJ:FIELD0, tx=F===FOBJ?MS.fx:player.pos.x, tz=F===FOBJ?MS.fz:player.pos.z, dg=hyp(tx-p.x,tz-p.z);
    if(dg>(F===FOBJ?5:3)&&steer(p.x,p.z,dir2,F,tx,tz)){ const L=hyp(dir2.x,dir2.z)||1, s=z.spd||4.2; moveWithCollision(p,dir2.x/L*s*dt,dir2.z/L*s*dt,.28); turn(m,Math.atan2(dir2.x,dir2.z),dt); moving=true; }
    else if(tg) turn(m,Math.atan2(tg.x-p.x,tg.z-p.z),dt); }
  uPlay(m,moving?"run":"idle"); }
function mkAlly(i){ const g=mkBody(side==="civ"?"civ":side,false); if(!g) return; const off=[.9,-.9,0,1.7,-1.7][allies.length%5], a=player.yaw+off; g.position.set(player.pos.x+Math.sin(a)*2.8,0,player.pos.z+Math.cos(a)*2.8); scene.add(g);
  const mk=new THREE.Mesh(new THREE.ConeGeometry(.09,.2,4),new THREE.MeshBasicMaterial({color:0x4aa3ff})); mk.rotation.x=Math.PI; mk.position.y=2.15; g.add(mk);
  allies.push({g,hp:170,dead:false,dt:0,cd:R(.3,1),tt:0,tg:null,name:SIDES[side].names[allies.length%SIDES[side].names.length],off}); }
let needA=0; function alliesUpdate(dt){ if(needA>0&&(HM.man||HM.woman)){ mkAlly(needA); needA--; } for(let i=allies.length-1;i>=0;i--){ const a=allies[i], g=a.g, p=g.position;
    if(a.hp<=0&&!a.dead){ a.dead=true; a.dt=0; MS.lost++; feedK(pick(ENM),a.name,false); uPlay(g,"idle"); }
    if(a.dead){ a.dt+=dt; g.rotation.x=-Math.min(1,a.dt/.5)*1.5; p.y=.12-(a.dt>6?(a.dt-6)*.5:0); if(a.dt>8){ freeBody(g); allies.splice(i,1); } continue; }
    a.tt-=dt; if(a.tt<=0){ a.tt=R(.25,.45); a.tg=null; let bd=42; for(const z of zombies){ if(z.dead||!z.fu) continue; const d=hyp(z.m.position.x-p.x,z.m.position.z-p.z); if(d<bd&&seeP(p,z.m.position.x,z.m.position.z)){ bd=d; a.tg=z; } } }
    const d=hyp(player.pos.x-p.x,player.pos.z-p.z); let moving=false, tg=a.tg; if(tg&&tg.dead) tg=a.tg=null;
    if(d>40) p.set(player.pos.x+Math.sin(player.yaw+a.off)*3,0,player.pos.z+Math.cos(player.yaw+a.off)*3);
    if(d>(tg?14:5.5)&&steer(p.x,p.z,dir2,FIELD0,player.pos.x,player.pos.z)){ const L=hyp(dir2.x,dir2.z)||1,s=d>10?7:4.2; moveWithCollision(p,dir2.x/L*s*dt,dir2.z/L*s*dt,.28); if(!tg) turn(g,Math.atan2(dir2.x,dir2.z),dt); moving=true; }
    else if(!tg&&d<=5.5){ const sx=player.pos.x+Math.sin(player.yaw+a.off)*2.8-p.x, sz=player.pos.z+Math.cos(player.yaw+a.off)*2.8-p.z, L=hyp(sx,sz); if(L>1.1){ const ox=p.x, oz=p.z; moveWithCollision(p,sx/L*3.4*dt,sz/L*3.4*dt,.28); if(hyp(p.x-ox,p.z-oz)>dt){ turn(g,Math.atan2(sx,sz),dt); moving=true; } } }
    if(tg){ const q=tg.m.position; turn(g,Math.atan2(q.x-p.x,q.z-p.z),dt); a.cd-=dt; if(a.cd<=0){ a.cd=R(.16,.5); const dd=hyp(q.x-p.x,q.z-p.z), hit=Math.random()<cl(.5*(1.3-dd/55),.08,.6); shotFx(p.x+Math.sin(g.rotation.y)*.6,p.z+Math.cos(g.rotation.y)*.6,q.x+(hit?0:R(-1,1)),hit?1.2:R(.8,2),q.z+(hit?0:R(-1,1)),.7); if(hit){ who=a.name; damage(tg,R(16,24),false,new V3(q.x-p.x,0,q.z-p.z)); who=""; } } }
    uPlay(g,moving?(d>10?"run":"walk"):"idle"); g.userData.mixer.update(dt); } }
// ------------------------------------------------------------------ missions: cargo, positions, hostages (protect or attack)
let who=""; const ENM=["RogueX","IronWolf","Viper7","Ti Zo","Kasav","Loray","Gwo Jan","Zeklè","Bawon","Makak","Tonton","Ti Pye"], GSVG='<svg viewBox="0 0 120 40" width="34" height="11" style="vertical-align:middle;margin:0 6px"><path fill="#fff" d="M2 14h22l4-4h44v-3h8v3h14v4h22v4H96v3H74l-4 4-6 12h-10l4-14H40l-3 8h-9l2-9H2z"/></svg>';
function feedK(a,b,mine,head){ feed('<b style="color:'+(mine?"#6fc3ff":"#ff6a5a")+'">'+a+"</b>"+GSVG+'<b style="color:'+(mine?"#ff6a5a":"#6fc3ff")+'">'+b+"</b>"+(head?" &#9678;":"")); }
const MS={lost:0,wave:0,wOn:false,k:"",atk:false,st:0,t:5,n:0,done:0,failed:0,x:0,z:0,ex:0,ez:0,fx:null,fz:0,beam:null,truck:null,npc:null,npcP:new V3(),npcYaw:0,prog:0,spT:0,wavesLeft:0,id:0,txtT:0,txt:"",H:null,marks:[]};
let TRK=null; loader.load("veh_truck.glb",g=>{ g.scene.updateMatrixWorld(true); const bb=new THREE.Box3().setFromObject(g.scene), sz=bb.getSize(new V3()); TRK={s:g.scene,bb,longX:sz.x>=sz.z,k:6.6/Math.max(sz.x,sz.z)}; },undefined,()=>{});
function rndPoint(cx,cz,d0,d1){ for(let i=0;i<160;i++){ const a=R(0,6.283),d=R(d0,d1),x=cx+Math.sin(a)*d,z=cz+Math.cos(a)*d,k=ci(x,z); if(k<0||cgrid[k]||FIELD0[k]<0||cellAt(x,z)!==0) continue; return [x,z]; } return null; }
function foeName(){ return SIDES[side].foe.map(f=>SIDES[f].n).join(" and "); }
function setBeam2(col,x,z){ if(MS.beam) scene.remove(MS.beam); MS.beam=beamMesh(col,x,z); }
function misEnd(ok,title){ if(MS.beam){ scene.remove(MS.beam); MS.beam=null; } if(MS.truck){ scene.remove(MS.truck.g); MS.truck=null; } if(MS.npc){ freeBody(MS.npc); MS.npc=null; } MS.fx=null; MS.st=0; MS.t=9; domClear();
  for(const z of zombies) if(z.fu){ z.guard=false; z.goal="p"; }
  if(ok){ MS.done++; player.hp=Math.min(100,player.hp+40); player.gren=Math.min(4,player.gren+1); WEAPONS.forEach(w=>{ w.res+=w.mag*2; }); gcnt.molotov=Math.min(3,gcnt.molotov+1); gcnt.smoke=Math.min(3,gcnt.smoke+1); for(const mm of mounts) mm.ammo=200; SFX.pick(); feed("Mission complete","#4cff7a"); needA=Math.max(0,(side==="civ"?1:2)-allies.length); } else { MS.failed++; SFX.hurt(); feed("Mission failed","#ff5a4a"); }
  showMsg(title,4200); hud(); }
function roadPath(){ const q=player.pos; if(PAP&&PW&&PW.roads){ let best=null,bs=1e9; for(const r of PW.roads){ if(r.k>=3||r.p.length<2) continue; for(let i=0;i<r.p.length;i++){ const d=hyp(r.p[i][0]-q.x,-r.p[i][1]-q.z), s=Math.abs(d-45); if(d>18&&d<95&&s<bs){ let la=0,lb=0; for(let j=i;j<r.p.length-1;j++) la+=hyp(r.p[j+1][0]-r.p[j][0],r.p[j+1][1]-r.p[j][1]); for(let j=i;j>0;j--) lb+=hyp(r.p[j-1][0]-r.p[j][0],r.p[j-1][1]-r.p[j][1]); if(Math.max(la,lb)<110) continue; bs=s; best={r,i,fw:la>=lb}; } } }
    if(best){ const P=[],r=best.r; let L=0; for(let j=best.i;j>=0&&j<r.p.length;j+=best.fw?1:-1){ const x=r.p[j][0],z=-r.p[j][1]; if(P.length) L+=hyp(x-P[P.length-1][0],z-P[P.length-1][1]); P.push([x,z]); if(L>190) break; } if(P.length>1) return P; } }
  const sx=STREETS.reduce((a,b)=>Math.abs(b-q.x)<Math.abs(a-q.x)?a=b:a), dz=q.z>0?-1:1; return [[sx,cl(q.z+dz*25,-140,140)],[sx,cl(q.z+dz*150,-140,140)]]; }
function mkTruck(P){ const g=new THREE.Group(); if(TRK){ const c=TRK.s.clone(true), k=TRK.k, bb=TRK.bb; c.scale.setScalar(k); c.position.set(-(bb.min.x+bb.max.x)/2*k,-bb.min.y*k,-(bb.min.z+bb.max.z)/2*k); const h=new THREE.Group(); h.add(c); if(TRK.longX) h.rotation.y=-Math.PI/2; g.add(h); c.traverse(o=>{ if(o.isMesh) o.castShadow=true; }); }
  else { g.add(box(2.2,1.6,4.2,0x3a5a2a,0,1.5,-1)); g.add(box(2.1,1.5,1.7,0xc8c2b4,0,1.3,2.2)); }
  g.add(box(1.5,.9,1.5,0xb08a4a,0,2.9,-1.2)); g.position.set(P[0][0],.02,P[0][1]); scene.add(g); return {g,P,seg:0,x:P[0][0],z:P[0][1],hp:MS.atk?380:520,hp0:MS.atk?380:520,len:0,run:0,amb:0}; }
function truckMove(T,dt,sp){ let left=sp*dt; while(left>0&&T.seg<T.P.length-1){ const b=T.P[T.seg+1], dx=b[0]-T.x, dz=b[1]-T.z, L=hyp(dx,dz); if(L<=left){ T.x=b[0]; T.z=b[1]; T.seg++; left-=L; } else { T.x+=dx/L*left; T.z+=dz/L*left; T.g.rotation.y=Math.atan2(dx,dz); left=0; } } T.g.position.set(T.x,.02,T.z); T.run+=sp*dt; return T.seg>=T.P.length-1; }
function group(cx,cz,n,d0,d1,o){ let made=0; for(let i=0;i<n;i++){ let p=null; for(let t=0;t<30&&!p;t++){ const a=R(0,6.283),d=R(d0,d1),x=cx+Math.sin(a)*d,z=cz+Math.cos(a)*d,k=ci(x,z); if(k>=0&&!cgrid[k]&&cellAt(x,z)===0&&hyp(x-player.pos.x,z-player.pos.z)>16) p=[x,z]; } if(p&&spawnE(p[0],p[1],Object.assign({mis:MS.id},o||{}))) made++; } return made; }
function misNew(){ if(!HM.man&&!HM.woman){ MS.t=2; return; } const q=player.pos, kinds=["zone","dom","escort","hostage"]; MS.n++; MS.id++; MS.k=Q.get("mis")||kinds[(MS.n-1)%4]; MS.atk=Q.has("atk")?Q.get("atk")!=="0":Math.random()<.5; MS.prog=0; MS.spT=3; MS.fx=null; const F=foeName();
  if(MS.k==="hostage"&&!HOUSES.length) MS.k="zone"; let title="";
  if(MS.k==="dom"){ MS.atk=false; if(!domNew()){ MS.t=3; MS.n--; return; } MS.st=1; title="DOMINATION: capture points A, B and C and hold them."; }
  else if(MS.k==="zone"){ const p=rndPoint(q.x,q.z,60,105)||rndPoint(q.x,q.z,25,60); if(!p){ MS.t=3; MS.n--; return; } MS.x=p[0]; MS.z=p[1]; setBeam2(0xffd84a,MS.x,MS.z); MS.st=1;
    if(MS.atk){ if(!group(MS.x,MS.z,LITE?4:6,2,11,{guard:true})){ scene.remove(MS.beam); MS.beam=null; MS.st=0; MS.t=3; MS.n--; return; } title="ATTACK: the "+F+" hold a position. Take it."; } else { MS.wavesLeft=5; title="PROTECT: go to the yellow light and hold the position."; } }
  else if(MS.k==="escort"){ const P=roadPath(); MS.truck=mkTruck(P); MS.x=P[0][0]; MS.z=P[0][1]; const e=P[P.length-1]; MS.ex=e[0]; MS.ez=e[1]; MS.st=1; setBeam2(0xffd84a,MS.x,MS.z);
    if(MS.atk){ MS.fx=MS.x; MS.fz=MS.z; group(MS.x,MS.z,LITE?3:5,3,9,{goal:"obj"}); MS.st=2; title="ATTACK: stop the "+F+" cargo truck before it gets away."; } else title="PROTECT: go to the cargo truck and escort it to the green light."; }
  else { let H=null,bs=1e9; for(let i=0;i<20;i++){ const C=HOUSES[(Math.random()*HOUSES.length)|0], c=hWorld(C,C.w/2,4), s=Math.abs(hyp(c[0]-q.x,c[1]-q.z)-75)+(C===MS.H?500:0); if(s<bs){ bs=s; H=C; } } MS.H=H; const p=hWorld(H,2.4,5.2); MS.x=p[0]; MS.z=p[1];
    MS.npc=mkBody("civ",true); if(MS.npc){ MS.npcP.set(p[0],0,p[1]); MS.npc.position.copy(MS.npcP); scene.add(MS.npc); } const d=hWorld(H,2,-5); group(d[0],d[1],LITE?3:4,1,8,{guard:true}); MS.wavesLeft=2; setBeam2(0xffd84a,MS.x,MS.z); MS.st=1; title="SAVE THE HOSTAGE: the "+F+" hold someone in a house. Get them out."; }
  SFX.pick(); startCut("MISSION "+MS.n+" — "+title,MS.x,0,MS.z,MS.k==="escort"?7:4); }
function misUpdateF(dt){ const q=player.pos, dq=hyp(MS.x-q.x,MS.z-q.z), alive=zombies.reduce((n,z)=>n+(z.dead||!z.fu?0:1),0); let s="";
  if(MS.st===0){ const sc=(MS.done||MS.failed)?"Missions done: "+MS.done+(MS.failed?", failed: "+MS.failed:"")+" - ":""; if(Q.has("mis")){ MS.t-=dt; if(MS.t<=0) misNew(); } else if(!MS.wOn){ s=sc+"Wave "+(MS.wave+1)+" is coming"; if(running&&player.alive){ MS.t-=dt; if(MS.t<=0){ const n=Math.min(MAXE,3+MS.wave); if(ringSpawn(q.x,q.z,n,34,58)){ MS.wave++; MS.wOn=true; SFX.wave(); showMsg("WAVE "+MS.wave+" - "+foeName(),2400); } else MS.t=2; } } } else { s=sc+"WAVE "+MS.wave+": clear it to unlock mission "+(MS.n+1)+" ("+alive+" left)"; if(alive===0){ MS.wOn=false; showMsg("MISSION "+(MS.n+1)+" UNLOCKED",2000); misNew(); } } }
  else if(MS.k==="dom"){ s=domUpdate(dt); }
  else if(MS.k==="zone"){ if(MS.atk){ const g=zombies.reduce((n,z)=>n+(!z.dead&&z.mis===MS.id?1:0),0); s="ATTACK the position: "+g+" left, "+Math.round(dq)+" m"; if(g===0) misEnd(true,"POSITION TAKEN"); }
    else if(MS.st===1){ s="PROTECT: go to the yellow light, "+Math.round(dq)+" m"; if(dq<12){ MS.st=2; MS.fx=MS.x; MS.fz=MS.z; showMsg("HOLD THE POSITION",2500); } }
    else { if(dq<16) MS.prog+=dt; MS.spT-=dt; if(MS.spT<=0&&MS.prog<50){ MS.spT=R(7,10); ringSpawn(MS.x,MS.z,LITE?2:4,34,58,{goal:Math.random()<.5?"obj":"p"}); }
      s="HOLD the position: "+Math.max(0,Math.ceil(55-MS.prog))+" s"+(dq>=16?" — go back inside!":""); if(MS.prog>=55) misEnd(true,"POSITION HELD"); } }
  else if(MS.k==="escort"){ const T=MS.truck, dt2=hyp(T.x-q.x,T.z-q.z); MS.beam.position.set(MS.atk||MS.st===1?T.x:MS.ex,35,MS.atk||MS.st===1?T.z:MS.ez); MS.fx=T.x; MS.fz=T.z;
    if(T.hp<T.hp0*.5&&Math.random()<dt*6) puff(new V3(T.x,2.2,T.z),0x222222,1,1.2,.3);
    if(MS.atk){ const g=zombies.reduce((n,z)=>n+(!z.dead&&z.mis===MS.id?1:0),0), moving=g>0; let end=false; if(moving){ for(const z of zombies) if(z.mis===MS.id&&z.guard&&!z.alert) z.alert=dt2<45?1:0; end=truckMove(T,dt,2.1); }
      s="STOP the cargo: truck "+Math.max(0,Math.round(T.hp/T.hp0*100))+"%, guards "+g+", "+Math.round(dt2)+" m"; if(T.hp<=0){ const p=new V3(T.x,1,T.z); misEnd(true,"CARGO DESTROYED"); explode(p,5,150); } else if(g===0&&dt2<5) misEnd(true,"CARGO CAPTURED"); else if(end) misEnd(false,"THE CARGO GOT AWAY"); }
    else if(MS.st===1){ s="PROTECT: go to the cargo truck, "+Math.round(dt2)+" m"; if(dt2<9){ MS.st=2; showMsg("STAY CLOSE TO THE TRUCK",2500); } }
    else { let near=0; for(const z of zombies) if(!z.dead&&z.fu&&hyp(z.m.position.x-T.x,z.m.position.z-T.z)<15) near++; const go=dt2<20&&near===0; let end=false; if(go) end=truckMove(T,dt,3.1);
      let tot=0; for(let i=0;i<T.P.length-1;i++) tot+=hyp(T.P[i+1][0]-T.P[i][0],T.P[i+1][1]-T.P[i][1]); const fr=T.run/Math.max(1,tot);
      if(T.amb<3&&fr>[.12,.42,.72][T.amb]){ T.amb++; const a=T.g.rotation.y, p=rndPoint(T.x+Math.sin(a)*38,T.z+Math.cos(a)*38,0,14)||rndPoint(T.x,T.z,30,48); if(p){ group(p[0],p[1],LITE?2:3,0,6,{goal:"obj"}); showMsg("AMBUSH!",1500); } }
      s="ESCORT the cargo: "+Math.round(fr*100)+"% of the way, truck "+Math.max(0,Math.round(T.hp/T.hp0*100))+"%"+(go?"":(near?" — clear the road!":" — stay close!"));
      if(T.hp<=0){ const p=new V3(T.x,1,T.z); misEnd(false,"THE CARGO IS LOST"); explode(p,5,150); } else if(end) misEnd(true,"CARGO DELIVERED"); } }
  else { if(MS.st===1){ s="SAVE THE HOSTAGE: yellow light, "+Math.round(dq)+" m"; if(dq<1.9&&q.y<1.2){ const p=rndPoint(q.x,q.z,60,95)||START; MS.ex=p[0]; MS.ez=p[1]; setBeam2(0x4cff7a,MS.ex,MS.ez); MS.st=2; MS.spT=6; SFX.pick(); showMsg("Lead the hostage to the green light",3000); } }
    else { const b=MS.npcP, dn=hyp(q.x-b.x,q.z-b.z); let mv=false; if(MS.npc){ if(dn>2.4&&steer(b.x,b.z,dir2,FIELD0,q.x,q.z)){ const L=hyp(dir2.x,dir2.z)||1,sp=dn>8?7.6:4.8; moveWithCollision(b,dir2.x/L*sp*dt,dir2.z/L*sp*dt,.28); MS.npcYaw=Math.atan2(dir2.x,dir2.z); mv=true; } if(dn>50) b.set(q.x+Math.sin(player.yaw)*2,0,q.z+Math.cos(player.yaw)*2);
        MS.npc.position.set(b.x,0,b.z); turn(MS.npc,MS.npcYaw,dt); uPlay(MS.npc,mv?(dn>8?"run_c":"walk_c"):"idle_c"); MS.npc.userData.mixer.update(dt); }
      MS.spT-=dt; if(MS.spT<=0&&MS.wavesLeft>0){ MS.wavesLeft--; MS.spT=14; ringSpawn(q.x,q.z,LITE?2:4,34,55); }
      const de=hyp(MS.ex-q.x,MS.ez-q.z); s="Lead the hostage to the green light, "+Math.round(de)+" m"; if(de<4&&hyp(MS.ex-b.x,MS.ez-b.z)<10) misEnd(true,"THE HOSTAGE IS SAFE"); } }
  MS.txtT-=dt; if(MS.txtT<=0){ MS.txtT=.25; if(s!==MS.txt){ MS.txt=s; $("mis").textContent=s; } $("left").textContent=alive; }
  if(MS.fx!==null){ fobjT-=dt; if(fobjT<=0){ fobjT=1.2; flowField(MS.fx,MS.fz,FOBJ); } } }
// ------------------------------------------------------------------ compass
function compass(){ const c=$("fcomp"), x=c.getContext("2d"), Wd=c.width, hd=((-player.yaw*180/Math.PI)%360+360)%360, px=Wd/120; x.clearRect(0,0,Wd,30); x.fillStyle="rgba(0,0,0,.45)"; x.fillRect(0,0,Wd,30); x.textAlign="center"; x.font="bold 13px Arial";
  for(let a=0;a<360;a+=15){ let d=a-hd; while(d>180)d-=360; while(d<-180)d+=360; if(Math.abs(d)>60) continue; const X=Wd/2+d*px; x.fillStyle="#fff"; if(a%90===0){ x.fillText("NESW"[a/90],X,14); x.fillRect(X-1,18,2,10); } else x.fillRect(X-.5,a%45===0?16:22,1,a%45===0?12:6); }
  if(MS.st){ const tx=(MS.st===2&&(MS.k==="hostage"||(MS.k==="escort"&&!MS.atk)))?MS.ex:MS.k==="escort"&&MS.truck?MS.truck.x:MS.x, tz=(MS.st===2&&(MS.k==="hostage"||(MS.k==="escort"&&!MS.atk)))?MS.ez:MS.k==="escort"&&MS.truck?MS.truck.z:MS.z; let d=Math.atan2(tx-player.pos.x,-(tz-player.pos.z))*180/Math.PI-hd; while(d>180)d-=360; while(d<-180)d+=360; const X=Wd/2+cl(d,-58,58)*px; x.fillStyle="#ffd84a"; x.beginPath(); x.moveTo(X,29); x.lineTo(X-6,18); x.lineTo(X+6,18); x.fill(); }
  x.fillStyle="#ff5a4a"; x.fillRect(Wd/2-1,0,2,8); }
// ------------------------------------------------------------------ civilians (both modes): they walk around and run from shooting and zombies
const civs=[]; let civT=1;
function civUpdate(dt){ const q=player.pos, want=LITE?5:12; civT-=dt;
  if(civT<=0&&running){ civT=.6; if(civs.length<want&&HM.man){ const p=rndPoint(q.x,q.z,28,75); if(p){ const g=mkBody("civ",true); if(g){ g.position.set(p[0],0,p[1]); scene.add(g); civs.push({g,yaw:R(0,6.28),t:R(1,4),flee:0,idle:false,bad:0}); } } } }
  for(const c of civs){ const g=c.g,p=g.position, d=hyp(p.x-q.x,p.z-q.z); if(d>115){ const n=rndPoint(q.x,q.z,45,80); if(n) p.set(n[0],0,n[1]); continue; } g.visible=d<(LITE?60:95); if(!g.visible) continue;
    if(c.flee<=0){ let fx=0,fz=0; if(noiseT>0&&d<55){ fx=p.x-q.x; fz=p.z-q.z; } else if((time*4|0)%4===civs.indexOf(c)%4) for(const z of zombies){ if(z.dead) continue; const zx=p.x-z.m.position.x,zz=p.z-z.m.position.z; if(zx*zx+zz*zz<200){ fx=zx; fz=zz; break; } } if(fx||fz){ c.flee=R(5,9); c.yaw=Math.atan2(fx,fz)+R(-.7,.7); } }
    let sp; if(c.flee>0){ c.flee-=dt; sp=6.3; } else { c.t-=dt; if(c.t<=0){ c.t=R(2,6); c.yaw+=R(-1.3,1.3); c.idle=Math.random()<.3; } sp=c.idle?0:1.5; }
    if(sp){ const ox=p.x,oz=p.z; moveWithCollision(p,Math.sin(c.yaw)*sp*dt,Math.cos(c.yaw)*sp*dt,.28); if(hyp(p.x-ox,p.z-oz)<sp*dt*.5){ c.bad+=dt; if(c.bad>.25){ c.bad=0; c.yaw+=R(1,2.6); } } else c.bad=0; }
    turn(g,c.yaw,dt); uPlay(g,sp>4?"run_c":sp>0?"walk_c":"idle_c"); if(d<60) g.userData.mixer.update(dt); } }
// ------------------------------------------------------------------ things you can destroy: houses, vehicles, trees, palms, street lamps
const _m=new THREE.Matrix4(), _p=new V3(), _q=new THREE.Quaternion(), _s=new V3(), smokers=[], BURNT=new THREE.Color(.07,.07,.07), RUB=new THREE.Color(.3,.27,.23);
function setInst(it,fn,col){ const a=it._in; if(!a) return false; for(let i=0;i<a.length;i+=2){ const im=a[i], k=a[i+1]; im.getMatrixAt(k,_m); _m.decompose(_p,_q,_s); fn(_p,_q,_s); _m.compose(_p,_q,_s); im.setMatrixAt(k,_m); im.instanceMatrix.needsUpdate=true; if(col&&im.instanceColor){ im.setColorAt(k,col); im.instanceColor.needsUpdate=true; } } return true; }
function collapse(L){ L.dead=1; setInst(L,(p,q,s)=>{ s.y*=.15; },RUB); const p=new V3(L.x,1.5,-L.y), r=Math.max(L.wd,L.D)*.5; puff(p,0x9a8f7c,LITE?14:40,r*1.3,.4); puff(p,0x5a534a,LITE?8:20,r,.25); SFX.boom(); shake=Math.max(shake,cl(14/Math.max(5,p.distanceTo(player.pos)),0,.7));
  for(let i=0;i<(LITE?4:9);i++){ const b=box(R(.5,1.5),R(.3,.9),R(.5,1.5),pick([0x8d8674,0x9a958c,0x6e675c]),L.x+R(-1,1)*L.wd*.6,R(.15,.5),-L.y+R(-1,1)*L.D*.6); b.rotation.set(R(-.4,.4),R(0,3),R(-.4,.4)); scene.add(b); } smokers.push({x:L.x,z:-L.y,t:9,r:r*.6,c:0x6a645a}); if(FM) feed("A house came down","#ffc27a"); }
function burn(v){ v.dead=1; setInst(v,(p,q,s)=>{ s.y*=.8; },BURNT); smokers.push({x:v.gx,z:v.gz,t:26,r:1,c:0x1a1a1a}); const p=new V3(v.gx,1,v.gz); explode0(p,4.5,150); wreck(p,3.6,110); }
function flat(it,x,z,col,unblock){ it.dead=1; setInst(it,(p,q,s)=>{ s.set(.001,.001,.001); }); puff(new V3(x,2,z),col,LITE?6:14,5,.22); if(unblock){ const k=gi(x,z); if(k>=0&&!hcell[k]&&grid[k]===2) grid[k]=0; } }
function wreck(p,r,dmg){ for(const L of LOTS){ if(L.dead) continue; const d=hyp(L.x-p.x,-L.y-p.z), reach=r+Math.min(L.wd,L.D)/2; if(d<reach){ L.hp=(L.hp===undefined?520:L.hp)-dmg*(1-.5*d/reach); if(L.hp<=0) collapse(L); } }
  for(const v of VEH){ if(v.dead) continue; const d=hyp(v.gx-p.x,v.gz-p.z); if(d<r+1.5){ v.hp=(v.hp===undefined?130:v.hp)-dmg*.8*(1-.5*d/(r+1.5)); if(v.hp<=0) burn(v); } }
  if(PW){ for(const t of (PW.trees||[])) if(!t.dead&&hyp(t.x-p.x,-t.y-p.z)<r*.75) flat(t,t.x,-t.y,0x3f7d3a); for(const t of (PW.lamps||[])) if(!t.dead&&hyp(t.x-p.x,-t.y-p.z)<r*.7) flat(t,t.x,-t.y,0x5a5f66); }
  for(const t of PALMS) if(!t.dead&&hyp(t.x-p.x,-t.y-p.z)<r*.7) flat(t,t.x,-t.y,0x4a8a3f,true);
  if(FM){ for(const a of allies) if(!a.dead){ const d=hyp(a.g.position.x-p.x,a.g.position.z-p.z); if(d<r) a.hp-=dmg*.4*(1-d/r); } } for(const c of civs){ const d=hyp(c.g.position.x-p.x,c.g.position.z-p.z); if(d<40){ c.flee=R(6,10); c.yaw=Math.atan2(c.g.position.x-p.x,c.g.position.z-p.z); } } }
function chip(p,k){ if(p.y>7) return; const w=W(), dm=(w.dmg||30)*(w.pel?.35:1)*k; for(const v of VEH){ if(v.dead) continue; if(Math.abs(v.gx-p.x)<3.6&&Math.abs(v.gz-p.z)<3.6&&p.y<3&&hyp(v.gx-p.x,v.gz-p.z)<2.6){ v.hp=(v.hp===undefined?130:v.hp)-dm*.28; if(v.hp<=0) burn(v); return; } }
  for(const L of LOTS){ if(L.dead) continue; const dx=p.x-L.x, dz=p.z+L.y; if(Math.abs(dx)>9||Math.abs(dz)>9) continue; const a=dx*L.c-dz*L.s, b=dx*L.s+dz*L.c; if(Math.abs(a)<L.wd/2+.5&&Math.abs(b)<L.D/2+.5){ L.hp=(L.hp===undefined?520:L.hp)-dm*.12; if(L.hp<=0) collapse(L); return; } } }
const explode0=explode; explode=function(p,r,d,remote){ explode0(p,r,d,remote); try{ wreck(p,r,d||200); }catch(e){ console.warn(e); } };
function smokeUpdate(dt){ for(let i=smokers.length-1;i>=0;i--){ const s=smokers[i]; s.t-=dt; if(s.t<=0){ smokers.splice(i,1); continue; } if(Math.random()<dt*(LITE?3:7)) puff(new V3(s.x+R(-1,1)*s.r,R(.8,1.8),s.z+R(-1,1)*s.r),s.c,1,1.3,.38); } }
// ------------------------------------------------------------------ korido: narrow alleys between the houses, with washing lines
let korDone=false;
function buildKorido(){ if(korDone||typeof KOR==="undefined"||!KOR.length) return; korDone=true; const parts=[], CL=[0xd94a3a,0x3a6fd9,0xf2d23a,0xffffff,0x3aa85a,0xe07ab0,0xf08a2a];
  KOR.forEach((K,n)=>{ const c=Math.cos(K.r), s=Math.sin(K.r), wc=[0x9a958c,0x8a5a3a,0xa8a296,0x6f7a80][n%4], wg=new THREE.BoxGeometry(.22,2.3+(n%3)*.2,K.D-.4); wg.translate(-1.05,1.15+(n%3)*.1,0); wg.rotateY(K.r); wg.translate(K.x,0,-K.y); parts.push([wg,wc]); for(let b=-K.D/2+.2;b<=K.D/2-.2;b+=.25){ const x=K.x+c*-1.05-s*b, z=-(K.y+s*-1.05+c*b), k=gi(x,z); if(k>=0&&!hcell[k]&&grid[k]<2){ grid[k]=2; const q=ci(x,z); if(q>=0) cgrid[q]=1; } } if(LITE&&n%2) return; for(const f of [-.28,.22]){ const b=K.D*f, h=2.7+((n*7)%5)*.12, put=(g,la,lh)=>{ g.translate(la,lh,-b); g.rotateY(K.r); g.translate(K.x,0,-K.y); return g; };
      parts.push([put(new THREE.BoxGeometry(2.2,.02,.02),.15,h),0x222222]); for(let i=0;i<3;i++){ const wv=.3+((n+i)*13%4)*.06, hh=.42+((n*3+i)%3)*.12; parts.push([put(new THREE.BoxGeometry(wv,hh,.025),-.45+i*.62,h-hh/2-.02),CL[(n*3+i*5+(f>0?2:0))%CL.length]]); } } });
  if(parts.length){ const m=new THREE.Mesh(mergeParts(parts),new THREE.MeshStandardMaterial({vertexColors:true,roughness:.9,side:THREE.DoubleSide})); m.castShadow=!LITE; scene.add(m); } }
// ================================================================== v13
// ------------------------------------------------------------------ nobody stands inside somebody else
function sepAll(){ const B=[]; for(const a of allies) if(!a.dead) B.push(a.g.position); for(const z of zombies) if(z.fu&&!z.dead) B.push(z.m.position); if(MS.npc) B.push(MS.npcP);
  for(let i=0;i<B.length;i++){ const a=B[i]; for(let j=i+1;j<B.length;j++){ const b=B[j], dx=b.x-a.x, dz=b.z-a.z, d2=dx*dx+dz*dz; if(d2>1.0||d2<1e-6) continue; const d=Math.sqrt(d2), k=(1.0-d)*.5/d; moveWithCollision(a,-dx*k,-dz*k,.28); moveWithCollision(b,dx*k,dz*k,.28); }
    const dx=a.x-player.pos.x, dz=a.z-player.pos.z, d2=dx*dx+dz*dz; if(d2<.81&&d2>1e-6&&Math.abs(player.pos.y)<1.5){ const d=Math.sqrt(d2), k=(.9-d)/d; moveWithCollision(a,dx*k,dz*k,.28); } } }
// ------------------------------------------------------------------ enemies arrive in squads from different sides
function ringSpawn(cx,cz,n,d0,d1,o){ const sq=n<=2?n:cl(2+((n/4)|0),2,4), base=R(0,6.283); let made=0, left=n;
  for(let s=0;s<sq&&left>0;s++){ const cnt=Math.ceil(left/(sq-s)); let p=null; for(let t=0;t<14&&!p;t++){ const a=base+s*6.283/sq+R(-.45,.45), d=R(d0,d1), x=cx+Math.sin(a)*d, z=cz+Math.cos(a)*d, k=ci(x,z); if(k>=0&&!cgrid[k]&&FIELD0[k]>=0&&cellAt(x,z)===0) p=[x,z]; }
    if(!p) p=rndPoint(cx,cz,d0,d1); if(p) made+=group(p[0],p[1],cnt,0,6,o); left-=cnt; } return made; }
// ------------------------------------------------------------------ enemy tactics grow with the wave number
function tac(z){ const L=MS.wave, r=Math.random(); z.hp=100+L*7; z.acc=1+Math.min(L,10)*.05; z.role="rifle"; z.cov=L>=3;
  if(L>=6&&r<.14){ z.role="snipe"; z.rng=62; z.burst=1; } else if(L>=5&&r<.34){ z.role="rush"; z.rng=12; z.spd=5.9; } else if(L>=4&&r<.5){ z.role="gren"; z.gcd=R(3,6); } else if(L>=2&&r<.8) z.role="flank"; }
function eGren(p,tg){ const d=Math.max(6,tg.d), tt=d/13, m=grp(new THREE.Mesh(new THREE.SphereGeometry(.06,8,6),M(0x35452a,{roughness:.6}))); m.position.set(p.x,1.5,p.z); scene.add(m);
  const v=new V3((tg.x-p.x)/d*13,(0-1.5)/tt+.5*16*tt,(tg.z-p.z)/d*13); projectiles.push({m,v,grav:16,life:tt+1.1,kind:"hand"}); if(tg.k==="p") showMsg("GRENADE!",900); SFX.pin(); }
// ------------------------------------------------------------------ grenade types: frag, molotov, smoke (key T changes the type)
const GK=["frag","molotov","smoke"], GN={frag:"Frag",molotov:"Molotov",smoke:"Smoke"}, gcnt={molotov:2,smoke:2}, thrown=[], zonesF=[]; let gk=0;
function nextGk(){ gk=(gk+1)%GK.length; SFX.pin(); showMsg(GN[GK[gk]].toUpperCase()+" GRENADE",700); hud(); }
const thr0=throwGrenade; throwGrenade=function(){ const k=GK[gk]; if(k==="frag") return thr0(); if(paused||!running||!player.alive||gcnt[k]<=0||player.throwT>0||player.vault) return; gcnt[k]--; player.throwT=.45; SFX.pin(); noiseT=.3;
  const [o,d]=aimRay(), m=k==="molotov"?grp(cylZ(.035,.035,-.09,.09,0x2f6a3a,0,0,{roughness:.3}),cylZ(.014,.014,.09,.16,0x2f6a3a),box(.02,.02,.05,0xffa030,0,0,.19,{emissive:0xff7a10,emissiveIntensity:2})):grp(cylZ(.034,.034,-.07,.07,0x7d8790,0,0,{metalness:.5}),box(.02,.03,.02,0x333333,0,.03,.08));
  m.position.copy(o).addScaledVector(d,.5); m.position.y-=.15; scene.add(m); thrown.push({m,v:d.clone().multiplyScalar(15).add(new V3(0,5,0)),k,life:3}); hud(); };
function inSmoke(x,z){ for(const s of zonesF) if(s.k==="smoke"&&s.age>1&&hyp(s.x-x,s.z-z)<s.r) return true; return false; }
function smoked(ax,az,bx,bz){ if(!zonesF.length) return false; return inSmoke(ax,az)||inSmoke(bx,bz)||inSmoke((ax+bx)/2,(az+bz)/2)||inSmoke(ax*.75+bx*.25,az*.75+bz*.25)||inSmoke(ax*.25+bx*.75,az*.25+bz*.75); }
function grenUpdate(dt){ for(let i=thrown.length-1;i>=0;i--){ const t=thrown[i], pos=t.m.position, py0=pos.y; t.life-=dt; t.v.y-=16*dt; pos.addScaledVector(t.v,dt); t.m.rotation.x+=dt*9;
    if(t.life<=0||pos.y<=.1||solidAt(pos.x,pos.y,pos.z,py0)){ if(pos.y>.1) pos.addScaledVector(t.v,-dt); scene.remove(t.m); thrown.splice(i,1); const mol=t.k==="molotov"; zonesF.push({k:t.k,x:pos.x,z:pos.z,t:mol?8:17,r:mol?3.4:6.5,age:0,tick:0}); if(mol){ SFX.boom(); puff(new V3(pos.x,.5,pos.z),0xff8a1a,LITE?10:26,4,.3); } else noise(.5,.25,1800,300); } }
  for(let i=zonesF.length-1;i>=0;i--){ const s=zonesF[i]; s.t-=dt; s.age+=dt; if(s.t<=0){ zonesF.splice(i,1); continue; } const q=player.pos;
    if(s.k==="molotov"){ if(Math.random()<dt*(LITE?12:30)){ const a=R(0,6.283), d=Math.sqrt(Math.random())*s.r; puff(new V3(s.x+Math.sin(a)*d,R(.15,.9),s.z+Math.cos(a)*d),Math.random()<.6?0xff7a1a:0xffc23a,1,1.2,.26); }
      s.tick-=dt; if(s.tick<=0){ s.tick=.25; for(const z of zombies){ if(z.dead) continue; const zx=z.m.position.x-s.x, zz=z.m.position.z-s.z; if(zx*zx+zz*zz<s.r*s.r) damage(z,17,false,new V3(zx,0,zz)); } if(hyp(q.x-s.x,q.z-s.z)<s.r&&q.y<2.2) hurtPlayer(4); for(const a of allies) if(!a.dead&&hyp(a.g.position.x-s.x,a.g.position.z-s.z)<s.r) a.hp-=5; } }
    else if(Math.random()<dt*(LITE?5:11)){ const a=R(0,6.283), d=Math.sqrt(Math.random())*s.r*.8; puff(new V3(s.x+Math.sin(a)*d,R(.6,2.6),s.z+Math.cos(a)*d),0xc4c4c0,1,.7,LITE?1.1:1.4); } } }
addEventListener("keydown",e=>{ if(paused||(e.target&&e.target.tagName==="INPUT")) return; if(e.code==="KeyT") nextGk(); if(e.code==="KeyE") useKey(); });
// ------------------------------------------------------------------ mounted guns (both modes): walk up, press E
const MNT={key:"mnt",name:"Mounted .50 cal",mag:200,res0:0,rate:.095,reload:99,auto:true,muzzle:-1.3,zoom:50,dmg:72,hip:.012,ads:.006,rv:.004,rh:.003,range:220,sy:.1,ammo:200,res:0}, mounts=[]; let onM=null, savedW=null, savedI=0, mPlaced=false;
function mGun(fp){ const DK=0x15171a, g=grp(box(.11,.13,.62,DK,0,0,-.45),cylZ(.022,.022,-.76,-1.3,DK,.01,0),cylZ(.034,.034,-.76,-.98,0x2a2c30,.01,0),box(.2,.16,.2,0x4a5a2a,-.16,-.02,-.5),box(.03,.12,.03,DK,.07,-.02,-.12),box(.03,.12,.03,DK,-.07,-.02,-.12),box(.17,.03,.03,DK,0,-.08,-.12),box(.012,.05,.012,DK,0,.09,-.74),box(.03,.045,.012,DK,0,.09,-.2)); if(fp) g.traverse(o=>{ o.castShadow=false; }); return g; }
function mkMount(x,z){ const g=new THREE.Group(), DK=0x2a2c30; for(let i=0;i<3;i++){ const l=box(.05,1.15,.05,DK,0,.5,0), h=new THREE.Group(); l.position.set(0,.5,.34); l.rotation.x=.55; h.add(l); h.rotation.y=i*2.094; g.add(h); } g.add(box(.09,.22,.09,DK,0,1.02,0));
  const pv=new THREE.Group(); pv.position.y=1.2; const gun=mGun(false); gun.position.z=.4; pv.add(gun); g.add(pv); const mk=new THREE.Mesh(new THREE.ConeGeometry(.12,.26,4),new THREE.MeshBasicMaterial({color:0xffd84a})); mk.rotation.x=Math.PI; mk.position.y=2.3; g.add(mk);
  g.position.set(x,0,z); scene.add(g); const M2={g,pv,x,z,ammo:200}; mounts.push(M2); return M2; }
function clearMounts(){ if(onM) leaveM(); for(const m of mounts) scene.remove(m.g); mounts.length=0; mPlaced=false; }
function enterM(M2){ buildGuns(); if(!MNT.model){ MNT.model=mGun(true); MNT.model.position.set(0,-.05,.05); MNT.model.visible=false; rig.add(MNT.model); allM.push(MNT.model); }
  allM.forEach(m=>m.visible=false); onM=M2; savedW=WEAPONS.slice(); savedI=wi; MNT.ammo=M2.ammo; WEAPONS.length=0; WEAPONS.push(MNT); wi=0; reloadT=0; setWeapon(0); M2.pv.visible=false; player.crouch=false; showMsg("MOUNTED GUN — "+(TOUCH?"tap USE":"press E")+" to leave",1600); hud(); }
function leaveM(){ const M2=onM; if(!M2) return; M2.ammo=MNT.ammo; M2.pv.visible=true; onM=null; WEAPONS.length=0; savedW.forEach(w=>WEAPONS.push(w)); allM.forEach(m=>m.visible=false); wi=0; setWeapon(Math.min(savedI,WEAPONS.length-1)); hud(); }
function nearM(){ let b=null,bd=2.3; for(const m of mounts){ const d=hyp(m.x-player.pos.x,m.z-player.pos.z); if(d<bd&&player.pos.y<1.5){ bd=d; b=m; } } return b; }
function useKey(){ if(!running||!player.alive) return; if(onM){ leaveM(); return; } const m=nearM(); if(m) enterM(m); }
let hintM=false;
function mountUpdate(){ const q=player.pos; if(!mPlaced&&running&&time>1.5){ mPlaced=true; for(let i=0;i<(LITE?3:5);i++){ const p=rndPoint(q.x,q.z,i?18:7,i?75:14); if(p) mkMount(p[0],p[1]); } }
  if(onM){ if(!player.alive||!running){ leaveM(); return; } q.x=onM.x+Math.sin(player.yaw)*.62; q.z=onM.z+Math.cos(player.yaw)*.62; q.y=0; onM.g.rotation.y=0; if(!FM){ const r=rec*.12; player.pitch-=r; rec-=r; bloom=Math.max(0,bloom-.05); } }
  else for(const m of mounts) m.pv.rotation.y+=.003;
  const n=!onM&&!!nearM(); if(n!==hintM||(n&&!$("hint").textContent)){ hintM=n; if(n) $("hint").textContent=(TOUCH?"Tap USE":"Press E")+": mounted gun"; else if(/mounted gun/.test($("hint").textContent)) $("hint").textContent=""; }
  if(TOUCH){ const b=$("tUse"); if(b) b.style.display=(n||onM)?"block":"none"; } }
if(TOUCH){ $("touch").insertAdjacentHTML("beforeend",'<div class="tb" id="tUse" style="left:50%;margin-left:-34px;bottom:120px;width:68px;height:44px;line-height:44px;border-radius:10px;display:none">USE</div><div class="tb" id="tGk" style="left:50%;margin-left:-34px;bottom:44px;width:68px;height:30px;line-height:30px;border-radius:8px;font-size:10px">GREN TYPE</div>');
  $("tUse").addEventListener("touchstart",e=>{ e.preventDefault(); e.stopPropagation(); useKey(); },{passive:false}); $("tGk").addEventListener("touchstart",e=>{ e.preventDefault(); e.stopPropagation(); nextGk(); },{passive:false}); }
// ------------------------------------------------------------------ zombies: new sizes, and they throw things after wave 5
ZT.runt={hp:38,spd:4.6,dmg:6,reach:1.0,sc:.62,skin:[0x7a8a5c,0x6b7d5c],push:1,cd:.45,aim:.75};
ZT.lanky={hp:190,spd:2.5,dmg:16,reach:1.7,sc:1.32,skin:[0x5c6a7a,0x4d6650],push:4};
ZT.titan={hp:4200,spd:1.1,dmg:48,reach:3.3,sc:2.9,skin:[0x3a4048],model:"brute",push:20,cd:1.3};
RIG.runt=["woman","man"]; RIG.lanky=["man","woman"]; RIG.titan=["brute"]; RIG_TINT.runt=[0xe8e0c8,0xd0e0d0]; RIG_TINT.lanky=[0xc8d0e0,0xd8d8c8]; RIG_TINT.titan=[0x8a90a0];
const wl0=waveList; waveList=function(n){ const L=wl0(n); for(let i=0;i<L.length;i++) if(L[i]==="walker"){ const r=Math.random(); if(n>=2&&r<.16) L[i]="runt"; else if(n>=3&&r<.3) L[i]="lanky"; } if(n>=6&&n%3===0) L.push("titan"); return L; };
let thrT=0; const rockG=new THREE.DodecahedronGeometry(.13,0);
function zThrow(dt){ if(FM||wave<=5||!player.alive) return; thrT-=dt; if(thrT>0) return; thrT=.35; const q=player.pos; let c=0;
  for(const z of zombies){ if(z.dead||z.fu||z.T.beast||z.T.low||z.type==="spitter") continue; z.thr=(z.thr===undefined?R(2,8):z.thr)-.35; if(z.thr>0) continue; const p=z.m.position, dx=q.x-p.x, dz=q.z-p.z, d=hyp(dx,dz);
    if(d<7||d>24||!clearLine(p.x,p.z,q.x,q.z)){ z.thr=1; continue; } z.thr=R(4.5,9)-Math.min(2.5,(wave-5)*.3); const h=1.5*z.sc, s=new THREE.Mesh(rockG,M(0x6a665e,{roughness:.95})); s.scale.setScalar(Math.sqrt(z.sc)); s.position.set(p.x,h,p.z); scene.add(s);
    const tt=d/14, v=new V3(dx/d*14,(q.y+player.eye-h)/tt+.5*9*tt,dz/d*14); projectiles.push({m:s,v,grav:9,life:4,kind:"spit"}); if(++c>=2) break; } }
// ------------------------------------------------------------------ domination: capture points A, B and C
const DOM={P:[],sa:0,sb:0,t:0,gT:0}, DOMW=90;
function domClear(){ for(const P of DOM.P) if(P.beam) scene.remove(P.beam); DOM.P.length=0; }
function domNew(){ const q=player.pos, a=rndPoint(q.x,q.z,14,28), b=rndPoint(q.x,q.z,52,82); let c=null; if(a&&b) for(let i=0;i<30&&!c;i++){ const p=rndPoint(b[0],b[1],36,64); if(p&&hyp(p[0]-a[0],p[1]-a[1])>34&&hyp(p[0]-q.x,p[1]-q.z)>30) c=p; } if(!a||!b||!c) return false;
  domClear(); [a,b,c].forEach((p,i)=>DOM.P.push({n:"ABC"[i],x:p[0],z:p[1],o:i===1?-1:0,c:i===1?-1:0,beam:beamMesh(i===1?0xe0443a:0xffffff,p[0],p[1])})); DOM.sa=DOM.sb=0; DOM.t=0; DOM.gT=0; MS.x=a[0]; MS.z=a[1]; MS.fx=a[0]; MS.fz=a[1]; MS.spT=9; group(b[0],b[1],LITE?3:5,1,8,{guard:true}); return true; }
function domUpdate(dt){ const q=player.pos; let mine=0,theirs=0,nb=null,nd=1e9;
  for(const P of DOM.P){ let f=0,e=0; if(player.alive&&hyp(q.x-P.x,q.z-P.z)<7.5) f++; for(const a of allies) if(!a.dead&&hyp(a.g.position.x-P.x,a.g.position.z-P.z)<7.5) f++; for(const z of zombies) if(!z.dead&&z.fu&&hyp(z.m.position.x-P.x,z.m.position.z-P.z)<7.5) e++;
    if(f&&!e) P.c=Math.min(1,P.c+dt/5); else if(e&&!f) P.c=Math.max(-1,P.c-dt/7); const o=P.c>=1?1:P.c<=-1?-1:(P.o===1&&P.c>0?1:P.o===-1&&P.c<0?-1:0);
    if(o!==P.o){ P.o=o; scene.remove(P.beam); P.beam=beamMesh(o>0?0x3d8bff:o<0?0xe0443a:0xffffff,P.x,P.z); if(o){ SFX.pick(); showMsg(o>0?"POINT "+P.n+" CAPTURED":"POINT "+P.n+" LOST",1500); feed("Point "+P.n+(o>0?" captured":" lost"),o>0?"#6fc3ff":"#ff6a5a"); } }
    if(P.o>0) mine++; else { if(P.o<0) theirs++; const d=hyp(q.x-P.x,q.z-P.z); if(d<nd){ nd=d; nb=P; } } }
  if(nb){ MS.x=nb.x; MS.z=nb.z; DOM.nn=nb.n; } DOM.t+=dt; if(DOM.t>=1){ DOM.t-=1; DOM.sa+=mine; DOM.sb+=theirs; }
  DOM.gT-=dt; if(DOM.gT<=0){ DOM.gT=14; const c=DOM.P.filter(P=>P.o>=0), P=c.length?pick(c):pick(DOM.P); MS.fx=P.x; MS.fz=P.z; fobjT=0; }
  MS.spT-=dt; if(MS.spT<=0){ MS.spT=R(8,11); ringSpawn(MS.fx,MS.fz,LITE?2:3,30,52,{goal:"obj"}); }
  if(DOM.sa>=DOMW){ domClear(); misEnd(true,"DOMINATION WON"); return ""; } if(DOM.sb>=DOMW){ domClear(); misEnd(false,"DOMINATION LOST"); return ""; }
  return "DOMINATION: stand on a point to capture it. First to "+DOMW+" wins."; }
// ------------------------------------------------------------------ name tags over squad-mates and capture points
const TG=[]; { const s3=document.createElement("style"); s3.textContent=".ftag{position:absolute;left:0;top:0;transform:translate(-50%,-50%);font-size:13px;font-weight:bold;text-shadow:0 1px 3px #000,0 0 2px #000;pointer-events:none;white-space:nowrap;color:#6fc3ff}.ftag.pt{width:30px;height:30px;line-height:30px;text-align:center;border-radius:50%;border:2px solid #fff;color:#fff;font-size:16px;background:rgba(120,120,120,.75)}.ftag.pt.b{background:rgba(40,110,230,.85)}.ftag.pt.r{background:rgba(215,55,45,.85)}body.touch .ftag{font-size:10px}#fabc{display:block;margin-top:5px;letter-spacing:0}#fabc b{display:inline-block;width:22px;height:22px;line-height:22px;margin:0 5px;border-radius:50%;border:2px solid #fff;font-size:13px;background:#777}#fabc b.b{background:#2a6ee0}#fabc b.r{background:#d7372d}"; document.head.appendChild(s3); }
function tags(){ let n=0; const put=(x,y,z,txt,cls)=>{ _pv.set(x,y,z).project(camera); if(_pv.z>=1||Math.abs(_pv.x)>1.02||Math.abs(_pv.y)>1.02) return; let e=TG[n]; if(!e){ e=TG[n]=document.createElement("div"); $("hud").appendChild(e); } n++; e.style.display="block"; e.style.left=((_pv.x*.5+.5)*innerWidth)+"px"; e.style.top=((-_pv.y*.5+.5)*innerHeight)+"px"; if(e._t!==txt){ e.textContent=txt; e._t=txt; } if(e._c!==cls){ e.className=cls; e._c=cls; } };
  if(FM&&hudOn&&!cine){ for(const a of allies) if(!a.dead) put(a.g.position.x,2.5,a.g.position.z,a.name,"ftag"); if(MS.st&&MS.k==="dom") for(const P of DOM.P) put(P.x,3.4,P.z,P.n,"ftag pt "+(P.o>0?"b":P.o<0?"r":"n")); }
  for(;n<TG.length;n++) if(TG[n].style.display!=="none") TG[n].style.display="none"; }
// ------------------------------------------------------------------ Geto map: yard walls of block and tin close every lot, so only the footpaths stay open
let getoDone=false;
function buildGeto(){ if(getoDone||typeof GETO==="undefined"||!GETO) return; getoDone=true; const parts=[], WC=[0x6f6c66,0x66625b,0x5a3a26,0x62666b,0x4a5f70,0x77736b,0x55685a,0x6e4c30,0x7d786e,0x53575c];
  LOTS.forEach((L,n)=>{ const h=1.9+((n*7)%5)*.17, col=WC[(n*3+((n/7)|0))%WC.length], T=.16, put=(g,x,z)=>{ g.translate(x,h/2,z); g.rotateY(L.r); g.translate(L.x,0,-L.y); parts.push([g,col]); };
    put(new THREE.BoxGeometry(L.wd,h,T),0,L.D/2-T/2); put(new THREE.BoxGeometry(L.wd,h,T),0,-L.D/2+T/2); put(new THREE.BoxGeometry(T,h,L.D),L.wd/2-T/2,0); put(new THREE.BoxGeometry(T,h,L.D),-L.wd/2+T/2,0);
    if(!LITE||n%2===0){ const dg=new THREE.BoxGeometry(.85,1.75,.06), s=(n%2?1:-1); dg.translate(((n%3)-1)*L.wd*.22,.875,s*(L.D/2+.02)); dg.rotateY(L.r); dg.translate(L.x,0,-L.y); parts.push([dg,[0x2c4f7a,0x7a2c2c,0x2f5f3a,0x4a3a2a][n%4]]); } });
  if(parts.length){ const m=new THREE.Mesh(mergeParts(parts),new THREE.MeshStandardMaterial({vertexColors:true,roughness:.95})); m.castShadow=!LITE; m.receiveShadow=true; scene.add(m); } }
// ------------------------------------------------------------------ start / stop of the mode
const TLN=[]; function relabel(on){ const tl=$("tl"); if(!TLN.length) for(const n of tl.childNodes) if(n.nodeType===3) TLN.push([n,n.nodeValue]); for(const [n,v] of TLN){ n.nodeValue=on?v.replace("WAVE","SIDE").replace("ZOMBIES","ENEMIES"):v; } }
function fClear(){ for(const a of allies) freeBody(a.g); allies.length=0; domClear(); if(MS.beam){ scene.remove(MS.beam); MS.beam=null; } if(MS.truck){ scene.remove(MS.truck.g); MS.truck=null; } if(MS.npc){ freeBody(MS.npc); MS.npc=null; } MS.st=0; MS.fx=null; MS.n=0; MS.done=0; MS.failed=0; MS.t=5; MS.wave=0; MS.wOn=false; MS.lost=0; MS.txt=""; feedL.length=0; drawFeed(); }
const reset0=resetGame; resetGame=function(){ clearMounts(); gcnt.molotov=2; gcnt.smoke=2; gk=0; for(const tq of thrown) scene.remove(tq.m); thrown.length=0; zonesF.length=0; thrT=0; if(built) useList(ZW); reset0(); buildKorido(); buildGeto(); const want=modeS.value==="f"&&!!WEAPONS[0].model; fClear();
  if(want){ buildGuns(); FM=true; side=sideS.value; for(const k in FW){ const w=FW[k]; w.ammo=w.mag; w.res=w.res0; if(w.sel) w.auto=true; } useList(SIDES[side].load.map(k=>FW[k])); setWeapon(side==="civ"?0:WEAPONS.length-1>1?2:1); player.gren=2;
    if(buddy){ scene.remove(buddy); buddy=null; } needA=side==="civ"?1:2; relabel(true); $("fcomp").style.display="block"; $("fscore").style.display="block"; bloom=rec=0; hud(); }
  else { FM=false; relabel(false); $("fcomp").style.display="none"; $("fscore").style.display="none"; $("fobj").style.display="none"; $("ammo").style.color=""; $("cross").style.setProperty("--g","0px"); $("mis").textContent=""; } };
// ------------------------------------------------------------------ every frame
const upd0=update; update=function(dt){ const q=player.pos;
  if(FM){ waveT=99; groanT=99; MIS.t=99; const r=rec*Math.min(1,dt*7); player.pitch-=r; rec-=r; bloom=Math.max(0,bloom-dt*(fire.held?1.2:4.5));
    const w=W(), hold=scoped&&(keys.ShiftLeft||keys.ShiftRight)&&breath>0; breath=cl(breath+(hold?-dt:dt*.6),0,4); swT+=dt; const A=scoped?(w.scope?(w.zoom<12?.0022:.0011):.0005)*(hold?.12:1)*(player.crouch?.6:1):0, nx=Math.sin(swT*1.13)*A, ny=Math.sin(swT*1.71+1)*A*.8; player.yaw+=nx-swx; player.pitch+=ny-swy; swx=nx; swy=ny;
    if(player.alive&&time-lastHurt>6&&player.hp<100){ player.hp=Math.min(100,player.hp+7*dt); if((time*4|0)!==((time-dt)*4|0)) hud(); } }
  upd0(dt);
  moveV=hyp(q.x-lastPx,q.z-lastPz)/Math.max(dt,.001); lastPx=q.x; lastPz=q.z;
  try{ civUpdate(dt); smokeUpdate(dt); grenUpdate(dt); mountUpdate(); zThrow(dt); tags(); }catch(e){ console.warn(e); }
  if(!FM) return;
  const w=W(); adsK+=((scoped?1:0)-adsK)*Math.min(1,dt*13);
  if(adsK>.01&&!w.scope){ const k=adsK, sy=w.sy||.06; rig.position.x+=(-(w.sx||0)-rig.position.x)*k; rig.position.y+=(-sy-rig.position.y)*k; rig.position.z+=((w.az===undefined?-.2:w.az)+player.kick*.02-rig.position.z)*k; rig.rotation.y+=(0-rig.rotation.y)*k; rig.rotation.x+=(player.kick*.012-rig.rotation.x)*k*(reloadT>0?0:1); rig.rotation.z*=(1-k); }
  if(FW.m4.dot) FW.m4.dot.visible=(w===FW.m4||w.key==="m4")&&adsK>.8&&reloadT<=0; window.FWD=FW; const sp=((scoped?w.ads:w.hip)*(1+bloom)+(scoped?0:moveV*.0035))*(player.crouch?.7:1); $("cross").style.setProperty("--g",Math.round(sp*innerHeight*.75)+"px"); if(scoped&&!w.scope&&!w.keepX&&hudOn) $("cross").style.display=adsK>.6?"none":"block";
  for(const z of zombies) if(z.fu&&z.dead){ const k=Math.min(1,z.dt/.5); z.m.rotation.y=z.fall+Math.PI; z.m.rotation.x=-k*1.5; z.m.position.y=k*.12-(z.dt>6?(z.dt-6)*.5:0); if(z.m.userData.cur!=="idle") uPlay(z.m,"idle"); }
  try{ alliesUpdate(dt); sepAll(); misUpdateF(dt); compass(); hud2(dt); }catch(e){ console.warn(e); }
  if(dirO>0){ dirO=Math.max(0,dirO-dt*.9); const e=$("fdir"); e.style.opacity=dirO; e.style.transform="rotate("+dirA+"rad)"; }
  if((time*2|0)!==((time-dt)*2|0)) drawFeed(); };
const st2=document.createElement("style"); st2.textContent="body:not(.touch) #mini{left:14px;right:auto;top:14px;width:168px;height:168px;border-radius:50%;border:2px solid rgba(255,255,255,.65);box-shadow:0 0 12px rgba(0,0,0,.6)}"+
 "body:not(.touch) #tl{top:196px;background:rgba(0,0,0,.28);font-size:14px;line-height:1.45}body:not(.touch) #tl b{font-size:16px}"+
 "body:not(.touch) #bl{background:none;font-size:0;width:250px;bottom:18px;left:20px;display:flex;align-items:flex-end;gap:10px}body:not(.touch) #hpnum{font-size:34px;font-weight:bold;line-height:.9;text-shadow:0 2px 5px #000}body:not(.touch) #hpbar{flex:1;height:6px;margin:0 0 6px;background:rgba(255,255,255,.22);border-radius:0}body:not(.touch) #hpfill{background:#fff!important}"+
 "body:not(.touch) #br{background:linear-gradient(90deg,rgba(0,0,0,0),rgba(0,0,0,.55));padding:8px 14px 8px 40px;border-radius:0;right:0;bottom:14px}body:not(.touch) #ammo{font-size:32px;display:inline-block;vertical-align:middle}body:not(.touch) #gicon{display:inline-block;vertical-align:middle;margin-right:12px}body.touch #gicon{display:none}"+
 "body:not(.touch) #wlist{top:auto;bottom:112px;background:none;font-size:12px;text-shadow:0 1px 3px #000}body:not(.touch) #ffeed{top:16px;right:16px;font-size:14px}"+
 "#fscore{position:absolute;left:50%;top:6px;transform:translateX(-50%);display:none;text-align:center;font-weight:bold;text-shadow:0 2px 5px #000;white-space:nowrap}#fscore .n{font-size:30px;vertical-align:middle;margin:0 12px}#fscore .t{display:inline-block;vertical-align:middle;font-size:13px;letter-spacing:2px}#fscore .bar{display:block;width:200px;height:4px;margin-top:3px;background:#e0443a}#fscore .bar i{display:block;height:100%;background:#3d8bff}body.touch #fscore{transform:translateX(-50%) scale(.62);transform-origin:top center;top:82px}"+
 "body:not(.touch) #fcomp{top:56px}"+
 "#fobj{position:absolute;left:0;top:0;display:none;text-align:center;font-size:12px;font-weight:bold;text-shadow:0 1px 4px #000;transform:translate(-50%,-50%);pointer-events:none}#fobj u{display:block;width:26px;height:26px;margin:3px auto;background:#e0443a;border:2px solid #fff;transform:rotate(45deg);text-decoration:none}#fobj.me u{background:#3d8bff}#fobj s{display:block;text-decoration:none;background:rgba(0,0,0,.55);padding:1px 6px}";
document.head.appendChild(st2);
$("hud").insertAdjacentHTML("beforeend",'<div id="fscore"><span class="n" id="fsA" style="color:#6fc3ff">0</span><span class="t"><span id="fsT">LAVIL</span><span class="bar"><i id="fsB"></i></span><span id="fabc"></span></span><span class="n" id="fsE" style="color:#ff6a5a">0</span></div><div id="fobj"><s id="foT"></s><u></u><span id="foD"></span></div>');
$("ammo").insertAdjacentHTML("beforebegin",'<svg id="gicon" viewBox="0 0 120 40" width="96" height="32"><path fill="#fff" d="M2 14h22l4-4h44v-3h8v3h14v4h22v4H96v3H74l-4 4-6 12h-10l4-14H40l-3 8h-9l2-9H2z"/></svg>');
const _pv=new V3(); let hudT=0;
function objXZ(){ if(!MS.st) return null; const two=MS.st===2&&(MS.k==="hostage"||(MS.k==="escort"&&!MS.atk)); if(two) return [MS.ex,MS.ez]; if(MS.k==="escort"&&MS.truck) return [MS.truck.x,MS.truck.z]; return [MS.x,MS.z]; }
function hud2(dt){ const o=objXZ(), e=$("fobj"); if(o&&hudOn){ _pv.set(o[0],2.6,o[1]).project(camera); if(_pv.z<1){ e.style.display="block"; e.style.left=cl((_pv.x*.5+.5)*innerWidth,40,innerWidth-40)+"px"; e.style.top=cl((-_pv.y*.5+.5)*innerHeight,90,innerHeight-120)+"px"; } else e.style.display="none"; } else e.style.display="none";
  hudT-=dt; if(hudT>0) return; hudT=.25; const dm=MS.st&&MS.k==="dom", a=dm?DOM.sa:kills*10+MS.done*50, b=dm?DOM.sb:MS.lost*10+MS.failed*50; $("fabc").style.display=dm?"block":"none"; if(dm) $("fabc").innerHTML=DOM.P.map(P=>'<b class="'+(P.o>0?"b":P.o<0?"r":"")+'">'+P.n+"</b>").join(""); $("fsA").textContent=a; $("fsE").textContent=b; $("fsB").style.width=(a+b?Math.round(a/(a+b)*100):50)+"%"; $("fsT").textContent=MS.st?(dm?"DOMINATION":MS.k==="zone"?(MS.atk?"TAKE THE POSITION":"HOLD THE POSITION"):MS.k==="escort"?(MS.atk?"STOP THE CARGO":"ESCORT THE CARGO"):"SAVE THE HOSTAGE"):(MS.wOn?"WAVE "+MS.wave:"LAVIL");
  if(o){ $("foT").textContent=dm?"CAPTURE "+(DOM.nn||""):MS.k==="zone"?(MS.atk?"ATTACK":"DEFEND"):MS.k==="escort"?"CARGO":(MS.st===2?"SAFE POINT":"HOSTAGE"); $("foD").textContent=Math.round(hyp(o[0]-player.pos.x,o[1]-player.pos.z))+" m"; e.className=(MS.atk&&MS.k!=="hostage")?"":"me"; } }
window.FAC={mkMount,mounts,MS,FW,SIDES,allies,civs,KOR:typeof KOR==="undefined"?[]:KOR,wreck,spawnE,misNew,misEnd,get on(){return FM;},get side(){return side;},smokers};
})();
