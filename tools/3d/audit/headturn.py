# Where does each hero's FACE point in a clip pose (same raw quaternions)? head turn/pitch relative to the chest.
import sys, math, json, numpy as np
sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__)))
from rig import Rig, load_clips, clip_frame
ROOT = (__import__('os').path.normpath(__import__('os').path.join(__import__('os').path.dirname(__import__('os').path.abspath(__file__)),'..','..','..','models'))+'/')
cl = load_clips()
m = json.load(open((__import__('os').path.dirname(__import__('os').path.abspath(__file__))+'/models.json')))
out = {}
for n in ['warrior', 'warrior_hd', 'queen', 'kicker', 'rapper', 'samurai', 'blake', 'anaya', 'layla', 'luana', 'dmitri', 'minjun', 'selam']:
    R = Rig(ROOT + n + '.glb')
    yaw = math.radians(m[n + '.glb']['rest_yaw_deg'])
    fwd = np.array([math.sin(yaw), 0, math.cos(yaw)]); up = np.array([0, 1, 0.])
    r = {}
    for cn, t in [('idle', 0.3), ('run', 0.2), ('h_combo', 1.0), ('cheer', 0.6)]:
        q, hp = clip_frame(cl[cn], R, t=t); W = R.fk(q, hp)
        M = lambda b: W[b][:3, :3] @ np.linalg.inv(R.rest_world[b][:3, :3])
        fh, fc, uc = M('Head') @ fwd, M('Spine2') @ fwd, M('Spine2') @ up
        Mc = np.stack([np.cross(uc, fc), uc, fc], 1); l = Mc.T @ fh
        r[cn] = [round(math.degrees(math.atan2(l[0], l[2])), 1), round(math.degrees(math.asin(np.clip(l[1], -1, 1))), 1)]
    out[n] = r
    print('%-10s ' % n + '  '.join('%s turn %+6.1f pitch %+6.1f' % (k, v[0], v[1]) for k, v in r.items()))
json.dump(out, open((__import__('os').path.dirname(__import__('os').path.abspath(__file__))+'/headturn.json'), 'w'), indent=1)
