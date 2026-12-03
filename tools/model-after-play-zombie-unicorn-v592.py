"""Original zombie unicorn for the brutal-mode difficulty card, After Play 5.9.2.

A pale, rotting unicorn: organic body built from a skin-modifier skeleton,
an exposed rib cage on its left flank, a cracked spiral horn, a matted faded
pink mane and tail, one glowing eye and one empty socket, stitches across
the neck and a broken foreleg with bone showing. Blender 4.5.
Run: tools/blender-portable/.../blender.exe -b -P tools/model-after-play-zombie-unicorn-v592.py
"""
import bpy, bmesh, math, random
from mathutils import Vector
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'games/kinderparadies/assets/menu-v592'
OUT.mkdir(parents=True, exist_ok=True)
rng = random.Random(592)
bpy.ops.wm.read_factory_settings(use_empty=True)


def mat(name, col, rough=.7, metal=0., emit=None, strength=0.):
    m = bpy.data.materials.new(name); m.use_nodes = True
    p = m.node_tree.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = (*col, 1)
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    if emit:
        p.inputs['Emission Color'].default_value = (*emit, 1)
        p.inputs['Emission Strength'].default_value = strength
    return m


COAT = mat('ZombieCoat', (.2, .17, .23), .8)
ROT = mat('RotPatch', (.26, .05, .06), .5)
FLESH = mat('RawFlesh', (.36, .07, .07), .45)
BONE = mat('Bone', (.86, .82, .7), .55)
HORN = mat('CrackedHorn', (1., .8, .3), .25, .4, emit=(1., .75, .3), strength=.3)
MANE = mat('FadedMane', (.85, .25, .55), .9)
HOOF = mat('Hoof', (.12, .11, .1), .6)
EYE = mat('GlowEye', (.6, .95, 1.), .2, emit=(.55, .95, 1.), strength=6.)
VOID = mat('EmptySocket', (.01, .01, .01), 1.)
STITCH = mat('Stitch', (.05, .04, .04), .8)


def skin_body():
    # (position, radius) nodes and the edges between them.
    nodes = {
        'tail': ((0, -.95, 1.28), .26), 'hip': ((0, -.62, 1.3), .4), 'mid': ((0, -.05, 1.24), .43),
        'chest': ((0, .5, 1.3), .41), 'withers': ((0, .78, 1.48), .3),
        'neck1': ((0, .98, 1.78), .22), 'neck2': ((0, 1.12, 2.02), .19), 'poll': ((0, 1.22, 2.18), .17),
        'face': ((0, 1.45, 2.06), .15), 'muzzle': ((0, 1.66, 1.9), .12),
        'fl_sh': ((.2, .55, 1.0), .15), 'fl_kn': ((.22, .62, .58), .09), 'fl_ft': ((.23, .6, .1), .075),
        'fr_sh': ((-.2, .55, 1.0), .15), 'fr_kn': ((-.25, .7, .6), .09), 'fr_ft': ((-.42, .82, .22), .07),
        'rl_sh': ((.22, -.68, 1.02), .2), 'rl_kn': ((.24, -.86, .62), .1), 'rl_ft': ((.23, -.74, .1), .075),
        'rr_sh': ((-.22, -.68, 1.02), .2), 'rr_kn': ((-.24, -.9, .62), .1), 'rr_ft': ((-.23, -.78, .1), .075),
    }
    edges = [('tail', 'hip'), ('hip', 'mid'), ('mid', 'chest'), ('chest', 'withers'), ('withers', 'neck1'), ('neck1', 'neck2'),
             ('neck2', 'poll'), ('poll', 'face'), ('face', 'muzzle'),
             ('chest', 'fl_sh'), ('fl_sh', 'fl_kn'), ('fl_kn', 'fl_ft'), ('chest', 'fr_sh'), ('fr_sh', 'fr_kn'), ('fr_kn', 'fr_ft'),
             ('hip', 'rl_sh'), ('rl_sh', 'rl_kn'), ('rl_kn', 'rl_ft'), ('hip', 'rr_sh'), ('rr_sh', 'rr_kn'), ('rr_kn', 'rr_ft')]
    names = list(nodes)
    mesh = bpy.data.meshes.new('UnicornBody')
    mesh.from_pydata([nodes[n][0] for n in names], [(names.index(a), names.index(b)) for a, b in edges], [])
    ob = bpy.data.objects.new('UnicornBody', mesh); bpy.context.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob; ob.select_set(True)
    skin = ob.modifiers.new('Skin', 'SKIN')
    for i, n in enumerate(names):
        r = nodes[n][1]
        ob.data.skin_vertices[0].data[i].radius = (r, r * (1.15 if n in ('mid', 'chest', 'hip') else 1.))
    ob.data.skin_vertices[0].data[names.index('mid')].use_root = True
    sub = ob.modifiers.new('Smooth', 'SUBSURF'); sub.levels = 3; sub.render_levels = 3
    bpy.ops.object.modifier_apply(modifier='Skin'); print('AFTER SKIN', len(ob.data.vertices))
    bpy.ops.object.modifier_apply(modifier='Smooth'); print('AFTER SUBSURF', len(ob.data.vertices))
    # Lumpy, sunken surface.
    bm = bmesh.new(); bm.from_mesh(ob.data)
    for v in bm.verts:
        n = math.sin(v.co.x * 23) * math.cos(v.co.y * 17) * math.sin(v.co.z * 19)
        v.co += v.normal * n * .012
    bm.to_mesh(ob.data); bm.free()
    ob.data.materials.append(COAT); ob.data.materials.append(ROT)
    # Rot patches: faces in a few blotches get the second material.
    centres = [Vector((.3, -.3, 1.3)), Vector((-.32, .2, 1.15)), Vector((.15, 1.05, 1.85)), Vector((-.2, -.75, .9)), Vector((0, -.4, 1.62)), Vector((-.18, .62, .8)), Vector((.1, 1.5, 2.0)), Vector((.28, -.8, .7))]
    for poly in ob.data.polygons:
        c = poly.center
        if any((c - k).length < .1 + .03 * math.sin(c.x * 40) for k in centres):
            poly.material_index = 1
    for poly in ob.data.polygons:
        poly.use_smooth = True
    return ob


def tube(name, a, b, r, m, segs=10):
    a, b = Vector(a), Vector(b)
    d = b - a
    bpy.ops.mesh.primitive_cylinder_add(vertices=segs, radius=r, depth=d.length, location=(a + b) / 2)
    o = bpy.context.object; o.name = name
    o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d.normalized())
    o.data.materials.append(m)
    for p in o.data.polygons:
        p.use_smooth = True
    return o


def ball(name, at, r, m, scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=12, radius=r, location=at)
    o = bpy.context.object; o.name = name; o.scale = scale; o.data.materials.append(m)
    for p in o.data.polygons:
        p.use_smooth = True
    return o


parts = [skin_body()]
# Exposed rib cage on the left flank: a raw cavity and bare ribs over it.
parts.append(ball('Cavity', (.33, .1, 1.22), .26, FLESH, (.35, 1.25, .9)))
for i in range(6):
    y = -.18 + i * .1
    bpy.ops.mesh.primitive_torus_add(major_radius=.3, minor_radius=.018, major_segments=24, minor_segments=6,
                                     location=(.06, y, 1.24), rotation=(0, math.radians(90), 0))
    rib = bpy.context.object; rib.name = 'Rib'; rib.data.materials.append(BONE)
    # Keep only the outer arc on the flank.
    bm = bmesh.new(); bm.from_mesh(rib.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < -.05 or abs(v.co.y) > .26], context='VERTS')
    bm.to_mesh(rib.data); bm.free(); parts.append(rib)
# Broken foreleg: bone pokes out at the knee.
parts.append(tube('BoneShard', (-.25, .7, .6), (-.3, .8, .78), .03, BONE, 8))
parts.append(ball('Wound', (-.25, .7, .62), .1, FLESH, (1, 1, 1.2)))
# Hooves.
for at in [(.23, .6, .06), (-.42, .82, .17), (.23, -.74, .06), (-.23, -.78, .06)]:
    parts.append(tube('Hoof', (at[0], at[1], at[2] - .05), (at[0], at[1], at[2] + .07), .085, HOOF, 12))
# Cracked spiral horn from the forehead.
base, tip = Vector((0, 1.4, 2.3)), Vector((0, 1.82, 3.1))
bpy.ops.mesh.primitive_cone_add(vertices=16, radius1=.1, radius2=.004, depth=(tip - base).length, location=(base + tip) / 2)
horn = bpy.context.object; horn.name = 'Horn'
horn.rotation_mode = 'QUATERNION'; horn.rotation_quaternion = Vector((0, 0, 1)).rotation_difference((tip - base).normalized())
horn.data.materials.append(HORN)
parts.append(horn)
for k in range(14):
    t = k / 14.
    p = base.lerp(tip, t)
    a = t * math.tau * 3
    off = Vector((math.cos(a), 0, math.sin(a))) * .1 * (1 - t)
    parts.append(ball('HornRidge', p + off, .012 * (1 - t) + .006, HOOF))
# Ears, one torn.
parts.append(tube('Ear', (.08, 1.2, 2.3), (.12, 1.14, 2.48), .035, COAT, 8))
parts.append(tube('TornEar', (-.08, 1.2, 2.3), (-.11, 1.18, 2.38), .035, ROT, 8))
# Eyes: one glowing, one empty socket.
parts.append(ball('Eye', (.11, 1.42, 2.13), .035, EYE))
parts.append(ball('Socket', (-.11, 1.42, 2.13), .04, VOID, (1, 1, .8)))
# Matted mane down the neck and a thin, ragged tail.
for i in range(22):
    t = i / 21.
    at = Vector((0, 1.2, 2.2)).lerp(Vector((0, .72, 1.6)), t)
    for k in range(5):
        side = rng.uniform(-.08, .08)
        end = at + Vector((side * 2, rng.uniform(-.12, .02), -rng.uniform(.18, .38)))
        parts.append(tube('Mane', at + Vector((side, 0, .04)), end, rng.uniform(.03, .05), MANE, 6))
for k in range(9):
    a = Vector((0, -1.0, 1.32))
    parts.append(tube('Tail', a, a + Vector((rng.uniform(-.12, .12), -rng.uniform(.1, .3), -rng.uniform(.6, .95))), rng.uniform(.015, .025), MANE, 6))
# Stitches across the neck.
for k in range(7):
    p = Vector((.15, .92 + k * .045, 1.72 + k * .05))
    parts.append(tube('Stitch', p + Vector((.02, -.03, 0)), p + Vector((.02, .03, .02)), .006, STITCH, 4))

for o in bpy.data.objects:
    o.select_set(True)
bpy.context.view_layer.objects.active = parts[0]
bpy.ops.object.join()
body = bpy.context.object; body.name = 'ZombieUnicorn'
bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
bpy.ops.export_scene.gltf(filepath=str(OUT / 'zombie-unicorn.glb'), export_format='GLB', use_selection=False, export_apply=True)
print('ZOMBIE UNICORN', len(body.data.vertices), 'verts')
