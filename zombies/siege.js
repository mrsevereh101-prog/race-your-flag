"use strict";
// Ayiti Zombies v15 add-on "Syej": bigger hordes and panic, bigger explosions and fuel barrels, long-sleeve arms with gloves,
// a shop break after each wave (upgrades, barricades, mounted guns, landmines), and online modes (survival, team deathmatch, free for all).
(()=>{
const V=THREE.Vector3, hyp=Math.hypot, cl=(v,a,b)=>Math.max(a,Math.min(b,v));
const FACON=()=>!!(window.FAC&&FAC.on);
const S={money:0,brk:false,brkWave:0,brkT:0,cliT:-9,cliN:0,sendT:0,build:-1,inv:{bar:0,mine:0,gun:0},rush:0,rushWave:0,waveN:0,hbT:0,scrT:6,behT:0,hudT:0,noUp:false,nid:1,zoneT:0};
const PV={on:false,mode:"s",team:0,name:"",k:0,d:0,players:new Map(),lastBy:"",lastT:-99,over:0,overTxt:"",stT:0,chkT:0,feed:[]};
window.ZRUSH=1;
const TARGET={t:20,f:15};

// ------------------------------------------------------------------ page parts
const css=document.createElement("style"); css.textContent=
"#shop{position:absolute;right:14px;top:14px;width:340px;max-width:92vw;background:rgba(8,10,14,.82);border:1px solid rgba(255,216,74,.6);border-radius:8px;padding:8px 12px;font-size:14px;display:none;pointer-events:auto;z-index:5}"+
"#shop h3{margin:0 0 4px;font-size:16px;color:#ffd84a;display:flex;justify-content:space-between}#shop .it{display:flex;justify-content:space-between;padding:3px 6px;border-radius:4px;margin:1px 0;background:rgba(255,255,255,.06);cursor:pointer}"+
"#shop .it.no{opacity:.45}#shop .it b{color:#8f8}#shop #shGo{margin-top:5px;text-align:center;background:rgba(216,58,42,.75);font-weight:bold;padding:5px;border-radius:5px;cursor:pointer}"+
"body.touch #shop{right:auto;left:8px;top:72px;font-size:12px;width:285px;padding:5px 9px}body.touch #shop .it{padding:4px 6px}"+
"#sgi{position:absolute;left:14px;bottom:76px;font-size:14px;background:rgba(0,0,0,.55);padding:5px 10px;border-radius:6px}#sgi b{color:#8f8}body.touch #sgi{left:8px;bottom:6px;font-size:11px;padding:3px 7px}"+
"#panic{position:absolute;inset:0;pointer-events:none;opacity:0;background:radial-gradient(ellipse at center,rgba(120,0,0,0) 35%,rgba(150,0,0,.85) 100%)}#bflash{position:absolute;inset:0;pointer-events:none;opacity:0;background:#fff4d8}"+
"#pvs{position:absolute;left:50%;top:10px;transform:translateX(-50%);font-size:18px;font-weight:bold;background:rgba(0,0,0,.6);padding:5px 14px;border-radius:6px;display:none;white-space:nowrap}body.touch #pvs{top:84px;font-size:13px}"+
"#pvf{position:absolute;right:14px;top:120px;font-size:13px;text-align:right;text-shadow:0 1px 3px #000;line-height:1.5}body.touch #pvf{top:112px;font-size:11px}"+
"#tBuild{right:262px;bottom:104px;width:54px;height:54px;font-size:10px}#tPlace{right:330px;bottom:34px;width:54px;height:54px;font-size:10px}";
document.head.appendChild(css);
$("hud").insertAdjacentHTML("beforeend",'<div id="panic"></div><div id="bflash"></div><div id="sgi"></div><div id="pvs"></div><div id="pvf"></div><div id="shop"></div>');
$("onl").insertAdjacentHTML("beforeend",'<div style="margin-top:8px;font-size:14px">Online mode <select id="omode" style="font-size:14px;padding:3px"><option value="s">Survival: fight the waves together</option><option value="t">Team deathmatch: Red against Blue</option><option value="f">Free for all: everyone for themselves</option></select>'+
 '<span id="teamW" style="display:none"> &nbsp; Team <select id="oteam" style="font-size:14px;padding:3px"><option value="0">Red</option><option value="1">Blue</option></select></span> &nbsp; Name <input type="text" id="pname" maxlength="10" style="width:96px;text-transform:none"></div>');
const omode=$("omode"), oteam=$("oteam"), pname=$("pname");
if(/^[stf]$/.test(Q.get("omode")||"")) omode.value=Q.get("omode"); if(Q.get("team")==="1") oteam.value="1";
try{ pname.value=Q.get("name")||localStorage.getItem("az_name")||""; }catch(e){}
const mSync=()=>{ $("teamW").style.display=omode.value==="t"?"":"none"; }; omode.onchange=mSync; mSync();
$("keys").insertAdjacentHTML("beforeend",'<br>After each wave: a short break with a shop (keys 1 to 8 buy, Enter starts the next wave) &nbsp;&middot;&nbsp; Q choose what to build &nbsp;&middot;&nbsp; F place it (barricade, landmine, mounted gun) &nbsp;&middot;&nbsp; Shoot the red barrels');
$("tkeys").insertAdjacentHTML("beforeend",'<br>After each wave: tap the shop to buy &nbsp;&middot;&nbsp; BUILD chooses, PLACE puts a barricade, a landmine or a mounted gun in front of you');

// ------------------------------------------------------------------ sounds
function siren(){ for(let i=0;i<4;i++) setTimeout(()=>{ tone(.45,.11,620,940,"sawtooth"); setTimeout(()=>tone(.45,.11,940,620,"sawtooth"),450); },i*900); }
function scream(v){ const f=R(650,1050); tone(R(.5,.9),v||.05,f,f*R(.55,.8),"sawtooth"); setTimeout(()=>tone(.35,(v||.05)*.7,f*1.1,f*.6,"triangle"),120); }
function heart(){ tone(.09,.5,72,40,"sine"); setTimeout(()=>tone(.1,.38,64,36,"sine"),170); }
function cash(){ tone(.07,.14,900,1300,"square"); setTimeout(()=>tone(.09,.14,1300,1900,"square"),70); }

// ------------------------------------------------------------------ arms: long sleeves and gloves
let armsDone=false; const SLEEVE=new THREE.Color(0x2a3423).convertSRGBToLinear(), SLEEVE2=new THREE.Color(0x1c2417).convertSRGBToLinear(), GLOVE=new THREE.Color(0x0c0c0d).convertSRGBToLinear(), CUFF=new THREE.Color(0x15180f).convertSRGBToLinear();
function styleArms(){ if(armsDone||!handsG.children.length) return; armsDone=true;
  const gm=new THREE.MeshStandardMaterial({color:0x0c0c0d,roughness:.92,metalness:0,envMapIntensity:.15});
  handsG.children.slice().forEach(o=>{ if(!o.isMesh) return; const arm=/skin|arm/i.test(o.name); o.name+=arm?"_sleeve":"_glove"; if(!arm){ o.material=gm; return; }
    // one mesh holds the forearm and the hand: paint the hand as a glove and the forearm as a thick cloth sleeve, with a cuff between them
    const g=o.geometry, p=g.attributes.position, n=p.count, c=new V(), v=new V(); for(let i=0;i<n;i++) c.add(v.fromBufferAttribute(p,i)); c.multiplyScalar(1/n);
    let ax=new V(0,0,-1); for(let it=0;it<24;it++){ const s=new V(); for(let i=0;i<n;i++){ v.fromBufferAttribute(p,i).sub(c); s.addScaledVector(v,v.dot(ax)); } if(s.lengthSq()<1e-12) break; ax=s.normalize(); } if(ax.z>0) ax.negate();
    let lo=1e9,hi=-1e9; for(let i=0;i<n;i++){ const t=v.fromBufferAttribute(p,i).sub(c).dot(ax); lo=Math.min(lo,t); hi=Math.max(hi,t); }
    const wrist=hi-.215, col=new Float32Array(n*3), tmp=new THREE.Color();
    for(let i=0;i<n;i++){ v.fromBufferAttribute(p,i).sub(c); const t=v.dot(ax), rad=v.clone().addScaledVector(ax,-t), rl=rad.length()||1;
      if(t<wrist){ const cuff=t>wrist-.03, k=(cuff?.014:.009)+.0035*Math.sin(t*70+rad.x*40); p.setXYZ(i,p.getX(i)+rad.x/rl*k,p.getY(i)+rad.y/rl*k,p.getZ(i)+rad.z/rl*k); tmp.copy(cuff?CUFF:SLEEVE).lerp(SLEEVE2,cuff?0:.5+.5*Math.sin(t*70+rad.x*40)); }
      else tmp.copy(GLOVE); col[i*3]=tmp.r; col[i*3+1]=tmp.g; col[i*3+2]=tmp.b; }
    p.needsUpdate=true; g.setAttribute("color",new THREE.BufferAttribute(col,3));
    // smooth shading: one normal for all the corners that share a point
    g.computeVertexNormals(); const nm=g.attributes.normal, acc=new Map(); for(let i=0;i<n;i++){ const k=Math.round(p.getX(i)*2e3)+","+Math.round(p.getY(i)*2e3)+","+Math.round(p.getZ(i)*2e3); let a=acc.get(k); if(!a){ a=[0,0,0]; acc.set(k,a); } a[0]+=nm.getX(i); a[1]+=nm.getY(i); a[2]+=nm.getZ(i); }
    for(let i=0;i<n;i++){ const a=acc.get(Math.round(p.getX(i)*2e3)+","+Math.round(p.getY(i)*2e3)+","+Math.round(p.getZ(i)*2e3)), l=Math.hypot(a[0],a[1],a[2])||1; nm.setXYZ(i,a[0]/l,a[1]/l,a[2]/l); } nm.needsUpdate=true;
    o.material=new THREE.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:.95,metalness:0,envMapIntensity:.15}); }); }
// ------------------------------------------------------------------ things you build: barricades, landmines, mounted guns
const BARS=[], MINES=[], BK=["bar","mine","gun"], BN={bar:"Barricade",mine:"Landmine",gun:"Mounted gun"}, HW=1.15, HD=.3;
function barMesh(){ const WD=[0x6b4a2a,0x7a5632,0x5a3d22], g=new THREE.Group();
  for(let i=0;i<3;i++){ const b=box(2.3,.17,.05,WD[i],R(-.04,.04),.3+i*.32,R(-.03,.03)+.05); b.rotation.z=R(-.05,.05); g.add(b); }
  [-1,0,1].forEach(i=>g.add(box(.1,1.15,.1,0x4a3320,i*1.02,.575,-.04)));
  g.add(box(1.25,.75,.03,0x8c9aa0,-.4,.5,.1,{metalness:.6,roughness:.5})); const br=box(.07,1.5,.07,0x4a3320,.55,.5,.32); br.rotation.x=-.75; g.add(br);
  const tm=M(0x121212,{roughness:.9}); for(let i=0;i<2;i++){ const t=new THREE.Mesh(new THREE.TorusGeometry(.27,.11,8,16),tm); t.position.set(.72,.14+i*.23,.3); t.rotation.x=Math.PI/2; g.add(t); }
  g.traverse(o=>{ if(o.isMesh){ o.castShadow=true; o.receiveShadow=true; } }); return g; }
function mineMesh(){ const g=grp(new THREE.Mesh(new THREE.CylinderGeometry(.2,.24,.07,14),M(0x3a4028,{metalness:.5,roughness:.6}))); g.children[0].position.y=.04;
  const l=new THREE.Mesh(new THREE.SphereGeometry(.035,8,6),new THREE.MeshBasicMaterial({color:0xff2a1a})); l.position.y=.1; g.add(l); g.userData.l=l; return g; }
function addBar(x,z,yaw,id){ const g=barMesh(); g.position.set(x,0,z); g.rotation.y=yaw; scene.add(g); const b={id,x,z,yaw,s:Math.sin(yaw),c:Math.cos(yaw),hp:600,max:600,g,sh:0}; BARS.push(b); return b; }
function addMine(x,z,id){ const g=mineMesh(); g.position.set(x,0,z); scene.add(g); const m={id,x,z,arm:1.5,g}; MINES.push(m); return m; }
function rmBar(b,fxOn){ const i=BARS.indexOf(b); if(i<0) return; BARS.splice(i,1); scene.remove(b.g); if(fxOn){ puff(new V(b.x,.7,b.z),0x7a5632,LITE?8:18,4,.12); SFX.thump(); } }
function rmMine(m){ const i=MINES.indexOf(m); if(i>=0){ MINES.splice(i,1); scene.remove(m.g); } }
function clearBuilt(){ BARS.slice().forEach(b=>rmBar(b,false)); MINES.slice().forEach(rmMine); }
function barPush(b,px,pz,r,out){ const dx=px-b.x, dz=pz-b.z; let lx=dx*b.c-dz*b.s, lz=dx*b.s+dz*b.c; const ex=HW+r-Math.abs(lx), ez=HD+r-Math.abs(lz); if(ex<=0||ez<=0) return false;
  if(ex<ez) lx=(lx>=0?1:-1)*(HW+r); else lz=(lz>=0?1:-1)*(HD+r); out.x=b.x+lx*b.c+lz*b.s; out.z=b.z-lx*b.s+lz*b.c; return true; }
const _o={x:0,z:0};
const ghost={bar:null,mine:null,gun:null}; let ghostOK=false; const gpos={x:0,z:0,yaw:0};
function ghostFor(k){ if(ghost[k]) return ghost[k]; const mt=new THREE.MeshBasicMaterial({color:0x44ff66,transparent:true,opacity:.2,depthWrite:false});
  const g=k==="bar"?new THREE.Mesh(new THREE.BoxGeometry(2.3,1.1,.5),mt):k==="mine"?new THREE.Mesh(new THREE.CylinderGeometry(.24,.24,.1,14),mt):new THREE.Mesh(new THREE.CylinderGeometry(.45,.45,1.3,12),mt);
  g.geometry.translate(0,k==="bar"?.55:k==="mine"?.05:.65,0); g.visible=false; scene.add(g); return ghost[k]=g; }
function buildKind(){ return S.build>=0?BK[S.build]:null; }
function nextBuild(){ if(PV.on||FACON()) return; for(let i=1;i<=4;i++){ const j=((S.build+1+i)%4)-1; if(j<0||S.inv[BK[j]]>0){ S.build=j; break; } } SFX.pin(); showMsg(S.build<0?"Building: off":"Build: "+BN[BK[S.build]]+" x"+S.inv[BK[S.build]]+(TOUCH?" (tap PLACE)":" (F places it)"),1300); sHud(); }
function place(){ const k=buildKind(); if(!k||paused||!running||!player.alive) return; if(S.inv[k]<=0){ showMsg("You have none. Buy more in the shop after the wave.",1500); return; } if(!ghostOK){ SFX.dry(); showMsg("You cannot build here",900); return; }
  const id=NET.id+"-"+(S.nid++); S.inv[k]--; doPlace(k,gpos.x,gpos.z,gpos.yaw,id); if(NET.up) NET.send("b",{k,x:+gpos.x.toFixed(2),z:+gpos.z.toFixed(2),y:+gpos.yaw.toFixed(2),id}); SFX.thump(); if(S.inv[k]<=0){ S.build=-1; for(let j=0;j<3;j++) if(S.inv[BK[j]]>0){ S.build=j; break; } } sHud(); }
function doPlace(k,x,z,yaw,id){ if(k==="bar") addBar(x,z,yaw,id); else if(k==="mine") addMine(x,z,id); else if(k==="gun"&&window.FAC&&FAC.mkMount) FAC.mkMount(x,z); }
function ghostUpdate(){ const k=buildKind(); for(const n of BK) if(ghost[n]&&n!==k) ghost[n].visible=false; if(!k||S.inv[k]<=0||!player.alive||PV.on||FACON()){ if(k&&ghost[k]) ghost[k].visible=false; ghostOK=false; return; }
  const g=ghostFor(k), d=k==="bar"?2.1:1.7, q=player.pos; gpos.x=q.x-Math.sin(player.yaw)*d; gpos.z=q.z-Math.cos(player.yaw)*d; gpos.yaw=player.yaw;
  let ok=q.y<.6&&cellAt(gpos.x,gpos.z)!==2; if(ok&&k!=="bar") ok=cellAt(gpos.x,gpos.z)===0||cellAt(gpos.x,gpos.z)===3;
  if(ok) for(const b of BARS) if(hyp(b.x-gpos.x,b.z-gpos.z)<(k==="bar"?.9:.7)){ ok=false; break; }
  if(ok&&k==="mine") for(const m of MINES) if(hyp(m.x-gpos.x,m.z-gpos.z)<.9){ ok=false; break; }
  ghostOK=ok; g.visible=!cine; g.position.set(gpos.x,.02,gpos.z); g.rotation.y=gpos.yaw; g.material.color.set(ok?0x44ff66:0xff4433); }

// ------------------------------------------------------------------ fuel barrels (the same places for every player on a map)
const BARRELS=[]; let bGeo=null,bMat=null,bMat2=null;
function seedRand(s){ let a=2166136261; for(let i=0;i<s.length;i++){ a^=s.charCodeAt(i); a=Math.imul(a,16777619); } return ()=>{ a|=0; a=a+0x6D2B79F5|0; let t=Math.imul(a^a>>>15,1|a); t=t+Math.imul(t^t>>>7,61|t)^t; return ((t^t>>>14)>>>0)/4294967296; }; }
function mkBarrels(){ BARRELS.forEach(b=>scene.remove(b.g)); BARRELS.length=0; if(!grid) return; if(!bGeo){ bGeo=new THREE.CylinderGeometry(.3,.3,.92,14); bGeo.translate(0,.46,0); bMat=M(0xb3231a,{metalness:.5,roughness:.5}); bMat2=M(0xe8c21a,{roughness:.6}); }
  const rnd=seedRand("brl"+(typeof MAPD==="string"?MAPD:"old")+START[0]), want=LITE?10:22; let tries=0;
  while(BARRELS.length<want&&tries++<900){ const a=rnd()*6.283, d=14+rnd()*105, x=START[0]+Math.sin(a)*d, z=START[1]+Math.cos(a)*d, k=ci(x,z); if(k<0||cgrid[k]||cellAt(x,z)!==0||cellAt(x+.4,z)!==0||cellAt(x-.4,z)!==0||cellAt(x,z+.4)!==0||cellAt(x,z-.4)!==0) continue;
    let near=false; for(const b of BARRELS) if(hyp(b.x-x,b.z-z)<7){ near=true; break; } if(near) continue;
    const g=new THREE.Group(), m=new THREE.Mesh(bGeo,bMat); m.castShadow=true; g.add(m); const band=new THREE.Mesh(new THREE.CylinderGeometry(.305,.305,.16,14),bMat2); band.position.y=.5; g.add(band); g.position.set(x,0,z); scene.add(g); BARRELS.push({i:BARRELS.length,x,z,g,dead:false}); } }
function blowBarrel(b,remote){ if(b.dead) return; b.dead=true; scene.remove(b.g); if(!remote){ if(NET.up) NET.send("bb",{i:b.i}); explode(new V(b.x,.8,b.z),6.2,340); } }

// ------------------------------------------------------------------ explosions: more of everything
const ZONES=[];
function boomExtra(p,r){ const d=p.distanceTo(player.pos);
  for(let i=0;i<(LITE?4:11);i++){ const s=R(.08,.24), m=new THREE.Mesh(new THREE.BoxGeometry(s,s*R(.5,1),s*R(.6,1.4)),new THREE.MeshBasicMaterial({color:pick([0x1a1a1a,0x3a2a1a,0x55504a]),transparent:true})); m.position.copy(p); m.rotation.set(R(0,3),R(0,3),R(0,3));
    const a=R(0,6.283), sp=R(3,9)*(r/5); addFx({m,life:R(1,1.9),max:1.9,fade:true,op:1,grav:15,v:new V(Math.sin(a)*sp,R(5,12)*(r/5),Math.cos(a)*sp)}); }
  { const m=new THREE.Mesh(new THREE.RingGeometry(.86,1,48),new THREE.MeshBasicMaterial({color:0xffd9a0,transparent:true,opacity:.45,depthWrite:false,side:THREE.DoubleSide})); m.rotation.x=-Math.PI/2; m.position.set(p.x,Math.max(.15,p.y*.3),p.z); m.scale.setScalar(r*.3); addFx({m,life:.6,max:.6,fade:true,op:.45,grow:r*3.2}); }
  if(p.y<2.5&&typeof _fireT!=="undefined"&&_fireT){ for(let i=0;i<(LITE?2:5);i++){ const m=spr(_fireT,0xffa040,true,r*R(.22,.4),.95); m.position.set(p.x+R(-1,1)*r*.35,R(.3,.7),p.z+R(-1,1)*r*.35); const L=R(2.2,3.6); addFx({m,life:L,max:L,fade:true,op:.95,keep:true,v:new V(0,R(.15,.4),0),spin:R(-2,2)}); }
    ZONES.push({x:p.x,z:p.z,r:Math.max(1.5,r*.5),t:3.2}); }
  if(d<r*3.2){ const k=cl(1-d/(r*3.2),0,1), f=$("bflash"); f.style.transition="none"; f.style.opacity=(.75*k).toFixed(2); requestAnimationFrame(()=>{ f.style.transition="opacity .45s"; f.style.opacity=0; }); if(d<r*1.6) tone(1.4,.035,3300,3100,"sine"); shake=Math.max(shake,.25+.5*k); } }
function chain(p,r,d,remote){ if(!remote) for(const b of BARRELS){ if(!b.dead&&hyp(b.x-p.x,b.z-p.z)<r+1.2) setTimeout(()=>blowBarrel(b,false),R(140,320)); }
  if(!remote&&!NET.client) for(const m of MINES.slice()){ if(hyp(m.x-p.x,m.z-p.z)<r*.6){ const pos=new V(m.x,.3,m.z); rmMine(m); if(NET.up) NET.send("bx",{id:m.id}); setTimeout(()=>explode(pos,4.8,280),R(120,260)); } }
  if(!NET.client) for(const b of BARS.slice()){ const dd=hyp(b.x-p.x,b.z-p.z); if(dd<r+.5){ b.hp-=(d||200)*.55*(1-dd/(r+1)); if(b.hp<=0){ rmBar(b,true); if(NET.up) NET.send("bx",{id:b.id}); } } } }
const ex0=explode; explode=function(p,r,d,remote){ ex0(p,r,d,remote); try{ boomExtra(p,r); chain(p,r,d,remote); if(PV.on&&!remote&&d>0) pvBlast(p,r,d); }catch(e){ console.warn(e); } };

// ------------------------------------------------------------------ bigger hordes, the rush
const wl0=waveList; waveList=function(n){ const L=wl0(n), base=L.filter(t=>!/baron|giant|bull|titan/.test(t)), extra=Math.round(L.length*(LITE?.35:.85))+(LITE?2:5); if(base.length) for(let i=0;i<extra;i++) L.splice((Math.random()*L.length)|0,0,pick(base)); return L; };
const sw0=startWave; startWave=function(){ sw0(); S.waveN=toSpawn.length; S.brk=false; shopShow(false); };
function rushOn(remote){ S.rush=14; window.ZRUSH=1.38; siren(); for(let i=0;i<3;i++) setTimeout(()=>scream(.07),300+i*500); showMsg("YO AP VINI!  THE HORDE IS RUSHING!",2800); if(!remote&&NET.up) NET.send("ru",{}); }

// ------------------------------------------------------------------ money, the shop, the break after each wave
function wUp(){ return W(); }
const ITEMS=[
 {n:()=>"Damage +20%: "+wUp().name+" (level "+((wUp().dl||0)+1)+")",c:()=>140+120*(wUp().dl||0),ok:()=>(wUp().dl||0)<6,f:()=>{ wUp().dl=(wUp().dl||0)+1; }},
 {n:()=>"Bigger magazine: "+wUp().name,c:()=>110+90*(wUp().ml||0),ok:()=>!wUp().energy&&(wUp().ml||0)<4&&wUp().mag0>1,f:()=>{ const w=wUp(); w.ml=(w.ml||0)+1; w.mag=Math.round(w.mag0*(1+.3*w.ml)); w.ammo=w.mag; }},
 {n:()=>"Ammo for every gun",c:()=>90,ok:()=>true,f:()=>{ WEAPONS.forEach(w=>{ if(w.res>=0){ w.res+=w.mag*(w.key==="m16"?4:2); w.ammo=w.mag; } }); }},
 {n:()=>"Barricade (you have "+S.inv.bar+")",c:()=>60,ok:()=>S.inv.bar<12,f:()=>{ S.inv.bar++; if(S.build<0) S.build=0; }},
 {n:()=>"Landmine (you have "+S.inv.mine+")",c:()=>55,ok:()=>S.inv.mine<12,f:()=>{ S.inv.mine++; if(S.build<0) S.build=1; }},
 {n:()=>"Mounted gun (you have "+S.inv.gun+")",c:()=>320,ok:()=>S.inv.gun<3&&!!(window.FAC&&FAC.mkMount),f:()=>{ S.inv.gun++; if(S.build<0) S.build=2; }},
 {n:()=>"First aid: health +50",c:()=>80,ok:()=>player.hp<100,f:()=>{ player.hp=Math.min(100,player.hp+50); }},
 {n:()=>"Grenades +2",c:()=>70,ok:()=>player.gren<8,f:()=>{ player.gren=Math.min(8,player.gren+2); }}];
function buy(i){ const it=ITEMS[i]; if(!it||!S.brk) return; const c=it.c(); if(!it.ok()){ SFX.dry(); return; } if(S.money<c){ SFX.dry(); showMsg("Not enough money",800); return; } S.money-=c; it.f(); cash(); hud(); sHud(); shopDraw(); }
function shopDraw(){ const el=$("shop"); if(el.style.display==="none") return; let h='<h3><span>SHOP &nbsp; <b style="color:#8f8">$'+Math.floor(S.money)+'</b></span><span>next wave in '+Math.max(0,Math.ceil(S.brkT))+' s</span></h3>';
  ITEMS.forEach((it,i)=>{ const c=it.c(), ok=it.ok()&&S.money>=c; h+='<div class="it'+(ok?"":" no")+'" data-i="'+i+'"><span>'+(TOUCH?"":(i+1)+" &nbsp;")+it.n()+'</span><b>$'+c+'</b></div>'; });
  h+='<div id="shGo">'+(TOUCH?"START THE NEXT WAVE":"Enter: start the next wave")+'</div>'; el.innerHTML=h; }
function shopShow(on){ const el=$("shop"); if((el.style.display==="block")===on) return; el.style.display=on?"block":"none"; if(on) shopDraw(); }
function shopTap(e){ const t=e.target&&e.target.closest?e.target.closest(".it,#shGo"):null; if(!t) return; if(e.type==="touchstart"){ e.preventDefault(); } e.stopPropagation(); if(t.id==="shGo") skipBreak(); else buy(+t.dataset.i); }
$("shop").addEventListener("touchstart",e=>{ e.stopPropagation(); shopTap(e); },{passive:false}); $("shop").addEventListener("click",shopTap); $("shop").addEventListener("mousedown",e=>e.stopPropagation());
function skipBreak(){ if(!S.brk) return; if(NET.client) NET.send("wr",{}); else waveT=Math.min(waveT,.6); }
function breakStart(n){ S.brk=true; S.brkWave=n; const bonus=60+n*25; S.money+=bonus; cash(); showMsg("WAVE "+n+" CLEARED   +$"+bonus,2600); shopShow(true); sHud(); }
function sHud(){ const el=$("sgi"); if(PV.on||FACON()){ el.style.display="none"; return; } el.style.display="block"; const k=buildKind();
  el.innerHTML='<b>$'+Math.floor(S.money)+'</b> &nbsp; '+(k?(TOUCH?"":"[Q] ")+BN[k]+" x"+S.inv[k]+(TOUCH?"":" &nbsp;[F] place"):(S.inv.bar+S.inv.mine+S.inv.gun>0?(TOUCH?"Tap BUILD":"[Q] build"):"Barricades "+S.inv.bar+" · Mines "+S.inv.mine)); }
addEventListener("keydown",e=>{ if(e.target&&e.target.tagName==="INPUT") return; if(paused||!running) return;
  if(S.brk&&e.code>="Digit1"&&e.code<="Digit8"){ e.stopImmediatePropagation(); buy(+e.code[5]-1); return; }
  if(e.code==="Enter"||e.code==="NumpadEnter"){ skipBreak(); return; }
  if(e.code==="KeyQ") nextBuild(); if(e.code==="KeyF") place(); },true);
if(TOUCH){ $("touch").insertAdjacentHTML("beforeend",'<div class="tb" id="tBuild">BUILD</div><div class="tb" id="tPlace">PLACE</div>');
  $("tBuild").addEventListener("touchstart",e=>{ e.preventDefault(); e.stopPropagation(); nextBuild(); },{passive:false}); $("tPlace").addEventListener("touchstart",e=>{ e.preventDefault(); e.stopPropagation(); place(); },{passive:false}); }

const dm0=damage; damage=function(z,a,h,dir){ if(z.dead||NET.rh||S.noUp||FACON()||PV.on) return dm0(z,a,h,dir); const m=1+.2*(W().dl||0); S.money+=Math.min(a*m*(h?3:1),Math.max(0,z.hp))*.1; dm0(z,a*m,h,dir); };

// ------------------------------------------------------------------ online: more channels, player names, team deathmatch and free for all
const TCOL=["#ff5a4a","#5aa0ff"], TNAME=["RED","BLUE"];
function myName(){ return PV.name||("Player "+NET.id.slice(1,4).toUpperCase()); }
function pinfo(id){ return id===NET.id?{n:myName(),t:PV.team,k:PV.k,d:PV.d}:(PV.players.get(id)||{n:"Player",t:0,k:0,d:0}); }
function isFoe(id){ return PV.mode==="f"||pinfo(id).t!==PV.team; }
function feed(t,col){ PV.feed.push({t,col,at:time}); if(PV.feed.length>5) PV.feed.shift(); drawFeed(); }
function drawFeed(){ $("pvf").innerHTML=PV.feed.filter(f=>time-f.at<9).map(f=>'<div style="color:'+(f.col||"#fff")+'">'+f.t.replace(/[<>&]/g,"")+'</div>').join(""); }
function pvSpawn(){ let best=null,bd=-1,got=0; for(let i=0;i<220&&got<14;i++){ const a=R(0,6.283),d=R(12,95),x=START[0]+Math.sin(a)*d,z=START[1]+Math.cos(a)*d,k=ci(x,z); if(k<0||cgrid[k]||cellAt(x,z)!==0||cellAt(x+.5,z)!==0||cellAt(x,z+.5)!==0) continue; got++;
    let nd=1e9; for(const r of NET.remotes.values()) if(isFoe(r.id)) nd=Math.min(nd,hyp(r.pos.x-x,r.pos.z-z)); nd=Math.min(nd,70)+Math.random()*8; if(nd>bd){ bd=nd; best=[x,z]; } } return best||[START[0],START[1]]; }
function pvPlace(){ const p=pvSpawn(); player.pos.set(p[0],0,p[1]); player.vy=0; player.kvx=player.kvz=0; player.yaw=Math.atan2(player.pos.x-START[0],player.pos.z-START[1]); }
function pvShot(w,o,d){ const n=w.key==="sg"?8:1, sp=w.key==="sg"?.06:(scoped?.002:.012), base=w.key==="sg"?13:23, hit=new Map();
  for(let i=0;i<n;i++){ const e=d.clone(); e.x+=R(-sp,sp); e.y+=R(-sp,sp)*.7; e.z+=R(-sp,sp); e.normalize(); const wd=wallDist(o,e,w.key==="sg"?55:220); let bt=wd,br=null,bh=false;
    for(const r of NET.remotes.values()){ if(!r.alive||!isFoe(r.id)) continue; const cr=r.c?.72:1, pts=[[.5*cr,.34,0],[1.02*cr,.33,0],[1.38*cr,.3,0],[1.66*cr,.17,1]]; for(const q of pts){ const t=raySphere(o,e,r.pos.x,q[0],r.pos.z,q[1]); if(t>0&&t<bt){ bt=t; br=r; bh=!!q[2]; } } }
    if(br){ const k=w.key==="sg"?cl(1.2-bt/26,.25,1):cl(1.15-bt/160,.5,1), c=hit.get(br.id)||{d:0,h:false}; c.d+=base*k*(bh?2:1); c.h=c.h||bh; hit.set(br.id,c); puff(o.clone().addScaledVector(e,bt),0x7a0a0a,3,2,.06); } }
  for(const [id,c] of hit){ NET.send("pv",{to:id,by:NET.id,d:Math.round(c.d),x:+d.x.toFixed(2),z:+d.z.toFixed(2)}); const h=$("hit"); h.style.opacity=1; h.style.borderColor=c.h?"#ffd84a":"#f33"; setTimeout(()=>h.style.opacity=0,110); } }
function pvBlast(p,r,d){ for(const rm of NET.remotes.values()){ if(!rm.alive||!isFoe(rm.id)) continue; const dd=hyp(rm.pos.x-p.x,rm.pos.z-p.z); if(dd<r){ NET.send("pv",{to:rm.id,by:NET.id,d:Math.round(Math.min(95,d*.45*(1-dd/r))),x:+(rm.pos.x-p.x).toFixed(2),z:+(rm.pos.z-p.z).toFixed(2)}); } } }
function scores(){ const all=[{id:NET.id,...pinfo(NET.id)}]; for(const [id,v] of PV.players) if(NET.remotes.has(id)) all.push({id,...v}); return all; }
function pvHud(){ const el=$("pvs"); if(!PV.on){ el.style.display="none"; return; } el.style.display="block"; const all=scores();
  if(PV.over>0){ el.innerHTML=PV.overTxt+" &nbsp; new round in "+Math.ceil(PV.over)+" s"; return; }
  if(PV.mode==="t"){ const s=[0,0]; all.forEach(p=>s[p.t?1:0]+=p.k); el.innerHTML='<span style="color:'+TCOL[0]+'">RED '+s[0]+'</span> &nbsp;&ndash;&nbsp; <span style="color:'+TCOL[1]+'">'+s[1]+' BLUE</span> &nbsp; <span style="font-size:12px;opacity:.8">first to '+TARGET.t+' &middot; you: '+TNAME[PV.team]+", "+PV.k+" kills</span>"; }
  else { all.sort((a,b)=>b.k-a.k); el.innerHTML="FREE FOR ALL &nbsp; you "+PV.k+' &nbsp;&middot;&nbsp; leader '+all[0].n.replace(/[<>&]/g,"")+" "+all[0].k+' &nbsp; <span style="font-size:12px;opacity:.8">first to '+TARGET.f+" &middot; "+all.length+" players</span>"; } }
function pvCheck(){ if(PV.over>0||!NET.up) return; const all=scores(); let txt="";
  if(PV.mode==="t"){ const s=[0,0]; all.forEach(p=>s[p.t?1:0]+=p.k); if(s[0]>=TARGET.t) txt="RED TEAM WINS"; else if(s[1]>=TARGET.t) txt="BLUE TEAM WINS"; }
  else { all.sort((a,b)=>b.k-a.k); if(all[0].k>=TARGET.f) txt=all[0].n.replace(/[<>&]/g,"")+" WINS"; }
  if(txt){ pvOver(txt); NET.send("ov",{t:txt}); } }
function pvOver(txt){ if(PV.over>0) return; PV.over=8; PV.overTxt=String(txt).slice(0,40).replace(/[<>&]/g,""); showMsg(PV.overTxt,5000); SFX.wave(); }
function tagFor(r){ const inf=pinfo(r.id), col=PV.on?(isFoe(r.id)?(PV.mode==="t"?TCOL[inf.t?1:0]:"#ff5a4a"):TCOL[PV.team]):"#9fe89f", key=inf.n+col; if(r.tagK===key||!r.body) return; r.tagK=key;
  const c=document.createElement("canvas"); c.width=256; c.height=64; const x=c.getContext("2d"); x.font="bold 34px sans-serif"; x.textAlign="center"; x.textBaseline="middle"; x.lineWidth=6; x.strokeStyle="rgba(0,0,0,.85)"; x.strokeText(inf.n,128,32); x.fillStyle=col; x.fillText(inf.n,128,32);
  if(r.tag){ r.body.remove(r.tag); r.tag.material.map.dispose(); r.tag.material.dispose(); } const s=r.s||1, t=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(c),depthTest:false,transparent:true})); t.scale.set(1.5/s,.375/s,1); t.position.y=2.25/s; t.renderOrder=20; r.body.add(t); r.tag=t; }
window.NETX=function(ch){
  ch.on("broadcast",{event:"s"},({payload:m})=>{ if(!m||typeof m.id!=="string"||m.id===NET.id) return; PV.players.set(m.id,{n:String(m.n||"Player").slice(0,10),t:m.t?1:0,k:Math.max(0,m.k|0),d:Math.max(0,m.d|0)}); });
  ch.on("broadcast",{event:"pv"},({payload:m})=>{ if(!PV.on||!m||m.to!==NET.id||!num(m.d)||!player.alive||PV.over>0||typeof m.by!=="string") return; if(PV.mode==="t"&&!isFoe(m.by)) return; PV.lastBy=m.by; PV.lastT=time; hurtPlayer(cl(m.d,0,100),m.x||0,m.z||0,1.5); });
  ch.on("broadcast",{event:"kd"},({payload:m})=>{ if(!PV.on||!m||typeof m.v!=="string") return; const vn=pinfo(m.v).n, bn=typeof m.by==="string"&&m.by?pinfo(m.by).n:"";
    if(m.by===NET.id){ PV.k++; showMsg("You took down "+vn,1600); SFX.pick(); } feed(bn?(bn+" took down "+vn):(vn+" went down"),m.by===NET.id?"#ffd84a":"#fff"); pvHud(); });
  ch.on("broadcast",{event:"ov"},({payload:m})=>{ if(PV.on&&m&&typeof m.t==="string") pvOver(m.t); });
  ch.on("broadcast",{event:"b"},({payload:m})=>{ if(PV.on||!m||!num(m.x)||!num(m.z)||!num(m.y)||typeof m.id!=="string"||BK.indexOf(m.k)<0||BARS.length+MINES.length>90) return; doPlace(m.k,m.x,m.z,m.y,m.id); });
  ch.on("broadcast",{event:"bx"},({payload:m})=>{ if(!m||typeof m.id!=="string") return; const b=BARS.find(q=>q.id===m.id); if(b) rmBar(b,true); const mn=MINES.find(q=>q.id===m.id); if(mn) rmMine(mn); });
  ch.on("broadcast",{event:"bb"},({payload:m})=>{ if(m&&num(m.i)&&BARRELS[m.i]) blowBarrel(BARRELS[m.i],true); });
  ch.on("broadcast",{event:"w"},({payload:m})=>{ if(!NET.client||PV.on||!m||!num(m.t)||!num(m.n)) return; S.cliT=time; S.brkT=m.t; if(S.cliN!==m.n){ S.cliN=m.n; breakStart(m.n); } });
  ch.on("broadcast",{event:"wr"},()=>{ if(NET.host&&S.brk) waveT=Math.min(waveT,.6); });
  ch.on("broadcast",{event:"ru"},()=>{ if(NET.client&&!PV.on) rushOn(true); }); };
const ns0=netStart; netStart=function(room){ return ns0(room+(PV.on?(PV.mode==="t"?"TDM":"FFA"):"")); };
const sw1=setWeapon; setWeapon=function(i){ if(PV.on&&WEAPONS[i]&&!/^(m16|sg)$/.test(WEAPONS[i].key)){ const j=WEAPONS.findIndex((w,k)=>k!==wi&&/^(m16|sg)$/.test(w.key)); if(i>=1&&i<=4&&!TOUCH) showMsg("This mode: rifle and shotgun only",1100); if(j<0) return; i=wi===0?j:0; } sw1(i); };

// ------------------------------------------------------------------ hooks into the game
const fr0=fire; fire=function(){ const w=W(), a=w.ammo; fr0(); if(w.ammo>=a||w.energy) return; const [o,d]=aimRay();
  if(!FACON()||true){ let bt=1e9,bb=null; for(const b of BARRELS){ if(b.dead) continue; const t=raySphere(o,d,b.x,.5,b.z,.5); if(t>0&&t<bt){ bt=t; bb=b; } } if(bb&&bt<wallDist(o,d,160)+.6&&!rayZombies(o,d,bt)) blowBarrel(bb,false); }
  if(PV.on&&NET.up&&PV.over<=0) pvShot(w,o,d); };
const hp0=hurtPlayer; hurtPlayer=function(d,fx,fz,f){ const was=player.alive; if(PV.on&&PV.over>0) return; hp0(d,fx,fz,f); if(PV.on){ S.regen=time;
    if(was&&!player.alive){ PV.d++; const by=(time-PV.lastT<8)?PV.lastBy:""; NET.send("kd",{by,v:NET.id}); feed((by?pinfo(by).n+" took down ":"")+myName()+(by?"":" went down"),"#ff8a7a"); if(NET.remotes.size) setTimeout(()=>{ if(PV.on&&running){ pvPlace(); hud(); } },6150); pvHud(); } } };
const rs0=resetGame; resetGame=function(){ clearBuilt(); ZONES.length=0; S.money=0; S.brk=false; S.brkWave=0; S.cliN=0; S.rush=0; S.rushWave=0; window.ZRUSH=1; S.inv.bar=2; S.inv.mine=2; S.inv.gun=0; S.build=-1; shopShow(false); PV.k=PV.d=0; PV.over=0; PV.feed.length=0; drawFeed();
  rs0(); WEAPONS.forEach(w=>{ if(w.mag0===undefined) w.mag0=w.mag; w.mag=w.mag0; w.dl=0; w.ml=0; w.ammo=Math.min(w.ammo,w.mag); }); try{ styleArms(); mkBarrels(); }catch(e){ console.warn(e); } sHud(); pvHud(); };
const sg0=startGame; startGame=function(){ const fresh=!running||!player.alive;
  if(fresh){ const fm=$("modeS")&&$("modeS").value==="f"; PV.on=($("online").checked||Q.has("online"))&&omode.value!=="s"&&!fm; PV.mode=PV.on?omode.value:"s"; PV.team=oteam.value==="1"?1:0; PV.name=(pname.value||"").replace(/[<>&"']/g,"").trim().slice(0,10); try{ localStorage.setItem("az_name",PV.name); }catch(e){} }
  sg0(); if(fresh&&PV.on){ pvPlace(); setWeapon(0); showMsg(PV.mode==="t"?"TEAM DEATHMATCH  you are "+TNAME[PV.team]:"FREE FOR ALL",3000); } sHud(); pvHud(); };
$("play").onclick=()=>startGame();

const up0=update; update=function(dt){ const q=player.pos;
  if(PV.on){ waveT=99; if(toSpawn.length) toSpawn.length=0; MIS.t=99; groanT=99; if(buddy) buddy.visible=false;
    if(PV.over>0){ PV.over-=dt; mouse.l=false; if(PV.over<=0){ PV.k=PV.d=0; player.hp=100; player.alive=true; pvPlace(); hud(); } }
    if(player.alive&&player.hp<100&&time-(S.regen||0)>5){ player.hp=Math.min(100,player.hp+dt*9); if((time*4|0)!==((time-dt)*4|0)) hud(); } }
  else if(!FACON()){ const alive=zombies.reduce((n,z)=>n+(z.dead?0:1),0);
    if(!NET.client){ if(!S.brk&&wave>0&&S.brkWave!==wave&&!toSpawn.length&&alive===0&&running&&player.alive){ waveT=30; breakStart(wave); }
      if(S.brk){ S.brkT=waveT; S.sendT-=dt; if(NET.up&&S.sendT<=0){ S.sendT=.5; NET.send("w",{t:+waveT.toFixed(1),n:wave}); } }
      if(S.rush<=0&&wave>=2&&S.rushWave!==wave&&S.waveN>12&&toSpawn.length>0&&toSpawn.length<S.waveN*.35){ S.rushWave=wave; rushOn(false); } }
    else if(S.brk){ S.brkT-=dt; if(time-S.cliT>1.6){ S.brk=false; shopShow(false); } }
    if(S.rush>0){ S.rush-=dt; if(S.rush<=0) window.ZRUSH=1; } }
  up0(dt);
  // barricades hold the zombies back (and you: jump to get over one)
  for(const b of BARS.slice()){ let press=0; if(!NET.client) for(const z of zombies){ if(z.dead||(z.y||0)>1) continue; const p=z.m.position, dx=p.x-b.x, dz=p.z-b.z; if(dx*dx+dz*dz>9) continue; const r=cl(.3*z.sc,.25,.7); if(barPush(b,p.x,p.z,r,_o)){ p.x=_o.x; p.z=_o.z; press+=(z.T.dmg||8)*(z.sc>1.4?2.2:1); } }
    if(q.y<.55&&barPush(b,q.x,q.z,.34,_o)){ q.x=_o.x; q.z=_o.z; }
    if(press>0){ b.hp-=press*dt*.11; b.sh=.12; if(b.hp<=0){ rmBar(b,true); if(NET.up) NET.send("bx",{id:b.id}); if(hyp(b.x-q.x,b.z-q.z)<25) showMsg("A barricade broke!",1200); continue; } }
    if(b.sh>0){ b.sh-=dt; b.g.rotation.z=Math.sin(time*40)*.02; } else b.g.rotation.z=0; b.g.rotation.x=(1-b.hp/b.max)*.28; }
  for(const m of MINES.slice()){ m.arm-=dt; m.g.userData.l.visible=m.arm<=0?((time*3|0)%2===0):true; if(m.arm>0||NET.client) continue; for(const z of zombies){ if(z.dead||(z.y||0)>1) continue; if(hyp(z.m.position.x-m.x,z.m.position.z-m.z)<.9+.3*z.sc){ const pos=new V(m.x,.3,m.z); rmMine(m); if(NET.up) NET.send("bx",{id:m.id}); S.noUp=false; explode(pos,4.8,280); break; } } }
  S.zoneT-=dt; if(S.zoneT<=0){ S.zoneT=.4; for(let i=ZONES.length-1;i>=0;i--){ const zn=ZONES[i]; zn.t-=.4; if(zn.t<=0){ ZONES.splice(i,1); continue; } if(NET.client||PV.on) continue; S.noUp=true; for(const z of zombies){ if(!z.dead&&!z.fu&&hyp(z.m.position.x-zn.x,z.m.position.z-zn.z)<zn.r) dm0(z,22,false,null); } S.noUp=false; } }
  ghostUpdate();
  // panic: heartbeat and red edges when you are badly hurt, screams, a warning when one is right behind you
  const low=player.alive&&player.hp<40; if(low){ S.hbT-=dt; if(S.hbT<=0){ heart(); S.hbT=.45+player.hp/40*.5; } }
  $("panic").style.opacity=low?((.35+.35*Math.abs(Math.sin(time*(3+ (40-player.hp)/10))))*(1-player.hp/55)).toFixed(2):(S.rush>0?(.12+.08*Math.sin(time*6)).toFixed(2):"0");
  if(!PV.on&&!FACON()){ let n=0,beh=false; const fx=-Math.sin(player.yaw), fz=-Math.cos(player.yaw); for(const z of zombies){ if(z.dead) continue; n++; const dx=z.m.position.x-q.x, dz=z.m.position.z-q.z, d=hyp(dx,dz); if(d<3.4&&d>.3&&(dx*fx+dz*fz)/d<-.35&&Math.abs((z.y||0)-q.y)<1.3) beh=true; }
    S.scrT-=dt; if(S.scrT<=0){ S.scrT=n>10?R(S.rush>0?1.2:4,S.rush>0?3:10):4; if(n>10) scream(S.rush>0?.06:.035); }
    S.behT-=dt; if(beh&&S.behT<=0&&player.alive){ S.behT=5; tone(.35,.16,140,70,"sawtooth"); $("hint").textContent="DÈYÈ OU!  Behind you!"; setTimeout(()=>{ if(/Behind you/.test($("hint").textContent)) $("hint").textContent=""; },1300); } }
  // online: tell the others who I am, name tags, scores
  if(NET.up){ PV.stT-=dt; if(PV.stT<=0){ PV.stT=1; NET.send("s",{id:NET.id,n:myName(),t:PV.team,k:PV.k,d:PV.d}); for(const r of NET.remotes.values()) tagFor(r); for(const id of PV.players.keys()) if(!NET.remotes.has(id)&&PV.players.size>16) PV.players.delete(id); if(PV.on){ pvCheck(); pvHud(); drawFeed(); } } }
  S.hudT-=dt; if(S.hudT<=0){ S.hudT=.3; sHud(); if(S.brk) shopDraw(); } };

window.SIEGE={S,PV,BARS,MINES,BARRELS,ZONES,buy,place,nextBuild,skipBreak,rushOn,styleArms,pvShot,scores,addBar,addMine,blowBarrel};
})();
