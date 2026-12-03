"""Original zombie unicorn for the brutal-mode difficulty card, After Play 5.9.2/5.9.3.

5.9.3 rebuild:
- Horse anatomy from a skin-modifier skeleton (barrel, croup, long neck,
  shaped head with a hanging open jaw and teeth, jointed legs, one broken).
- A baked coat texture: mottled lilac-grey hide, rot, bruises, raw flesh
  and dirt rising up the legs.
- A spiral horn with grooves and cracks.
- Flowing mane, forelock and tail from tapered curve strands.
- Exposed ribs and skull bone, stitches, a torn ear, one glowing eye and
  one empty socket.
Blender 4.5:
    blender -b -P tools/model-after-play-zombie-unicorn-v592.py
"""
import bpy, bmesh, math, random
from mathutils import Vector
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'games/kinderparadies/assets/menu-v592'
OUT.mkdir(parents=True, exist_ok=True)
rng = random.Random(593)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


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


FLESH = mat('RawFlesh', (.34, .05, .06), .35)
BONE = mat('Bone', (.82, .77, .64), .55)
HORN = mat('SpiralHorn', (.92, .72, .32), .3, .45, emit=(1., .7, .3), strength=.25)
MANE = mat('Mane', (.86, .22, .55), .85)
MANE_TIP = mat('ManeTip', (.62, .5, .78), .9)
HOOF = mat('Hoof', (.09, .08, .08), .5)
EYE = mat('GlowEye', (.6, .95, 1.), .2, emit=(.55, .95, 1.), strength=8.)
VOID = mat('EmptySocket', (.01, .01, .01), 1.)
STITCH = mat('Stitch', (.04, .03, .03), .8)
TOOTH = mat('Tooth', (.78, .72, .55), .45)


def smooth(o):
    for p in o.data.polygons:
        p.use_smooth = True


def activate(o):
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o


# ---------------------------------------------------------------- body
def body():
    n = {
        'tail': ((0, -.98, 1.36), .17, .17), 'rump': ((0, -.74, 1.36), .36, .4), 'loin': ((0, -.36, 1.38), .34, .37),
        'barrel': ((0, .04, 1.27), .41, .46), 'girth': ((0, .4, 1.28), .37, .44), 'withers': ((0, .6, 1.5), .24, .3),
        'n1': ((0, .8, 1.72), .22, .27), 'n2': ((.02, .95, 1.9), .18, .22), 'n3': ((.04, 1.06, 2.05), .15, .18), 'poll': ((.05, 1.14, 2.14), .13, .15),
        'brow': ((.06, 1.28, 2.13), .14, .14), 'cheek': ((.06, 1.34, 2.02), .15, .17), 'nose': ((.07, 1.56, 1.88), .1, .11), 'muzzle': ((.07, 1.69, 1.8), .085, .09),
        'fl_sh': ((.2, .5, 1.1), .16, .16), 'fl_el': ((.21, .44, .84), .11, .12), 'fl_kn': ((.22, .5, .55), .075, .08), 'fl_fe': ((.22, .53, .2), .06, .06), 'fl_ho': ((.22, .56, .11), .065, .065),
        'fr_sh': ((-.2, .5, 1.1), .16, .16), 'fr_el': ((-.22, .46, .84), .11, .12), 'fr_kn': ((-.25, .58, .56), .075, .08), 'fr_fe': ((-.35, .74, .26), .06, .06), 'fr_ho': ((-.39, .8, .15), .065, .065),
        'rl_hi': ((.22, -.7, 1.14), .21, .24), 'rl_st': ((.25, -.52, .84), .14, .15), 'rl_hk': ((.24, -.9, .56), .085, .09), 'rl_fe': ((.23, -.84, .2), .06, .06), 'rl_ft': ((.23, -.82, .11), .065, .065),
        'rr_hi': ((-.22, -.7, 1.14), .21, .24), 'rr_st': ((-.25, -.52, .84), .14, .15), 'rr_hk': ((-.24, -.92, .56), .085, .09), 'rr_fe': ((-.23, -.86, .2), .06, .06), 'rr_ft': ((-.23, -.84, .11), .065, .065),
    }
    e = [('tail', 'rump'), ('rump', 'loin'), ('loin', 'barrel'), ('barrel', 'girth'), ('girth', 'withers'), ('withers', 'n1'), ('n1', 'n2'), ('n2', 'n3'), ('n3', 'poll'),
         ('poll', 'brow'), ('brow', 'cheek'), ('cheek', 'nose'), ('nose', 'muzzle')]
    for leg in ['fl', 'fr']:
        e += [('girth', leg + '_sh'), (leg + '_sh', leg + '_el'), (leg + '_el', leg + '_kn'), (leg + '_kn', leg + '_fe'), (leg + '_fe', leg + '_ho')]
    for leg in ['rl', 'rr']:
        e += [('rump', leg + '_hi'), (leg + '_hi', leg + '_st'), (leg + '_st', leg + '_hk'), (leg + '_hk', leg + '_fe'), (leg + '_fe', leg + '_ft')]
    names = list(n)
    mesh = bpy.data.meshes.new('Body'); mesh.from_pydata([n[k][0] for k in names], [(names.index(a), names.index(b)) for a, b in e], [])
    ob = bpy.data.objects.new('Body', mesh); bpy.context.collection.objects.link(ob); activate(ob)
    ob.modifiers.new('Skin', 'SKIN')
    for i, k in enumerate(names):
        ob.data.skin_vertices[0].data[i].radius = (n[k][1], n[k][2])
    ob.data.skin_vertices[0].data[names.index('barrel')].use_root = True
    sub = ob.modifiers.new('Sub', 'SUBSURF'); sub.levels = 3; sub.render_levels = 3
    bpy.ops.object.modifier_apply(modifier='Skin'); bpy.ops.object.modifier_apply(modifier='Sub')
    # Emaciated, lumpy hide: shallow noise, rib furrows, a sunken belly.
    bm = bmesh.new(); bm.from_mesh(ob.data)
    for v in bm.verts:
        c = v.co
        bump = math.sin(c.x * 29) * math.cos(c.y * 23) * math.sin(c.z * 31) * .008
        if -.25 < c.y < .45 and 1.05 < c.z < 1.55 and abs(c.x) > .25:
            bump -= .018 * max(0, math.sin(c.y * 46)) * max(0, 1 - abs(c.z - 1.3) * 3)
        if abs(c.x) > .3 and -.1 < c.y < .3 and c.z < 1.15:
            bump -= .02
        v.co += v.normal * bump
    bm.to_mesh(ob.data); bm.free()
    smooth(ob)
    return ob


def bake_coat(ob):
    # Procedural coat -> emission -> baked into a 2K albedo texture.
    activate(ob)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=.01)
    bpy.ops.object.mode_set(mode='OBJECT')
    m = bpy.data.materials.new('ZombieCoat'); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial'); em = nt.nodes.new('ShaderNodeEmission')
    geo = nt.nodes.new('ShaderNodeNewGeometry')

    def noise(scale, detail=6, rough=.6):
        t = nt.nodes.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = scale; t.inputs['Detail'].default_value = detail; t.inputs['Roughness'].default_value = rough
        nt.links.new(geo.outputs['Position'], t.inputs['Vector']); return t

    def ramp(src, stops):
        r = nt.nodes.new('ShaderNodeValToRGB'); nt.links.new(src, r.inputs['Fac'])
        el = r.color_ramp.elements
        el[0].position, el[0].color = stops[0][0], (*stops[0][1], 1)
        el[1].position, el[1].color = stops[-1][0], (*stops[-1][1], 1)
        for pos, col in stops[1:-1]:
            x = el.new(pos); x.color = (*col, 1)
        return r

    def mix(a, b, fac):
        mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'
        nt.links.new(fac, mx.inputs['Factor']); nt.links.new(a, mx.inputs[6]); nt.links.new(b, mx.inputs[7]); return mx.outputs[2]

    hide = ramp(noise(9.).outputs['Fac'], [(.3, (.34, .3, .38)), (.55, (.5, .46, .54)), (.75, (.62, .58, .64))])
    blotch = ramp(noise(2.6, 4).outputs['Fac'], [(.58, (0, 0, 0)), (.64, (1, 1, 1))])
    rot = ramp(noise(14.).outputs['Fac'], [(.3, (.16, .05, .05)), (.6, (.32, .08, .08)), (.8, (.42, .25, .2))])
    bruise = ramp(noise(3.4, 3).outputs['Fac'], [(.62, (0, 0, 0)), (.7, (1, 1, 1))])
    sep = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(geo.outputs['Position'], sep.inputs[0])
    dirt = nt.nodes.new('ShaderNodeMapRange'); dirt.inputs['From Min'].default_value = .75; dirt.inputs['From Max'].default_value = .15
    nt.links.new(sep.outputs['Z'], dirt.inputs['Value'])
    col = mix(hide.outputs['Color'], rot.outputs['Color'], blotch.outputs['Color'])
    purple = nt.nodes.new('ShaderNodeRGB'); purple.outputs[0].default_value = (.28, .16, .32, 1)
    col = mix(col, purple.outputs[0], bruise.outputs['Color'])
    mud = nt.nodes.new('ShaderNodeRGB'); mud.outputs[0].default_value = (.13, .1, .08, 1)
    col = mix(col, mud.outputs[0], dirt.outputs['Result'])
    nt.links.new(col, em.inputs['Color']); nt.links.new(em.outputs[0], out.inputs['Surface'])
    img = bpy.data.images.new('ZombieCoatAlbedo', 2048, 2048)
    tex = nt.nodes.new('ShaderNodeTexImage'); tex.image = img; nt.nodes.active = tex
    ob.data.materials.clear(); ob.data.materials.append(m)
    scene.render.engine = 'CYCLES'; scene.cycles.samples = 1; scene.cycles.device = 'CPU'
    bpy.ops.object.bake(type='EMIT', margin=8)
    img.filepath_raw = str(OUT / 'zombie-unicorn-coat.png'); img.file_format = 'PNG'; img.save()
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial'); p = nt.nodes.new('ShaderNodeBsdfPrincipled')
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = img
    nt.links.new(t.outputs['Color'], p.inputs['Base Color']); p.inputs['Roughness'].default_value = .82
    nt.links.new(p.outputs[0], out.inputs['Surface'])


def tube(name, a, b, r, m, segs=10, r2=None):
    a, b = Vector(a), Vector(b); d = b - a
    bpy.ops.mesh.primitive_cone_add(vertices=segs, radius1=r, radius2=r if r2 is None else r2, depth=d.length, location=(a + b) / 2)
    o = bpy.context.object; o.name = name
    o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d.normalized())
    o.data.materials.append(m); smooth(o); return o


def ball(name, at, r, m, scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=14, radius=r, location=at)
    o = bpy.context.object; o.name = name; o.scale = scale; o.data.materials.append(m); smooth(o); return o


def horn(base, tip):
    # Rings along the axis; grooves spiral three times round the horn.
    bm = bmesh.new(); axis = (tip - base); length = axis.length; axis.normalize()
    x = axis.cross(Vector((1, 0, 0))).normalized(); y = axis.cross(x)
    rings, seg = 40, 20; verts = []
    for i in range(rings + 1):
        t = i / rings; r = .1 * (1 - t) ** .85 + .002
        row = []
        for k in range(seg):
            a = math.tau * k / seg
            groove = 1 + .16 * math.sin(3 * a + t * math.tau * 4)
            crack = .9 if (k == 4 and .3 < t < .55) else 1.
            row.append(bm.verts.new(base + axis * (t * length) + (x * math.cos(a) + y * math.sin(a)) * r * groove * crack))
        verts.append(row)
    for i in range(rings):
        for k in range(seg):
            bm.faces.new((verts[i][k], verts[i][(k + 1) % seg], verts[i + 1][(k + 1) % seg], verts[i + 1][k]))
    me = bpy.data.meshes.new('Horn'); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new('Horn', me); bpy.context.collection.objects.link(o); o.data.materials.append(HORN); smooth(o); return o


def strand(name, pts, r0, m):
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = r0; cu.bevel_resolution = 2; cu.resolution_u = 6
    sp = cu.splines.new('BEZIER'); sp.bezier_points.add(len(pts) - 1)
    for i, p in enumerate(pts):
        bp = sp.bezier_points[i]; bp.co = p; bp.handle_left_type = bp.handle_right_type = 'AUTO'; bp.radius = max(.08, 1 - i / (len(pts) - 1))
    o = bpy.data.objects.new(name, cu); bpy.context.collection.objects.link(o)
    o.data.materials.append(m)
    activate(o); bpy.ops.object.convert(target='MESH'); smooth(o); return o


parts = []
coat_body = body(); bake_coat(coat_body); parts.append(coat_body)

# Exposed ribs over a raw cavity on the left flank.
parts.append(ball('Cavity', (.36, .08, 1.24), .27, FLESH, (.3, 1.2, .85)))
for i in range(6):
    y = -.16 + i * .095
    pts = [Vector((.3, y, 1.5)), Vector((.43, y + .01, 1.32)), Vector((.41, y + .02, 1.08)), Vector((.3, y + .03, .98))]
    parts.append(strand('Rib', pts, .02, BONE))
# Skull bone showing through the muzzle, a hanging jaw with teeth.
parts.append(ball('SkullPatch', (.15, 1.48, 1.98), .07, BONE, (.6, 1.4, .7)))
parts.append(tube('LowerJaw', (.07, 1.3, 1.92), (.07, 1.62, 1.66), .06, FLESH, 12, .045))
for k in range(7):
    t = k / 6.
    p = Vector((.07, 1.36, 1.95)).lerp(Vector((.07, 1.64, 1.76)), t)
    for side in (-1, 1):
        parts.append(tube('Tooth', p + Vector((side * .045, 0, 0)), p + Vector((side * .045, .01, -.05)), .012, TOOTH, 6, .002))
# Broken foreleg: bone through the skin.
parts.append(tube('BoneShard', (-.27, .62, .55), (-.34, .74, .74), .028, BONE, 8, .012))
parts.append(ball('Wound', (-.26, .6, .56), .09, FLESH, (1, 1, 1.3)))
# Hooves.
for at in [(.22, .56, .05), (-.39, .8, .09), (.23, -.82, .05), (-.23, -.84, .05)]:
    parts.append(tube('Hoof', (at[0], at[1], at[2] - .06), (at[0], at[1], at[2] + .07), .085, HOOF, 16, .07))
# The horn.
parts.append(horn(Vector((.06, 1.33, 2.26)), Vector((.08, 1.72, 3.02))))
# Ears: one upright, one torn and drooping.
parts.append(tube('Ear', (.13, 1.2, 2.25), (.17, 1.16, 2.47), .045, FLESH, 10, .006))
parts.append(tube('TornEar', (-.02, 1.2, 2.25), (-.12, 1.25, 2.31), .045, FLESH, 10, .02))
# Eyes: one glowing with a lid, one empty socket.
parts.append(ball('Eye', (.18, 1.38, 2.1), .034, EYE))
parts.append(ball('Socket', (-.07, 1.38, 2.1), .04, VOID, (1, 1, .75)))
bpy.ops.mesh.primitive_torus_add(major_radius=.042, minor_radius=.012, location=(.19, 1.38, 2.1), rotation=(0, math.radians(90), 0))
lid = bpy.context.object; lid.data.materials.append(FLESH); parts.append(lid)
# Mane falling on both sides of the neck, forelock, and the tail.
for i in range(34):
    t = i / 33.
    root = Vector((.05, 1.16, 2.16)).lerp(Vector((0, .62, 1.56)), t)
    for k in range(2):
        side = 1 if (i + k) % 3 else -1
        length = rng.uniform(.3, .55) * (1.1 - .4 * t)
        out = Vector((side * .12, rng.uniform(-.08, .02), 0))
        pts = [root, root + out * .6 + Vector((0, -.04, -.05)), root + out + Vector((0, -.08, -length * .5)), root + out * 1.2 + Vector((rng.uniform(-.04, .04), -.12, -length))]
        parts.append(strand('Mane', pts, rng.uniform(.016, .026), MANE if rng.random() < .75 else MANE_TIP))
for k in range(9):
    root = Vector((.06 + rng.uniform(-.04, .04), 1.2, 2.2))
    pts = [root, root + Vector((rng.uniform(-.05, .05), .08, .02)), root + Vector((rng.uniform(-.08, .08), .16, -.08)), root + Vector((rng.uniform(-.1, .1), .2, -.2))]
    parts.append(strand('Forelock', pts, .014, MANE))
for k in range(26):
    root = Vector((0, -1.0, 1.38))
    sway = rng.uniform(-.14, .14)
    pts = [root, root + Vector((sway * .3, -.14, -.12)), root + Vector((sway, -.26, -.5)), root + Vector((sway * 1.3, -.24, -.85 - rng.uniform(0, .2)))]
    parts.append(strand('Tail', pts, rng.uniform(.014, .022), MANE if k % 4 else MANE_TIP))
# Stitches across the neck and the belly.
for k in range(8):
    p = Vector((.17, .86 + k * .045, 1.7 + k * .05))
    parts.append(tube('Stitch', p + Vector((.0, -.03, -.02)), p + Vector((.02, .03, .02)), .006, STITCH, 4))
for k in range(7):
    p = Vector((.28, -.2 + k * .07, .96))
    parts.append(tube('Stitch', p + Vector((0, -.02, -.03)), p + Vector((0, .02, .03)), .006, STITCH, 4))

for o in bpy.data.objects:
    o.select_set(o.type == 'MESH')
bpy.context.view_layer.objects.active = coat_body
bpy.ops.object.join()
body_obj = bpy.context.object; body_obj.name = 'ZombieUnicorn'
bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
bpy.ops.export_scene.gltf(filepath=str(OUT / 'zombie-unicorn.glb'), export_format='GLB', use_selection=True, export_apply=True)
print('ZOMBIE UNICORN', len(body_obj.data.vertices), 'verts')
