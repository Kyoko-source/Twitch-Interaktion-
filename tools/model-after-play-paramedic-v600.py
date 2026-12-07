"""After Play 6.0.0: the paramedic in the ambulance (original body and clothes on
the credited scanned head).

Run after paint-after-play-paramedic-v600.py:
    blender -b -P tools/model-after-play-paramedic-v600.py
Head base: the project's Lee Perry-Smith scan (CC BY 3.0) as already used for
the clown and the visitors. Body, uniform, gloves, radio, stethoscope and hair
are original geometry. Seated pose, origin at the middle of the seat.
Rig: Paramedic > Torso, HeadRig (neck pivot), ArmL/ArmR (shoulder pivots), Legs.
Blender coordinates: up +Z, faces -Y (glTF/Godot: faces +Z).
"""
import json
import math
import random
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector as V
from mathutils.noise import noise

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / 'games/kinderparadies/assets'
OUT = ASSETS / 'ambulance-v600'
HEAD_SCALE = .74
SHOULDER = .55
NECK = .66
HEAD_AT = V((0, -.045, SHOULDER + .262))
EYE_W = .283
rng = random.Random(600)
bpy.ops.wm.read_factory_settings(use_empty=True)


def material(name, color, rough=.85, metal=0., emission=None, strength=1., texture=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    p = m.node_tree.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = (*color, 1); p.inputs['Roughness'].default_value = rough; p.inputs['Metallic'].default_value = metal
    if emission:
        p.inputs['Emission Color'].default_value = (*emission, 1); p.inputs['Emission Strength'].default_value = strength
    if texture:
        t = m.node_tree.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(str(texture))
        m.node_tree.links.new(t.outputs['Color'], p.inputs['Base Color'])
    return m


SKIN = material('Paramedic skin', (.62, .46, .37), .6)
FACE = material('Paramedic face', (1, 1, 1), .55, texture=OUT / 'paramedic-face.png')
RED = material('Rescue jacket red', (.62, .05, .045), .75)
YELLOW = material('Rescue jacket fluorescent yellow', (.80, .86, .06), .7, emission=(.30, .33, .02), strength=.25)
REFLECT = material('Reflective tape', (.78, .80, .82), .25, .6, emission=(.20, .21, .22), strength=.35)
NAVY = material('Rescue trousers navy', (.05, .065, .11), .9)
BOOT = material('Safety boots', (.03, .03, .03), .45)
GLOVE = material('Nitrile glove blue', (.16, .30, .78), .35)
BLACK = material('Radio plastic', (.025, .025, .028), .4)
STEEL = material('Stethoscope steel', (.75, .76, .78), .2, .9)
TUBE = material('Stethoscope tubing', (.06, .06, .07), .5)
HAIR = material('Short dark hair', (.07, .055, .045), .9)
SCLERA = material('Eye white', (.80, .76, .70), .15)
IRIS = material('Eye brown', (.10, .06, .035), .1)


def new_obj(name, verts, faces, mats):
    d = bpy.data.meshes.new(name); d.from_pydata([tuple(v) for v in verts], [], faces); d.update()
    for m in mats: d.materials.append(m)
    o = bpy.data.objects.new(name, d); bpy.context.collection.objects.link(o)
    bm = bmesh.new(); bm.from_mesh(d); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(d); bm.free()
    for p in d.polygons: p.use_smooth = True
    return o


def curve(points, t):
    span = len(points) - 1; i = min(int(t * span), span - 1); f = t * span - i
    a, b, c, d = points[max(i - 1, 0)], points[i], points[i + 1], points[min(i + 2, span)]
    return [.5 * (2 * y + (z - x) * f + (2 * x - 5 * y + 4 * z - w) * f * f + (3 * y - x - 3 * z + w) * f ** 3) for x, y, z, w in zip(a, b, c, d)]


def tube(name, points, mat, rings=24, sides=16, shape=None, caps=True):
    """points: (x, y, z, half_width, half_depth). shape(t, angle) scales radius."""
    verts, faces = [], []
    for r in range(rings + 1):
        t = r / rings; x, y, z, w, d = curve(points, t)
        c = V((x, y, z))
        ahead = V(curve(points, min(1, t + .01))[:3]) - V(curve(points, max(0, t - .01))[:3]); ahead.normalize()
        side = V((1, 0, 0)) if abs(ahead.x) < .9 else V((0, 1, 0))
        depth = ahead.cross(side).normalized(); side = depth.cross(ahead).normalized()
        for s in range(sides):
            a = math.tau * s / sides; k = 1 + (shape(t, a) if shape else 0)
            verts.append(c + side * math.cos(a) * w * k + depth * math.sin(a) * d * k)
    for r in range(rings):
        for s in range(sides):
            a, b = r * sides + s, r * sides + (s + 1) % sides; faces.append((a, b, b + sides, a + sides))
    if caps:
        for ring, flip in ((0, True), (rings, False)):
            ctr = sum((verts[ring * sides + s] for s in range(sides)), V()) / sides; verts.append(ctr); ci = len(verts) - 1
            for s in range(sides):
                a, b = ring * sides + s, ring * sides + (s + 1) % sides; faces.append((b, a, ci) if flip else (a, b, ci))
    return new_obj(name, verts, faces, [mat])


def box(name, centre, size, mat, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=centre, rotation=rot)
    o = bpy.context.active_object; o.name = name; o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    bev = o.modifiers.new('b', 'BEVEL'); bev.width = min(size) * .18; bev.segments = 3
    bpy.ops.object.modifier_apply(modifier='b')
    o.data.materials.append(mat)
    for p in o.data.polygons: p.use_smooth = True
    return o


def join(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]; bpy.ops.object.join(); objs[0].name = name; return objs[0]


def skinned(name, points, edges, mats, zone=None, levels=2):
    """Organic shape from a skin-modifier skeleton; zone(center) picks the material index."""
    me = bpy.data.meshes.new(name); me.from_pydata([p for p, r in points], edges, []); me.update()
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o)
    o.modifiers.new('skin', 'SKIN')
    for i, (p, r) in enumerate(points): me.skin_vertices[0].data[i].radius = r
    me.skin_vertices[0].data[0].use_root = True
    sub = o.modifiers.new('sub', 'SUBSURF'); sub.levels = levels
    bpy.context.view_layer.objects.active = o; bpy.ops.object.select_all(action='DESELECT'); o.select_set(True)
    bpy.ops.object.modifier_apply(modifier='skin'); bpy.ops.object.modifier_apply(modifier='sub')
    me.materials.clear()
    for m in mats: me.materials.append(m)
    for f in me.polygons:
        f.use_smooth = True
        if zone: f.material_index = zone(f.center)
    return o


# ---------------------------------------------------------------- head
def uv_of(bm, layer):
    out = {}
    for v in bm.verts:
        if v.link_loops:
            uv = v.link_loops[0][layer].uv; out[v] = (uv.x, 1 - uv.y)
    return out


def cut(bm, layer, test):
    faces = []
    for f in bm.faces:
        u = sum(l[layer].uv.x for l in f.loops) / len(f.loops); w = 1 - sum(l[layer].uv.y for l in f.loops) / len(f.loops)
        if f.calc_center_median().y < .03 and test(u, w): faces.append(f)
    bmesh.ops.delete(bm, geom=faces, context='FACES_ONLY')
    bmesh.ops.delete(bm, geom=[e for e in bm.edges if not e.link_faces], context='EDGES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.is_valid and not v.link_faces], context='VERTS')


def build_head():
    bpy.ops.import_scene.gltf(filepath=str(ASSETS / 'detail-v310/clown-v310.glb'))
    head = bpy.data.objects['Head']
    for o in list(bpy.data.objects):
        if o is not head: bpy.data.objects.remove(o)
    head.parent = None; head.location = (0, 0, 0); head.data.materials.clear()
    head.data.materials.append(FACE)
    bm = bmesh.new(); bm.from_mesh(head.data); layer = bm.loops.layers.uv.active; bm.normal_update()
    # A fuller, living face than the visitors': soften the scan's hollows a little.
    uvs = uv_of(bm, layer)
    eye_centres = []
    for cu in (.43, .575):
        # Open the closed lids into a narrow, tired slit; the eyeball sits behind.
        rim_verts = [v for v, (u, w) in uvs.items() if v.co.y < .03 and ((u - cu) / .034) ** 2 + ((w - EYE_W) / .02) ** 2 < 1]
        if rim_verts:
            eye_centres.append(sum((v.co for v in rim_verts), V()) / len(rim_verts))
        cut(bm, layer, lambda u, w, cu=cu: ((u - cu) / .026) ** 2 + ((w - EYE_W) / .0115) ** 2 < 1)
        uvs = uv_of(bm, layer)
    bm.to_mesh(head.data); bm.free()
    if 'custom_normal' in head.data.attributes: head.data.attributes.remove(head.data.attributes['custom_normal'])
    for p in head.data.polygons: p.use_smooth = True
    parts = [head]
    for c in eye_centres:
        bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=14, radius=.0215, location=c + V((0, .0125, 0)))
        ball = bpy.context.active_object; ball.data.materials.append(SCLERA)
        for p in ball.data.polygons: p.use_smooth = True
        bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=8, radius=.0092, location=c + V((0, .0125 - .0195, 0)))
        iris = bpy.context.active_object; iris.scale = (1, .45, 1); iris.data.materials.append(IRIS)
        bpy.ops.object.transform_apply(scale=True)
        parts += [ball, iris]
    # Short hair: the scalp shell pushed out a few millimetres, above the brow and ears.
    hair = head.copy(); hair.data = head.data.copy(); bpy.context.collection.objects.link(hair)
    bm = bmesh.new(); bm.from_mesh(hair.data); bm.normal_update()
    top = max(v.co.z for v in bm.verts)
    # How far a point is above the hairline (negative: below it). The shell
    # sinks under the skin along the line, so the hairline is the smooth
    # intersection instead of the scan's zigzag triangle edges.
    def above(co):
        front = co.z - (.112 - max(0, co.y + .03) * 1.1)
        side = (co.z + .01) if (co.y > .02 and abs(co.x) > .05) else -1
        return max(front, side)
    def ramp(x):
        t = min(1, max(0, (x + .012) / .016)); return t * t * (3 - 2 * t)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if all(above(v.co) < -.012 for v in f.verts)], context='FACES')
    bm.normal_update()
    for v in bm.verts:
        k = ramp(above(v.co))
        v.co += v.normal * ((.0045 + .002 * noise(v.co * 90)) * k - .006 * (1 - k))
    bm.to_mesh(hair.data); bm.free()
    hair.data.materials.clear(); hair.data.materials.append(HAIR)
    bpy.context.view_layer.objects.active = hair; bpy.ops.object.select_all(action='DESELECT'); hair.select_set(True)
    solidify = hair.modifiers.new('s', 'SOLIDIFY'); solidify.thickness = .004; bpy.ops.object.modifier_apply(modifier='s')
    parts.append(hair)
    for o in parts:
        o.select_set(True)
    # Thin the scanned face, not the hair: decimating the hairline makes it ragged.
    bpy.context.view_layer.objects.active = head; bpy.ops.object.select_all(action='DESELECT'); head.select_set(True)
    dec = head.modifiers.new('d', 'DECIMATE'); dec.ratio = .4; bpy.ops.object.modifier_apply(modifier='d')
    head = join(parts, 'Head')
    head.scale = (HEAD_SCALE,) * 3; head.location = HEAD_AT
    bpy.context.view_layer.objects.active = head; bpy.ops.object.select_all(action='DESELECT'); head.select_set(True)
    bpy.ops.object.transform_apply(location=True, scale=True)
    for p in head.data.polygons: p.use_smooth = True
    return head


# ---------------------------------------------------------------- body
def jacket_zone(c):
    # Red yoke over the shoulders, fluorescent yellow below, two reflective bands.
    if .14 < c.z < .19 or .27 < c.z < .32: return 2
    return 0 if c.z > .40 else 1


def build():
    head = build_head()
    neck = tube('neck', [(0, .0, .56, .058, .055), (0, -.008, .66, .054, .052), (0, -.02, .76, .05, .048)], SKIN, 8, 16)
    torso = skinned('jacket', [(V((0, .0, .0)), (.19, .14)), (V((0, .01, .16)), (.175, .13)), (V((0, .0, .34)), (.20, .135)),
                               (V((0, -.005, .49)), (.215, .13)), (V((0, .0, .60)), (.085, .08)),
                               (V((-.20, .0, .535)), (.075, .07)), (V((.20, .0, .535)), (.075, .07))],
                    [(0, 1), (1, 2), (2, 3), (3, 4), (3, 5), (3, 6)], [RED, YELLOW, REFLECT], jacket_zone, 2)
    # Stand-up collar, zip line, chest radio with antenna, epaulette loops.
    collar = tube('collar', [(0, .005, .575, .095, .088), (0, .005, .64, .088, .082)], RED, 4, 28, caps=False)
    sol = collar.modifiers.new('s', 'SOLIDIFY'); sol.thickness = .008
    bpy.context.view_layer.objects.active = collar; bpy.ops.object.select_all(action='DESELECT'); collar.select_set(True); bpy.ops.object.modifier_apply(modifier='s')
    zip_line = box('zip', (0, -.148, .30), (.012, .012, .56), BLACK)
    radio = box('radio', (-.11, -.15, .42), (.055, .035, .11), BLACK)
    antenna = tube('antenna', [(-.125, -.15, .47, .006, .006), (-.125, -.152, .56, .005, .005)], BLACK, 4, 8)
    clip = box('radio clip', (-.11, -.128, .45), (.03, .01, .03), BLACK)
    # Stethoscope round the neck, hanging down the chest.
    loop = [(-.07, -.06, .61, .007, .007), (-.11, -.03, .60, .007, .007), (-.08, .06, .63, .007, .007), (0, .09, .645, .007, .007),
            (.08, .06, .63, .007, .007), (.11, -.03, .60, .007, .007), (.07, -.10, .52, .007, .007), (.065, -.145, .40, .007, .007)]
    steth = tube('stethoscope', loop, TUBE, 40, 8)
    bell = tube('chestpiece', [(.065, -.147, .385, .02, .02), (.065, -.155, .375, .022, .022), (.065, -.16, .368, .016, .016)], STEEL, 3, 16)
    end_l = tube('earpiece', [(-.07, -.06, .61, .006, .006), (-.06, -.13, .50, .005, .005), (-.075, -.15, .46, .004, .004)], STEEL, 8, 8)
    torso = join([torso, neck, collar, zip_line, radio, antenna, clip, steth, bell, end_l], 'Torso')

    arms = []
    for side, key in ((-1, 'ArmL'), (1, 'ArmR')):
        sh = V((side * .22, 0, .535)); el = V((side * .27, -.11, .29)); wr = V((side * .22, -.36, .23))
        upper = tube(key + ' sleeve upper', [(sh.x, sh.y, sh.z, .075, .07), ((sh.x + el.x) / 2, (sh.y + el.y) / 2, (sh.z + el.z) / 2, .066, .062), (el.x, el.y, el.z, .062, .06)],
                     RED, 14, 18, lambda t, a: .05 * noise(V((t * 6, a, side))))
        lower = tube(key + ' sleeve lower', [(el.x, el.y, el.z, .062, .06), ((el.x + wr.x) / 2, (el.y + wr.y) / 2, (el.z + wr.z) / 2, .054, .05), (wr.x, wr.y + .02, wr.z, .048, .046)],
                     YELLOW, 14, 18, lambda t, a: .05 * noise(V((t * 6, a, side + 3))))
        mid = el.lerp(wr, .5); d = (wr - el).normalized() * .025
        band = tube(key + ' band', [((mid - d).x, (mid - d).y, (mid - d).z, .057, .053), ((mid + d).x, (mid + d).y, (mid + d).z, .056, .052)], REFLECT, 2, 18, caps=False)
        # Blue nitrile glove: palm and five short fingers, curled slightly.
        palm_a = wr + V((0, -.02, 0)); palm_b = wr + V((side * -.005, -.11, -.015))
        bits = [upper, lower, band, tube(key + ' cuff', [(wr.x, wr.y + .005, wr.z, .036, .03), (palm_a.x, palm_a.y, palm_a.z, .04, .022)], GLOVE, 4, 14),
                tube(key + ' palm', [(palm_a.x, palm_a.y, palm_a.z, .042, .022), (palm_b.x, palm_b.y, palm_b.z, .046, .018)], GLOVE, 6, 14)]
        for f in range(5):
            thumb = f == 0
            base = palm_b + V((side * (-.032 + f * .016), .0, 0)) if not thumb else palm_a + V((side * -.042, -.035, -.005))
            direction = V((side * (-.45 if thumb else (f - 2.5) * .05), -1, -.35)).normalized()
            length = .06 if thumb else (.072, .082, .078, .062)[f - 1]
            pts = [base]
            for k in range(3):
                direction = (direction + V((0, .0, -.35))).normalized(); pts.append(pts[-1] + direction * length / 3)
            bits.append(tube(key + ' finger', [(p.x, p.y, p.z, .0095 * (1 - k * .12), .0085 * (1 - k * .12)) for k, p in enumerate(pts)], GLOVE, 9, 10))
        arm = join(bits, key)
        for v in arm.data.vertices: v.co -= sh
        arm.location = sh; arms.append(arm)

    legs = []
    for side in (-1, 1):
        hip = V((side * .10, -.02, .0)); knee = V((side * .11, -.46, .03)); ankle = V((side * .12, -.50, -.40))
        thigh = tube('thigh', [(hip.x, hip.y + .04, hip.z, .095, .09), ((hip.x + knee.x) / 2, (hip.y + knee.y) / 2, .02, .082, .075), (knee.x, knee.y, knee.z, .068, .068)], NAVY, 14, 18,
                     lambda t, a: .04 * noise(V((t * 5, a * 2, side))))
        shin = tube('shin', [(knee.x, knee.y, knee.z, .068, .068), ((knee.x + ankle.x) / 2, (knee.y + ankle.y) / 2, (knee.z + ankle.z) / 2, .06, .058), (ankle.x, ankle.y, ankle.z + .03, .055, .055)], NAVY, 14, 18,
                    lambda t, a: .04 * noise(V((t * 5, a * 2, side + 7))))
        band = tube('shin band', [(knee.x, knee.y - .035, -.17, .063, .061), (knee.x, knee.y - .038, -.21, .062, .06)], REFLECT, 2, 18, caps=False)
        boot = tube('boot', [(ankle.x, ankle.y + .05, -.38, .05, .058), (ankle.x, ankle.y - .04, -.45, .052, .04), (ankle.x, ankle.y - .17, -.47, .05, .03), (ankle.x, ankle.y - .21, -.475, .044, .022)], BOOT, 14, 16)
        sole = box('sole', (ankle.x, ankle.y - .08, -.49), (.1, .3, .025), BOOT)
        legs += [thigh, shin, band, boot, sole]
    legs = join(legs, 'Legs')

    rig = bpy.data.objects.new('Paramedic', None); bpy.context.collection.objects.link(rig)
    head_rig = bpy.data.objects.new('HeadRig', None); bpy.context.collection.objects.link(head_rig)
    head_rig.parent = rig; head_rig.location = (0, 0, NECK)
    for v in head.data.vertices: v.co.z -= NECK
    head.parent = head_rig
    for o in [torso, legs] + arms: o.parent = rig
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in bpy.data.objects if o.type == 'MESH')
    if '--preview' in sys.argv:
        preview(rig)
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(filepath=str(OUT / 'paramedic.glb'), export_format='GLB', use_selection=True, export_cameras=False, export_lights=False)
    print('PARAMEDIC', tris, flush=True)
    return tris


def preview(rig):
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE_NEXT' if 'BLENDER_EEVEE_NEXT' in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items] else 'BLENDER_EEVEE'
    scene.render.resolution_x = 900; scene.render.resolution_y = 900
    world = bpy.data.worlds.new('w'); world.color = (.12, .12, .13); scene.world = world
    for loc, energy in (((-1.2, -2, 1.6), 300), ((1.5, -1.0, 1.0), 120), ((0, 1.5, 2), 150)):
        light = bpy.data.lights.new('l', 'AREA'); light.energy = energy; light.size = 1.5
        lo = bpy.data.objects.new('l', light); lo.location = loc; bpy.context.collection.objects.link(lo)
        lo.rotation_euler = (V((0, 0, .5)) - V(loc)).to_track_quat('-Z', 'Y').to_euler()
    for name, loc, target in (('body', (1.2, -1.9, .55), (0, -.15, .2)), ('face', (.18, -.62, .86), (0, -.05, .83))):
        cam = bpy.data.cameras.new(name); co = bpy.data.objects.new(name, cam); bpy.context.collection.objects.link(co)
        co.location = loc; co.rotation_euler = (V(target) - V(loc)).to_track_quat('-Z', 'Y').to_euler()
        cam.lens = 50 if name == 'body' else 85
        scene.camera = co; scene.render.filepath = str(Path(sys.argv[sys.argv.index('--preview') + 1]) / f'paramedic-{name}.png')
        bpy.ops.render.render(write_still=True)
    for o in list(bpy.data.objects):
        if o.type in ('CAMERA', 'LIGHT'): bpy.data.objects.remove(o)


tris = build()
(OUT / 'paramedic-provenance.json').write_text(json.dumps({
    'head_base': 'Lee Perry-Smith head scan, CC BY 3.0, via the existing credited clown derivative, eyes opened, repainted as a living adult',
    'original': ['body', 'rescue uniform', 'gloves', 'boots', 'radio', 'stethoscope', 'hair', 'eyes', 'face painting'],
    'models': {'paramedic': tris}}, indent=2), encoding='utf-8')
(OUT / 'LICENSE.txt').write_text('Paramedic head: Infinite, 3D Head Scan by Lee Perry-Smith, CC BY 3.0 (https://creativecommons.org/licenses/by/3.0/),\n'
                                 'reshaped and repainted for After Play. Body, uniform and accessories are original.\n', encoding='utf-8')
