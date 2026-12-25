# Numerical test of the proposed finger correction on warrior and warrior_hd (no files modified).
import sys, json, math, numpy as np
sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__)))
from rig import Rig, load_clips, clip_frame
from glb import qmul, qinv, qangle
from hands import hand_frame_rest, angles, FING
ROOT = __import__('os').path.normpath(__import__('os').path.join(__import__('os').path.dirname(__import__('os').path.abspath(__file__)),'..','..','..','models'))
OUT = __import__('os').path.dirname(__import__('os').path.abspath(__file__))

def arc(u, v):  # shortest-arc quaternion (xyzw) taking unit u to unit v
    u = u / np.linalg.norm(u); v = v / np.linalg.norm(v)
    c = np.cross(u, v); w = 1 + float(np.dot(u, v))
    q = np.array([c[0], c[1], c[2], w]); return q / np.linalg.norm(q)

def fix(q, rig, mode):
    q = dict(q)
    for s in ['Left', 'Right']:
        for fn in FING:
            for i in (1, 2, 3):
                b = s + 'Hand' + fn + str(i)
                if b not in q: continue
                if mode == 'V1' and (i == 1 or fn == 'Thumb'): continue
                if mode == 'V2' and fn == 'Thumb': continue
                Linv = qinv(rig.R[b])
                if i == 1 and mode == 'V3':
                    Z = arc(np.array([0, 1, 0.]), rig.T[b])   # straight = continue the metacarpal (parent Hand -> this joint)
                    q[b] = qmul(Z, qmul(Linv, q[b]))
                elif i == 1 and fn == 'Thumb':
                    continue
                else:
                    q[b] = qmul(Linv, q[b])
    return q

clips = load_clips()
res = {}
for rn in ['warrior', 'warrior_hd']:
    rig = Rig(ROOT + '/' + rn + '.glb')
    for cn, t in [('idle', 0.3), ('h_combo', 1.0), ('h_taunt', 0.6), ('h_magic', 1.5), ('flex', 1.2), ('run', 0.2)]:
        q0, hp = clip_frame(clips[cn], rig, t=t)
        for mode in ['orig', 'V1', 'V2', 'V3']:
            q = q0 if mode == 'orig' else fix(q0, rig, mode)
            W = rig.fk(q, hp)
            for s in ['Left', 'Right']:
                a = angles(rig, W, s, hand_frame_rest(rig, s))
                res.setdefault(rn, {}).setdefault('%s@%.1f' % (cn, t), {}).setdefault(mode, {})[s] = {f: a[f] for f in FING} | {'tip_to_wrist_cm': a['tip_to_wrist_cm'], 'tip_palm_side_cm': a['tip_palm_side_cm']}
json.dump(res, open(OUT + '/fixtest.json', 'w'), indent=1)
for rn, R in res.items():
    print('=====', rn)
    for k, v in R.items():
        for mode, m in v.items():
            for s in ['Left', 'Right']:
                a = m[s]
                print('%-12s %-4s %s ' % (k, mode, s[0]) + ' '.join('%s %s' % (f[:2], a[f]) for f in FING) + ' | tip-wrist %s' % list(a['tip_to_wrist_cm'].values()))
