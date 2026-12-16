// Makes img/icons/trk_tulips.webp (256 x 256, transparent) from a render of the real tulip track:
// a round piece of the dyke (two windmills, the canal, the road and tulip beds) cut out with clipping planes,
// with an earth skirt under it, in the floating-island style of the other track icons.
// Run from the repo root:  node tools/3d/track/make_tulip_icon.mjs   (needs Playwright, like tools/test/shot.mjs)
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import os from 'node:os';
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '..', '..', '..');
const sharp = createRequire(path.join(HERE, '..', 'package.json'))('sharp');
// the view: distance d along the lap, centre offset ox across, disc radius R (metres), camera elevation/yaw (degrees)
const VIEW = { near: 100, far: 340, dist: 210, fov: 24, drop: 3, t: 1.2, d: 856, ox: -9, R: 37, el: 36, yaw: 12 };
const CODE = `var __P=${JSON.stringify(VIEW)};` + String.raw`(async()=>{const wait=ms=>new Promise(r=>setTimeout(r,ms));
 const P=__P;
 TRACK=1500;state='menu';buildWorld(themeById('tulips'));courseGroup.visible=false;
 {const t0=Date.now();while(!(TRACK3D.tulips&&TRACK3D.tulips.data)&&Date.now()-t0<20000)await wait(100);}await wait(200);
 if(typeof animateTulips==='function')animateTulips(P.t||0.7);
 const d0=P.d||900,ox=P.ox!=null?P.ox:-12,R=P.R||38;
 cl(d0);const t=_w.t,c=Math.cos(t),s=Math.sin(t),xd=new THREE.Vector3(c,0,-s),fw=new THREE.Vector3(-s,0,-c);
 const C=W(ox,d0,Hf(d0));const Cv=new THREE.Vector3(C.x,C.y,C.z);
 // hide sky, horizon and far ground; no fog, clear background
 const hidden=[];world.traverse(o=>{if(o.isMesh&&!o.frustumCulled&&!o.isInstancedMesh){o.visible=false;hidden.push(o);}});
 const oldBg=scene.background,oldFog=scene.fog;scene.background=null;scene.fog=null;
 // keep a round piece of the world: N clipping planes
 const N=48,planes=[];for(let i=0;i<N;i++){const a=i/N*Math.PI*2,u=new THREE.Vector3(Math.cos(a),0,Math.sin(a));planes.push(new THREE.Plane(u.clone().negate(),u.dot(Cv)+R));}
 renderer.localClippingEnabled=false;const oldPlanes=renderer.clippingPlanes;renderer.clippingPlanes=planes;
 // ground height on the rim: lowest hit of a ray going down (props are merged into the terrain meshes)
 const rc=new THREE.Raycaster(),targets=[];world.traverse(o=>{if(o.isMesh&&o.visible&&o.material&&(o.material.name==='terrain'||o.material.name==='road'))targets.push(o);});
 const M=96,rim=[];for(let i=0;i<=M;i++){const a=i/M*Math.PI*2,p=new THREE.Vector3(Cv.x+Math.cos(a)*R*0.985,Cv.y+60,Cv.z+Math.sin(a)*R*0.985);rc.set(p,new THREE.Vector3(0,-1,0));const h=rc.intersectObjects(targets,false);let y=Cv.y-0.3;if(h.length)y=Math.min(...h.map(q=>q.point.y));rim.push([p.x,y,p.z,a]);}
 // earth skirt under the disc: a grass lip on the ground line, then soil down to a level, rounded underside
 const pos=[],col=[],idx=[],base=Math.min(...rim.map(r=>r[1]))-0.6;
 const rings=[[null,0,[0.30,0.52,0.18]],[0.55,0,[0.26,0.44,0.15]],[0.65,0,[0.58,0.40,0.24]],[3.5,0.02,[0.54,0.36,0.21]],[7,0.08,[0.46,0.30,0.18]],[10,0.2,[0.38,0.25,0.15]],[12.5,0.38,[0.32,0.21,0.13]],[14.5,0.62,[0.28,0.18,0.11]],[15.5,0.85,[0.25,0.16,0.10]]];
 rings.forEach(([dy,shr,cc],r)=>rim.forEach(([x,y,z,a])=>{const k=1-shr,yy=dy==null?y+0.02:r<3?y-dy:Math.min(y-dy,base-dy+0.65);pos.push(Cv.x+(x-Cv.x)*k,yy,Cv.z+(z-Cv.z)*k);col.push(...cc);}));
 for(let r=0;r<rings.length-1;r++)for(let i=0;i<M;i++){const a=r*(M+1)+i,b=a+1,cc=a+M+1,dd=cc+1;idx.push(a,cc,b,b,cc,dd);}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));g.setIndex(idx);g.computeVertexNormals();
 const skirt=new THREE.Mesh(g,new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide}));scene.add(skirt);
 // camera: three-quarter view from the right of the road, looking a little down the track
 const yaw=(P.yaw!=null?P.yaw:-28)*Math.PI/180,el=(P.el||36)*Math.PI/180,dist=P.dist||205,fov=P.fov||24;
 const dir=xd.clone().multiplyScalar(Math.cos(yaw)).add(fw.clone().multiplyScalar(Math.sin(yaw))).normalize();
 const cam=new THREE.PerspectiveCamera(fov,1,P.near||1,P.far||1000);cam.position.copy(Cv).addScaledVector(dir,dist*Math.cos(el)).add(new THREE.Vector3(0,dist*Math.sin(el),0));
 cam.lookAt(Cv.x,Cv.y-(P.drop||3),Cv.z);cam.updateMatrixWorld();cam.updateProjectionMatrix();
 const S=P.size||1024,rt=new THREE.WebGLRenderTarget(S,S,{format:THREE.RGBAFormat});
 const oldClear=renderer.getClearColor(new THREE.Color()),oldA=renderer.getClearAlpha();renderer.setClearColor(0x000000,0);
 renderer.setRenderTarget(rt);renderer.clear();renderer.render(scene,cam);const px=new Uint8Array(S*S*4);renderer.readRenderTargetPixels(rt,0,0,S,S,px);renderer.setRenderTarget(null);
 renderer.setClearColor(oldClear,oldA);renderer.clippingPlanes=oldPlanes||[];scene.remove(skirt);g.dispose();rt.dispose();hidden.forEach(o=>o.visible=true);scene.background=oldBg;scene.fog=oldFog;
 // flip, then hand back a PNG
 const cv=document.createElement('canvas');cv.width=cv.height=S;const cx=cv.getContext('2d'),im=cx.createImageData(S,S);
 for(let y=0;y<S;y++)im.data.set(px.subarray((S-1-y)*S*4,(S-y)*S*4),y*S*4);cx.putImageData(im,0,0);
 return cv.toDataURL('image/png');})()
`;
const out = execFileSync('node', [path.join(ROOT, 'tools/test/shot.mjs'), 'eval', '--code', CODE, '--out', path.join(os.tmpdir(), 'ryf-icon')], { cwd: ROOT, maxBuffer: 64 << 20 }).toString();
const res = JSON.parse(out.trim().split('\n').pop());
if (res.errors && res.errors.length) throw new Error(res.errors.join('\n'));
const png = Buffer.from(String(res.stats.eval).split(',')[1], 'base64');
// crop to the island, square it with a 4% margin, a little more colour and light, 256 px webp
const trimmed = await sharp(png).trim({ threshold: 1 }).toBuffer({ resolveWithObject: true });
const S = Math.round(Math.max(trimmed.info.width, trimmed.info.height) * 1.08);
const padX = S - trimmed.info.width, padY = S - trimmed.info.height;
const file = path.join(ROOT, 'img/icons/trk_tulips.webp');
// (sharp runs resize before extend inside one pipeline, so square first, then resize in a second pass)
const square = await sharp(trimmed.data).extend({ left: padX >> 1, right: padX - (padX >> 1), top: padY >> 1, bottom: padY - (padY >> 1), background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
await sharp(square).modulate({ brightness: 1.08, saturation: 1.18 }).linear(1.06, -6).resize(256, 256, { kernel: 'lanczos3' }).webp({ quality: 88, effort: 6, alphaQuality: 100 }).toFile(file);
console.log('wrote', file);
