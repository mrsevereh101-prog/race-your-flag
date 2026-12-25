import sys;sys.path.insert(0,'.')
from hands import *
tiles=[]
COL={'Thumb':(230,120,60),'Index':(90,200,90),'Middle':(80,140,240),'Ring':(220,200,70),'Pinky':(200,90,200)}
for rn in ['warrior_hd','warrior']:
  rig=Rig(ROOT+'/%s.glb'%rn);W=rig.rest_world;Vp=rig.rest_verts
  for s in ['Right','Left']:
    h0,a0,n0=hand_frame_rest(rig,s)
    hs={k for k,n in enumerate(rig.names) if n.startswith(s+'Hand')}
    hw=np.zeros(len(rig.P))
    for k in range(4): hw+=rig.WT[:,k]*np.isin(rig.JI[:,k],list(hs))
    mask=hw>0.3;hc=W[s+'Hand'][:3,3]+h0*0.05
    for vn,vd in [('palm',n0),('back',-n0),('side',a0)]:
      img=render(rig,Vp,mask,vd,h0,size=360,title='%s %s rest %s + bones'%(rn,s,vn),focus=hc,half=0.075)
      dr=ImageDraw.Draw(img);d=unit(vd);r_=unit(np.cross(h0,d));u=np.cross(d,r_);half=0.075;sc=360/(2*half)
      pr=lambda p:((p-hc)@r_*sc+180,180-(p-hc)@u*sc)
      for f in FING:
        pts=[pr(W[s+'Hand'][:3,3])]+[pr(W[s+'Hand'+f+str(i)][:3,3]) for i in (1,2,3,4)]
        dr.line(pts,fill=(0,0,0),width=5);dr.line(pts,fill=COL[f],width=3)
        for p in pts[1:]: dr.ellipse([p[0]-3,p[1]-3,p[0]+3,p[1]+3],fill=COL[f],outline=(0,0,0))
      tiles.append(img)
sheet=Image.new('RGB',(6*360,2*360))
for i,t in enumerate(tiles): sheet.paste(t,((i%6)*360,(i//6)*360))
sheet.save('hands_bones.png')
