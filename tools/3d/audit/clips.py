# Part E: audit of models/anims.json and models/anims_home.json
import sys, os, json, math
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rig import *
from hands import angles, hand_frame_rest, FING

OUT = os.path.dirname(os.path.abspath(__file__))
RIG_ONCE = {'jump', 'fall', 'crouch', 'slide'}
HOME_LOOP = {'h_sword', 'h_shield', 'h_mutant', 'h_flexm', 'h_threat', 'h_strut', 'h_sit'}
USED = {}  # where each clip is used
HOME = {'warrior': ('idle', ['flex', 'cheer', 'h_combo', 'h_magic', 'h_taunt', 'h_roar', 'h_round', 'wave']), 'samurai': ('h_sword', ['h_slash', 'h_taunt']), 'blake': ('idle', ['h_throw', 'h_tauntg', 'h_cast2']), 'rapper': ('idle', ['h_tauntg', 'h_taunt', 'dance']),
        'dmitri': ('h_mutant', ['h_flexm', 'h_roar', 'h_threat']), 'minjun': ('h_shield', ['h_round', 'h_combo', 'h_hurri']), 'archer': ('idle', ['h_bow', 'h_strut', 'wave']), 'queen': ('idle', ['h_strut', 'h_tauntg', 'h_magic']),
        'kicker': ('idle', ['h_round', 'h_hurri', 'h_combo']), 'anaya': ('idle', ['h_cast2', 'h_strut', 'dance']), 'layla': ('idle', ['h_magic', 'h_strut', 'dance']), 'luana': ('idle', ['h_cast', 'h_strut', 'wave']), 'selam': ('idle', ['h_cast2', 'h_magic', 'h_strut'])}
for h, (idle, mv) in HOME.items():
    USED.setdefault(idle, []).append(h + ':home-idle')
    for m in mv: USED.setdefault(m, []).append(h)


def main():
    clips = load_clips()
    rig = Rig(ROOT + '/warrior.glb')
    hd = Rig(ROOT + '/warrior_hd.glb')
    rf = {s: hand_frame_rest(rig, s) for s in ['Left', 'Right']}
    res = {}
    for n, c in clips.items():
        r = {'file': c['_file'], 'fps': c['fps'], 'frames': c['N'], 'duration_s': round((c['N'] - 1) / c['fps'], 3), 'bones': len(c['q']), 'has_fingers': any('Index' in b for b in c['q']),
             'in_game_loop': (n not in RIG_ONCE) if c['_file'] == 'anims.json' else (n in HOME_LOOP), 'used_by': USED.get(n, ['race/shared' if c['_file'] == 'anims.json' else 'unused'])}
        if c['_file'] == 'anims.json':
            r['used_by'] = sorted(set(r['used_by'] + ['race (driveRig)']))
        if r['bones'] < 65:
            r['bone_list'] = sorted(b.replace('mixamorig', '') for b in c['q'])
        N = c['N']
        nonnorm = []; flips = 0; jumps = []; loopd = []; constant = []
        for b, v in c['q'].items():
            Q = np.array(v, float).reshape(-1, 4) / 1000
            L = np.linalg.norm(Q, axis=1)
            dev = np.abs(L - 1)
            if dev.max() > 0.005: nonnorm.append((b.replace('mixamorig', ''), round(float(dev.max()), 4)))
            Qn = Q / L[:, None]
            d = np.sum(Qn[1:] * Qn[:-1], 1)
            flips += int((d < 0).sum())
            a = np.degrees(2 * np.arccos(np.clip(np.abs(d), 0, 1)))
            if len(a) and a.max() > 25: jumps.append((b.replace('mixamorig', ''), round(float(a.max()), 1), int(a.argmax())))
            la = math.degrees(2 * math.acos(min(1, abs(float(np.dot(Qn[0], Qn[-1]))))))
            loopd.append((la, b.replace('mixamorig', '')))
            if np.degrees(2 * np.arccos(np.clip(np.abs(Qn @ Qn[0]), 0, 1))).max() < 0.5: constant.append(b.replace('mixamorig', ''))
        r['nonnormalised_tracks'] = nonnorm
        r['sign_flips_between_frames'] = flips
        r['jumps_gt25deg_per_frame'] = sorted(jumps, key=lambda x: -x[1])[:6]
        loopd.sort(reverse=True)
        r['first_vs_last_max_deg'] = [(round(x, 1), b) for x, b in loopd[:4]]
        r['static_tracks'] = len(constant)
        r['static_finger_tracks'] = sum(1 for b in constant if any(f in b for f in FING) and not b.endswith('4'))
        r['end_bone_tracks(wasted)'] = sum(1 for b in c['q'] if b.endswith('_End') or b.endswith('4'))
        if c.get('p'):
            p = np.array(c['p'], float) / 1000
            k = rig.hipsY / c['_hips']
            r['hips_y_src_m'] = [round(float(p.min()), 3), round(float(p.max()), 3)]
            r['hips_y_on_warrior_m'] = [round(float(p.min() * k), 3), round(float(p.max() * k), 3)]
            r['hips_y_vs_rest_%'] = [round(float(p.min() * k / rig.hipsY * 100), 1), round(float(p.max() * k / rig.hipsY * 100), 1)]
            r['hips_first_vs_last_mm'] = round(float(abs(p[0] - p[-1]) * k * 1000), 1)
        # posed checks on the light Kapwa skeleton (the skeleton the moves were made for)
        wrist = []; fing = []; twist = []
        step = max(1, N // 40)
        for i in range(0, N, step):
            q, hp = clip_frame(c, rig, i=i)
            W = rig.fk(q, hp)
            for s in ['Left', 'Right']:
                a = angles(rig, W, s, rf[s])
                if a['bend_total'] > 80 or abs(a['flex_palmar']) > 75 or abs(a['dev_radial']) > 35:
                    wrist.append((s[0], i, a['bend_total'], a['flex_palmar'], a['dev_radial']))
                if abs(a['twist_vs_forearm']) > 45:
                    twist.append((s[0], i, a['twist_vs_forearm']))
                for f in FING:
                    if f == 'Thumb': continue
                    m, p_, d_ = a[f]
                    if m > 95 or p_ > 115 or d_ > 90 or min(m, p_, d_) < -30:
                        fing.append((s[0], i, f, m, p_, d_))
        r['wrist_bend_flags(side,frame,bend,flex,dev)'] = wrist[:8]; r['wrist_bend_flag_count'] = len(wrist)
        r['wrist_twist_gt45(side,frame,deg)'] = twist[:8]; r['wrist_twist_flag_count'] = len(twist)
        r['max_wrist_twist_deg'] = max([abs(t[2]) for t in twist], default=None)
        r['finger_extreme_flags(side,frame,finger,mcp,pip,dip)'] = fing[:8]; r['finger_extreme_count'] = len(fing)
        res[n] = r
    json.dump(res, open(OUT + '/clips.json', 'w'), indent=1)
    for n, r in res.items():
        print('%-9s %-15s fps%2d N%4d %5.2fs bones%2d loop=%-5s used=%s' % (n, r['file'], r['fps'], r['frames'], r['duration_s'], r['bones'], r['in_game_loop'], ','.join(r['used_by'])[:60]))
        print('     nonnorm %s flips %d jumps %s | first/last %s | static %d (fingers %d) | hips %s %s%% first-last %smm' % (r['nonnormalised_tracks'][:3], r['sign_flips_between_frames'], r['jumps_gt25deg_per_frame'][:3], r['first_vs_last_max_deg'][:2], r['static_tracks'], r['static_finger_tracks'], r.get('hips_y_on_warrior_m'), r.get('hips_y_vs_rest_%'), r.get('hips_first_vs_last_mm')))
        print('     wrist>80/flex>75/dev>35: %d %s | twist>45: %d max %s | finger extremes: %d %s' % (r['wrist_bend_flag_count'], r['wrist_bend_flags(side,frame,bend,flex,dev)'][:2], r['wrist_twist_flag_count'], r['max_wrist_twist_deg'], r['finger_extreme_count'], r['finger_extreme_flags(side,frame,finger,mcp,pip,dip)'][:2]))


if __name__ == '__main__':
    main()
