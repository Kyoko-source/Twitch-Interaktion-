class_name YardTrain
extends Node3D

# Brutal mode (5.9.0): a regional train runs through Happyland's station
# without stopping. Five lit coaches between two cab ends; through the
# windows you see the seats and the passengers. Meshes and materials are
# cached statically, because every round rebuilds the world.
signal approaching

const COACH_LEN:=20.0
const GAP:=.6
const NOSE:=2.1
const COACHES:=5
const SPEED:=26.0
const RUN:=330.0
const W:=1.45
const BOTTOM:=1.0
const FLOOR:=1.15
const SILL:=1.95
const LINTEL:=2.95
const EAVE:=3.7
const ROOF:=4.02
const WINDOWS:=[-6.6,-4.4,-2.2,0.,2.2,4.4,6.6]
const WINDOW_HALF:=.88
const DOORS:=[-8.6,8.6]
const DOOR_HALF:=.7
const DOOR_TOP:=3.25
const BRAKE:=1.4
const PULL:=1.1
const DWELL:=14.0
const IDLE:=6.5
# 5.9.7: each track sees a train once a minute, half a minute apart.
const CYCLE:=60.

static var cache: Dictionary={}

var dir:=1.
var start:=0.
var station_z:=-34.
var stop_head:=NAN
var offset:=0.
var period:=36.
var dark:=false
var stare:=false
var head:=0.
var speed_now:=0.
var door_open:=0.
var cycle:=-1
var cues: Dictionary={}
var coaches: Array[Node3D]=[]
var lights: Array[OmniLight3D]=[]
var strips: Array[MeshInstance3D]=[]
var lamps: Array[MeshInstance3D]=[]
var doors: Array[Dictionary]=[]
var people: Array[MultiMeshInstance3D]=[]
var beam: SpotLight3D
var roll_front: AudioStreamPlayer3D
var roll_rear: AudioStreamPlayer3D
var horn: AudioStreamPlayer3D
var brake: AudioStreamPlayer3D
var seed_value:=0
var displays: Array[Label3D]=[]
var red_coat: MeshInstance3D

static func length() -> float:
 return NOSE*2+COACHES*COACH_LEN+(COACHES-1)*GAP

# ---------------------------------------------------------------- materials
static func materials() -> Dictionary:
 if cache.has("materials"):return cache.materials
 var m:={}
 m.paint=YardMesh.mat(Color("d9d6cc"),.42,.15,load("res://assets/paint.png"))
 m.stripe=YardMesh.mat(Color("2b7f86"),.4,.1)
 m.accent=YardMesh.mat(Color("c8641e"),.45,.1)
 m.dark=YardMesh.mat(Color("17191b"),.6,.4)
 m.interior=YardMesh.mat(Color("c3bfb2"),.75)
 m.floor=YardMesh.mat(Color("3d4447"),.85)
 m.metal=YardMesh.mat(Color("a6abad"),.25,.85)
 m.fabric=YardMesh.mat(Color("6a8fb8"),.95,0.,load("res://assets/pbr/fabric_pattern_07/albedo.jpg"))
 m.fabric.uv1_scale=Vector3.ONE*3
 m.clothes=YardMesh.mat(Color("2a2826"),.95)
 m.skin=YardMesh.mat(Color("b9aa9b"),.7)
 m.eyes=YardMesh.mat(Color("050505"),1.)
 var glass:=StandardMaterial3D.new();glass.transparency=BaseMaterial3D.TRANSPARENCY_ALPHA;glass.albedo_color=Color(.06,.08,.1,.22);glass.metallic=.6;glass.roughness=.04;glass.cull_mode=BaseMaterial3D.CULL_DISABLED
 m.glass=glass
 m.screen=YardMesh.mat(Color("0b1218"),.05,.7)
 m.strip_on=YardMesh.glow(Color("fff3dc"),3.2)
 m.strip_off=YardMesh.mat(Color("8d8a82"),.6)
 m.head=YardMesh.glow(Color("fff6e4"),9.)
 m.tail=YardMesh.glow(Color("ff2a1a"),6.)
 m.lamp_off=YardMesh.mat(Color("3a3a38"),.3,.4)
 m.display=YardMesh.glow(Color("ff9a2e"),2.4)
 cache.materials=m;return m

# ---------------------------------------------------------------- meshes
static func _shell() -> ArrayMesh:
 if cache.has("shell"):return cache.shell
 var m:=materials();var mesh:=ArrayMesh.new()
 var paint:=SurfaceTool.new();paint.begin(Mesh.PRIMITIVE_TRIANGLES)
 var stripe:=SurfaceTool.new();stripe.begin(Mesh.PRIMITIVE_TRIANGLES)
 var dark:=SurfaceTool.new();dark.begin(Mesh.PRIMITIVE_TRIANGLES)
 var inner:=SurfaceTool.new();inner.begin(Mesh.PRIMITIVE_TRIANGLES)
 var floor:=SurfaceTool.new();floor.begin(Mesh.PRIMITIVE_TRIANGLES)
 var metal:=SurfaceTool.new();metal.begin(Mesh.PRIMITIVE_TRIANGLES)
 var half:=COACH_LEN*.5
 # Spans of the side wall without doors, and of the window band without windows.
 var solid:=[Vector2(-half,DOORS[0]-DOOR_HALF),Vector2(DOORS[0]+DOOR_HALF,DOORS[1]-DOOR_HALF),Vector2(DOORS[1]+DOOR_HALF,half)]
 var piers: Array[Vector2]=[Vector2(-half,DOORS[0]-DOOR_HALF),Vector2(DOORS[1]+DOOR_HALF,half)]
 var z0:float=DOORS[0]+DOOR_HALF
 for c: float in WINDOWS:
  piers.append(Vector2(z0,c-WINDOW_HALF));z0=c+WINDOW_HALF
 piers.append(Vector2(z0,DOORS[1]-DOOR_HALF))
 for s: float in [-1.,1.]:
  var x:=s*W;var n:=Vector3(s,0,0)
  for span: Vector2 in solid:
   YardMesh.face(paint,Vector3(x,BOTTOM,span.x),Vector3(x,BOTTOM,span.y),Vector3(x,SILL,span.x),Vector3(x,SILL,span.y),n)
   YardMesh.face(paint,Vector3(x,LINTEL,span.x),Vector3(x,LINTEL,span.y),Vector3(x,DOOR_TOP,span.x),Vector3(x,DOOR_TOP,span.y),n)
   YardMesh.face(stripe,Vector3(x+s*.004,1.70,span.x),Vector3(x+s*.004,1.70,span.y),Vector3(x+s*.004,1.86,span.x),Vector3(x+s*.004,1.86,span.y),n)
   YardMesh.face(stripe,Vector3(x+s*.004,1.60,span.x),Vector3(x+s*.004,1.60,span.y),Vector3(x+s*.004,1.63,span.x),Vector3(x+s*.004,1.63,span.y),n)
  YardMesh.face(paint,Vector3(x,DOOR_TOP,-half),Vector3(x,DOOR_TOP,half),Vector3(x,EAVE,-half),Vector3(x,EAVE,half),n)
  for pier: Vector2 in piers:
   YardMesh.face(paint,Vector3(x,SILL,pier.x),Vector3(x,SILL,pier.y),Vector3(x,LINTEL,pier.x),Vector3(x,LINTEL,pier.y),n)
  # Window reveals and door jambs, dark.
  for c: float in WINDOWS:
   var a:float=c-WINDOW_HALF;var b:float=c+WINDOW_HALF;var xi:=s*(W-.06)
   YardMesh.face(dark,Vector3(x,SILL,a),Vector3(x,SILL,b),Vector3(xi,SILL,a),Vector3(xi,SILL,b),Vector3.UP)
   YardMesh.face(dark,Vector3(x,LINTEL,a),Vector3(x,LINTEL,b),Vector3(xi,LINTEL,a),Vector3(xi,LINTEL,b),Vector3.DOWN)
   YardMesh.face(dark,Vector3(x,SILL,a),Vector3(x,LINTEL,a),Vector3(xi,SILL,a),Vector3(xi,LINTEL,a),Vector3.BACK)
   YardMesh.face(dark,Vector3(x,SILL,b),Vector3(x,LINTEL,b),Vector3(xi,SILL,b),Vector3(xi,LINTEL,b),Vector3.FORWARD)
  for d: float in DOORS:
   var xi:=s*(W-.3)
   YardMesh.face(dark,Vector3(x,BOTTOM,d-DOOR_HALF),Vector3(x,DOOR_TOP,d-DOOR_HALF),Vector3(xi,BOTTOM,d-DOOR_HALF),Vector3(xi,DOOR_TOP,d-DOOR_HALF),Vector3.BACK)
   YardMesh.face(dark,Vector3(x,BOTTOM,d+DOOR_HALF),Vector3(x,DOOR_TOP,d+DOOR_HALF),Vector3(xi,BOTTOM,d+DOOR_HALF),Vector3(xi,DOOR_TOP,d+DOOR_HALF),Vector3.FORWARD)
   YardMesh.face(dark,Vector3(x,DOOR_TOP,d-DOOR_HALF),Vector3(x,DOOR_TOP,d+DOOR_HALF),Vector3(xi,DOOR_TOP,d-DOOR_HALF),Vector3(xi,DOOR_TOP,d+DOOR_HALF),Vector3.DOWN)
   # The vestibule behind the door: floor and back wall.
   YardMesh.face(floor,Vector3(x,FLOOR,d-DOOR_HALF),Vector3(x,FLOOR,d+DOOR_HALF),Vector3(xi,FLOOR,d-DOOR_HALF),Vector3(xi,FLOOR,d+DOOR_HALF),Vector3.UP)
   YardMesh.face(inner,Vector3(xi,BOTTOM,d-DOOR_HALF),Vector3(xi,BOTTOM,d+DOOR_HALF),Vector3(xi,DOOR_TOP,d-DOOR_HALF),Vector3(xi,DOOR_TOP,d+DOOR_HALF),Vector3(s,0,0))
  # The saloon inside: walls facing the aisle.
  var xi:=s*(W-.06);var ni:=Vector3(-s,0,0);var saloon:=7.75
  YardMesh.face(inner,Vector3(xi,FLOOR,-saloon),Vector3(xi,FLOOR,saloon),Vector3(xi,SILL,-saloon),Vector3(xi,SILL,saloon),ni)
  YardMesh.face(inner,Vector3(xi,LINTEL,-saloon),Vector3(xi,LINTEL,saloon),Vector3(xi,3.42,-saloon),Vector3(xi,3.42,saloon),ni)
  for pier: Vector2 in piers:
   var a:=clampf(pier.x,-saloon,saloon);var b:=clampf(pier.y,-saloon,saloon)
   if b-a>.01:YardMesh.face(inner,Vector3(xi,SILL,a),Vector3(xi,SILL,b),Vector3(xi,LINTEL,a),Vector3(xi,LINTEL,b),ni)
  # Luggage racks above the windows.
  YardMesh.cube(metal,Vector3(s*1.12,3.0,0),Vector3(.38,.025,15.))
 # Roof outside, ceiling inside.
 var arc:=func(r: float,lift: float,base: float,i: int)->Vector2:
  var a:=PI*float(i)/6.
  return Vector2(-cos(a)*r,base+sin(a)*lift)
 for i in range(6):
  var p:Vector2=arc.call(W,ROOF-EAVE,EAVE,i);var q:Vector2=arc.call(W,ROOF-EAVE,EAVE,i+1)
  var n:=Vector3(p.x+q.x,(p.y+q.y-2*EAVE)*4.,0).normalized()
  YardMesh.face(paint,Vector3(p.x,p.y,-half),Vector3(p.x,p.y,half),Vector3(q.x,q.y,-half),Vector3(q.x,q.y,half),n)
  var pi_:Vector2=arc.call(W-.06,.3,3.42,i);var qi:Vector2=arc.call(W-.06,.3,3.42,i+1)
  YardMesh.face(inner,Vector3(pi_.x,pi_.y,-7.75),Vector3(pi_.x,pi_.y,7.75),Vector3(qi.x,qi.y,-7.75),Vector3(qi.x,qi.y,7.75),-n)
  for e: float in [-1.,1.]:
   var tri:=[Vector3(p.x,p.y,e*half),Vector3(q.x,q.y,e*half),Vector3(0,EAVE,e*half)]
   if (tri[1]-tri[0]).cross(tri[2]-tri[0]).dot(Vector3(0,0,e))>0:tri.reverse()
   for v: Vector3 in tri:paint.set_normal(Vector3(0,0,e));paint.set_uv(Vector2(v.x,v.y));paint.add_vertex(v)
 # End walls with the dark gangway door, the floor and the partitions.
 for e: float in [-1.,1.]:
  var z:float=e*half;var n:=Vector3(0,0,e)
  YardMesh.face(paint,Vector3(-W,BOTTOM,z),Vector3(W,BOTTOM,z),Vector3(-W,EAVE,z),Vector3(W,EAVE,z),n)
  YardMesh.face(dark,Vector3(-.5,FLOOR,z+e*.01),Vector3(.5,FLOOR,z+e*.01),Vector3(-.5,3.15,z+e*.01),Vector3(.5,3.15,z+e*.01),n)
  var zp:=e*7.75;var np:=Vector3(0,0,-e)
  for side in [[-W+.06,-.45],[.45,W-.06]]:
   YardMesh.face(inner,Vector3(side[0],FLOOR,zp),Vector3(side[1],FLOOR,zp),Vector3(side[0],3.5,zp),Vector3(side[1],3.5,zp),np)
  YardMesh.face(inner,Vector3(-.45,3.1,zp),Vector3(.45,3.1,zp),Vector3(-.45,3.5,zp),Vector3(.45,3.5,zp),np)
  YardMesh.face(dark,Vector3(-.45,FLOOR,zp+e*.02),Vector3(.45,FLOOR,zp+e*.02),Vector3(-.45,3.1,zp+e*.02),Vector3(.45,3.1,zp+e*.02),np)
 YardMesh.face(floor,Vector3(-W+.06,FLOOR,-7.75),Vector3(W-.06,FLOOR,-7.75),Vector3(-W+.06,FLOOR,7.75),Vector3(W-.06,FLOOR,7.75),Vector3.UP,.5)
 YardMesh.face(stripe,Vector3(-.3,FLOOR+.003,-7.75),Vector3(.3,FLOOR+.003,-7.75),Vector3(-.3,FLOOR+.003,7.75),Vector3(.3,FLOOR+.003,7.75),Vector3.UP)
 # Grab poles in the aisle.
 for z: float in [-5.5,-1.9,1.9,5.5]:
  for x: float in [-.36,.36]:YardMesh.tube(metal,Vector3(x,FLOOR,z),Vector3(x,3.45,z),.02,8)
 # Underframe, equipment boxes and two bogies.
 YardMesh.cube(dark,Vector3(0,.78,0),Vector3(2.7,.44,COACH_LEN-1.2))
 for spec in [[-2.8,Vector3(1.9,.55,2.6)],[1.6,Vector3(2.2,.5,3.2)],[4.6,Vector3(1.6,.45,1.6)]]:
  YardMesh.cube(dark,Vector3(0,.42,spec[0]),spec[1])
 for zb: float in [-6.9,6.9]:
  YardMesh.cube(dark,Vector3(0,.62,zb),Vector3(2.3,.3,2.9))
  for za: float in [-1.2,1.2]:
   YardMesh.tube(metal,Vector3(-.82,.46,zb+za),Vector3(.82,.46,zb+za),.08,8)
   for x: float in [-.72,.72]:YardMesh.tube(dark,Vector3(x-.06,.46,zb+za),Vector3(x+.06,.46,zb+za),.45,16,true)
  for x: float in [-1.18,1.18]:YardMesh.cube(dark,Vector3(x,.6,zb),Vector3(.12,.35,2.4))
 for pair in [[paint,m.paint],[stripe,m.stripe],[dark,m.dark],[inner,m.interior],[floor,m.floor],[metal,m.metal]]:
  var st: SurfaceTool=pair[0];st.generate_tangents();st.commit(mesh);mesh.surface_set_material(mesh.get_surface_count()-1,pair[1])
 cache.shell=mesh;return mesh

static func _glass() -> ArrayMesh:
 if cache.has("glass"):return cache.glass
 var st:=SurfaceTool.new();st.begin(Mesh.PRIMITIVE_TRIANGLES)
 for s: float in [-1.,1.]:
  var x:=s*(W+.006)
  YardMesh.face(st,Vector3(x,SILL,DOORS[0]+DOOR_HALF),Vector3(x,SILL,DOORS[1]-DOOR_HALF),Vector3(x,LINTEL,DOORS[0]+DOOR_HALF),Vector3(x,LINTEL,DOORS[1]-DOOR_HALF),Vector3(s,0,0))
 var mesh:=st.commit();mesh.surface_set_material(0,materials().glass);cache.glass=mesh;return mesh

static func _strip() -> ArrayMesh:
 if cache.has("strip"):return cache.strip
 var st:=SurfaceTool.new();st.begin(Mesh.PRIMITIVE_TRIANGLES)
 YardMesh.cube(st,Vector3(0,3.69,0),Vector3(.26,.04,15.))
 for z: float in [-7.6,7.6]:YardMesh.cube(st,Vector3(0,3.28,z),Vector3(.8,.16,.05))
 var mesh:=st.commit();cache.strip=mesh;return mesh

static func _seat() -> ArrayMesh:
 if cache.has("seat"):return cache.seat
 var st:=SurfaceTool.new();st.begin(Mesh.PRIMITIVE_TRIANGLES)
 YardMesh.cube(st,Vector3(0,.46,.02),Vector3(.44,.11,.46))
 YardMesh.cube(st,Vector3(0,.86,-.2),Vector3(.44,.7,.09))
 YardMesh.cube(st,Vector3(0,1.25,-.2),Vector3(.36,.14,.1))
 YardMesh.cube(st,Vector3(0,.2,0),Vector3(.08,.4,.28))
 st.generate_tangents();var mesh:=st.commit();mesh.surface_set_material(0,materials().fabric);cache.seat=mesh;return mesh

static func _person(standing: bool) -> ArrayMesh:
 var key:="stander" if standing else "sitter"
 if cache.has(key):return cache[key]
 var m:=materials();var mesh:=ArrayMesh.new()
 var cloth:=SurfaceTool.new();cloth.begin(Mesh.PRIMITIVE_TRIANGLES)
 var skin:=SurfaceTool.new();skin.begin(Mesh.PRIMITIVE_TRIANGLES)
 var eyes:=SurfaceTool.new();eyes.begin(Mesh.PRIMITIVE_TRIANGLES)
 var head:=SphereMesh.new();head.radius=.115;head.height=.27;head.radial_segments=14;head.rings=8
 var face_y:float
 if standing:
  YardMesh.cube(cloth,Vector3(0,.46,0),Vector3(.36,.92,.22))
  YardMesh.cube(cloth,Vector3(0,1.22,0),Vector3(.46,.62,.26))
  # Both hands raised flat against the glass.
  for x: float in [-.21,.21]:
   YardMesh.cube(cloth,Vector3(x*1.25,1.36,.12),Vector3(.1,.1,.42))
   YardMesh.cube(skin,Vector3(x,1.58,.34),Vector3(.11,.17,.04))
  face_y=1.68
 else:
  YardMesh.cube(cloth,Vector3(0,.58,.14),Vector3(.4,.15,.44))
  YardMesh.cube(cloth,Vector3(0,.3,.36),Vector3(.34,.5,.13))
  YardMesh.cube(cloth,Vector3(0,.98,-.1),Vector3(.43,.64,.24))
  for x: float in [-.25,.25]:YardMesh.cube(cloth,Vector3(x,.78,.08),Vector3(.1,.1,.4))
  face_y=1.45
 skin.append_from(head,0,Transform3D(Basis.IDENTITY,Vector3(0,face_y,0)))
 YardMesh.cube(skin,Vector3(0,face_y-.16,0),Vector3(.09,.08,.09))
 for x: float in [-.042,.042]:YardMesh.cube(eyes,Vector3(x,face_y+.02,.105),Vector3(.04,.026,.02))
 YardMesh.cube(eyes,Vector3(0,face_y-.055,.108),Vector3(.05,.012,.012))
 for pair in [[cloth,m.clothes],[skin,m.skin],[eyes,m.eyes]]:
  var st: SurfaceTool=pair[0];st.commit(mesh);mesh.surface_set_material(mesh.get_surface_count()-1,pair[1])
 cache[key]=mesh;return mesh

static func _door() -> ArrayMesh:
 if cache.has("door"):return cache.door
 var m:=materials();var mesh:=ArrayMesh.new()
 var paint:=SurfaceTool.new();paint.begin(Mesh.PRIMITIVE_TRIANGLES)
 var glass:=SurfaceTool.new();glass.begin(Mesh.PRIMITIVE_TRIANGLES)
 var h:=DOOR_TOP-BOTTOM;var wd:=DOOR_HALF*2
 # Panel centred on its local origin; a tall window in the upper half.
 YardMesh.cube(paint,Vector3(0,-h*.5+.55,0),Vector3(.04,1.1,wd))
 YardMesh.cube(paint,Vector3(0,h*.5-.12,0),Vector3(.04,.24,wd))
 for z in [-wd*.5+.12,wd*.5-.12]:YardMesh.cube(paint,Vector3(0,.43,z),Vector3(.04,h-1.34,.24))
 YardMesh.face(glass,Vector3(.021,-h*.5+1.1,-wd*.5+.24),Vector3(.021,-h*.5+1.1,wd*.5-.24),Vector3(.021,h*.5-.24,-wd*.5+.24),Vector3(.021,h*.5-.24,wd*.5-.24),Vector3.RIGHT)
 YardMesh.cube(paint,Vector3(.03,-.1,0),Vector3(.02,.5,.06))
 for pair in [[paint,m.stripe],[glass,m.glass]]:
  var st: SurfaceTool=pair[0];st.commit(mesh);mesh.surface_set_material(mesh.get_surface_count()-1,pair[1])
 cache.door=mesh;return mesh

static func _nose() -> ArrayMesh:
 if cache.has("nose"):return cache.nose
 var m:=materials();var mesh:=ArrayMesh.new()
 var paint:=SurfaceTool.new();paint.begin(Mesh.PRIMITIVE_TRIANGLES)
 var screen:=SurfaceTool.new();screen.begin(Mesh.PRIMITIVE_TRIANGLES)
 var dark:=SurfaceTool.new();dark.begin(Mesh.PRIMITIVE_TRIANGLES)
 var accent:=SurfaceTool.new();accent.begin(Mesh.PRIMITIVE_TRIANGLES)
 # Cross-sections from the coach joint (z=0) to the tip (z=NOSE).
 var rings:=[[0.,W,BOTTOM,EAVE,ROOF-EAVE],[.7,1.43,.96,3.6,.25],[1.35,1.38,.92,2.92,.14],[1.85,1.3,.9,2.16,.05],[NOSE,1.18,.92,1.96,0.]]
 var outline:=func(r: Array)->Array:
  var z: float=r[0];var hw: float=r[1];var yb: float=r[2];var yt: float=r[3];var c: float=r[4]
  return [Vector3(-hw,yb,z),Vector3(hw,yb,z),Vector3(hw,yt,z),Vector3(hw*.5,yt+c*.8,z),Vector3(0,yt+c,z),Vector3(-hw*.5,yt+c*.8,z),Vector3(-hw,yt,z)]
 for i in range(rings.size()-1):
  var a: Array=outline.call(rings[i]);var b: Array=outline.call(rings[i+1])
  for k in range(7):
   var k2:=(k+1)%7
   var p0: Vector3=a[k];var p1: Vector3=a[k2];var q0: Vector3=b[k];var q1: Vector3=b[k2]
   var n:=(p1-p0).cross(q0-p0).normalized()
   var centre:=Vector3(0,2.,(p0.z+q0.z)*.5)
   if n.dot((p0+p1+q0+q1)*.25-centre)<0:n=-n
   var st:=paint
   if k==0:st=dark
   elif i in [1,2] and k in [2,3,4,5]:st=screen
   YardMesh.face(st,p0,p1,q0,q1,n)
 # The flat front below the windscreen, headlight cluster on it.
 var tip: Array=outline.call(rings[rings.size()-1])
 for k in range(1,6):
  var tri:=[tip[0],tip[k],tip[k+1]]
  if (tri[1]-tri[0]).cross(tri[2]-tri[0]).dot(Vector3.BACK)>0:tri.reverse()
  for v: Vector3 in tri:paint.set_normal(Vector3.BACK);paint.set_uv(Vector2(v.x,v.y));paint.add_vertex(v)
 YardMesh.face(accent,Vector3(-1.17,1.62,NOSE+.006),Vector3(1.17,1.62,NOSE+.006),Vector3(-1.17,1.78,NOSE+.006),Vector3(1.17,1.78,NOSE+.006),Vector3.BACK)
 YardMesh.cube(dark,Vector3(0,.98,NOSE+.12),Vector3(.38,.26,.26))
 YardMesh.cube(dark,Vector3(0,.7,NOSE-.2),Vector3(2.3,.32,.5))
 for pair in [[paint,m.paint],[screen,m.screen],[dark,m.dark],[accent,m.accent]]:
  var st: SurfaceTool=pair[0];st.commit(mesh);mesh.surface_set_material(mesh.get_surface_count()-1,pair[1])
 cache.nose=mesh;return mesh

static func _pantograph() -> ArrayMesh:
 if cache.has("pantograph"):return cache.pantograph
 var st:=SurfaceTool.new();st.begin(Mesh.PRIMITIVE_TRIANGLES)
 YardMesh.cube(st,Vector3(0,4.08,0),Vector3(.9,.1,1.3))
 for x: float in [-.3,.3]:
  YardMesh.tube(st,Vector3(x,4.12,-.5),Vector3(x*.4,4.78,.35),.03,6)
  YardMesh.tube(st,Vector3(x*.4,4.78,.35),Vector3(x*.15,5.34,-.05),.025,6)
 YardMesh.cube(st,Vector3(0,5.36,-.05),Vector3(1.7,.04,.12))
 for x: float in [-.85,.85]:YardMesh.tube(st,Vector3(x,5.36,-.05),Vector3(x*1.08,5.3,-.05),.02,6)
 var mesh:=st.commit();mesh.surface_set_material(0,materials().dark);cache.pantograph=mesh;return mesh

# ---------------------------------------------------------------- build
func build(direction: float,start_offset: float,stop_at: float,rng_seed: int) -> void:
 dir=direction;offset=start_offset;stop_head=stop_at;seed_value=rng_seed;name="PassingTrain"
 start=-RUN*dir
 rotation.y=0. if dir>0 else PI
 var m:=materials()
 var side:=1. if dir>0 else -1.
 var rng:=RandomNumberGenerator.new();rng.seed=rng_seed
 for i in range(COACHES):
  var coach:=Node3D.new();coach.name="Coach%d"%(i+1);coach.position.z=-(NOSE+COACH_LEN*.5+i*(COACH_LEN+GAP));add_child(coach);coaches.append(coach)
  var shell:=MeshInstance3D.new();shell.name="Body";shell.mesh=_shell();coach.add_child(shell)
  var glass:=MeshInstance3D.new();glass.name="Windows";glass.mesh=_glass();glass.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF;coach.add_child(glass)
  var strip:=MeshInstance3D.new();strip.name="CeilingLight";strip.mesh=_strip();strip.material_override=m.strip_on;strip.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF;coach.add_child(strip);strips.append(strip)
  var seats: Array=[];var spots: Array=[]
  for r in range(8):
   var z:=-6.6+r*1.886;var facing:=1. if r%2==0 else -1.
   for x: float in [-1.06,-.6,.6,1.06]:
    var t:=Transform3D(Basis(Vector3.UP,0. if facing>0 else PI),Vector3(x,FLOOR,z));seats.append(t);spots.append(t)
  YardMesh.multi(coach,"Seats",_seat(),seats,null)
  # A few passengers on random seats; in the anomaly they stand at the windows.
  var sitters: Array=[]
  for k in range(rng.randi_range(6,9)):
   var pick: Transform3D=spots.pop_at(rng.randi_range(0,spots.size()-1))
   sitters.append(pick.rotated_local(Vector3.UP,rng.randf_range(-.25,.25)))
  var seated:=YardMesh.multi(coach,"SeatedPassengers",_person(false),sitters,null)
  var standing: Array=[]
  for c: float in WINDOWS:standing.append(Transform3D(Basis(Vector3.UP,side*PI*.5),Vector3(side*1.08,FLOOR,c+rng.randf_range(-.25,.25))))
  var starers:=YardMesh.multi(coach,"StaringPassengers",_person(true),standing,null);starers.hide()
  people.append(seated);people.append(starers)
  if i==2:
   red_coat=MeshInstance3D.new();red_coat.name="RedCoatPassenger";red_coat.mesh=_person(false);red_coat.set_surface_override_material(0,YardMesh.mat(Color("a3161a"),.8));red_coat.transform=spots[0];coach.add_child(red_coat);red_coat.hide()
  var lamp:=OmniLight3D.new();lamp.name="SaloonLight";lamp.position=Vector3(0,3.1,0);lamp.light_color=Color("fff0d6");lamp.light_energy=1.7;lamp.omni_range=10.;lamp.omni_attenuation=1.4;lamp.shadow_enabled=false;lamp.light_volumetric_fog_energy=0.;coach.add_child(lamp);lights.append(lamp)
  for d: float in DOORS:
   for s: float in [-1.,1.]:
    var door:=MeshInstance3D.new();door.name="Door";door.mesh=_door();door.position=Vector3(s*(W+.015),(DOOR_TOP+BOTTOM)*.5,d);door.rotation.y=0. if s>0 else PI;coach.add_child(door)
    doors.append({"node":door,"closed":door.position,"side":s,"z":d})
  if i==0:
   var panto:=MeshInstance3D.new();panto.name="Pantograph";panto.mesh=_pantograph();panto.position.z=4.5;coach.add_child(panto)
  if i<COACHES-1:
   var link:=MeshInstance3D.new();var bellows:=BoxMesh.new();bellows.size=Vector3(2.2,2.5,GAP+.12);link.mesh=bellows;link.material_override=m.dark;link.position=Vector3(0,2.35,-COACH_LEN*.5-GAP*.5);coach.add_child(link)
 # Cab ends: the leading one with headlights and the destination display.
 for front in [true,false]:
  var cab:=Node3D.new();cab.name="CabFront" if front else "CabRear";add_child(cab)
  if front:cab.position.z=-NOSE
  else:cab.position.z=-(length()-NOSE);cab.rotation.y=PI
  var nose:=MeshInstance3D.new();nose.mesh=_nose();cab.add_child(nose)
  for x: float in [-.8,.8]:
   var lamp:=MeshInstance3D.new();var box:=BoxMesh.new();box.size=Vector3(.34,.13,.04);lamp.mesh=box;lamp.material_override=m.head if front else m.tail;lamp.position=Vector3(x,1.42,NOSE+.02);cab.add_child(lamp);lamps.append(lamp)
   lamp.set_meta("front",front)
  var top:=MeshInstance3D.new();var small:=BoxMesh.new();small.size=Vector3(.2,.1,.04);top.mesh=small;top.material_override=m.head if front else m.tail;top.position=Vector3(0,3.5,.72);top.rotation.x=-.6;cab.add_child(top);lamps.append(top);top.set_meta("front",front)
  var display:=Label3D.new();display.name="DestinationDisplay";display.text="RB 13  Sonderfahrt";display.font_size=40;display.pixel_size=.0042;display.modulate=Color("ffa640");display.shaded=false;display.outline_size=0
  display.position=Vector3(0,3.18,1.06);display.rotation.x=-.83;display.double_sided=false;cab.add_child(display);displays.append(display)
  if front:
   beam=SpotLight3D.new();beam.name="HeadlightBeam";beam.position=Vector3(0,1.5,NOSE+.3);beam.basis=Basis.looking_at(Vector3(0,-.05,1),Vector3.UP)
   beam.light_color=Color("fff1da");beam.light_energy=7.;beam.spot_range=75.;beam.spot_angle=17.;beam.spot_attenuation=.7;beam.shadow_enabled=false;beam.light_volumetric_fog_energy=2.;cab.add_child(beam)
 roll_front=_audio("train-roll.ogg",-3.,true,Vector3(0,1,-14))
 roll_rear=_audio("train-roll.ogg",-5.,true,Vector3(0,1,-length()+14))
 horn=_audio("train-horn.ogg",4.,false,Vector3(0,3,-1))
 brake=_audio("train-brake.ogg",0.,false,Vector3(0,1,-length()*.5))
 horn.unit_size=26.;horn.max_distance=420.
 period=maxf(_duration()+IDLE,CYCLE)
 _place(0.)

func _audio(file: String,db: float,loop: bool,at: Vector3) -> AudioStreamPlayer3D:
 var player:=AudioStreamPlayer3D.new();player.playback_type=AudioServer.PLAYBACK_TYPE_STREAM
 var stream: AudioStreamOggVorbis=load("res://assets/yard-v590/"+file)
 if loop:stream=stream.duplicate();stream.loop=true
 player.stream=stream;player.volume_db=db;player.unit_size=12.;player.max_distance=260.;player.position=at;player.attenuation_filter_cutoff_hz=9000;add_child(player);return player

func set_dark(value: bool) -> void:
 dark=value;var m:=materials()
 for strip in strips:strip.material_override=m.strip_off if dark else m.strip_on
 for lamp in lights:lamp.visible=not dark
 for lamp in lamps:lamp.material_override=m.lamp_off if dark else (m.head if lamp.get_meta("front") else m.tail)
 beam.visible=not dark

func set_stare(value: bool) -> void:
 stare=value
 for i in range(people.size()):people[i].visible=(i%2==1)==stare

# ---------------------------------------------------------------- motion
func stopping() -> bool:
 return not is_nan(stop_head)

func _total() -> float:
 return 2*RUN+length()

func _duration() -> float:
 if not stopping():return _total()/SPEED
 var d:=absf(stop_head-start);var db:=SPEED*SPEED/(2*BRAKE);var da:=SPEED*SPEED/(2*PULL)
 return (d-db)/SPEED+SPEED/BRAKE+DWELL+SPEED/PULL+maxf(0,_total()-d-da)/SPEED

# Distance travelled since the cycle began, and the speed at that moment.
func _travel(u: float) -> Vector2:
 if not stopping():
  return Vector2(minf(u*SPEED,_total()),SPEED if u*SPEED<_total() else 0.)
 var d:=absf(stop_head-start);var db:=SPEED*SPEED/(2*BRAKE);var da:=SPEED*SPEED/(2*PULL)
 var t1:=(d-db)/SPEED;var t2:=SPEED/BRAKE;var t4:=SPEED/PULL
 if u<t1:return Vector2(u*SPEED,SPEED)
 u-=t1
 if u<t2:return Vector2(d-db+SPEED*u-.5*BRAKE*u*u,SPEED-BRAKE*u)
 u-=t2
 if u<DWELL:return Vector2(d,0.)
 u-=DWELL
 if u<t4:return Vector2(d+.5*PULL*u*u,PULL*u)
 u-=t4
 return Vector2(minf(d+da+u*SPEED,_total()),SPEED if d+da+u*SPEED<_total() else 0.)

func dwell_time(u: float) -> float:
 # Seconds into the platform stop, or -1 while moving.
 if not stopping():return -1.
 var d:=absf(stop_head-start);var db:=SPEED*SPEED/(2*BRAKE)
 var t:=(d-db)/SPEED+SPEED/BRAKE
 return u-t if u>=t and u<t+DWELL else -1.

func _place(u: float) -> void:
 var motion:=_travel(u)
 head=start+dir*motion.x;speed_now=motion.y
 position.z=head
 visible=motion.x<_total()-.01

func tick(clock: float,active: bool) -> void:
 for player in [roll_front,roll_rear,horn,brake]:player.stream_paused=not active
 if not active:return
 var t:=clock+offset;var n:=floori(t/period);var u:=t-n*period
 if n!=cycle:cycle=n;cues.clear()
 _place(u)
 var running:=visible and u<_duration()
 var level:=clampf(speed_now/SPEED,0,1)
 for player in [roll_front,roll_rear]:
  if running and level>.02:
   if not player.playing:player.play(randf()*6.)
   player.volume_db=(-3. if player==roll_front else -5.)+linear_to_db(maxf(.0001,level))
   player.pitch_scale=lerpf(.55,1.,level)
  elif player.playing:player.stop()
 # Arrival cues relative to the middle of the platform.
 var to_station:=(station_z-head)*dir
 if to_station<SPEED*8.5 and to_station>0 and not cues.has("chime"):cues.chime=true;approaching.emit()
 if stopping():
  var brake_at:=absf(stop_head-start)-SPEED*SPEED/(2*BRAKE)
  if _travel(u).x>=brake_at and not cues.has("brake"):cues.brake=true;brake.play()
 var dwell:=dwell_time(u)
 door_open=clampf(minf(dwell-1.5,DWELL-2.-dwell)/1.2,0,1) if dwell>=0 else 0.
 var platform_side:=1. if dir>0 else -1.
 for door in doors:
  var node: MeshInstance3D=door.node;var closed: Vector3=door.closed
  var open:=door_open if float(door.side)==platform_side else 0.
  node.position=closed+Vector3(float(door.side)*.07*minf(open*4,1),0,(.74 if float(door.z)>0 else -.74)*open)

func snapshot() -> Dictionary:
 return {"head":head,"speed":speed_now,"visible":visible,"dark":dark,"stare":stare,"stops":stopping(),"door_open":door_open,"period":period,"cycle":cycle}

func set_variant(id: String) -> void:
 for d in displays:d.text="RB 14  Sonderfahrt" if id=="yard_train_display" else "RB 13  Sonderfahrt"
 red_coat.visible=id=="yard_red_coat" and not stare
