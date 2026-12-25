import sys;sys.path.insert(0,'.')
from hands import *
clips=load_clips()
tiles=[]
for rn in ['warrior_hd','warrior']:
  rig=Rig(ROOT+'/%s.glb'%rn)
  for s in ['Right','Left']:
    h0,a0,n0=hand_frame_rest(rig,s)
    hs={k for k,n in enumerate(rig.names) if n.startswith(s+'Hand')}
    hw=np.zeros(len(rig.P))
    for k in range(4): hw+=rig.WT[:,k]*np.isin(rig.JI[:,k],list(hs))
    mask=hw>0.3
    for lab,cn,t in [('rest',None,0),('idle@0.3',' idle',0.3),('h_combo@1.0','h_combo',1.0)]:
      if cn is None: W=rig.rest_world;Vp=rig.rest_verts
      else:
        q,hp=clip_frame(clips[cn.strip()],rig,t=t);W=rig.fk(q,hp);Vp=rig.skin(W)
      R0=orthonorm(rig.rest_world[s+'Hand'][:3,:3]);R1=orthonorm(W[s+'Hand'][:3,:3]);M=R1@R0.T
      hc=W[s+'Hand'][:3,3]+M@h0*0.05
      for vn,vd in [('palm',M@n0),('back',-(M@n0)),('side',M@a0)]:
        up=M@h0
        img=render(rig,Vp,mask,vd,up,size=300,title='%s %s %s %s'%(rn,s,lab,vn),focus=hc,half=0.075)
        tiles.append(img)
cols=9;rows=(len(tiles)+cols-1)//cols
sheet=Image.new('RGB',(cols*300,rows*300),(0,0,0))
for i,t in enumerate(tiles): sheet.paste(t,((i%cols)*300,(i//cols)*300))
sheet.save('hands_sheet.png');print(sheet.size)
