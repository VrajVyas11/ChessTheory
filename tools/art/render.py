"""Renders the photographs in src/art/photos from real positions, with Blender Cycles.

blender -b chess_set.blend --python render.py -- <hdri> <out folder> <width> <samples> [scene ...]
The marble set is "Chess Set" by Riley Queen, Poly Haven, CC0.
"""
import math, os, sys
import bpy
from mathutils import Vector

hdri, out, width, samples, *only = sys.argv[sys.argv.index('--') + 1:]
SQ, TOP = 0.0579, 0.0174
KIND = dict(p='pawn', n='knight', b='bishop', r='rook', q='queen', k='king')
scene = bpy.context.scene
source = {}
for o in list(bpy.data.objects):
    if o.name.startswith('piece_'):
        _, kind, side, *_ = o.name.split('_')
        source.setdefault((side, kind), o)
        o.hide_render = True


def at(sq, z=TOP):
    return Vector((-('abcdefgh'.index(sq[0]) - 3.5) * SQ, (3.5 - (int(sq[1]) - 1)) * SQ, z))


def place(fen, skip=()):
    for o in [o for o in bpy.data.objects if o.get('placed')]:
        bpy.data.objects.remove(o)
    for r, row in enumerate(fen.split()[0].split('/')):
        f = 0
        for c in row:
            if c.isdigit():
                f += int(c)
                continue
            sq = 'abcdefgh'[f] + str(8 - r)
            f += 1
            if sq in skip:
                continue
            side = 'white' if c.isupper() else 'black'
            o = source[side, KIND[c.lower()]].copy()
            o['placed'] = sq
            o.hide_render = False
            o.location = at(sq)
            # A hand never puts pieces down perfectly straight.
            o.rotation_euler.z += math.radians((hash_(sq) - 0.5) * (14 if c.lower() == 'n' else 50))
            scene.collection.objects.link(o)


def hash_(s):
    return (sum(ord(c) * (i * 31 + 7) for i, c in enumerate(s)) * 73 % 101) / 101


def light(name, loc, target, size, power, color):
    data = bpy.data.lights.new(name, 'AREA')
    data.size, data.energy, data.color = size, power, color
    o = bpy.data.objects.new(name, data)
    o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    scene.collection.objects.link(o)


# Petrol room, one warm window light, a cool rim light from behind.
table = bpy.data.materials.new('table')
table.use_nodes = True
b = table.node_tree.nodes['Principled BSDF']
b.inputs['Base Color'].default_value = (0.006, 0.045, 0.05, 1)
b.inputs['Roughness'].default_value = 0.42
bpy.ops.mesh.primitive_plane_add(size=12, location=(0, 0, 0))
bpy.context.object.data.materials.append(table)
light('key', (-0.9, 0.25, 0.85), (0, 0, 0), 0.7, 19, (1, 0.80, 0.58))
light('rim', (0.7, 1.0, 0.5), (0, 0, 0.03), 0.5, 10, (0.45, 0.93, 0.95))
light('fill', (0.5, -1.1, 0.7), (0, 0, 0), 1.0, 3.5, (0.8, 0.95, 0.95))

world = scene.world or bpy.data.worlds.new('w')
scene.world = world
world.use_nodes = True
nt = world.node_tree
nt.nodes.clear()
env, bg, o = nt.nodes.new('ShaderNodeTexEnvironment'), nt.nodes.new('ShaderNodeBackground'), nt.nodes.new('ShaderNodeOutputWorld')
env.image = bpy.data.images.load(os.path.abspath(hdri))
bg.inputs['Strength'].default_value = 0.10
nt.links.new(env.outputs[0], bg.inputs[0])
wall, mix, ray = nt.nodes.new('ShaderNodeBackground'), nt.nodes.new('ShaderNodeMixShader'), nt.nodes.new('ShaderNodeLightPath')
wall.inputs['Color'].default_value = (0.008, 0.075, 0.082, 1)
nt.links.new(ray.outputs['Is Camera Ray'], mix.inputs[0])
nt.links.new(bg.outputs[0], mix.inputs[1])
nt.links.new(wall.outputs[0], mix.inputs[2])
nt.links.new(mix.outputs[0], o.inputs[0])

cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
scene.collection.objects.link(cam)
scene.camera = cam

START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR'
PIRC = 'rnbq1rk1/ppp1ppbp/3p1np1/8/3PP3/2N2N2/PPP1BPPP/R1BQ1RK1'
AUSTRIAN = 'rnbqk2r/ppp1ppbp/3p1np1/8/3PPP2/2N2N2/PPP3PP/R1BQKB1R'
KID = 'r1bq1rk1/ppp1n1bp/3p1np1/3Ppp2/2P1P3/2N2N2/PP2BPPP/R1BQ1RK1'
RETI = 'rnbq1rk1/ppp1ppbp/3p1np1/8/2P5/2N2NP1/PP1PPPBP/R1BQK2R'
# name: position, camera (x, y, z), look-at (x, y, z), lens, f-stop, square in focus
SCENES = {
    'hero': (PIRC, (-0.50, -0.56, 0.27), (0.03, -0.06, 0.012), 62, 3.2, 'g7'),
    'pirc': (AUSTRIAN, (0.40, -0.38, 0.30), (-0.03, 0.03, 0.01), 66, 3.5, 'e4'),
    'kings-indian': (KID, (-0.42, -0.30, 0.22), (0.0, 0.0, 0.015), 62, 3.2, 'f5'),
    'flank': (RETI, (-0.52, 0.30, 0.30), (-0.07, 0.09, 0.02), 72, 3.2, 'g2'),
    'learn': (PIRC, (-0.40, 0.10, 0.12), (-0.10, -0.09, 0.04), 72, 2.8, 'f6'),
    'review': (KID, (-0.20, -0.52, 0.62), (0.0, -0.015, 0.0), 62, 6.0, 'e4'),
    'game': (START, (-0.66, -0.10, 0.20), (0.0, 0.005, 0.03), 62, 3.5, 'f4'),
    'mistakes': ('6k1/5ppp/8/8/8/8/q4PPP/6K1', (0.52, -0.12, 0.17), (0.09, 0.135, 0.03), 62, 3.0, 'a2'),
    'done': ('6k1/5pbp/6p1/8/8/8/5q2/7K', (-0.56, -0.12, 0.20), (-0.165, 0.165, 0.025), 64, 4.0, 'g2'),
    'empty': ('8/8/8/8/4P3/8/8/8', (-0.34, 0.40, 0.20), (-0.02, 0.01, 0.01), 60, 2.8, 'e4'),
    'top': (START, (0, -0.001, 1.6), (0, 0, 0), 80, 22, 'e4'),
}

scene.render.engine = 'CYCLES'
prefs = bpy.context.preferences.addons['cycles'].preferences
for kind in ('OPTIX', 'CUDA'):
    try:
        prefs.compute_device_type = kind
        prefs.get_devices()
        for d in prefs.devices:
            d.use = d.type == kind
        break
    except TypeError:
        continue
c = scene.cycles
c.device, c.samples, c.use_denoising = 'GPU', int(samples), True
c.adaptive_threshold = 0.02
c.max_bounces = 8
scene.render.resolution_x, scene.render.resolution_y = int(width), int(int(width) * 0.625)
scene.render.resolution_percentage = 100
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
scene.view_settings.exposure = 0.35
scene.render.image_settings.file_format = 'PNG'

for name, (fen, pos, target, lens, stop, focus) in SCENES.items():
    if (only and name not in only) or (not only and name == 'top'):
        continue
    place(fen)
    if name in ('done', 'mistakes'):
        king = next(o for o in bpy.data.objects if o.get('placed') == ('h1' if name == 'done' else 'g1'))
        if name == 'done':
            king.rotation_euler = (math.radians(90), 0, math.radians(205))
            king.location += Vector((0.012, -0.012, 0.0185))
    cam.location = pos
    cam.rotation_euler = (Vector(target) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler()
    cam.data.lens, cam.data.clip_start = lens, 0.01
    cam.data.dof.use_dof = True
    cam.data.dof.aperture_fstop = stop
    cam.data.dof.focus_distance = (at(focus, 0.045) - Vector(pos)).length
    scene.render.filepath = os.path.join(os.path.abspath(out), name + '.png')
    bpy.ops.render.render(write_still=True)
    print('DONE', name, flush=True)
