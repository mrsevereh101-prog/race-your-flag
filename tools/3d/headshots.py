# Straight-on orthographic pictures of a hero's head in the bind pose, to read eye positions from.
# python3 headshots.py out.png model.glb [model.glb ...]   (needs: pip install bpy pillow)
import sys, os, math, bpy
import numpy as np
from PIL import Image, ImageDraw
from kapwa_glb import GLB
out, files = sys.argv[1], sys.argv[2:]
from stylize import load
tiles = []
for f in files:
    M = load(f); P = M['pos'].copy(); yaw = M['yaw']
    c, s = math.cos(yaw), math.sin(yaw); P = np.stack([c * P[:, 0] + s * P[:, 2], P[:, 1], -s * P[:, 0] + c * P[:, 2]], 1)   # face +z
    bpy.ops.wm.read_factory_settings(use_empty=True)
    me = bpy.data.meshes.new('m'); me.from_pydata([(p[0], -p[2], p[1]) for p in P], [], M['idx'].tolist())
    uv = me.uv_layers.new(); li = M['idx'].reshape(-1); uv.data.foreach_set('uv', np.stack([M['uv'][li, 0], 1 - M['uv'][li, 1]], 1).ravel())
    ob = bpy.data.objects.new('m', me); sc = bpy.context.scene; sc.collection.objects.link(ob)
    tmp = '/tmp/_tex.png'; M['tex'].save(tmp); mt = bpy.data.materials.new('m'); mt.use_nodes = True; nt = mt.node_tree; nt.nodes.clear()
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(tmp); e = nt.nodes.new('ShaderNodeEmission'); o = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(t.outputs[0], e.inputs[0]); nt.links.new(e.outputs[0], o.inputs[0]); me.materials.append(mt)
    y0 = M['head'][1] - 0.01; H = 0.17
    cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = H; co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co)
    co.location = (0, -2, y0 + H / 2); co.rotation_euler = (math.pi / 2, 0, 0); sc.camera = co
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 4; sc.cycles.use_denoising = False; sc.render.resolution_x = sc.render.resolution_y = 500; sc.view_settings.view_transform = 'Standard'
    sc.render.filepath = '/tmp/_h.png'; bpy.ops.render.render(write_still=True)
    im = Image.open('/tmp/_h.png').convert('RGB'); d = ImageDraw.Draw(im)
    for k in range(0, 18):   # a grid line every 0.01
        q = k * 0.01 / H * 500; d.line([(0, 499 - q), (499, 499 - q)], fill=(0, 255, 255) if k % 5 == 0 else (90, 90, 90)); d.text((2, 488 - q), f'{y0 + k * 0.01:.3f}', fill=(255, 255, 0))
        for sg in (-1, 1): d.line([(250 + sg * q, 0), (250 + sg * q, 499)], fill=(0, 255, 255) if k % 5 == 0 else (90, 90, 90))
    d.text((60, 4), os.path.basename(f), fill=(255, 0, 255)); tiles.append(im)
n = min(4, len(tiles)); S = Image.new('RGB', (500 * n, 500 * -(-len(tiles) // n)))
for i, t in enumerate(tiles): S.paste(t, (i % n * 500, i // n * 500))
S.save(out)
