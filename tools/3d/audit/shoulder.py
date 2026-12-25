# Right/left shoulder: rotation the skin between Spine2-Shoulder-Arm has to absorb in a clip pose (M_b = W_posed * W_rest^-1)
import sys, math, json, numpy as np
sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__)))
from rig import Rig, load_clips, clip_frame
ROOT = (__import__('os').path.normpath(__import__('os').path.join(__import__('os').path.dirname(__import__('os').path.abspath(__file__)),'..','..','..','models'))+'/')
cl = load_clips()
def rang(M): return math.degrees(math.acos(np.clip((np.trace(M) - 1) / 2, -1, 1)))
out = {}
names = ['warrior', 'warrior_hd', 'queen', 'kicker', 'rapper', 'samurai', 'blake', 'anaya', 'layla', 'luana', 'dmitri', 'minjun', 'selam', 'gas', 'robot', 'shaolin', 'knight', 'viking']
for n in names:
    R = Rig(ROOT + n + '.glb')
    res = {}
    for cn, t in [('idle', 0.3), ('run', 0.2), ('h_combo', 1.0)]:
        q, hp = clip_frame(cl[cn], R, t=t); W = R.fk(q, hp)
        M = {b: W[b][:3, :3] @ np.linalg.inv(R.rest_world[b][:3, :3]) for b in W}
        r = {}
        for s in ['Left', 'Right']:
            r[s] = [round(rang(M[s + 'Shoulder'].T @ M['Spine2']), 1), round(rang(M[s + 'Shoulder'].T @ M[s + 'Arm']), 1)]
        res[cn] = r
    out[n] = res
    print('%-10s ' % n + '  '.join('%s L sh-sp2 %5.1f sh-arm %5.1f | R sh-sp2 %5.1f sh-arm %5.1f' % (cn, v['Left'][0], v['Left'][1], v['Right'][0], v['Right'][1]) for cn, v in res.items()))
json.dump(out, open((__import__('os').path.dirname(__import__('os').path.abspath(__file__))+'/shoulder.json'), 'w'), indent=1)
