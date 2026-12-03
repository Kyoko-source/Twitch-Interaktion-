class_name YardWheel
extends Node3D

# Brutal mode (5.9.0): the giant Ferris wheel to the right of the old main
# entrance. 48 m across, 32 closed gondolas that stay level, two lattice
# A-frames, a thousand bulbs chasing colours along the spokes, a boarding
# deck behind a railing, the ticket booth and an arch over the queue.
const RADIUS:=24.0
const HUB:=27.4
const GONDOLAS:=32
const RIM_Z:=1.7
const HUB_Z:=2.9
const HUB_R:=2.2
const LEGS_Z:=3.8
const FOOT:=Vector2(13.5,7.0)
const SPEED:=TAU/150.
const COLORS:=["a8432f","c9a13b","2f7c7d","8a5a8f","c8c2b0","3d6a9b"]

static var cache: Dictionary={}

var yard: Node3D
var rotor: Node3D
var base: Node3D
var gondolas: Array[Node3D]=[]
var bulbs: ShaderMaterial
var mode:="normal"
var angle:=0.
var clock:=0.
var missing:=-1
var beacons: Array[MeshInstance3D]=[]
var beacon_material: StandardMaterial3D
var hum: AudioStreamPlayer3D
var organ: AudioStreamPlayer3D
var uplights: Array[SpotLight3D]=[]

static func ring_point(r: float,a: float,z: float) -> Vector3:
 return Vector3(cos(a)*r,sin(a)*r,z)

func build(owner_yard: Node3D,centre: Vector3) -> void:
 yard=owner_yard;name="GiantFerrisWheel";position=centre+Vector3(0,HUB,0)
 var w: PlayWorld=yard.w
 var steel: Material=w.graphics.patina(Color("d4cfc2"),.45)
 var dark: Material=w.graphics.patina(Color("4d5255"),.7)
 var cable:=YardMesh.mat(Color("2a2c2d"),.4,.8)
 bulbs=ShaderMaterial.new();bulbs.shader=load("res://assets/yard-v590/wheel-lights.gdshader")
 rotor=Node3D.new();rotor.name="WheelRotor";add_child(rotor)
 # Rims: an outer and an inner ring on both faces, laced into a truss.
 for z in [-RIM_Z,RIM_Z]:
  for spec in [[RADIUS,.17],[RADIUS-1.4,.12]]:
   var torus:=TorusMesh.new();torus.inner_radius=spec[0]-spec[1];torus.outer_radius=spec[0]+spec[1];torus.rings=192;torus.ring_segments=8
   var ring:=MeshInstance3D.new();ring.name="Rim";ring.mesh=torus;ring.material_override=steel;ring.rotation.x=PI*.5;ring.position.z=z;rotor.add_child(ring)
 var lattice: Array=[];var ties: Array=[];var cables: Array=[]
 var inner:=RADIUS-1.4
 for z in [-RIM_Z,RIM_Z]:
  for k in range(96):
   var a0:=k*TAU/96.;var a1:=(k+.5)*TAU/96.;var a2:=(k+1)*TAU/96.
   lattice.append(YardMesh.span(ring_point(RADIUS,a0,z),ring_point(inner,a1,z),.07))
   lattice.append(YardMesh.span(ring_point(inner,a1,z),ring_point(RADIUS,a2,z),.07))
 for k in range(GONDOLAS):
  var a:=k*TAU/GONDOLAS;var b:=a+TAU/GONDOLAS*.5
  ties.append(YardMesh.span(ring_point(RADIUS,a,-RIM_Z),ring_point(RADIUS,a,RIM_Z),.09))
  ties.append(YardMesh.span(ring_point(inner,b,-RIM_Z),ring_point(inner,b,RIM_Z),.07))
  ties.append(YardMesh.span(ring_point(RADIUS,a,-RIM_Z),ring_point(inner,b,RIM_Z),.05))
  ties.append(YardMesh.span(ring_point(RADIUS,a,RIM_Z),ring_point(inner,b,-RIM_Z),.05))
  # Cross-laced cable spokes from the hub flanges to the inner ring.
  for z: float in [-1.,1.]:
   for lean: float in [-1.,1.]:
    cables.append(YardMesh.span(ring_point(HUB_R,a,z*HUB_Z),ring_point(inner,a+lean*TAU/GONDOLAS*.5,z*RIM_Z),.035))
 var tube:=YardMesh.unit_cylinder(8)
 YardMesh.multi(rotor,"RimLattice",tube,lattice,steel)
 YardMesh.multi(rotor,"RimTies",tube,ties,steel)
 YardMesh.multi(rotor,"CableSpokes",YardMesh.unit_cylinder(5),cables,cable)
 # The hub: drum, two flanges, a painted cap with a ring of bulbs.
 var drum:=CylinderMesh.new();drum.top_radius=1.7;drum.bottom_radius=1.7;drum.height=HUB_Z*2+.3;drum.radial_segments=36
 var hub:=MeshInstance3D.new();hub.name="Hub";hub.mesh=drum;hub.material_override=dark;hub.rotation.x=PI*.5;rotor.add_child(hub)
 for z in [-HUB_Z,HUB_Z]:
  var disc:=CylinderMesh.new();disc.top_radius=HUB_R+.25;disc.bottom_radius=HUB_R+.25;disc.height=.22;disc.radial_segments=40
  var flange:=MeshInstance3D.new();flange.mesh=disc;flange.material_override=steel;flange.rotation.x=PI*.5;flange.position.z=z;rotor.add_child(flange)
 var cap_paint:=YardMesh.mat(Color("b23a2e"),.5,.2,load("res://assets/paint.png"))
 for z: float in [-1.,1.]:
  var cap:=MeshInstance3D.new();var dome:=SphereMesh.new();dome.radius=1.55;dome.height=1.1;dome.radial_segments=32;dome.rings=10;dome.is_hemisphere=true
  cap.mesh=dome;cap.material_override=cap_paint;cap.rotation.x=z*PI*.5;cap.position.z=z*(HUB_Z+.12);rotor.add_child(cap)
 # Bulbs: along the spokes, round the outer rim, round the hub cap.
 var lamp_xforms: Array=[];var lamp_data: Array=[]
 var rng:=RandomNumberGenerator.new();rng.seed=5900
 for k in range(GONDOLAS):
  var a:=k*TAU/GONDOLAS
  for z: float in [-1.,1.]:
   for i in range(14):
    var t:=lerpf(.06,.97,i/13.)
    var p:=ring_point(HUB_R,a,z*HUB_Z).lerp(ring_point(inner,a+TAU/GONDOLAS*.5,z*RIM_Z),t)+Vector3(0,0,z*.06)
    lamp_xforms.append(Transform3D(Basis.IDENTITY.scaled(Vector3.ONE*.5),p));lamp_data.append(Color(float(k)/GONDOLAS,t,0.,rng.randf()))
 for z: float in [-1.,1.]:
  for k in range(128):
   var a:=k*TAU/128.
   lamp_xforms.append(Transform3D(Basis.IDENTITY.scaled(Vector3.ONE*.62),ring_point(RADIUS+.24,a,z*(RIM_Z+.05))));lamp_data.append(Color(k/128.,0.,1.,rng.randf()))
  for k in range(24):
   var a:=k*TAU/24.
   lamp_xforms.append(Transform3D(Basis.IDENTITY.scaled(Vector3.ONE*.42),ring_point(1.35,a,z*(HUB_Z+.25))));lamp_data.append(Color(k/24.,0.,1.,rng.randf()))
 var quad:=QuadMesh.new();quad.size=Vector2.ONE
 var lights:=YardMesh.multi(rotor,"WheelBulbs",quad,lamp_xforms,bulbs,lamp_data);lights.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
 lights.custom_aabb=AABB(Vector3(-RADIUS-2,-RADIUS-2,-4),Vector3(RADIUS*2+4,RADIUS*2+4,8))
 _gondolas()
 _frames(steel,dark)
 base=Node3D.new();base.name="WheelBase";base.position=Vector3(0,-HUB,0);add_child(base)
 _base(w,steel,dark)
 hum=_audio("wheel-hum.ogg",-9.,Vector3(0,2.,0),6.,90.)
 organ=_audio("fair-organ.ogg",-11.,Vector3(10,3.4,11),7.,110.)
 base.add_child(hum);base.add_child(organ)
 _pose()

func _audio(file: String,db: float,at: Vector3,unit: float,reach: float) -> AudioStreamPlayer3D:
 var player:=AudioStreamPlayer3D.new();player.playback_type=AudioServer.PLAYBACK_TYPE_STREAM
 var stream: AudioStreamOggVorbis=(load("res://assets/yard-v590/"+file) as AudioStreamOggVorbis).duplicate();stream.loop=true
 player.stream=stream;player.volume_db=db;player.unit_size=unit;player.max_distance=reach;player.position=at;player.autoplay=false;return player

# ---------------------------------------------------------------- gondolas
static func gondola_mesh() -> ArrayMesh:
 if cache.has("gondola"):return cache.gondola
 var mesh:=ArrayMesh.new()
 var paint:=SurfaceTool.new();paint.begin(Mesh.PRIMITIVE_TRIANGLES)
 var glass:=SurfaceTool.new();glass.begin(Mesh.PRIMITIVE_TRIANGLES)
 var metal:=SurfaceTool.new();metal.begin(Mesh.PRIMITIVE_TRIANGLES)
 var bulb:=SurfaceTool.new();bulb.begin(Mesh.PRIMITIVE_TRIANGLES)
 var r:=1.02;var sides:=8
 var bands:=[[-2.45,-1.95,paint],[-1.95,-1.08,glass],[-1.08,-.86,paint]]
 for i in range(sides):
  var a0:=TAU*(i+.5)/sides;var a1:=TAU*(i+1.5)/sides
  var p0:=Vector3(cos(a0)*r,0,sin(a0)*r);var p1:=Vector3(cos(a1)*r,0,sin(a1)*r)
  var n:=((p0+p1)*.5).normalized()
  for band in bands:
   var st: SurfaceTool=band[2]
   YardMesh.face(st,p0+Vector3.UP*band[0],p1+Vector3.UP*band[0],p0+Vector3.UP*band[1],p1+Vector3.UP*band[1],n)
  # Roof: a low octagonal cone; floor plate underneath.
  var apex:=Vector3(0,-.5,0);var e0:=p0*1.08+Vector3.UP*-.86;var e1:=p1*1.08+Vector3.UP*-.86
  var roof_n:=(e1-e0).cross(apex-e0).normalized()
  if roof_n.y<0:roof_n=-roof_n
  var tri:=[e0,e1,apex]
  if (tri[1]-tri[0]).cross(tri[2]-tri[0]).dot(roof_n)>0:tri.reverse()
  for v: Vector3 in tri:paint.set_normal(roof_n);paint.set_uv(Vector2(v.x,v.z));paint.add_vertex(v)
  var floor:=[Vector3(0,-2.45,0),p0+Vector3.UP*-2.45,p1+Vector3.UP*-2.45]
  if (floor[1]-floor[0]).cross(floor[2]-floor[0]).dot(Vector3.DOWN)>0:floor.reverse()
  for v: Vector3 in floor:metal.set_normal(Vector3.DOWN);metal.set_uv(Vector2(v.x,v.z));metal.add_vertex(v)
  YardMesh.tube(metal,p0+Vector3.UP*-1.95,p0+Vector3.UP*-1.08,.035,6)
 # The axle between the rims and the two hanger arms.
 YardMesh.tube(metal,Vector3(0,0,-1.62),Vector3(0,0,1.62),.06,10,true)
 for z: float in [-1.,1.]:
  YardMesh.tube(metal,Vector3(0,0,z*1.45),Vector3(0,-.42,z*.72),.055,8)
  YardMesh.tube(metal,Vector3(0,-.42,z*.72),Vector3(0,-.42,z*.2),.05,8)
 YardMesh.tube(metal,Vector3(0,-.42,-.2),Vector3(0,-.42,.2),.05,8)
 YardMesh.tube(metal,Vector3(0,-.42,0),Vector3(0,-.56,0),.12,10,true)
 # Two benches facing each other, a bare bulb under the roof.
 for x: float in [-.55,.55]:
  YardMesh.cube(metal,Vector3(x,-2.22,0),Vector3(.34,.42,1.25))
 var sphere:=SphereMesh.new();sphere.radius=.07;sphere.height=.14;sphere.radial_segments=10;sphere.rings=5
 bulb.append_from(sphere,0,Transform3D(Basis.IDENTITY,Vector3(0,-1.02,0)))
 var glass_m:=StandardMaterial3D.new();glass_m.transparency=BaseMaterial3D.TRANSPARENCY_ALPHA;glass_m.albedo_color=Color(.1,.13,.15,.3);glass_m.metallic=.5;glass_m.roughness=.05;glass_m.cull_mode=BaseMaterial3D.CULL_DISABLED
 for pair in [[paint,YardMesh.mat(Color("a8432f"),.55,.2)],[glass,glass_m],[metal,YardMesh.mat(Color("3b3f41"),.45,.6)],[bulb,YardMesh.glow(Color("ffd9a0"),5.)]]:
  var st: SurfaceTool=pair[0];st.generate_tangents();st.commit(mesh);mesh.surface_set_material(mesh.get_surface_count()-1,pair[1])
 cache.gondola=mesh;return mesh

func _gondolas() -> void:
 var mesh:=gondola_mesh()
 if not cache.has("paints"):
  var paints: Array[StandardMaterial3D]=[]
  for hex in COLORS:
   var m:=YardMesh.mat(Color(hex),.6,.15,load("res://assets/paint.png"));paints.append(m)
  cache.paints=paints
 for i in range(GONDOLAS):
  var g:=MeshInstance3D.new();g.name="Gondola%02d"%(i+1);g.mesh=mesh;g.set_surface_override_material(0,cache.paints[i%COLORS.size()]);add_child(g);gondolas.append(g)

# ---------------------------------------------------------------- frames
func _leg_frame(foot: Vector3,top: Vector3) -> Dictionary:
 var axis:=(top-foot).normalized()
 var u:=axis.cross(Vector3.FORWARD).normalized();var v:=axis.cross(u).normalized()
 return {"u":u,"v":v}

func _frames(steel: Material,dark: Material) -> void:
 var chords: Array=[];var braces: Array=[]
 var legs: Array=[]
 for zs: float in [-1.,1.]:
  var top:=Vector3(0,0,zs*LEGS_Z)
  for xs: float in [-1.,1.]:
   var foot:=Vector3(xs*FOOT.x,-HUB+1.,zs*FOOT.y)
   legs.append([foot,top])
   var f:=_leg_frame(foot,top);var u: Vector3=f.u;var v: Vector3=f.v
   var corners:=[Vector2(-1,-1),Vector2(1,-1),Vector2(1,1),Vector2(-1,1)]
   var at:=func(t: float,c: Vector2)->Vector3:
    var h:=lerpf(.8,.32,t)
    return foot.lerp(top,t)+u*c.x*h+v*c.y*h
   for c in corners:chords.append(YardMesh.span(at.call(0.,c),at.call(.97,c),.11))
   var steps:=20
   for s in range(steps):
    var t0:=float(s)/steps*.97;var t1:=float(s+1)/steps*.97
    for k in range(4):
     var a: Vector2=corners[k];var b: Vector2=corners[(k+1)%4]
     braces.append(YardMesh.span(at.call(t0,a if s%2==0 else b),at.call(t1,b if s%2==0 else a),.045))
     if s%4==0:braces.append(YardMesh.span(at.call(t0,a),at.call(t0,b),.05))
 var tube:=YardMesh.unit_cylinder(8)
 YardMesh.multi(self,"LegChords",tube,chords,steel)
 YardMesh.multi(self,"LegLacing",tube,braces,steel)
 # Cross beams inside each A-frame and between the two frames.
 var beams: Array=[]
 for t: float in [.3,.62]:
  for zs in [0,2]:
   var a: Array=legs[zs];var b: Array=legs[zs+1]
   beams.append(YardMesh.span(a[0].lerp(a[1],t),b[0].lerp(b[1],t),.22))
  for xs in [0,1]:
   var a: Array=legs[xs];var b: Array=legs[xs+2]
   beams.append(YardMesh.span(a[0].lerp(a[1],t),b[0].lerp(b[1],t),.18))
 for xs in [0,1]:
  var a: Array=legs[xs];var b: Array=legs[xs+2]
  beams.append(YardMesh.span(a[0].lerp(a[1],.05),b[0].lerp(b[1],.3),.1))
  beams.append(YardMesh.span(b[0].lerp(b[1],.05),a[0].lerp(a[1],.3),.1))
 YardMesh.multi(self,"FrameBeams",tube,beams,steel)
 # Axle, bearing housings and the red aviation lights on top.
 var axle:=MeshInstance3D.new();var shaft:=CylinderMesh.new();shaft.top_radius=.55;shaft.bottom_radius=.55;shaft.height=LEGS_Z*2+1.6;shaft.radial_segments=24
 axle.mesh=shaft;axle.material_override=dark;axle.rotation.x=PI*.5;add_child(axle)
 beacon_material=YardMesh.glow(Color("ff1a0a"),6.)
 for zs: float in [-1.,1.]:
  var housing:=MeshInstance3D.new();var box:=BoxMesh.new();box.size=Vector3(2.3,2.3,1.2);housing.mesh=box;housing.material_override=dark;housing.position.z=zs*LEGS_Z;add_child(housing)
  var beacon:=MeshInstance3D.new();var sphere:=SphereMesh.new();sphere.radius=.22;sphere.height=.44;beacon.mesh=sphere;beacon.material_override=beacon_material;beacon.position=Vector3(0,1.4,zs*LEGS_Z);add_child(beacon);beacons.append(beacon)
 # Foundations under every foot.
 for leg in legs:
  var foot: Vector3=leg[0]
  var block:=MeshInstance3D.new();var b:=BoxMesh.new();b.size=Vector3(3.2,1.,3.2);block.mesh=b;block.material_override=yard.concrete;block.position=foot+Vector3(0,-.5,0);add_child(block)
  yard.solid(self,block.position,b.size)
 # Friction drive units under the rim.
 for xs: float in [-1.,1.]:
  for zs: float in [-1.,1.]:
   var unit:=MeshInstance3D.new();var b:=BoxMesh.new();b.size=Vector3(1.2,1.3,.9);unit.mesh=b;unit.material_override=dark;unit.position=Vector3(xs*1.6,-HUB+1.6,zs*2.45);add_child(unit)
  for z in [-RIM_Z,RIM_Z]:
   var tyre:=MeshInstance3D.new();var c:=CylinderMesh.new();c.top_radius=.42;c.bottom_radius=.42;c.height=.32;c.radial_segments=20
   tyre.mesh=c;tyre.material_override=YardMesh.mat(Color("141414"),.9);tyre.rotation.x=PI*.5;tyre.position=Vector3(xs*1.6,-HUB+2.85,z);add_child(tyre)

# ---------------------------------------------------------------- base
func _base(w: PlayWorld,steel: Material,dark: Material) -> void:
 var rail:=YardMesh.mat(Color("c7b37a"),.35,.7)
 # Concrete pad under the whole wheel.
 var pad:=MeshInstance3D.new();var slab:=BoxMesh.new();slab.size=Vector3(34,.1,18.3);pad.mesh=slab;pad.material_override=yard.concrete;pad.position=Vector3(0,-.02,-.35);base.add_child(pad)
 # Boarding deck in front of the lowest gondola, and the ramp up to it.
 var deck:=MeshInstance3D.new();var db:=BoxMesh.new();db.size=Vector3(12,1.1,3.4);deck.mesh=db;deck.material_override=yard.paving;deck.position=Vector3(0,.55,4.5);base.add_child(deck)
 yard.solid(base,deck.position,db.size)
 var rise:=atan2(1.1,6.3);var ramp:=MeshInstance3D.new();var rb:=BoxMesh.new();rb.size=Vector3(6,.2,6.4/cos(rise));ramp.mesh=rb;ramp.material_override=yard.paving
 ramp.position=Vector3(0,.55-.1/cos(rise),9.35);ramp.rotation.x=rise;base.add_child(ramp)
 yard.solid(base,ramp.position,rb.size,ramp.basis)
 # Railings: deck south/east/west edges, ramp sides. All solid.
 var runs:=[[Vector3(-6,1.1,2.9),Vector3(6,1.1,2.9)],[Vector3(-5.9,1.1,2.9),Vector3(-5.9,1.1,6.2)],[Vector3(5.9,1.1,2.9),Vector3(5.9,1.1,6.2)],
  [Vector3(-6,1.1,6.15),Vector3(-3,1.1,6.15)],[Vector3(3,1.1,6.15),Vector3(6,1.1,6.15)],
  [Vector3(-3,1.1,6.2),Vector3(-3,0.,12.5)],[Vector3(3,1.1,6.2),Vector3(3,0.,12.5)]]
 for run in runs:
  var a: Vector3=run[0];var b: Vector3=run[1]
  for h: float in [.5,1.05]:w.tube(base,a+Vector3.UP*h,b+Vector3.UP*h,.03,rail)
  var steps:=maxi(1,int(a.distance_to(b)/1.4))
  for i in range(steps+1):
   var p:=a.lerp(b,float(i)/steps);w.tube(base,p,p+Vector3.UP*1.08,.028,rail)
  var mid:=(a+b)*.5+Vector3.UP*.6;var flat:=Vector3(b.x-a.x,0,b.z-a.z)
  var body_basis:=Basis.looking_at(flat.normalized(),Vector3.UP) if flat.length()>.01 else Basis.IDENTITY
  yard.solid(base,mid+Vector3.UP*.4,Vector3(.12,2.4,flat.length()+.1),body_basis)
 # Chain-link enclosure round the frame; the ramp passes through a gap.
 for seg in [[Vector2(-17,8.8),Vector2(-3.05,8.8)],[Vector2(3.05,8.8),Vector2(17,8.8)],[Vector2(17,8.8),Vector2(17,-9.6)],[Vector2(17,-9.6),Vector2(-17,-9.6)],[Vector2(-17,-9.6),Vector2(-17,8.8)]]:
  yard.fence(base,seg[0],seg[1])
 # Ticket booth with a lit window and a price board.
 var booth:=Node3D.new();booth.name="TicketBooth";booth.position=Vector3(10.5,0,11.5);booth.rotation.y=-PI*.5;base.add_child(booth)
 w.box(booth,Vector3(0,1.25,0),Vector3(2.6,2.5,2.2),yard.booth_paint)
 w.box(booth,Vector3(0,2.62,.15),Vector3(3.0,.12,2.8),yard.corrugated)
 var window:=MeshInstance3D.new();var wq:=QuadMesh.new();wq.size=Vector2(1.6,.8);window.mesh=wq;window.material_override=YardMesh.glow(Color("ffcf86"),1.6);window.position=Vector3(0,1.55,1.11);booth.add_child(window)
 w.box(booth,Vector3(0,1.08,1.2),Vector3(1.9,.06,.3),dark)
 var sign:=Label3D.new();sign.text="KASSE";sign.font_size=72;sign.pixel_size=.006;sign.modulate=Color("f2d79a");sign.outline_size=0;sign.position=Vector3(0,2.2,1.12);sign.shaded=false;booth.add_child(sign)
 var price:=Label3D.new();price.text="RIESENRAD\nErwachsene 4,â€“\nKinder 2,50\nHeute geschlossen";price.font_size=40;price.pixel_size=.0045;price.modulate=Color("e8e0c8");price.outline_size=0;price.position=Vector3(0,.62,1.13);price.shaded=true;booth.add_child(price)
 yard.solid(booth,Vector3(0,1.25,0),Vector3(2.6,2.5,2.2))
 var booth_light:=OmniLight3D.new();booth_light.position=Vector3(0,1.7,1.9);booth_light.light_color=Color("ffc77a");booth_light.light_energy=1.2;booth_light.omni_range=5;booth.add_child(booth_light)
 # Queue rails between the booth and the ramp.
 for i in range(3):
  var z:=13.2+i*1.1
  w.tube(base,Vector3(3.6,.95,z),Vector3(8.6,.95,z),.03,rail)
  for x: float in [3.6,6.1,8.6]:w.tube(base,Vector3(x,0,z),Vector3(x,.95,z),.03,rail)
 # Entrance arch with bulbs and the name.
 for x: float in [-3.6,3.6]:
  w.tube(base,Vector3(x,0,13.1),Vector3(x,4.7,13.1),.12,steel)
  yard.solid(base,Vector3(x,2.3,13.1),Vector3(.3,4.6,.3))
 w.box(base,Vector3(0,4.85,13.1),Vector3(7.8,.9,.25),dark)
 var title:=Label3D.new();title.text="RIESENRAD";title.font_size=96;title.pixel_size=.0085;title.modulate=Color("ffe0a0");title.outline_size=0;title.shaded=false;title.position=Vector3(0,4.85,13.24);base.add_child(title)
 var arch_xforms: Array=[];var arch_data: Array=[]
 for i in range(26):
  var t:=i/25.
  arch_xforms.append(Transform3D(Basis.IDENTITY.scaled(Vector3.ONE*.32),Vector3(lerpf(-3.8,3.8,t),5.38,13.2)));arch_data.append(Color(t,0,2.,randf()))
  arch_xforms.append(Transform3D(Basis.IDENTITY.scaled(Vector3.ONE*.32),Vector3(lerpf(-3.8,3.8,t),4.32,13.2)));arch_data.append(Color(t,0,2.,randf()))
 var quad:=QuadMesh.new();quad.size=Vector2.ONE
 YardMesh.multi(base,"ArchBulbs",quad,arch_xforms,bulbs,arch_data).cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
 # Two coloured uplights wash the structure from below.
 for spec in [[Vector3(-9,.4,9.5),Color("ffcfa0")],[Vector3(9,.4,9.5),Color("d9a0ff")]]:
  var light:=SpotLight3D.new();light.position=spec[0];base.add_child(light)
  light.basis=Basis.looking_at((Vector3(0,HUB+4,0)-spec[0]).normalized(),Vector3.UP)
  light.light_color=spec[1];light.light_energy=7.;light.spot_range=55.;light.spot_angle=24.;light.spot_attenuation=.6;light.shadow_enabled=false;light.light_volumetric_fog_energy=.6;uplights.append(light)
  var can:=MeshInstance3D.new();var c:=CylinderMesh.new();c.top_radius=.25;c.bottom_radius=.3;c.height=.45;can.mesh=c;can.material_override=dark;can.position=spec[0]+Vector3(0,-.2,0);base.add_child(can)

# ---------------------------------------------------------------- state
func configure(id: String) -> void:
 mode="normal";missing=-1
 match id:
  "yard_wheel_reverse":mode="reverse"
  "yard_wheel_stopped":mode="stopped"
  "yard_wheel_red":mode="red"
  "yard_gondola_missing":missing=13
 for i in range(gondolas.size()):
  gondolas[i].visible=i!=missing
  gondolas[i].set_surface_override_material(0,cache.paints[(i+(3 if id=="yard_gondola_color" and i==9 else 0))%COLORS.size()])
 bulbs.set_shader_parameter("dark_spoke",7./GONDOLAS if id=="yard_spoke_dark" else -1.)
 bulbs.set_shader_parameter("mode",1. if mode=="red" else 0.)

func spin_speed() -> float:
 return 0. if mode=="stopped" else -SPEED if mode=="reverse" else SPEED

func tick(delta: float,active: bool) -> void:
 for player in [hum,organ]:
  if is_instance_valid(player) and player.is_inside_tree():
   if active and not player.playing:player.play(randf()*8.)
   player.stream_paused=not active
 if active:clock+=delta;angle+=spin_speed()*delta
 _pose()

func _pose() -> void:
 rotor.rotation.z=angle
 for i in range(gondolas.size()):
  var a:=angle+i*TAU/GONDOLAS
  var g:=gondolas[i];g.position=ring_point(RADIUS,a,0)
  # Level cabins with a slow, slightly uneven sway.
  g.rotation.z=(.025*sin(clock*1.1+i*.9)+.012*sin(clock*2.7+i*2.3))*(0. if mode=="stopped" else 1.)
 bulbs.set_shader_parameter("clock",clock)
 if hum:hum.pitch_scale=1. if mode!="stopped" else .5
 var blink:=1. if fmod(clock,1.6)<.22 else .03
 beacon_material.emission_energy_multiplier=6.*blink

func snapshot() -> Dictionary:
 return {"mode":mode,"angle":angle,"speed":spin_speed(),"gondolas":gondolas.size(),"visible_gondolas":gondolas.filter(func(g):return g.visible).size(),"missing":missing}
