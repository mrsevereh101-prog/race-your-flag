// compare.mjs <before.glb> <after.glb> <out.png>
// Side-by-side render: before / after, each textured and as plain clay (to judge the surface).
import {chromium} from '/opt/node-tools/node_modules/playwright/index.mjs';
import fs from 'fs';
const S=process.env.TOOLS_DIR||new URL('.',import.meta.url).pathname;
const [A,B,out]=process.argv.slice(2);
const html=`<html><body style="margin:0;background:#d9d9d9"><script src="http://t/three.js"></script><script src="http://t/gltf.js"></script><script>
const W=1600,H=1000;const R=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});R.setSize(W,H);R.outputEncoding=THREE.sRGBEncoding;R.setScissorTest(true);document.body.appendChild(R.domElement);
const L=new THREE.GLTFLoader();const load=u=>new Promise(r=>L.load(u,g=>r(g.scene)));
function scene(m,clay){const sc=new THREE.Scene();sc.add(new THREE.HemisphereLight(0xffffff,0x445566,0.8));const d=new THREE.DirectionalLight(0xffffff,1.0);d.position.set(2,3,3);sc.add(d);
 m.traverse(o=>{if(o.isMesh){o.frustumCulled=false;o.material=clay?new THREE.MeshStandardMaterial({color:0x9a9a9a,roughness:0.5,skinning:o.isSkinnedMesh}):new THREE.MeshStandardMaterial({map:o.material.map,roughness:0.7,skinning:o.isSkinnedMesh});}});sc.add(m);return sc;}
(async()=>{const ms=[await load('http://t/a.glb'),await load('http://t/a.glb'),await load('http://t/b.glb'),await load('http://t/b.glb')];
 const box=new THREE.Box3().setFromObject(ms[0]),sz=box.getSize(new THREE.Vector3()),c=box.getCenter(new THREE.Vector3());
 const cam=new THREE.PerspectiveCamera(20,(W/4)/H,0.01,100);const top=box.max.y,hgt=sz.y*0.45;
 cam.position.set(c.x+sz.y*0.25,top-hgt*0.5,c.z+sz.y*1.25);cam.lookAt(c.x,top-hgt*0.5,c.z);
 [[0,1],[1,0],[2,1],[3,0]].forEach(([i,tex],k)=>{const sc=scene(ms[i],!tex);R.setViewport(k*W/4,0,W/4,H);R.setScissor(k*W/4,0,W/4,H);R.setClearColor(k<2?0xe4dccb:0xd3e0d6);R.clear();R.render(sc,cam);});
 window.DONE=1;})();
</script></body></html>`;
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium/chrome-linux/chrome',args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}).catch(()=>chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}));
const p=await b.newPage({viewport:{width:1600,height:1000}});p.on('pageerror',e=>console.log('err',e.message));
const files={'/three.js':S+'/node_modules/three/build/three.min.js','/gltf.js':S+'/node_modules/three/examples/js/loaders/GLTFLoader.js','/a.glb':A,'/b.glb':B};
await p.route('http://t/**',r=>{const u=new URL(r.request().url()).pathname;if(u==='/')return r.fulfill({contentType:'text/html',body:html});r.fulfill({body:fs.readFileSync(files[u])});});
await p.goto('http://t/');await p.waitForFunction(()=>window.DONE,null,{timeout:120000});await p.screenshot({path:out});await b.close();
