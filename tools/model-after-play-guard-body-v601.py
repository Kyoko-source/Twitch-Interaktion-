"""After Play 6.0.1: the night guard's own body, seen from his eyes in the forest.

Run: blender -b --python tools/model-after-play-guard-body-v601.py [-- --preview DIR]
Original geometry built from the tube helpers of tools/model-after-play-visitors-v421.py.
Uniform shirt in the green of the guard's sleeves (scripts/guard_torch.gd), belt
with the security pager, trousers, shoes. Two arm poses: hanging, and pressed
on the knife wound (right fist round the handle, left hand flat beside it).
Rig: GuardBody > Torso, ArmsHanging, ArmsWound, BellyKnife.
Origin on the ground straight under the eyes (eye height 1.6 m).
Blender: up +Z, the guard faces +Y (Godot -Z, where the camera looks).
"""
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
source = (ROOT / 'tools/model-after-play-visitors-v421.py').read_text(encoding='utf-8')
exec(source.split('# ---------------------------------------------------------------- bodies')[0])
DEST = ROOT / 'games/kinderparadies/assets/ambulance-v600'
PAGER = ROOT / 'games/kinderparadies/assets/pager-v600/security-pager-blank.png'
V = Vector
AXIS_Y = -.06      # torso centre line, a little behind the eyes
WOUND = V((.015, .072, 1.0))


def lin(hex_color):
    c = [int(hex_color[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c)


def box(name, center, size, mat):
    x, y, z = center; a, b, c = (s / 2 for s in size)
    verts = [V((x + i * a, y + j * b, z + k * c)) for i in (-1, 1) for j in (-1, 1) for k in (-1, 1)]
    faces = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    return new_obj(name, verts, faces, [mat])


def pager_face(mat, center, w, h):
    bpy.ops.mesh.primitive_plane_add(size=1, location=center)
    p = bpy.context.object; p.name = 'Pager face'
    p.scale = (w, h, 1); p.rotation_euler = (math.radians(90), 0, math.pi)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    p.data.materials.append(mat)
    return p


def finger(name, base, direction, length, radius, skin, nail, curl=0.0, bend_axis=None):
    pts = [base]; d = direction.normalized()
    for k in range(3):
        if bend_axis is not None and curl:
            d = (d + bend_axis.cross(d) * curl).normalized()
        pts.append(pts[-1] + d * length / 3)
    sec = [(p.x, p.y, p.z, radius * (1 - k * .12) * (1.1 if 0 < k < 3 else 1), radius * (1 - k * .12) * .92) for k, p in enumerate(pts)]
    parts = [tube(name, sec, skin, 14, 10)]
    tip = pts[-1]; back = (pts[-1] - pts[-2]).normalized()
    up = bend_axis.cross(back).normalized() if bend_axis is not None else V((0, 0, 1))
    n = tip - back * .006 + up * radius * .55
    parts.append(tube(name + ' nail', [(n.x, n.y, n.z, radius * .7, .0018), ((n + back * .011).x, (n + back * .011).y, (n + back * .011).z, radius * .6, .0015)], nail, 4, 8))
    return parts


def hanging_hand(side, skin, nail, wrist):
    """Relaxed hand hanging at the thigh, palm towards the leg."""
    parts = [tube('palm', [(wrist.x, wrist.y, wrist.z, .026, .016), (wrist.x, wrist.y + .004, wrist.z - .05, .042, .017),
                           (wrist.x, wrist.y + .006, wrist.z - .088, .044, .015)], skin, 10, 14)]
    for f in range(4):
        base = wrist + V((0, .006, -.09)) + V((0, (f - 1.5) * .018, 0))
        base.x = wrist.x
        parts += finger('finger', base, V((side * -.08, .1, -1)), (.085, .095, .09, .072)[f], .0085, skin, nail, .18, V((0, 1, 0)) * side)
    thumb = wrist + V((side * -.012, .03, -.035))
    parts += finger('thumb', thumb, V((side * -.25, .6, -.8)), .065, .0105, skin, nail)
    return parts


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    shirt = material('Guard uniform shirt', lin('3b5446'), .92)
    shirt_dark = material('Guard shirt seams', lin('25362c'), .9)
    trousers = material('Guard uniform trousers', lin('1d2124'), .9)
    leather = material('Guard belt leather', lin('120f0d'), .45)
    metal = material('Guard buckle', lin('8f8a7d'), .3)
    shoe = material('Guard shoe leather', lin('0d0c0c'), .35)
    skin = material('Guard hand skin', lin('b98a72'), .55)
    nail = material('Guard nails', lin('d9b8a8'), .35)
    pager_shell = material('Pager shell', lin('1f2223'), .5)
    pager_img = material('Security pager', (1, 1, 1), .5, texture=PAGER)
    handle_m = material('Knife handle', (.04, .03, .025), .5)
    steel = material('Knife bolster', (.55, .55, .56), .35)
    steel.node_tree.nodes['Principled BSDF'].inputs['Metallic'].default_value = .85
    blood = material('Fresh blood', (.16, .005, .008), .25)

    torso = []
    # Shirt: hips to shoulders, a slight belly, tucked under the belt.
    torso.append(tube('shirt', [(0, AXIS_Y, .95, .172, .118), (0, AXIS_Y + .004, 1.06, .176, .124), (0, AXIS_Y + .002, 1.2, .186, .122),
                                (0, AXIS_Y - .004, 1.32, .196, .112), (0, AXIS_Y - .02, 1.37, .16, .08)], shirt, 28, 24))
    # First person: no collar or shoulders. They would fill the view from just below the eyes.
    front = AXIS_Y + .124
    # Buttons down the front (no pockets: from above they read as slabs).
    for i in range(6):
        torso.append(tube('button', [(0, front + .003, 1.0 + i * .075, .0065, .0065), (0, front + .007, 1.0 + i * .075, .006, .006)], metal, 2, 10))
    # Trousers: pelvis and two legs down to the shoes.
    torso.append(tube('pelvis', [(0, AXIS_Y, .8, .16, .11), (0, AXIS_Y, .9, .17, .115), (0, AXIS_Y, .98, .17, .116)], trousers, 8, 24))
    for side in (-1, 1):
        x = side * .095
        torso.append(tube('leg', [(x, AXIS_Y + .01, .86, .088, .09), (x, AXIS_Y + .02, .5, .068, .072), (side * .1, AXIS_Y + .005, .14, .056, .058),
                                  (side * .1, AXIS_Y, .08, .058, .06)], trousers, 18, 16))
        # Shoes pointing forward.
        torso.append(tube('shoe', [(side * .1, AXIS_Y - .07, .045, .048, .04), (side * .1, AXIS_Y + .02, .05, .052, .045),
                                   (side * .102, AXIS_Y + .13, .035, .046, .032), (side * .104, AXIS_Y + .19, .03, .03, .022)], shoe, 12, 14, power=2.6))
        torso.append(box('sole', (side * .1, AXIS_Y + .055, .008), (.1, .28, .016), shoe))
    # Belt with a buckle, belt loops and the security pager on the right hip.
    torso.append(tube('belt', [(0, AXIS_Y, .955, .178, .124), (0, AXIS_Y, .995, .178, .124)], leather, 3, 28))
    torso.append(box('buckle', (0, front + .004, .975), (.06, .012, .045), metal))
    torso.append(box('buckle hole', (0, front + .009, .975), (.036, .004, .024), leather))
    px = .118
    torso.append(box('pager clip', (px, front - .018, .97), (.03, .02, .06), pager_shell))
    torso.append(box('pager body', (px + .01, front - .005, .95), (.1, .024, .058), pager_shell))
    torso.append(pager_face(pager_img, (px + .01, front + .0075, .95), .098, .05))
    torso_obj = join(torso, 'Torso')

    hanging = []
    for side in (-1, 1):
        sh = V((side * .2, AXIS_Y - .02, 1.33)); el = V((side * .235, AXIS_Y + .0, 1.12)); wr = V((side * .245, AXIS_Y + .03, .86))
        hanging.append(tube('sleeve', [(sh.x, sh.y, sh.z, .062, .062), (el.x, el.y, el.z, .05, .05), (wr.x, wr.y, wr.z + .03, .044, .042)], shirt, 16, 16))
        hanging.append(tube('cuff', [(wr.x, wr.y, wr.z + .045, .046, .044), (wr.x, wr.y, wr.z + .015, .046, .044)], shirt_dark, 2, 16, caps=False))
        hanging.append(tube('wrist', [(wr.x, wr.y, wr.z + .03, .028, .022), (wr.x, wr.y, wr.z - .005, .027, .02)], skin, 3, 12))
        hanging += hanging_hand(side, skin, nail, wr - V((0, 0, .005)))
    hanging_obj = join(hanging, 'ArmsHanging')

    # The knife in the belly: the blade is inside, the handle points out and down.
    out = V((-.08, 1, -.55)).normalized()
    bolster = WOUND + out * .008
    grip_end = WOUND + out * .125
    knife = [tube('bolster', [(bolster.x, bolster.y, bolster.z, .013, .006), ((bolster + out * .012).x, (bolster + out * .012).y, (bolster + out * .012).z, .012, .0055)], steel, 2, 10),
             tube('handle', [((bolster + out * .012).x, (bolster + out * .012).y, (bolster + out * .012).z, .0105, .0085),
                             ((WOUND + out * .07).x, (WOUND + out * .07).y, (WOUND + out * .07).z, .0118, .0095),
                             (grip_end.x, grip_end.y, grip_end.z, .0108, .0088)], handle_m, 8, 12)]
    for k in range(3):
        rivet = WOUND + out * (.04 + k * .03)
        for s in (-1, 1):
            q = rivet + V((s * .0112, 0, 0))
            knife.append(tube('rivet', [(q.x, q.y, q.z, .0026, .0026), (q.x + s * .0015, q.y, q.z, .0024, .0024)], steel, 1, 8))
    knife.append(tube('blood on bolster', [(bolster.x, bolster.y, bolster.z - .004, .016, .008), ((bolster + out * .03).x, (bolster + out * .03).y, (bolster + out * .03).z - .006, .008, .004)], blood, 3, 10))
    knife_obj = join(knife, 'BellyKnife')

    wound = []
    # Right arm: elbow out, fist round the handle.
    sh = V((.2, AXIS_Y - .02, 1.33)); el = V((.25, AXIS_Y + .005, 1.13)); wr = V((.11, .12, 1.01))
    grip_c = WOUND + out * .075
    cuff = grip_c + V((.085, -.035, .012))
    wound.append(tube('sleeve R', [(sh.x, sh.y, sh.z, .062, .062), (el.x, el.y, el.z, .052, .05), (cuff.x + .02, cuff.y - .012, cuff.z, .045, .043)], shirt, 18, 16))
    wound.append(tube('cuff R', [(cuff.x + .022, cuff.y - .013, cuff.z, .047, .045), (cuff.x, cuff.y, cuff.z - .001, .047, .045)], shirt_dark, 2, 16, caps=False))
    wound.append(tube('wrist R', [(cuff.x + .01, cuff.y - .006, cuff.z, .029, .023), (grip_c.x + .045, grip_c.y - .004, grip_c.z + .004, .03, .02)], skin, 4, 12))
    wound.append(tube('palm R', [(grip_c.x + .05, grip_c.y - .005, grip_c.z + .004, .03, .02), (grip_c.x + .02, grip_c.y, grip_c.z + .016, .04, .018)], skin, 6, 12))
    # Four fingers curled round the handle from the right, knuckles up.
    for f in range(4):
        c = grip_c + out * ((f - 1.5) * .019)
        ring = []
        for k in range(6):
            a = math.radians(60 + k * 52)
            ring.append(c + V((math.cos(a) * .022, 0, math.sin(a) * .022)) + out * .0)
        sec = [(p.x, p.y, p.z, .0088 * (1 - k * .06), .0082 * (1 - k * .06)) for k, p in enumerate(ring)]
        wound.append(tube('finger R', sec, skin, 14, 10))
        tip = ring[-1]
        wound.append(tube('nail R', [(tip.x, tip.y + .004, tip.z, .006, .0016), (tip.x + .004, tip.y + .004, tip.z + .006, .005, .0014)], nail, 2, 8))
    tb = grip_c + V((.03, -.004, .02))
    wound += finger('thumb R', tb, V((-1, .25, -.25)), .06, .0102, skin, nail, .15, V((0, 0, 1)))
    # Left arm: hand flat on the belly beside the knife, fingers to the right.
    sh = V((-.2, AXIS_Y - .02, 1.33)); el = V((-.255, AXIS_Y + .0, 1.14)); wr = V((-.13, .075, 1.05))
    palm_a = V((-.115, .094, 1.045)); palm_b = V((-.045, .1, 1.03))
    cuff = palm_a + V((-.035, -.012, .006))
    wound.append(tube('sleeve L', [(sh.x, sh.y, sh.z, .062, .062), (el.x, el.y, el.z, .052, .05), (cuff.x - .02, cuff.y - .012, cuff.z, .045, .043)], shirt, 18, 16))
    wound.append(tube('cuff L', [(cuff.x - .022, cuff.y - .013, cuff.z, .047, .045), (cuff.x, cuff.y, cuff.z, .047, .045)], shirt_dark, 2, 16, caps=False))
    wound.append(tube('wrist L', [(cuff.x - .005, cuff.y, cuff.z, .028, .022), (palm_a.x, palm_a.y, palm_a.z, .027, .02)], skin, 3, 12))
    wound.append(tube('palm L', [(palm_a.x, palm_a.y, palm_a.z, .026, .02), ((palm_a + palm_b) / 2).to_tuple() + (.04, .014), (palm_b.x, palm_b.y, palm_b.z, .043, .013)], skin, 8, 14))
    for f in range(4):
        base = palm_b + V((.005, .001, .03 - f * .02))
        wound += finger('finger L', base, V((1, -.05, -.25 - f * .06)), (.075, .088, .084, .066)[f], .0084, skin, nail, .12, V((0, 1, 0)))
    wound += finger('thumb L', palm_a + V((.03, .006, .03)), V((.7, .05, .55)), .06, .0102, skin, nail)
    # Blood running out between the fingers.
    for k, (dx, dz) in enumerate(((.0, -.02), (.035, -.05), (-.03, -.035))):
        p = WOUND + V((dx, .004, dz))
        wound.append(tube('blood run', [(p.x, p.y, p.z, .006, .0025), (p.x + .002, p.y - .004, p.z - .05 - k * .02, .004, .002)], blood, 4, 8))
    wound_obj = join(wound, 'ArmsWound')

    rig = bpy.data.objects.new('GuardBody', None); bpy.context.collection.objects.link(rig)
    for o in (torso_obj, hanging_obj, wound_obj, knife_obj): o.parent = rig
    if '--preview' in sys.argv:
        out_dir = Path(sys.argv[sys.argv.index('--preview') + 1])
        scene = bpy.context.scene
        world = bpy.data.worlds.new('w'); world.color = (.12, .12, .13); scene.world = world
        scene.render.resolution_x = 900; scene.render.resolution_y = 700
        light = bpy.data.lights.new('l', 'AREA'); light.energy = 160; light.size = 2
        lo = bpy.data.objects.new('l', light); lo.location = (.6, 1.4, 2.2); bpy.context.collection.objects.link(lo)
        lo.rotation_euler = (V((0, 0, 1.0)) - V(lo.location)).to_track_quat('-Z', 'Y').to_euler()
        cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); bpy.context.collection.objects.link(co); scene.camera = co
        # In the game the eyes sit 8 cm in front of the body's centre line.
        for name, loc, target, hide in (('guard-body-front.png', (.9, 1.9, 1.5), (0, 0, .95), None),
                                        ('guard-body-pov-wound.png', (0, .08, 1.6), (.0, .45, .5), 'ArmsHanging'),
                                        ('guard-body-pov-calm.png', (0, .08, 1.6), (.0, .45, .5), 'ArmsWound')):
            for o in (hanging_obj, wound_obj, knife_obj): o.hide_render = False
            if hide: bpy.data.objects[hide].hide_render = True
            if hide == 'ArmsWound': knife_obj.hide_render = True
            co.location = loc; co.rotation_euler = (V(target) - V(loc)).to_track_quat('-Z', 'Y').to_euler(); cam.lens = 30 if 'pov' in name else 40
            cam.clip_start = .03
            scene.render.filepath = str(out_dir / name); bpy.ops.render.render(write_still=True)
        for o in list(bpy.data.objects):
            if o.type in ('CAMERA', 'LIGHT'): bpy.data.objects.remove(o)
        for o in (hanging_obj, wound_obj, knife_obj): o.hide_render = False
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(filepath=str(DEST / 'guard-body.glb'), export_format='GLB', use_selection=True, export_cameras=False, export_lights=False)
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in bpy.data.objects if o.type == 'MESH')
    print('GUARD BODY', tris, flush=True)
    return tris


tris = build()
(DEST / 'guard-body-provenance.json').write_text(json.dumps({
    'original': ['uniform shirt', 'trousers', 'shoes', 'belt', 'hands', 'knife handle'],
    'pager_face': 'security-pager-blank.png (the owner\'s pager artwork, LCD painted out)',
    'models': {'guard-body': tris}}, indent=2), encoding='utf-8')
