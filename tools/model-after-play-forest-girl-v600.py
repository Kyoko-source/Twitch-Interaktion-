"""After Play 6.0.0: the girl from the back seat, standing in the forest with a knife.

Run: blender -b --python tools/model-after-play-forest-girl-v600.py
Reuses the backseat children's head, face texture, hair and dress builders
(tools/model-after-play-backseat-children-v430.py), standing instead of
seated. Head base: the credited Lee Perry-Smith scan (CC BY 3.0). Body, dress,
hair, hands and the knife are original geometry.
Rig: ForestGirl > Torso, HeadRig (neck pivot), ArmL/ArmR (shoulder pivots),
Knife under ArmR. Origin between the feet on the ground. Blender: up +Z, faces -Y.
"""
import json
import math
import random
import sys
from pathlib import Path

import bpy
from mathutils import Vector
from mathutils.noise import noise

ROOT = Path(__file__).resolve().parents[1]
source = (ROOT / 'tools/model-after-play-backseat-children-v430.py').read_text(encoding='utf-8')
exec(source.split('def build(kind):')[0])
FACES = ROOT / 'games/kinderparadies/assets/drive-v430'
DEST = ROOT / 'games/kinderparadies/assets/ambulance-v600'
V = Vector
LIFT = .56  # hips above the ground


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    rng = random.Random('forest-girl')
    skin = material('Desiccated visitor skin', (.55, .56, .58), .7)
    face = material('Child scanned complexion', (1, 1, 1), .65, texture=FACES / 'girl-face.png')
    dark = material('Excavated mouth darkness', (.002, .0015, .0015), 1.)
    tooth = material('Child milk teeth', (.62, .58, .46), .35)
    eye = material('Black wet eye', (.004, .003, .004), .08)
    nail = material('Blackened nail', (.03, .025, .02), .3)
    head = child_head('girl', [face, dark, tooth, eye])
    head_parts = [head]

    # Standing: legs straight down from the hips to the ankles.
    body = skinned('body', [(V((0, .03, .10)), (.10, .075)), (V((0, .035, .22)), (.085, .065)), (V((0, .025, .35)), (.10, .068)),
                            (V((0, .03, .45)), (.115, .068)), (V((0, .035, .50)), (.05, .046)), (V((0, .03, .58)), (.045, .043)),
                            (V((-.13, .03, .455)), (.04, .036)), (V((.13, .03, .455)), (.04, .036)),
                            (V((-.07, .02, .06)), (.065, .06)), (V((.07, .02, .06)), (.065, .06)),
                            (V((-.075, .025, -.20)), (.048, .046)), (V((.075, .025, -.20)), (.048, .046)),
                            (V((-.075, .03, -.36)), (.038, .038)), (V((.075, .03, -.36)), (.038, .038)),
                            (V((-.075, .035, -.51)), (.03, .03)), (V((.075, .035, -.51)), (.03, .03))],
                   [(0, 1), (1, 2), (2, 3), (3, 4), (4, 5), (3, 6), (3, 7), (0, 8), (0, 9), (8, 10), (9, 11), (10, 12), (11, 13), (12, 14), (13, 15)], skin, 2)
    parts = [body]
    shoe = material('Muddy party shoe', (.08, .06, .05), .5)
    sock = material('Stained sock fabric', (.78, .76, .70), .95)
    for side in (-1, 1):
        x = side * .075
        parts.append(tube('shoe', [(x, .05, -.53, .036, .03), (x, -.01, -.545, .04, .026), (x, -.09, -.55, .034, .02)], shoe, 10, 12))
        parts.append(tube('sock', [(x, .035, -.37, .036, .036), (x, .035, -.52, .035, .035)], sock, 8, 12, caps=False))
    # The party dress hangs straight to the knees, torn at the hem.
    dress = material('Party dress fabric', (.80, .70, .72), .92)
    prof = [(.03, .50, .105, .075), (.03, .40, .115, .08), (.03, .27, .105, .078), (.03, .15, .14, .10), (.03, .04, .17, .115),
            (.035, -.06, .19, .125), (.04, -.16, .205, .135), (.045, -.24, .215, .14)]

    def place(u, v):
        cy, z, w, d = curve(prof, v); a = math.tau * u
        wob = noise(V((u * 9, v * 5, 4))) * .012 + .01 * math.sin(a * 14) * v
        return V((math.sin(a) * (w + wob), cy - math.cos(a) * d, z))
    parts.append(torn_sheet('party dress', 46, 64, place, dress, .006, rng))
    collar = material('Lace collar fabric', (.88, .86, .80), .9)
    parts.append(tube('collar', [(-.09, .035, .505, .02, .012), (0, -.045, .50, .03, .012), (.09, .035, .505, .02, .012)], collar, 14, 8))
    torso = join(parts, 'Torso')
    head_parts.append(hair(head, material('Wet black hair', (.012, .011, .012), .32), rng))

    arms = []
    for side, key in ((-1, 'ArmL'), (1, 'ArmR')):
        # Hanging arms; the right hand holds the knife low at the hip.
        pts = [(V((side * .145, .03, .455)), (.034, .032)), (V((side * .17, .035, .33)), (.026, .025)), (V((side * .18, .03, .23)), (.026, .024)),
               (V((side * .175, .01, .12)), (.020, .018)), (V((side * .17, -.005, .05)), (.016, .014))]
        limb = skinned(key + ' limb', pts, [(0, 1), (1, 2), (2, 3), (3, 4)], skin, 2)
        bits = [limb]
        path = [(side * .12, .03, .47, .05, .045)] + [(p.x, p.y, p.z, r[0] + .012, r[1] + .012) for p, r in pts[:2]]
        bits.append(tube(key + ' sleeve', path, dress, 16, 16, lambda t, a: .07 * math.sin(t * 30 + a) + (.0 if t < .85 else .25), caps=False))
        h = join(hand(key, side, skin, nail, V((0, 0, 0)), .5 if side > 0 else .25), key + ' hand')
        h.scale = (.55, .55, .55); h.rotation_euler = (math.radians(-10 if side < 0 else -35), 0, 0)
        h.location = pts[-1][0]
        bpy.context.view_layer.objects.active = h; bpy.ops.object.select_all(action='DESELECT'); h.select_set(True)
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        bits.append(h)
        if side > 0:
            # A kitchen knife from Happyland's kitchen: dark handle, long dull blade, rust and blood.
            steel = material('Knife blade', (.55, .55, .56), .35)
            steel.node_tree.nodes['Principled BSDF'].inputs['Metallic'].default_value = .85
            handle_m = material('Knife handle', (.04, .03, .025), .5)
            blood = material('Dried blood', (.18, .01, .012), .45)
            grip = pts[-1][0] + V((0, -.035, -.045))
            knife = []
            knife.append(tube('knife handle', [(grip.x, grip.y + .035, grip.z + .03, .011, .008), (grip.x, grip.y - .03, grip.z - .02, .012, .009)], handle_m, 6, 10))
            tip = grip + V((0, -.21, -.13))
            blade_pts = [(grip.x, grip.y - .03, grip.z - .02, .016, .0025), ((grip + tip).x / 2, (grip.y - .03 + tip.y) / 2, (grip.z - .02 + tip.z) / 2, .014, .002),
                         (tip.x, tip.y, tip.z, .001, .0008)]
            knife.append(tube('knife blade', blade_pts, steel, 12, 8))
            stain = grip.lerp(tip, .55)
            knife.append(tube('knife blood', [(stain.x, stain.y - .02, stain.z - .012, .0145, .0029), (tip.x, tip.y + .01, tip.z + .006, .004, .0012)], blood, 6, 8))
        arm = join(bits, key)
        pivot = V((side * .14, .03, .455))
        for v in arm.data.vertices: v.co -= pivot
        arm.location = pivot; arms.append(arm)
        if side > 0:
            blade = join(knife, 'Knife')
            for v in blade.data.vertices: v.co -= pivot
            blade.parent = arm

    rig = bpy.data.objects.new('ForestGirl', None); bpy.context.collection.objects.link(rig)
    head_rig = bpy.data.objects.new('HeadRig', None); bpy.context.collection.objects.link(head_rig)
    head_rig.parent = rig; head_rig.location = (0, .03, .54 + LIFT)
    for o in head_parts:
        for v in o.data.vertices: v.co -= V((0, .03, .54))
        o.parent = head_rig
    for o in [torso] + arms:
        o.parent = rig; o.location.z += LIFT
    if '--preview' in sys.argv:
        scene = bpy.context.scene
        world = bpy.data.worlds.new('w'); world.color = (.12, .12, .13); scene.world = world
        scene.render.resolution_x = 700; scene.render.resolution_y = 900
        for loc, energy in (((-1.2, -2, 1.6), 260), ((1.5, -1.0, 1.0), 100)):
            light = bpy.data.lights.new('l', 'AREA'); light.energy = energy; light.size = 1.5
            lo = bpy.data.objects.new('l', light); lo.location = loc; bpy.context.collection.objects.link(lo)
            lo.rotation_euler = (V((0, 0, .6)) - V(loc)).to_track_quat('-Z', 'Y').to_euler()
        cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); bpy.context.collection.objects.link(co)
        co.location = (.9, -2.3, .8); co.rotation_euler = (V((0, 0, .6)) - V(co.location)).to_track_quat('-Z', 'Y').to_euler(); cam.lens = 50
        scene.camera = co; scene.render.filepath = str(Path(sys.argv[sys.argv.index('--preview') + 1]) / 'forest-girl.png')
        bpy.ops.render.render(write_still=True)
        for o in list(bpy.data.objects):
            if o.type in ('CAMERA', 'LIGHT'): bpy.data.objects.remove(o)
    for o in [o for o in bpy.data.objects if o.type == 'MESH' and len(o.data.polygons) > 12000]:
        mod = o.modifiers.new('dec', 'DECIMATE'); mod.ratio = .35 if o.parent != head_rig else .6
        bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(filepath=str(DEST / 'forest-girl.glb'), export_format='GLB', use_selection=True, export_cameras=False, export_lights=False)
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in bpy.data.objects if o.type == 'MESH')
    print('FOREST GIRL', tris, flush=True)
    return tris


tris = build()
(DEST / 'forest-girl-provenance.json').write_text(json.dumps({
    'head_base': 'Lee Perry-Smith head scan, CC BY 3.0, via the credited clown derivative, reshaped to child proportions (as the 4.3.0 back seat girl)',
    'original': ['standing body', 'dress', 'hair', 'hands', 'knife'], 'models': {'forest-girl': tris}}, indent=2), encoding='utf-8')
