# how well each bone segment sits inside the vertices it drives (rest pose): perpendicular offset of the driven-vertex centroid from the bone segment
import sys;sys.path.insert(0,'.')
from hands import *
CH={'Hips':'Spine','Spine':'Spine1','Spine1':'Spine2','Spine2':'Neck','Neck':'Head','Head':'HeadTop_End'}
for s in ['Left','Right']:
  CH.update({s+'Shoulder':s+'Arm',s+'Arm':s+'ForeArm',s+'ForeArm':s+'Hand',s+'Hand':s+'HandMiddle1',s+'UpLeg':s+'Leg',s+'Leg':s+'Foot',s+'Foot':s+'ToeBase',s+'ToeBase':s+'Toe_End'})
  for f in FING:
    for i in (1,2,3): CH[s+'Hand'+f+str(i)]=s+'Hand'+f+str(i+1)
res={}
for rn in ['warrior_hd','warrior']:
  rig=Rig(ROOT+'/%s.glb'%rn);V=rig.rest_verts;W=rig.rest_world;P=lambda b:W[b][:3,3]
  dom=rig.JI[np.arange(len(rig.JI)),rig.WT.argmax(1)];R={}
  for b,c in CH.items():
    m=dom==rig.idx[b]
    if m.sum()<5: R[b]={'n':int(m.sum())};continue
    a=P(b);e=P(c);ab=e-a;L=np.linalg.norm(ab);u=ab/L
    X=V[m]-a;t=X@u;perp=X-t[:,None]*u
    cen=perp.mean(0);rad=np.median(np.linalg.norm(perp,axis=1))
    R[b]={'n':int(m.sum()),'centroid_offset_mm':round(float(np.linalg.norm(cen))*1000,1),'median_radius_mm':round(float(rad)*1000,1),'ratio':round(float(np.linalg.norm(cen)/max(rad,1e-6)),2),'t_range':[round(float(np.percentile(t/L,5)),2),round(float(np.percentile(t/L,95)),2)]}
  res[rn]=R
json.dump(res,open('bonefit.json','w'),indent=1)
print('%-20s | %-34s | %-34s'%('bone','warrior_hd: n off/rad ratio','warrior: n off/rad ratio'))
for b in CH:
  a=res['warrior_hd'][b];c=res['warrior'][b]
  f=lambda x:('n%5d off %5.1f rad %5.1f r %.2f'%(x['n'],x['centroid_offset_mm'],x['median_radius_mm'],x['ratio'])) if 'ratio' in x else 'n%d'%x['n']
  flag=' <==' if ('ratio' in a and a['ratio']>0.6 and a['centroid_offset_mm']>5) else ''
  print('%-20s | %-34s | %-34s%s'%(b,f(a),f(c),flag))
