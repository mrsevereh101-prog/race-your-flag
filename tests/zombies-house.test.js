// Automatic checks for the safe house logic in zombies/index.html (runs in Node, no browser)
const fs=require('fs'), path=require('path');
const dir=process.argv[2]||path.join(__dirname,'..','zombies');
const html=fs.readFileSync(path.join(dir,'index.html'),'utf8');
const a=html.indexOf('const HALF=165'), b=html.indexOf('// BUILDING-LOGIC-END'); const c=html.indexOf('function buildHouse()');
let code=html.slice(a,b)+html.slice(b,c);
code+='\n;module.exports={prepGrid,flowField,steer,FIELD_ST,STAIR,bSolid,wall1,settle,moveE,navDir,wallDist,clearLine,solidAt,cellAt,inR,BW,BX,BZ,FLOOR,get grid(){return grid},get cgrid(){return cgrid},CN,UG,UGW,UGH,houseSplit,blockedE,ugIdx};';
const m={exports:{}}; new Function('module','Math',code)(m,Math); const G=m.exports;
G.prepGrid(fs.readFileSync(path.join(dir,'walk.bin')).buffer.slice(0)); G.flowField(G.STAIR.x,G.STAIR.z,G.FIELD_ST);
let fails=0,pass=0; const ok=(c,msg)=>{ if(c) pass++; else { fails++; console.log('FAIL',msg); } };
const V=(x,y,z)=>({x,y,z}); const norm=d=>{const L=Math.hypot(d.x,d.y,d.z); return V(d.x/L,d.y/L,d.z/L);};
// 1. solid / open spots
ok(!G.bSolid(0,1.2,66.7),'doorway is open');
ok(G.bSolid(1.5,1.2,66.7),'front wall beside the door is solid');
ok(!G.bSolid(0,G.FLOOR+1.7,66.7),'upstairs front window is open');
ok(G.bSolid(0,G.FLOOR+.7,66.7),'wall under the upstairs window is solid (sill)');
ok(G.bSolid(2,G.FLOOR-.15,62),'upstairs floor is solid');
ok(!G.bSolid(-3.75,G.FLOOR-.15,60),'floor is open over the stairs');
ok(G.bSolid(-3.75,1,60),'stairs are solid underneath');
ok(G.bSolid(0,G.FLOOR*2+.1,62),'roof is solid');
ok(!G.bSolid(5.05,1,62)&&!G.bSolid(-5.05,1,62)&&G.bSolid(4.8,1,62),'house walls stay inside the 10 m aisle between the market halls');
ok(!G.bSolid(4.9,6.15,62)&&G.bSolid(4.9,5.95,62),'house top stays under the market roofs (6.2 m and up)');
// 2. walk grid
ok(G.cellAt(0.2,66.7)===0&&G.cellAt(-0.8,66.7)===0,'door cells are walkable');
ok(G.cellAt(1.5,66.7)===3,'front wall cell blocks walking'); ok(G.cellAt(-4.75,62)===3&&G.cellAt(4.75,62)===3&&G.cellAt(-4.25,62)===0,'side walls block walking, the room inside does not');
ok(G.cellAt(1.75,59)===1,'crate is low cover');
ok(G.FIELD_ST[(()=>{const i=Math.floor(0+165),j=Math.floor(-75+165);return j*G.CN+i;})()]>=0,'street in front of the house can reach the stairs');
ok(G.FIELD_ST[(()=>{const i=Math.floor(25+165),j=Math.floor(-142+165);return j*G.CN+i;})()]>=0,'player start can reach the stairs');
// 3. walking simulation with the same steering zombies use
function walk(e,pos,tg,secs,r){ const out={x:0,z:0}; let t=0; const dt=1/60; tg.field=tg.field||new Int16Array(G.CN*G.CN); G.flowField(tg.pos.x,tg.pos.z,tg.field);
  for(;t<secs;t+=dt){ G.navDir(e,pos.x,pos.z,tg,out,t); const L=Math.hypot(out.x,out.z)||1; G.moveE(pos,out.x/L*3*dt,out.z/L*3*dt,r||.25,e); if(Math.hypot(pos.x-tg.pos.x,pos.z-tg.pos.z)<1.2&&e.lvl===tg.lvl) return t; } return -1; }
{ const e={lvl:0,fy:0}, p={x:0,z:76}; const tg={pos:{x:3,z:62},lvl:1}; const t=walk(e,p,tg,60); ok(t>0,'a zombie outside walks in the door, up the stairs and reaches you upstairs (took '+t.toFixed(1)+' s)'); ok(e.fy===G.FLOOR,'it ends upstairs at floor height'); }
{ const e={lvl:0,fy:0}, p={x:30,z:75}; const tg={pos:{x:-3.7,z:65.8},lvl:1}; const t=walk(e,p,tg,90); ok(t>0,'zombie reaches you in the upstairs corner by the stairs ('+t.toFixed(1)+' s)'); }
{ const e={lvl:0,fy:0}, p={x:0,z:76}; const tg={pos:{x:3.8,z:-3+62},lvl:1}; const t=walk(e,p,tg,60,.32); ok(t>0,'the player size also fits through the door and up the stairs ('+t.toFixed(1)+' s)'); }
{ const e={lvl:1,fy:G.FLOOR}, p={x:3,z:62}; const tg={pos:{x:0,z:76},lvl:0}; const t=walk(e,p,tg,60); ok(t>0,'someone upstairs walks down and out to the street ('+t.toFixed(1)+' s)'); ok(e.lvl===0&&e.fy===0,'and ends on the ground'); }
{ const e={lvl:0,fy:0}, p={x:3,z:60}; const tg={pos:{x:3,z:60.5},lvl:1}; let maxY=0; const out={x:0,z:0}; for(let t=0;t<5;t+=1/60){ G.navDir(e,p.x,p.z,tg,out,t); const L=Math.hypot(out.x,out.z)||1; G.moveE(p,out.x/L*3/60,out.z/L*3/60,.25,e); } ok(e.lvl===1||Math.hypot(p.x-3,p.z-60)>1,'a zombie right under you does not stay under you (it heads for the stairs)'); }
// 4. upstairs you cannot walk off the edge or through walls
{ const e={lvl:1,fy:G.FLOOR}, p={x:-2,z:60}; for(let i=0;i<300;i++) G.moveE(p,-.05,0,.32,e); ok(p.x>-2.85&&e.lvl===1,'stair rail stops you upstairs (stopped at x='+p.x.toFixed(2)+')'); }
{ const e={lvl:1,fy:G.FLOOR}, p={x:0,z:62}; for(let i=0;i<300;i++) G.moveE(p,0,.05,.32,e); ok(p.z<66.5-.3&&e.lvl===1,'front wall stops you upstairs (z='+p.z.toFixed(2)+')'); }
{ const e={lvl:1,fy:G.FLOOR}, p={x:0,z:62}; for(let i=0;i<60;i++) G.moveE(p,0,.6,.32,e); ok(p.z<66.5-.3,'a fast push upstairs cannot jump the wall'); }
{ const e={lvl:0,fy:0}, p={x:3,z:62}; for(let i=0;i<300;i++) G.moveE(p,.05,0,.32,e); ok(p.x<4.5,'ground floor side wall stops you'); }
// 5. shots
{ const o=V(0,G.FLOOR+1.66,64), d=norm(V(0,-.05,1)); const t=G.wallDist(o,d,200); ok(t>10,'shot from upstairs out the front window flies out ('+t.toFixed(1)+' m)'); }
{ const o=V(1.5,G.FLOOR+1.66,64), d=norm(V(0,-.05,1)); const t=G.wallDist(o,d,200); ok(t<3.5,'shot into the wall between windows stops at the wall ('+t.toFixed(1)+' m)'); }
{ const o=V(2,G.FLOOR+1.66,62), d=V(0,-1,0); const t=G.wallDist(o,d,50); ok(Math.abs(t-1.66)<.15,'shot straight down hits the upstairs floor ('+t.toFixed(2)+' m)'); }
{ const o=V(1.5,1.66,62), d=norm(V(0,0,1)); const t=G.wallDist(o,d,200); ok(t<5,'downstairs shot into the solid front wall stops ('+t.toFixed(1)+' m)'); }
{ const o=V(0,1.6,75), d=norm(V(0,(G.FLOOR+1.0)-1.6,-11)); const t=G.wallDist(o,d,30); ok(t<8.5,"zombie spit from the street toward a crouched player (below the sill) hits the wall"); }
ok(G.clearLine(0,75,0,66,1.6,G.FLOOR+1.66),'from the street, a standing player at the window can be seen');
ok(!G.clearLine(0,75,0,66,1.6,G.FLOOR+1.0),'a crouched player below the window sill is hidden');
ok(G.clearLine(0,70,0,60,1.2,1.2),'line through the open door is clear');
ok(G.clearLine(3.2,66,3.2,76,G.FLOOR+1.66,1.2),'line from upstairs window down to the street is clear');
// 6. settle
{ const e={lvl:0}; G.settle(e,-3.75,62+2.4); ok(e.fy<.2&&e.lvl===0,'bottom of the stairs is low'); G.settle(e,-3.75,62-2.9); ok(e.fy>2.7&&e.lvl===1,'top of the stairs is upstairs'); }
// 7. fixes from the second review
ok(G.UG[G.ugIdx(-2.75,62)]===1&&G.UG[G.ugIdx(-3.75,64.75)]===1,'the upstairs path grid marks the stair rails as blocked');
ok(G.blockedE(-4.75,62,.1,0),'nobody can stand inside a house wall');
ok(G.houseSplit(1.5,1,67.6,1.5,1,66.1),'a zombie outside cannot hit you through the front wall');
ok(!G.houseSplit(0,1,68,0,1,65.5),'but it can through the open door');
ok(G.houseSplit(2,3.2,62,2,1,62),'an explosion upstairs does not reach through the floor');
ok(G.blockedE(0,67.2,.3,0,true)&&!G.blockedE(0,67.2,.3,0,false),'giant zombies wait outside the door, normal ones walk in');
{ let seed=7; const rnd=()=>{ seed=(seed*16807)%2147483647; return seed/2147483647; }; let bad=0;
  for(let n=0;n<150;n++){ const e={lvl:0,fy:0}; let p; do{ p={x:-8+rnd()*16,z:70+rnd()*8}; }while(G.blockedE(p.x,p.z,.3,0)); let tx,tz; do{ tx=-4+rnd()*8.4; tz=58+rnd()*8; }while(G.wall1(tx,tz)||G.wall1(tx+.3,tz+.3)||G.wall1(tx-.3,tz-.3)||G.wall1(tx+.3,tz-.3)||G.wall1(tx-.3,tz+.3)||(tx<-2.4&&tz<65));
    const p0={...p}; const t=walk(e,p,{pos:{x:tx,z:tz},lvl:1},60); if(t<0){ bad++; if(process.env.V) console.log('stuck',p0.x.toFixed(2),p0.z.toFixed(2),'->',tx.toFixed(2),tz.toFixed(2),'at',p.x.toFixed(2),p.z.toFixed(2),'lvl',e.lvl,e.fy.toFixed(2)); } }
  ok(bad===0,'150 random chases from the street to random upstairs spots all arrive ('+bad+' stuck)'); }
console.log(pass+' passed, '+fails+' failed'); process.exit(fails?1:0);
