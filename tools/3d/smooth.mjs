// smooth.mjs <in.glb> <out.glb> [iterations=6] [lambda=0.5]
// Polishes a Tripo hero: Taubin smoothing (removes lumps and noise without shrinking),
// then soft vertex normals. Keeps the rig, skin weights, UVs, texture and triangle count.
// Vertices split along UV seams move together, so no cracks open up.
import {NodeIO} from '@gltf-transform/core';import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS);
const [src,dst,itS,lamS]=process.argv.slice(2);
const ITER=+(itS||6),LAM=+(lamS||0.5),MU=-(LAM+0.03);
const doc=await io.read(src);
for(const mesh of doc.getRoot().listMeshes())for(const prim of mesh.listPrimitives()){
  const pa=prim.getAttribute('POSITION'),ia=prim.getIndices();if(!pa||!ia)continue;
  const P=pa.getArray().slice(),I=ia.getArray(),n=pa.getCount();
  // group vertices that share a position (UV seams)
  const key=new Map(),grp=new Int32Array(n);let G=0;
  for(let i=0;i<n;i++){const k=Math.round(P[3*i]*1e5)+','+Math.round(P[3*i+1]*1e5)+','+Math.round(P[3*i+2]*1e5);let g=key.get(k);if(g===undefined){g=G++;key.set(k,g);}grp[i]=g;}
  const gp=new Float64Array(3*G);for(let i=0;i<n;i++)for(let c=0;c<3;c++)gp[3*grp[i]+c]=P[3*i+c];
  // neighbour lists per group; edges counted per triangle, and open-border groups stay fixed
  const nb=Array.from({length:G},()=>new Set()),edge=new Map();
  for(let t=0;t<I.length;t+=3){const v=[grp[I[t]],grp[I[t+1]],grp[I[t+2]]];
    for(let e=0;e<3;e++){const a=v[e],b=v[(e+1)%3];if(a===b)continue;nb[a].add(b);nb[b].add(a);const k=a<b?a+'_'+b:b+'_'+a;edge.set(k,(edge.get(k)||0)+1);}}
  const fixed=new Uint8Array(G);for(const [k,c] of edge)if(c===1){const [a,b]=k.split('_');fixed[+a]=fixed[+b]=1;}
  const nbA=nb.map(s=>[...s]),tmp=new Float64Array(3*G);
  const step=f=>{for(let g=0;g<G;g++){const L=nbA[g];if(fixed[g]||!L.length){for(let c=0;c<3;c++)tmp[3*g+c]=gp[3*g+c];continue;}
      for(let c=0;c<3;c++){let s=0;for(const h of L)s+=gp[3*h+c];tmp[3*g+c]=gp[3*g+c]+f*(s/L.length-gp[3*g+c]);}}gp.set(tmp);};
  for(let k=0;k<ITER;k++){step(LAM);step(MU);}
  for(let i=0;i<n;i++)for(let c=0;c<3;c++)P[3*i+c]=gp[3*grp[i]+c];
  pa.setArray(new Float32Array(P));
  // soft normals: area-weighted face normals summed per position group
  const N=new Float64Array(3*G);
  for(let t=0;t<I.length;t+=3){const a=grp[I[t]],b=grp[I[t+1]],c=grp[I[t+2]];
    const ux=gp[3*b]-gp[3*a],uy=gp[3*b+1]-gp[3*a+1],uz=gp[3*b+2]-gp[3*a+2],vx=gp[3*c]-gp[3*a],vy=gp[3*c+1]-gp[3*a+1],vz=gp[3*c+2]-gp[3*a+2];
    const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;for(const g of [a,b,c]){N[3*g]+=nx;N[3*g+1]+=ny;N[3*g+2]+=nz;}}
  const NO=new Float32Array(3*n);for(let i=0;i<n;i++){const g=grp[i];const l=Math.hypot(N[3*g],N[3*g+1],N[3*g+2])||1;for(let c=0;c<3;c++)NO[3*i+c]=N[3*g+c]/l;}
  let na=prim.getAttribute('NORMAL');if(!na){na=doc.createAccessor().setType('VEC3').setBuffer(pa.getBuffer());prim.setAttribute('NORMAL',na);}na.setArray(NO);
  console.log(mesh.getName()||'mesh',n,'verts',G,'positions',I.length/3,'tris');
}
await io.write(dst,doc);
