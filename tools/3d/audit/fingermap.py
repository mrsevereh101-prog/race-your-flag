# which mesh finger is driven by which finger bone (rest pose), and how far each finger bone sits from the mesh finger it should drive
import sys;sys.path.insert(0,'.')
from hands import *
res={}
for rn in ['warrior_hd','warrior']:
  rig=Rig(ROOT+'/%s.glb'%rn);V=rig.rest_verts;W=rig.rest_world;P=lambda b:W[b][:3,3]
  dom=rig.JI[np.arange(len(rig.JI)),rig.WT.argmax(1)]
  for s in ['Left','Right']:
    h0,a0,n0=hand_frame_rest(rig,s)
    hs={k for k,n in enumerate(rig.names) if n.startswith(s+'Hand')}
    hw=np.zeros(len(V))
    for k in range(4): hw+=rig.WT[:,k]*np.isin(rig.JI[:,k],list(hs))
    O=P(s+'Hand')
    along=(V-O)@h0; across=(V-O)@a0; normal=(V-O)@n0
    # knuckle level = mean along of the 4 X2 joints (middle of proximal phalanx .. PIP)
    lv=np.mean([(P(s+'Hand'+f+'2')-O)@h0 for f in ['Index','Middle','Ring','Pinky']])
    thumbk=[k for k,n in enumerate(rig.names) if n.startswith(s+'HandThumb')]
    tw=np.zeros(len(V))
    for k in range(4): tw+=rig.WT[:,k]*np.isin(rig.JI[:,k],thumbk)
    sel=(hw>0.5)&(along>lv-0.004)&(along<lv+0.012)&(tw<0.3)
    # 1D clustering on 'across' at the PIP level: histogram valleys
    x=across[sel];bins=np.linspace(x.min(),x.max(),60);hgm,_=np.histogram(x,bins)
    # k-means with 4 centres initialised from quantiles
    c=np.quantile(x,[0.125,0.375,0.625,0.875])
    for it in range(50):
      lab=np.argmin(np.abs(x[:,None]-c[None]),1);c=np.array([x[lab==j].mean() for j in range(4)])
    order=np.argsort(-c)  # most radial (index side) first
    names=['meshIndex','meshMiddle','meshRing','meshPinky']
    idxs=np.where(sel)[0]
    out={}
    for rank,j in enumerate(order):
      m=idxs[lab==j]
      hist={}
      for d in dom[m]:
        n=rig.names[d];hist[n.replace(s+'Hand','')]=hist.get(n.replace(s+'Hand',''),0)+1
      tot=sum(hist.values())
      out[names[rank]]={'across_mm':round(float(c[j])*1000,1),'n':int(len(m)),'dominant_bones_%':{k:round(100*v/tot) for k,v in sorted(hist.items(),key=lambda kv:-kv[1])[:4]}}
    bones={f:round(float((P(s+'Hand'+f+'2')-O)@a0)*1000,1) for f in ['Index','Middle','Ring','Pinky']}
    # bone-to-mesh-finger offsets (mm, across the hand) for the intended pairing
    off={f:round(bones[f]-out['mesh'+f]['across_mm'],1) for f in ['Index','Middle','Ring','Pinky']}
    nrm={f:round(float((P(s+'Hand'+f+'2')-O)@n0)*1000,1) for f in ['Index','Middle','Ring','Pinky']}
    meshn={f:round(float(normal[idxs[lab==order[i]]].mean())*1000,1) for i,f in enumerate(['Index','Middle','Ring','Pinky'])}
    res['%s_%s'%(rn,s)]={'mesh_fingers':out,'bone_PIP_across_mm':bones,'bone_minus_meshfinger_across_mm':off,'bone_PIP_palmnormal_mm':nrm,'meshfinger_palmnormal_mm':meshn}
    print(rn,s);print('  mesh fingers (across mm, dominant bone %):');[print('   ',k,v) for k,v in out.items()]
    print('  bone X2 joint across mm',bones,' bone-minus-mesh',off);print('  palm-normal mm bone',nrm,'mesh',meshn)
json.dump(res,open('fingermap.json','w'),indent=1)
