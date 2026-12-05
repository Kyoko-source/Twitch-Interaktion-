class_name HappylandYard
extends Node3D

# 5.9.0, "Fotografisches Gedächtnis" (brutal mode): the glass door at the old
# main entrance opens onto a much larger yard. To the right a giant Ferris
# wheel turns; straight across lies Happyland station, where a train runs
# through every few seconds without stopping. The yard has anomalies of its
# own, and there is no escape ending: Happyland does not let you go.
const NORTH:=13.4
const SOUTH:=-170.
const NORTH_FAR:=32.
const FAR_EAST:=-30.
const EAST_SOUTH:=-14.
const WING_X:=-17.95
const WING_SOUTH:=-36.15
const FACADE_X:=-10.42
const PLATFORM_FRONT:=-55.
const EDGE_X:=-63.4
const PLATFORM_TOP:=.55
const PLATFORM_SOUTH:=-81.9
const PLATFORM_NORTH:=31.9
const RAIL_TOP:=-.21
const BALLAST_TOP:=-.45
const TRACKS:=[-65.1,-69.6]
const STATION_Z:=-34.
const WHEEL_AT:=Vector3(-34,0,-54)
const WALL_X:=-74.8
const LINE_LENGTH:=840.
const STOP_HEAD:=-79.
const START_TIME:=3*3600+13*60
const IDS:=["yard_wheel_reverse","yard_wheel_stopped","yard_gondola_missing","yard_wheel_red","yard_train_stops","yard_passengers","yard_train_dark","yard_clock","yard_board","yard_car","yard_sign","yard_gondola_color","yard_spoke_dark","yard_train_display","yard_red_coat","yard_balloon","yard_neon_letter","yard_lamp_off","yard_car_color","yard_cone","yard_truck_open"]
const SIGN:="Happyland"
const SIGN_WRONG:="Happylnd"
const BOARD:=["03:13   RB 13   Sonderfahrt","Zugdurchfahrt · Bitte Abstand halten"]
const BOARD_WRONG:=["03:13   RB 13   Happyland","Bitte einsteigen"]
const CAR_BAY:=Vector3(-43.5,0,-12.25)
const CAR_BAY_WRONG:=Vector3(-51.,0,-19.75)

static var cache: Dictionary={}

var w: PlayWorld
var anomaly:="none"
var clock:=0.
var outdoor:=0.
var env_base:={}
var concrete: StandardMaterial3D
var paving: StandardMaterial3D
var asphalt: Material
var facade: StandardMaterial3D
var booth_paint: StandardMaterial3D
var corrugated: StandardMaterial3D
var grass: StandardMaterial3D
var gravel: StandardMaterial3D
var steel: Material
var paint_white: StandardMaterial3D
var wheel: YardWheel
var trains: Array[YardTrain]=[]
var chimes: Array[AudioStreamPlayer3D]=[]
var rain: MultiMeshInstance3D
var rain_material: ShaderMaterial
var sky_material: ShaderMaterial
var hands: Array[Dictionary]=[]
var board_lines: Array[Label3D]=[]
var signs: Array[Label3D]=[]
var car: Node3D
var signals: Array[Dictionary]=[]
var flicker: Array[Dictionary]=[]
var lettering: StandardMaterial3D
var fence_panels: Array=[]
var fence_posts: Array=[]
var board_alert:=0.
var lot: YardLot
var expansion: YardExpansion
var mist: Array[FogVolume]=[]
var lightning: DirectionalLight3D
var last_ground:=Vector3.INF
var torch_ref: GuardTorch
# 5.9.8: what the hall stops doing while the guard is out in the yard.
var indoor_shadows: Array[Light3D]=[]
var indoor_far: Array[GeometryInstance3D]=[]
var indoor_parked:=false

func _exit_tree() -> void:
 if is_instance_valid(torch_ref):torch_ref.outdoor=0.
 _park_indoor(false)

# Out in the yard the hall still sat inside the view frustum: its shadow-casting
# lamps re-rendered their maps every frame (~15,000 draw calls) and its rooms
# were drawn through the facade window (~5,000). Nobody sees those shadows from
# out here, and beyond 60 m the hall's contents are a speck in the window.
func _park_indoor(park: bool) -> void:
 if park==indoor_parked:return
 indoor_parked=park
 if park:
  for node in w.find_children("*","GeometryInstance3D",true,false):
   var g:=node as GeometryInstance3D
   if g.visibility_range_end==0. and not is_ancestor_of(g):g.visibility_range_end=60.;indoor_far.append(g)
  for light: Light3D in w.find_children("*","Light3D",true,false):
   if light.shadow_enabled and not is_ancestor_of(light):indoor_shadows.append(light);light.shadow_enabled=false
 else:
  for light in indoor_shadows:
   if is_instance_valid(light):light.shadow_enabled=true
  for g in indoor_far:
   if is_instance_valid(g):g.visibility_range_end=0.
  indoor_shadows.clear();indoor_far.clear()

# ---------------------------------------------------------------- helpers
func solid(parent: Node3D,pos: Vector3,size: Vector3,basis:=Basis.IDENTITY) -> StaticBody3D:
 var body:=StaticBody3D.new();body.name="YardSolid";body.position=pos;body.basis=basis;parent.add_child(body)
 var shape:=CollisionShape3D.new();var box:=BoxShape3D.new();box.size=size;shape.shape=box;body.add_child(shape);return body

func slab(parent: Node3D,pos: Vector3,size: Vector3,material: Material,collide:=true) -> MeshInstance3D:
 var mesh:=MeshInstance3D.new();var box:=BoxMesh.new();box.size=size;mesh.mesh=box;mesh.material_override=material;mesh.position=pos;parent.add_child(mesh)
 if collide:solid(parent,pos,size)
 return mesh

func sign_text(parent: Node3D,value: String,pos: Vector3,size: float,color: Color,yaw:=0.,lit:=false) -> Label3D:
 var label:=w.text(parent,value,pos,size,color);label.rotation.y=yaw;label.shaded=not lit;label.double_sided=false
 return label

static func fence_parts() -> Dictionary:
 if cache.has("fence"):return cache.fence
 var scene: Node3D=(load("res://assets/models/modular_chainlink_fence/modular_chainlink_fence.gltf") as PackedScene).instantiate()
 var parts:={}
 for mesh: MeshInstance3D in scene.find_children("*","MeshInstance3D",true,false):
  if mesh.name in ["modular_chainlink_fence_double","modular_chainlink_fence_post"]:
   var xform:=mesh.transform;var parent:=mesh.get_parent()
   while parent and parent!=scene:xform=(parent as Node3D).transform*xform;parent=parent.get_parent()
   parts[str(mesh.name)]={"mesh":mesh.mesh,"xform":xform,"aabb":xform*mesh.mesh.get_aabb()}
 scene.free();cache.fence=parts;return parts

# A chain-link fence from a to b (parent's x/z), standing on height y.
func fence(parent: Node3D,a: Vector2,b: Vector2,y:=0.) -> void:
 var parts:=fence_parts()
 var origin:=parent.global_transform
 var start:=Vector3(a.x,y,a.y);var end:=Vector3(b.x,y,b.y)
 var dir:=(end-start);var length:=dir.length();dir/=length
 var normal:=dir.cross(Vector3.UP)
 var panel: Dictionary=parts.modular_chainlink_fence_double;var post: Dictionary=parts.modular_chainlink_fence_post
 var pa: AABB=panel.aabb;var po: AABB=post.aabb
 var count:=maxi(1,roundi(length/2.))
 var step:=length/count
 for i in range(count):
  var frame:=Transform3D(Basis(dir,Vector3.UP,-normal),start+dir*(i*step))
  var fit:=Transform3D(Basis.IDENTITY.scaled(Vector3(step/pa.size.x,1,1)),Vector3(-pa.position.x*step/pa.size.x,0,-pa.position.z-pa.size.z*.5))
  fence_panels.append(to_local(origin*(frame*fit*(panel.xform as Transform3D)).origin) if false else origin*frame*fit*(panel.xform as Transform3D))
 for i in range(count+1):
  var at:=start+dir*(i*step)
  fence_posts.append(origin*Transform3D(Basis.IDENTITY,at-Vector3(po.position.x+po.size.x*.5,0,po.position.z+po.size.z*.5))*(post.xform as Transform3D))
 solid(parent,(start+end)*.5+Vector3.UP*1.3,Vector3(.14,2.6,length),Basis.looking_at(dir,Vector3.UP))

# 5.9.8: the yard is thousands of separate little meshes, and from the car
# park the guard saw nearly all of them at once (about 9,000 draw calls).
# Small unlit parts stop drawing beyond a distance that grows with their size;
# at night, in the mist, nobody can tell. Lit parts (bulbs, neon, lamp glass,
# windows) always stay, and so do the wheel and the trains.
func _cull_small_details() -> void:
 for mesh: MeshInstance3D in find_children("*","MeshInstance3D",true,false):
  if wheel.is_ancestor_of(mesh) or trains.any(func(t):return t.is_ancestor_of(mesh)):continue
  var size:=mesh.get_aabb().size*mesh.global_basis.get_scale()
  var longest:=maxf(size.x,maxf(size.y,size.z))
  if longest>3.5 or _glows(mesh):continue
  mesh.visibility_range_end=maxf(32.,longest*36.);mesh.visibility_range_end_margin=2.

static func _glows(mesh: MeshInstance3D) -> bool:
 var materials: Array[Material]=[mesh.material_override]
 if mesh.mesh:
  for i in range(mesh.mesh.get_surface_count()):materials.append(mesh.get_active_material(i))
 for m in materials:
  if m is ShaderMaterial or (m is BaseMaterial3D and (m as BaseMaterial3D).emission_enabled):return true
 return false

func _finish_fences() -> void:
 var parts:=fence_parts()
 if not fence_panels.is_empty():YardMesh.multi(self,"ChainLinkPanels",parts.modular_chainlink_fence_double.mesh,fence_panels,null)
 if not fence_posts.is_empty():YardMesh.multi(self,"ChainLinkPosts",parts.modular_chainlink_fence_post.mesh,fence_posts,null)

func model(parent: Node3D,id: String,pos: Vector3,yaw:=0.,scale:=1.) -> Node3D:
 var node: Node3D=(load("res://assets/models/%s/%s.gltf"%[id,id]) as PackedScene).instantiate()
 node.position=pos;node.rotation.y=yaw;node.scale=Vector3.ONE*scale;parent.add_child(node);return node

static func is_outside(p: Vector3) -> bool:
 if p.x>-10.3:return false
 if p.x>-16. and p.z>8. and p.z<10.8:return false
 if p.x>-18. and p.z< -.42 and p.z>-36.2:return false
 return true

# ---------------------------------------------------------------- build
func build(world: PlayWorld,id: String) -> void:
 w=world;name="HappylandYard";anomaly=id if id in IDS+YardExpansion.IDS else "none"
 concrete=YardMesh.pbr("concrete_wall_006",Color("8e8e86"),.35)
 paving=YardMesh.pbr("hexagonal_concrete_paving",Color("a3a199"),.45)
 facade=YardMesh.pbr("concrete_wall_006",Color("a9a493"),.22)
 booth_paint=YardMesh.mat(Color("7f2f2a"),.6,.1,load("res://assets/paint.png"))
 corrugated=YardMesh.pbr("corrugated_iron_02",Color("8a8a84"),.6,.5)
 grass=YardMesh.pbr("leafy_grass",Color("5b6b4b"),.4)
 gravel=YardMesh.pbr("gravel_stones",Color("7c766c"),.55)
 steel=w.graphics.patina(Color("5f6a6d"),.7)
 paint_white=YardMesh.mat(Color("cfcbbd"),.8,0.,load("res://assets/paint.png"))
 asphalt=w.graphics.floor_material("asphalt_02",Color("6b6e6c"),.32,.85) if not OS.has_feature("web") else YardMesh.mat(Color("3c3f3f"),.9)
 for node in w.graphics.exterior.replaced:node.hide()
 w.graphics.exterior.rain.hide()
 _ground();_facades();_boundary();_lot()
 lot=YardLot.new();add_child(lot);lot.build(self)
 _platform();_tracks();_trees();_sky();_rain();_mist()
 wheel=YardWheel.new();add_child(wheel);wheel.build(self,WHEEL_AT)
 expansion=YardExpansion.new();add_child(expansion);expansion.build(self)
 for i in range(2):
  var train:=YardTrain.new();train.position=Vector3(TRACKS[i],RAIL_TOP,0);add_child(train)
  var stop:=STOP_HEAD if i==0 and anomaly=="yard_train_stops" else NAN
  train.station_z=STATION_Z;train.build(-1. if i==0 else 1.,0. if i==0 else YardTrain.CYCLE*.5,stop,590+i)
  train.position.x=TRACKS[i];train.position.y=RAIL_TOP
  train.approaching.connect(_chime);trains.append(train)
 _finish_fences()
 _cull_small_details()
 var env:=w.environment.environment
 env_base={"fog":env.fog_density,"volumetric":env.volumetric_fog_density,"ambient":env.ambient_light_energy}
 configure(anomaly)

# ---------------------------------------------------------------- ground and building
func _ground() -> void:
 for spec in [[Vector2(-55,-17.95),Vector2(SOUTH,NORTH)],[Vector2(-17.95,FACADE_X-.05),Vector2(-.47,NORTH)],[Vector2(-17.95,EAST_SOUTH),Vector2(SOUTH,WING_SOUTH)],[Vector2(-55,FAR_EAST),Vector2(NORTH,NORTH_FAR)]]:
  var x: Vector2=spec[0];var z: Vector2=spec[1]
  var g:=slab(self,Vector3((x.x+x.y)*.5,-.18,(z.x+z.y)*.5),Vector3(x.y-x.x,.3,z.y-z.x),asphalt);g.name="YardAsphalt";g.set_meta("foot_surface","concrete")
 # Grass verges along the fences.
 for spec in [[Vector3(-36.5,-.02,12.6),Vector3(37,.04,1.5)],[Vector3(-34.5,-.02,SOUTH+.75),Vector3(41,.04,1.5)],[Vector3(-14.7,-.02,-59),Vector3(1.3,.04,45.6)]]:
  slab(self,spec[0],spec[1],grass,false).name="GrassVerge"

func _facades() -> void:
 var root:=Node3D.new();root.name="HappylandExteriorFacade";add_child(root)
 var t:=.1
 var pieces:=[
  # West wall of the hall, round the parking window and above the entrance hall.
  [Vector3(FACADE_X,.625,3.79),Vector3(t,1.25,8.42)],[Vector3(FACADE_X,5.875,3.79),Vector3(t,3.85,8.42)],[Vector3(FACADE_X,2.6,5.925),Vector3(t,2.7,4.15)],
  [Vector3(FACADE_X,5.525,9.4),Vector3(t,4.55,2.8)],[Vector3(FACADE_X,3.9,15.9),Vector3(t,7.8,10.2)],
  # The hall above the low service wing.
  [Vector3(FACADE_X,6.1,-18.3),Vector3(t,3.4,35.8)],
  # The service wing: north face, west face, and the long south wall.
  [Vector3(-14.19,2.2,-.47),Vector3(7.52,4.4,t)],[Vector3(WING_X-.05,2.2,-18.3),Vector3(t,4.4,35.8)],[Vector3(3.,3.9,WING_SOUTH),Vector3(42.,7.8,t)]]
 for piece in pieces:
  var mesh:=w.box(root,piece[0],piece[1],facade,true);mesh.set_meta("yard_facade",true)
  # 5.9.8: the solid wall pieces occlude the hall behind them; without them the
  # whole interior (~5,500 draw calls) was drawn behind the facade. The window
  # and the entrance are gaps between pieces, so the view inside stays.
  var occluder:=OccluderInstance3D.new();occluder.name="FacadeOccluder";var shape:=BoxOccluder3D.new()
  shape.size=Vector3(piece[1])-Vector3.ONE*PlayOccluders.INSET*2.;occluder.occluder=shape;mesh.add_child(occluder)
 # Copings and a plinth.
 var cap:=YardMesh.mat(Color("2d3133"),.4,.6)
 for spec in [[Vector3(FACADE_X-.02,7.86,-7.4),Vector3(.32,.14,57.)],[Vector3(-14.19,4.46,-.47),Vector3(7.6,.14,.3)],[Vector3(WING_X-.05,4.46,-18.3),Vector3(.3,.14,35.9)],[Vector3(3.,7.86,WING_SOUTH),Vector3(42.2,.14,.3)]]:
  w.box(root,spec[0],spec[1],cap)
 for spec in [[Vector3(FACADE_X-.08,.22,2.),Vector3(.08,.44,4.8)],[Vector3(WING_X-.12,.22,-18.3),Vector3(.08,.44,35.8)]]:
  w.box(root,spec[0],spec[1],concrete)
 # Downpipes.
 for p in [Vector3(FACADE_X-.12,0,-.1),Vector3(FACADE_X-.12,0,12.2),Vector3(FACADE_X-.12,0,20.4),Vector3(WING_X-.16,0,-1.),Vector3(WING_X-.16,0,-35.6)]:
  var top:=7.8 if p.x>-11 else 4.4
  w.tube(root,p,p+Vector3.UP*top,.06,steel)
 # Faded neon lettering across the hall wall.
 lettering=YardMesh.glow(Color("e87a96"),.55)
 var letters:=Node3D.new();letters.name="FacadeLettering";letters.position=Vector3(FACADE_X-.08,6.15,4.2);letters.rotation.y=-PI*.5;root.add_child(letters)
 var big:=w.venue.text(letters,"HAPPYLAND",Vector3.ZERO,1.55,Color("e87a96"));big.material_override=lettering;(big.mesh as TextMesh).depth=.06
 var small:=w.venue.text(letters,"KINDERPARADIES",Vector3(0,-1.05,0),.42,Color("b9b3a0"));(small.mesh as TextMesh).depth=.03
 flicker.append({"material":lettering,"base":.55,"rate":.7})
 # Service wing: an emergency exit, two boarded windows, wall lights, bins.
 w.box(root,Vector3(WING_X-.12,1.1,-15.),Vector3(.1,2.2,1.2),YardMesh.mat(Color("3f4a4a"),.5,.4))
 var exit_sign:=MeshInstance3D.new();var sb:=BoxMesh.new();sb.size=Vector3(.06,.22,.5);exit_sign.mesh=sb;exit_sign.material_override=YardMesh.glow(Color("2fcf6a"),2.2);exit_sign.position=Vector3(WING_X-.14,2.45,-15.);root.add_child(exit_sign)
 var timber:=YardMesh.mat(Color("6f6352"),.95,0.,load("res://assets/wood.png"))
 for z: float in [-8.5,-25.]:
  w.box(root,Vector3(WING_X-.08,2.1,z),Vector3(.06,1.3,2.),YardMesh.mat(Color("101416"),.2,.5))
  for k in range(3):w.box(root,Vector3(WING_X-.14,1.65+k*.45,z),Vector3(.05,.22,2.2),timber)
 for z: float in [-4.,-21.,-32.]:
  var lamp:=model(root,"security_light",Vector3(WING_X-.25,3.7,z),PI*.5)
  var spot:=SpotLight3D.new();spot.position=Vector3(WING_X-.45,3.55,z);spot.basis=Basis.looking_at(Vector3(-1,-1.4,0).normalized(),Vector3.UP)
  spot.light_color=Color("ffe2b8");spot.light_energy=2.6;spot.spot_range=11.;spot.spot_angle=55.;spot.shadow_enabled=false;root.add_child(spot)
 var bin_green:=YardMesh.mat(Color("2f4a3b"),.6,.4,load("res://assets/paint.png"))
 for z: float in [-27.5,-30.2]:
  w.box(root,Vector3(WING_X-1.05,.68,z),Vector3(1.9,1.36,2.4),bin_green,true)
  w.box(root,Vector3(WING_X-1.05,1.42,z),Vector3(2.,.1,2.5),YardMesh.mat(Color("1d2a22"),.5,.3))

func _boundary() -> void:
 fence(self,Vector2(FAR_EAST,NORTH),Vector2(FACADE_X-.06,NORTH))
 fence(self,Vector2(FAR_EAST,NORTH_FAR),Vector2(FAR_EAST,NORTH))
 fence(self,Vector2(-55,NORTH_FAR),Vector2(-36.2,NORTH_FAR));fence(self,Vector2(-31.8,NORTH_FAR),Vector2(FAR_EAST,NORTH_FAR))
 fence(self,Vector2(EDGE_X,NORTH_FAR),Vector2(-55,NORTH_FAR),PLATFORM_TOP)
 fence(self,Vector2(EDGE_X,PLATFORM_SOUTH-.1),Vector2(-55,PLATFORM_SOUTH-.1),PLATFORM_TOP)
 fence(self,Vector2(-55,PLATFORM_SOUTH-.1),Vector2(-55,SOUTH))
 fence(self,Vector2(-55,SOUTH),Vector2(EAST_SOUTH,SOUTH))
 fence(self,Vector2(EAST_SOUTH,SOUTH),Vector2(EAST_SOUTH,WING_SOUTH-.06))
 # The platform edge: nobody steps down onto the tracks.
 solid(self,Vector3(EDGE_X-.05,PLATFORM_TOP+2.,(PLATFORM_SOUTH+PLATFORM_NORTH)*.5),Vector3(.1,4.,PLATFORM_NORTH-PLATFORM_SOUTH)).name="PlatformEdgeBarrier"

# ---------------------------------------------------------------- parking lot
func _lot() -> void:
 var root:=Node3D.new();root.name="ExtendedParkingLot";add_child(root)
 var line:=YardMesh.mat(Color("c9c6b6"),.85,0.,load("res://assets/paint.png"))
 var number:=Color("a6a493")
 # Two rows of bays, nose to nose, west of the old lot.
 for row in [[-46.,-41.],[-53.5,-48.5]]:
  var x0: float=row[0];var x1: float=row[1]
  for i in range(13):
   var z:=-26.+i*2.5
   slab(root,Vector3((x0+x1)*.5,-.021,z),Vector3(5.,.002,.1),line,false)
   if i<12:
    var label:=w.venue.text(root,"%02d"%(i+1+(12 if x0< -50 else 0)),Vector3(x1-.8 if x0> -50 else x0+.8,-.017,z+1.25),.38,number);label.rotation=Vector3(-PI*.5,PI*.5 if x0> -50 else -PI*.5,0)
  slab(root,Vector3(x1 if x0> -50 else x0,-.021,-11.),Vector3(.1,.002,30.),line,false)
 # The walkway from the entrance to the station ramp, dashed and labelled.
 for z: float in [7.3,11.5]:
  for i in range(14):slab(root,Vector3(-23.-i*2.,-.021,z),Vector3(1.2,.002,.12),line,false)
 for i in range(6):slab(root,Vector3(-47.6,-.021,7.9+i*.66),Vector3(2.6,.002,.38),line,false)
 var walk:=w.venue.text(root,"BAHNHOF",Vector3(-34.,-.017,9.4),.9,number);walk.rotation=Vector3(-PI*.5,PI*.5,0)
 # The covered car that has stood here since the closure.
 car=model(root,"covered_car",CAR_BAY,PI*.5)
 solid(car,Vector3(0,.75,-.03),Vector3(1.85,1.5,4.4))
 # Concrete barriers along the walkway.
 for z: float in [5.6,13.0]:
  for x: float in [-38.5,-42.]:model(root,"concrete_road_barrier",Vector3(x,-.03,z),0.).set_meta("yard_barrier",true);solid(root,Vector3(x,.4,z),Vector3(1.6,.8,.65))
 # Light poles with floodlight heads; one of them flickers.
 var poles:=[Vector3(-47.,0,-1.),Vector3(-47.,0,-24.),Vector3(-31.,0,-20.),Vector3(-40.,0,-38.),Vector3(-15.6,0,-62.),Vector3(-30.,0,11.8)]
 for i in range(poles.size()):
  var p: Vector3=poles[i]
  w.tube(root,p+Vector3(0,-.03,0),p+Vector3(0,7.2,0),.1,steel)
  w.tube(root,p+Vector3(0,7.,0),p+Vector3(.9,7.2,0),.05,steel)
  slab(root,p+Vector3(0,.12,0),Vector3(.5,.3,.5),concrete,false)
  model(root,"security_light",p+Vector3(.95,7.05,0),-PI*.5,1.25)
  var spot:=SpotLight3D.new();spot.name="LotFlood";spot.position=p+Vector3(1.,6.85,0);spot.basis=Basis.looking_at(Vector3(.15,-1,0).normalized(),Vector3.UP)
  spot.light_color=Color("ffc278") if i%2==0 else Color("ffb45c");spot.light_energy=4.;spot.spot_range=17.;spot.spot_angle=58.;spot.spot_attenuation=.8
  spot.shadow_enabled=i==5 and not OS.has_feature("web");spot.light_volumetric_fog_energy=.5;root.add_child(spot)
  solid(root,p+Vector3(0,1.5,0),Vector3(.3,3.,.3))
  if i==2:flicker.append({"light":spot,"base":4.,"rate":3.1})
 # A sign post to the station.
 var post:=Vector3(-22.5,0,12.4)
 w.tube(root,post,post+Vector3.UP*2.9,.05,steel)
 var plate:=slab(root,post+Vector3(-.75,2.55,0),Vector3(1.6,.42,.04),YardMesh.mat(Color("1f4d8c"),.4,.2),false)
 sign_text(plate,"←  Bahnhof",Vector3(0,0,.025),.2,Color("f2f2ea"),0.,true)
 sign_text(plate,"Bahnhof  →",Vector3(0,0,-.025),.2,Color("f2f2ea"),PI,true)

# ---------------------------------------------------------------- station
func _platform() -> void:
 var root:=Node3D.new();root.name="HappylandStation";add_child(root)
 var mid:=(PLATFORM_SOUTH+PLATFORM_NORTH)*.5;var span:=PLATFORM_NORTH-PLATFORM_SOUTH
 var deck:=slab(root,Vector3((EDGE_X+PLATFORM_FRONT)*.5,(PLATFORM_TOP+BALLAST_TOP-.2)*.5,mid),Vector3(PLATFORM_FRONT-EDGE_X,PLATFORM_TOP-BALLAST_TOP+.2,span),paving);deck.name="PlatformDeck";deck.set_meta("foot_surface","concrete")
 # Edge stones, the white safety line and the tactile strip.
 slab(root,Vector3(EDGE_X+.2,PLATFORM_TOP+.003,mid),Vector3(.4,.006,span),YardMesh.mat(Color("b8b5aa"),.7),false)
 slab(root,Vector3(EDGE_X+.95,PLATFORM_TOP+.003,mid),Vector3(.1,.006,span),YardMesh.mat(Color("e8e6dc"),.6),false)
 slab(root,Vector3(EDGE_X+1.3,PLATFORM_TOP+.003,mid),Vector3(.3,.006,span),YardMesh.mat(Color("d6d1bf"),.5,0.,load("res://assets/paint.png")),false)
 slab(root,Vector3(PLATFORM_FRONT-.15,PLATFORM_TOP+.01,mid),Vector3(.3,.02,span),concrete,false)
 # Ramps up from the lot.
 # 5.9.8: the south ramp moved from z -63.8 (it ran into the wheel's fence corner).
 for z: float in [9.4,-68.5]:
  var rise:=atan2(PLATFORM_TOP+.03,6.);var ramp:=MeshInstance3D.new();var rb:=BoxMesh.new();rb.size=Vector3(6./cos(rise),.2,4.6);ramp.mesh=rb;ramp.material_override=paving
  ramp.position=Vector3(-52.,(PLATFORM_TOP-.03)*.5-.1/cos(rise),z);ramp.rotation.z=-rise;root.add_child(ramp);solid(root,ramp.position,rb.size,ramp.basis)
  for side: float in [-1.,1.]:
   var a:=Vector3(-49.,.95,z+side*2.35);var b:=Vector3(-55.,.95+PLATFORM_TOP,z+side*2.35)
   w.tube(root,a,b,.03,steel)
   for k in range(4):var p:=a.lerp(b,k/3.);w.tube(root,p-Vector3.UP*.95,p,.03,steel)
 # Canopy: columns, beams, roof, light fittings.
 var columns:=[-27.,-21.,-15.,-9.,-3.,3.,9.]
 var roof_paint:=YardMesh.mat(Color("39464c"),.45,.55)
 for z: float in columns:
  w.tube(root,Vector3(-59.2,PLATFORM_TOP,z),Vector3(-59.2,4.3,z),.13,roof_paint)
  slab(root,Vector3(-59.2,PLATFORM_TOP+.03,z),Vector3(.5,.06,.5),roof_paint,false)
  solid(root,Vector3(-59.2,2.4,z),Vector3(.3,3.8,.3))
  w.box(root,Vector3(-59.15,4.38,z),Vector3(8.9,.24,.18),roof_paint)
  for side: float in [-1.,1.]:w.tube(root,Vector3(-59.2,3.4,z),Vector3(-59.2+side*2.4,4.26,z),.05,roof_paint)
 var roof:=slab(root,Vector3(-59.15,4.56,-9.),Vector3(9.2,.14,37.),corrugated,false);roof.rotation.z=.035;roof.name="CanopyRoof"
 w.tube(root,Vector3(-54.6,4.4,-27.6),Vector3(-54.6,4.4,9.6),.09,roof_paint)
 var tubes_on:=YardMesh.glow(Color("eef3ff"),3.)
 for x: float in [-61.6,-56.8]:
  for i in range(8):
   var z:=-25.5+i*4.6
   var fitting:=slab(root,Vector3(x,4.18,z),Vector3(.22,.08,1.3),tubes_on,false);fitting.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
   # 5.9.8: housing and two rods up to the sloping roof; the bare tubes floated.
   slab(root,Vector3(x,4.25,z),Vector3(.28,.07,1.36),YardMesh.mat(Color("7d8487"),.45,.5),false)
   var roof_under:=4.49+(x+59.15)*tan(.035)
   for dz: float in [-.5,.5]:w.tube(root,Vector3(x,4.28,z+dz),Vector3(x,roof_under+.02,z+dz),.012,roof_paint)
   if x< -60 and i==3:
    var own:=tubes_on.duplicate() as StandardMaterial3D;fitting.material_override=own;flicker.append({"material":own,"base":3.,"rate":5.3})
 for z: float in [-21.,-9.,3.]:
  var spot:=SpotLight3D.new();spot.name="CanopyLight";spot.position=Vector3(-59.2,4.1,z);spot.rotation.x=-PI*.5
  spot.light_color=Color("e4ecff");spot.light_energy=3.4;spot.spot_range=8.;spot.spot_angle=72.;spot.shadow_enabled=z==-9. and not OS.has_feature("web");root.add_child(spot)
 # Station name boards, the departure board and the platform clock.
 var blue:=YardMesh.mat(Color("1d4a86"),.35,.15)
 for z: float in [-19.,-1.]:
  var board:=slab(root,Vector3(-59.2,3.55,z),Vector3(.08,.56,2.9),blue,false)
  for side: float in [-1.,1.]:
   w.tube(root,Vector3(-59.2,3.83,z+side*1.2),Vector3(-59.2,4.3,z+side*1.2),.02,roof_paint)
   signs.append(sign_text(board,SIGN,Vector3(side*.045,0,0),.36,Color("f4f4ee"),side*PI*.5,true))
 var display:=slab(root,Vector3(-59.2,3.6,-12.),Vector3(.26,.72,2.5),YardMesh.mat(Color("0d0f10"),.3,.5),false)
 for side: float in [-1.,1.]:
  w.tube(root,Vector3(-59.2,3.96,-12.+side*1.),Vector3(-59.2,4.3,-12.+side*1.),.02,roof_paint)
  for k in range(2):
   var label:=Label3D.new();label.font_size=48;label.pixel_size=.0036 if k==0 else .0028;label.modulate=Color("ffa12c");label.shaded=false;label.outline_size=0;label.double_sided=false
   label.position=Vector3(side*.135,.14-k*.27,0);label.rotation.y=side*PI*.5;display.add_child(label);board_lines.append(label)
 _station_clock(root,Vector3(-59.2,3.55,-6.))
 # Benches, bins, the ticket machine, a vending machine, platform numbers.
 for z: float in [-24.,-17.5,-4.5,5.5,-47.,19.,27.]:
  var bench:=model(root,"modular_street_seating",Vector3(-56.6,PLATFORM_TOP,z+1.),-PI*.5)
  for part: Node in bench.find_children("*","MeshInstance3D",true,false):
   if part.name.begins_with("connector") or part.name.begins_with("suspended") or part.name=="seat_bench":part.hide()
  solid(root,Vector3(-56.9,PLATFORM_TOP+.45,z),Vector3(.7,.9,2.3))
 for z: float in [-19.5,-7.,7.,-52.]:
  model(root,"metal_trash_can",Vector3(-55.75,PLATFORM_TOP,z),PI*.5);solid(root,Vector3(-55.75,PLATFORM_TOP+.45,z),Vector3(.5,.9,.5))
 var machine:=Node3D.new();machine.name="TicketMachine";machine.position=Vector3(-55.65,PLATFORM_TOP,-26.);root.add_child(machine)
 w.box(machine,Vector3(0,.9,0),Vector3(.55,1.8,.8),YardMesh.mat(Color("8f1f1f"),.4,.3))
 slab(machine,Vector3(-.28,1.25,0),Vector3(.02,.42,.5),YardMesh.glow(Color("6fb3e8"),1.8),false)
 sign_text(machine,"Fahrkarten",Vector3(-.29,1.62,0),.11,Color("f1efe6"),-PI*.5,true)
 solid(machine,Vector3(0,.9,0),Vector3(.55,1.8,.8))
 var vending:=Node3D.new();vending.name="VendingMachine";vending.position=Vector3(-55.75,PLATFORM_TOP,-33.);root.add_child(vending)
 w.box(vending,Vector3(0,.97,0),Vector3(.75,1.94,1.05),YardMesh.mat(Color("23272a"),.4,.4))
 slab(vending,Vector3(-.38,1.15,-.12),Vector3(.02,1.3,.7),YardMesh.glow(Color("cfe4ff"),1.3),false)
 var cans:=["c0392b","f1c40f","27ae60","2980b9","e67e22","8e44ad"]
 for r in range(4):
  for c in range(5):slab(vending,Vector3(-.4,1.6-r*.3,-.4+c*.14),Vector3(.03,.12,.07),YardMesh.glow(Color(cans[(r+c)%cans.size()]),.8),false)
 solid(vending,Vector3(0,.97,0),Vector3(.75,1.94,1.05))
 var vend_light:=OmniLight3D.new();vend_light.position=Vector3(-1.,1.2,-.1);vend_light.light_color=Color("cfe4ff");vend_light.light_energy=.8;vend_light.omni_range=4.;vending.add_child(vend_light)
 for z: float in [-26.6,8.6]:
  var square:=slab(root,Vector3(-59.2,3.1,z),Vector3(.06,.5,.5),blue,false)
  for side: float in [-1.,1.]:sign_text(square,"1",Vector3(side*.035,0,0),.34,Color("f4f4ee"),side*PI*.5,true)
 # A glass shelter on the open south end.
 var shelter:=Node3D.new();shelter.name="WaitingShelter";shelter.position=Vector3(-57.,PLATFORM_TOP,-41.);root.add_child(shelter)
 var glass:=StandardMaterial3D.new();glass.transparency=BaseMaterial3D.TRANSPARENCY_ALPHA;glass.albedo_color=Color(.6,.7,.72,.12);glass.roughness=.05;glass.metallic=.3;glass.cull_mode=BaseMaterial3D.CULL_DISABLED
 for x: float in [-1.1,1.1]:
  for z: float in [-2.,2.]:w.tube(shelter,Vector3(x,0,z),Vector3(x,2.5,z),.05,roof_paint)
 slab(shelter,Vector3(1.1,1.3,0),Vector3(.02,2.2,4.),glass,false)
 for z: float in [-2.,2.]:slab(shelter,Vector3(0,1.3,z),Vector3(2.2,2.2,.02),glass,false)
 slab(shelter,Vector3(0,2.55,0),Vector3(2.6,.1,4.4),roof_paint,false)
 solid(shelter,Vector3(1.1,1.3,0),Vector3(.1,2.6,4.));solid(shelter,Vector3(0,1.3,-2.),Vector3(2.2,2.6,.1));solid(shelter,Vector3(0,1.3,2.),Vector3(2.2,2.6,.1))
 w.box(shelter,Vector3(.75,.45,0),Vector3(.45,.08,3.2),YardMesh.mat(Color("6f6a5e"),.7,0.,load("res://assets/wood.png")))
 # Lamp posts along the open platform.
 for z: float in [-51.,-37.,12.,23.,31.]:
  var p:=Vector3(-55.6,PLATFORM_TOP,z)
  w.tube(root,p,p+Vector3.UP*4.8,.07,roof_paint)
  w.tube(root,p+Vector3.UP*4.7,p+Vector3(-1.2,4.8,0),.04,roof_paint)
  slab(root,p+Vector3(-1.3,4.72,0),Vector3(.5,.12,.3),roof_paint,false)
  slab(root,p+Vector3(-1.3,4.64,0),Vector3(.42,.04,.24),YardMesh.glow(Color("fff0d2"),4.),false)
  var spot:=SpotLight3D.new();spot.position=p+Vector3(-1.3,4.55,0);spot.rotation.x=-PI*.5;spot.light_color=Color("ffe9c4");spot.light_energy=2.4;spot.spot_range=8.;spot.spot_angle=62.;spot.shadow_enabled=false;root.add_child(spot)
  solid(root,p+Vector3(0,1.5,0),Vector3(.2,3.,.2))
 # Loudspeakers for the arrival gong.
 for z: float in [-15.,3.]:
  slab(root,Vector3(-59.,3.75,z),Vector3(.25,.25,.35),roof_paint,false)
  var speaker:=AudioStreamPlayer3D.new();speaker.name="PlatformSpeaker";speaker.stream=load("res://assets/yard-v590/station-chime.ogg");speaker.volume_db=-6.;speaker.unit_size=9.;speaker.max_distance=140.;speaker.position=Vector3(-59.,3.6,z);speaker.playback_type=AudioServer.PLAYBACK_TYPE_STREAM;root.add_child(speaker);chimes.append(speaker)

static func clock_face() -> ImageTexture:
 if cache.has("clock"):return cache.clock
 var size:=256;var image:=Image.create(size,size,false,Image.FORMAT_RGBA8);image.fill(Color(0,0,0,0))
 var c:=Vector2(size,size)*.5
 for y in range(size):
  for x in range(size):
   var d:=Vector2(x+.5,y+.5)-c;var r:=d.length()
   if r>127:continue
   var col:=Color("f3f1ea") if r<118 else Color("1a1c1e")
   var a:=fmod(atan2(d.y,d.x)+TAU,TAU)
   var minute:=fmod(a,TAU/60.);var hour:=fmod(a,TAU/12.)
   if r>98 and r<114 and (minute<.018 or minute>TAU/60.-.018):col=Color("1a1c1e")
   if r>78 and r<114 and (hour<.042 or hour>TAU/12.-.042):col=Color("1a1c1e")
   image.set_pixel(x,y,col)
 image.generate_mipmaps();cache.clock=ImageTexture.create_from_image(image);return cache.clock

func _station_clock(root: Node3D,at: Vector3) -> void:
 var holder:=Node3D.new();holder.name="StationClock";holder.position=at;root.add_child(holder)
 w.tube(holder,Vector3(0,.42,0),Vector3(0,.75,0),.03,steel)
 var body:=MeshInstance3D.new();var drum:=CylinderMesh.new();drum.top_radius=.43;drum.bottom_radius=.43;drum.height=.14;drum.radial_segments=40;body.mesh=drum;body.material_override=YardMesh.mat(Color("1c1f21"),.4,.5);body.rotation.z=PI*.5;holder.add_child(body)
 var face_m:=StandardMaterial3D.new();face_m.albedo_texture=clock_face();face_m.transparency=BaseMaterial3D.TRANSPARENCY_ALPHA_SCISSOR;face_m.roughness=.4;face_m.emission_enabled=true;face_m.emission=Color("f3f1ea");face_m.emission_energy_multiplier=.35;face_m.emission_texture=clock_face()
 var dark:=YardMesh.mat(Color("121314"),.4);var red:=YardMesh.glow(Color("c4161c"),.5)
 for side: float in [-1.,1.]:
  var face:=Node3D.new();face.position=Vector3(side*.075,0,0);face.rotation.y=side*PI*.5;holder.add_child(face)
  var dial:=MeshInstance3D.new();var quad:=QuadMesh.new();quad.size=Vector2(.84,.84);dial.mesh=quad;dial.material_override=face_m;face.add_child(dial)
  var set:={}
  for spec in [["hour",.2,.045,dark,.006],["minute",.32,.032,dark,.012],["second",.3,.012,red,.018]]:
   var pivot:=Node3D.new();pivot.position.z=spec[4];face.add_child(pivot)
   var hand:=MeshInstance3D.new();var box:=BoxMesh.new();box.size=Vector3(spec[2],spec[1],.006);hand.mesh=box;hand.material_override=spec[3];hand.position.y=spec[1]*.4;pivot.add_child(hand)
   set[spec[0]]=pivot
  var dot:=MeshInstance3D.new();var disc:=CylinderMesh.new();disc.top_radius=.035;disc.bottom_radius=.035;disc.height=.01;dot.mesh=disc;dot.material_override=red;dot.rotation.x=PI*.5;dot.position.z=.022;face.add_child(dot)
  hands.append(set)

# ---------------------------------------------------------------- tracks
func _tracks() -> void:
 var root:=Node3D.new();root.name="RailwayLine";add_child(root)
 var length:=LINE_LENGTH
 var bed:=slab(root,Vector3((EDGE_X+WALL_X)*.5,BALLAST_TOP-.3,0),Vector3(WALL_X-EDGE_X,.6,length),gravel,false);bed.name="TrackBallast"
 bed.position.x=(EDGE_X+WALL_X)*.5;bed.mesh.size.x=absf(WALL_X-EDGE_X)
 var sleeper_mesh:=BoxMesh.new();sleeper_mesh.size=Vector3(2.6,.17,.26)
 var sleepers: Array=[]
 for x: float in TRACKS:
  var z:=-length*.5
  while z<length*.5:sleepers.append(Transform3D(Basis.IDENTITY,Vector3(x,RAIL_TOP-.172-.085,z)));z+=.65
 YardMesh.multi(root,"Sleepers",sleeper_mesh,sleepers,YardMesh.mat(Color("8a877d"),.9,0.,load("res://assets/aged-plaster.png")))
 var head:=YardMesh.mat(Color("9a9da0"),.22,.95);var web:=w.graphics.patina(Color("5a4434"),.8)
 for x: float in TRACKS:
  for side: float in [-.7175,.7175]:
   slab(root,Vector3(x+side,RAIL_TOP-.0225,0),Vector3(.072,.045,length),head,false)
   slab(root,Vector3(x+side,RAIL_TOP-.095,0),Vector3(.02,.1,length),web,false)
   slab(root,Vector3(x+side,RAIL_TOP-.162,0),Vector3(.15,.02,length),web,false)
 # Overhead line: masts on the far side, cantilevers, wires, droppers.
 var mast_paint:=w.graphics.patina(Color("6b7266"),.75)
 var wire:=YardMesh.mat(Color("2b2b2b"),.4,.8)
 var z:=-length*.5+8.
 while z<length*.5:
  var base:=Vector3(WALL_X+1.,BALLAST_TOP,z)
  w.box(root,base+Vector3(0,3.9,0),Vector3(.3,7.8,.24),mast_paint)
  w.tube(root,base+Vector3(0,6.85,0),Vector3(EDGE_X-.4,6.85,z),.05,mast_paint)
  w.tube(root,base+Vector3(0,5.6,0),Vector3(TRACKS[0]-.5,6.85,z),.04,mast_paint)
  for x: float in TRACKS:
   w.tube(root,Vector3(x,6.85,z),Vector3(x,5.2,z),.025,mast_paint)
   w.tube(root,Vector3(x-.2,5.25,z),Vector3(x,5.18,z),.02,mast_paint)
  z+=55.
 var droppers: Array=[]
 for x: float in TRACKS:
  slab(root,Vector3(x,5.155,0),Vector3(.014,.014,length),wire,false)
  slab(root,Vector3(x,6.35,0),Vector3(.016,.016,length),wire,false)
  z=-length*.5
  while z<length*.5:droppers.append(YardMesh.span(Vector3(x,5.16,z),Vector3(x,6.35,z),.006));z+=9.
 YardMesh.multi(root,"Droppers",YardMesh.unit_cylinder(4),droppers,wire)
 # Noise barrier with posts, and the dirt strip in front of it.
 slab(root,Vector3(WALL_X,BALLAST_TOP+2.1,0),Vector3(.25,4.2,length),concrete,false)
 var posts: Array=[]
 z=-length*.5
 while z<length*.5:posts.append(Transform3D(Basis.IDENTITY,Vector3(WALL_X+.18,BALLAST_TOP+2.2,z)));z+=5.
 var post_mesh:=BoxMesh.new();post_mesh.size=Vector3(.16,4.4,.2)
 YardMesh.multi(root,"BarrierPosts",post_mesh,posts,mast_paint)
 # Signals beyond both ends of the platform.
 for spec in [[-100.,1.,0],[34.,-1.,1]]:
  var at:=Vector3(-67.35,BALLAST_TOP,spec[0])
  w.tube(root,at,at+Vector3.UP*5.,.08,mast_paint)
  var head_box:=slab(root,at+Vector3(0,5.4,0),Vector3(.5,1.1,.3),YardMesh.mat(Color("111213"),.5,.3),false)
  var red:=YardMesh.glow(Color("ff2a1a"),0.);var green:=YardMesh.glow(Color("2aff6a"),0.)
  for k in range(2):
   var lamp:=MeshInstance3D.new();var sphere:=SphereMesh.new();sphere.radius=.11;sphere.height=.22;lamp.mesh=sphere;lamp.material_override=red if k==0 else green
   lamp.position=Vector3(0,.22-k*.38,float(spec[1])*.16);head_box.add_child(lamp)
  signals.append({"red":red,"green":green,"z":spec[0],"track":spec[2]})

# ---------------------------------------------------------------- trees and sky
# Conifers: tiers of drooping, jagged branch skirts round a visible trunk,
# darker inside, lighter at the tips. Three shapes, varied by scale and tint.
static func conifer_mesh(variant: int) -> ArrayMesh:
 var key:="conifer%d"%variant
 if cache.has(key):return cache[key]
 var r:=RandomNumberGenerator.new();r.seed=880+variant
 var mesh:=ArrayMesh.new()
 var needles:=SurfaceTool.new();needles.begin(Mesh.PRIMITIVE_TRIANGLES)
 var bark:=SurfaceTool.new();bark.begin(Mesh.PRIMITIVE_TRIANGLES)
 var height: float=[15.,12.5,17.][variant];var width: float=[3.4,3.9,2.8][variant];var tiers: int=[11,9,13][variant]
 YardMesh.tube(bark,Vector3.ZERO,Vector3(0,height*.92,0),.26,7)
 var inner:=Color("061009");var outer:=Color("1f3320")
 for i in range(tiers):
  var t:=float(i)/(tiers-1)
  var y:=lerpf(height*.18,height*.95,t)+r.randf_range(-.2,.2)
  var radius:=width*pow(1.-t,.85)+.35
  var branches:=r.randi_range(8,11)
  var apex:=Vector3(r.randf_range(-.08,.08),y+lerpf(1.3,.7,t),r.randf_range(-.08,.08))
  var below:=Vector3(0,y-.35,0)
  var tips: Array[Vector3]=[];var notches: Array[Vector3]=[]
  var offset:=r.randf()*TAU
  for k in range(branches):
   var a:=offset+TAU*k/branches+r.randf_range(-.15,.15)
   var reach:=radius*r.randf_range(.8,1.12)
   tips.append(Vector3(cos(a)*reach,y-reach*r.randf_range(.22,.38),sin(a)*reach))
   var b:=a+PI/branches
   notches.append(Vector3(cos(b)*reach*.42,y+.15,sin(b)*reach*.42))
  for k in range(branches):
   var tip: Vector3=tips[k];var notch: Vector3=notches[k];var next_tip: Vector3=tips[(k+1)%branches]
   for tri in [[apex,tip,notch],[apex,notch,next_tip],[below,notch,tip],[below,next_tip,notch]]:
    var n:=((tri[1]-tri[0]) as Vector3).cross(tri[2]-tri[0]).normalized()
    if n.dot(((tri[0]+tri[1]+tri[2])/3.-Vector3(0,y,0)))<0:tri.reverse();n=-n
    for v: Vector3 in tri:
     var edge:=clampf(Vector2(v.x,v.z).length()/maxf(radius,.01),0,1)
     needles.set_color(inner.lerp(outer,edge*edge));needles.set_normal((n+Vector3(v.x,.4,v.z).normalized()).normalized());needles.set_uv(Vector2.ZERO);needles.add_vertex(v)
 var needle_m:=StandardMaterial3D.new();needle_m.vertex_color_use_as_albedo=true;needle_m.roughness=.95;needle_m.cull_mode=BaseMaterial3D.CULL_DISABLED
 var bark_m:=YardMesh.mat(Color("2a221c"),.95,0.,load("res://assets/wood.png"));bark_m.uv1_scale=Vector3(1,6,1)
 needles.commit(mesh);mesh.surface_set_material(0,needle_m);bark.commit(mesh);mesh.surface_set_material(1,bark_m)
 cache[key]=mesh;return mesh

# A dead, bare tree: a crooked trunk splitting into thinning branches.
static func dead_tree_mesh() -> ArrayMesh:
 if cache.has("dead_tree"):return cache.dead_tree
 var r:=RandomNumberGenerator.new();r.seed=881
 var st:=SurfaceTool.new();st.begin(Mesh.PRIMITIVE_TRIANGLES)
 var grow:=func(grow_fn: Callable,from: Vector3,dir: Vector3,length: float,radius: float,depth: int)->void:
  var to:=from+dir*length
  YardMesh.tube(st,from,to,radius,6)
  if depth<=0 or radius<.03:return
  for k in range(2 if depth<3 else 3):
   var bend:=(dir+Vector3(r.randf_range(-.8,.8),r.randf_range(-.1,.5),r.randf_range(-.8,.8))).normalized()
   grow_fn.call(grow_fn,to,bend,length*r.randf_range(.6,.8),radius*.62,depth-1)
 grow.call(grow,Vector3.ZERO,Vector3(.05,1,.02).normalized(),4.,.24,4)
 var m:=YardMesh.mat(Color("2b2621"),.95,0.,load("res://assets/wood.png"))
 var mesh:=st.commit();mesh.surface_set_material(0,m);cache.dead_tree=mesh;return mesh

func _trees() -> void:
 var rng:=RandomNumberGenerator.new();rng.seed=5901
 var forests: Array=[[],[],[]];var tints: Array=[[],[],[]];var dead: Array=[]
 var regions:=[[Vector2(-150,-80),Vector2(-230,230),260],[Vector2(-150,-12),Vector2(17,75),130],[Vector2(-150,40),Vector2(-250,-176),190],[Vector2(-12,40),Vector2(-250,-40),110]]
 for region in regions:
  var xr: Vector2=region[0];var zr: Vector2=region[1]
  var placed:=0;var tries:=0
  while placed<int(region[2]) and tries<5000:
   tries+=1
   var p:=Vector3(rng.randf_range(xr.x,xr.y),-.2,rng.randf_range(zr.x,zr.y))
   if p.x>-77. and p.x<-60.:continue
   if p.x>-10. and p.z>-38.:continue
   # 5.9.6: never inside the fenced yard (the north part reaches z=32 now).
   if p.x>-80. and p.x<-9. and p.z>SOUTH-4. and p.z<NORTH_FAR+4. and not (p.x>FAR_EAST+3. and p.z>NORTH+3.):continue
   placed+=1
   if rng.randf()<.06:
    dead.append(Transform3D(Basis(Vector3.UP,rng.randf()*TAU).scaled(Vector3.ONE*rng.randf_range(.9,1.5)),p));continue
   var v:=rng.randi_range(0,2);var size:=rng.randf_range(.75,1.3)
   var lean:=Basis(Vector3(rng.randf_range(-1,1),0,rng.randf_range(-1,1)).normalized(),rng.randf_range(0,.05)).rotated(Vector3.UP,rng.randf()*TAU)
   forests[v].append(Transform3D(lean.scaled(Vector3(size*rng.randf_range(.9,1.1),size*rng.randf_range(.9,1.15),size*rng.randf_range(.9,1.1))),p))
   tints[v].append(Color(rng.randf_range(.75,1.1),rng.randf_range(.8,1.15),rng.randf_range(.75,1.05)))
 for v in range(3):
  var mm:=MultiMesh.new();mm.transform_format=MultiMesh.TRANSFORM_3D;mm.use_colors=true;mm.mesh=conifer_mesh(v);mm.instance_count=forests[v].size()
  for i in range(forests[v].size()):mm.set_instance_transform(i,forests[v][i]);mm.set_instance_color(i,tints[v][i])
  var node:=MultiMeshInstance3D.new();node.name="Conifers%d"%v;node.multimesh=mm;add_child(node)
 # A few dead trees inside the verges too.
 for p in [Vector3(-52.,-.02,12.6),Vector3(-24.,-.02,-81.),Vector3(-14.8,-.02,-70.),Vector3(-40.,-.02,-81.3)]:
  dead.append(Transform3D(Basis(Vector3.UP,rng.randf()*TAU).scaled(Vector3.ONE*rng.randf_range(.8,1.1)),p))
 YardMesh.multi(self,"DeadTrees",dead_tree_mesh(),dead,null)
 # Ground under the trees, so the edge of the world never shows.
 var dirt:=YardMesh.pbr("leafy_grass",Color("2c3326"),.12)
 for spec in [[Vector3(-117,-.25,0),Vector3(84,.2,480)],[Vector3(-37.2,-.25,48),Vector3(52.4,.2,70)],[Vector3(-18.7,-.25,-216),Vector3(89.4,.2,92)],[Vector3(14,-.25,-149.2),Vector3(56,.2,225.7)],[Vector3(-34,-.25,-216),Vector3(60,.2,92)]]:
  slab(self,spec[0],spec[1],dirt,false).name="DarkGround"

func _sky() -> void:
 sky_material=ShaderMaterial.new();sky_material.shader=load("res://assets/yard-v590/night-sky.gdshader")
 var dome:=MeshInstance3D.new();dome.name="NightSky";var sphere:=SphereMesh.new();sphere.radius=820;sphere.height=1640;sphere.radial_segments=48;sphere.rings=24
 dome.mesh=sphere;dome.material_override=sky_material;dome.position=Vector3(-30,0,-30);dome.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF;dome.extra_cull_margin=16000;add_child(dome)
 var moon_shader:=Shader.new()
 moon_shader.code="shader_type spatial;render_mode unshaded,blend_add,depth_draw_never,cull_disabled,fog_disabled,shadows_disabled;void vertex(){MODELVIEW_MATRIX=VIEW_MATRIX*mat4(INV_VIEW_MATRIX[0]*length(MODEL_MATRIX[0].xyz),INV_VIEW_MATRIX[1]*length(MODEL_MATRIX[1].xyz),INV_VIEW_MATRIX[2]*length(MODEL_MATRIX[2].xyz),MODEL_MATRIX[3]);}void fragment(){vec2 d=UV*2.-1.;float r=length(d);float disc=smoothstep(.2,.18,r);float halo=exp(-r*5.)*.35;ALBEDO=vec3(.86,.88,.92)*(disc*1.3+halo);ALPHA=clamp(disc+halo,0.,1.);}"
 var moon_material:=ShaderMaterial.new();moon_material.shader=moon_shader
 var moon:=MeshInstance3D.new();moon.name="Moon";var quad:=QuadMesh.new();quad.size=Vector2(170,170);moon.mesh=quad;moon.material_override=moon_material
 moon.position=Vector3(-30,0,-30)+Vector3(-.62,.3,-.58).normalized()*760.;moon.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF;moon.extra_cull_margin=16000;add_child(moon)

# Mystical ground mist drifting over the lot, the station and the tracks, and
# the lightning of the storm that the hall only sees through its windows.
func _mist() -> void:
 var haze:=FogMaterial.new();haze.density=.34;haze.albedo=Color(.7,.74,.76);haze.height_falloff=1.4;haze.edge_fade=.7
 var noise:=FastNoiseLite.new();noise.frequency=.045;noise.fractal_octaves=3
 var tex:=NoiseTexture3D.new();tex.noise=noise;tex.width=64;tex.height=16;tex.depth=64;tex.seamless=true;haze.density_texture=tex
 for spec in [[Vector3(-34,1.,-6),Vector3(46,2.6,40)],[Vector3(-34,1.,-46),Vector3(46,2.6,44)],[Vector3(-66,.8,-30),Vector3(18,2.4,110)],[Vector3(-36,1.2,-80),Vector3(48,2.8,14)]]:
  var volume:=FogVolume.new();volume.name="GroundMist";volume.shape=RenderingServer.FOG_VOLUME_SHAPE_BOX;volume.size=spec[1];volume.position=spec[0];volume.material=haze;add_child(volume)
  volume.set_meta("home",spec[0]);mist.append(volume)
 lightning=DirectionalLight3D.new();lightning.name="YardLightning";lightning.rotation=Vector3(-1.,.7,0);lightning.light_color=Color("cdd9ff");lightning.light_energy=0.;lightning.shadow_enabled=false;lightning.light_volumetric_fog_energy=1.4;lightning.sky_mode=DirectionalLight3D.SKY_MODE_LIGHT_ONLY;add_child(lightning)

func _rain() -> void:
 rain_material=ShaderMaterial.new();rain_material.shader=load("res://assets/atmosphere-v320/rain.gdshader")
 rain=MultiMeshInstance3D.new();rain.name="YardRain";rain.material_override=rain_material;rain.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF;rain.set_meta("nonblocking_atmosphere",true)
 var mesh:=QuadMesh.new();mesh.size=Vector2(.014,.19)
 var mm:=MultiMesh.new();mm.transform_format=MultiMesh.TRANSFORM_3D;mm.use_custom_data=true;mm.mesh=mesh;mm.instance_count=5600 if not OS.has_feature("web") else 1300
 mm.custom_aabb=AABB(Vector3(-64,0,-171),Vector3(54,12,204))
 var rng:=RandomNumberGenerator.new();rng.seed=5902
 for i in range(mm.instance_count):
  var p:=Vector3(rng.randf_range(-63.3,-10.6),.05,rng.randf_range(SOUTH+.2,NORTH_FAR-.2))
  while not is_outside(p) or (p.z>NORTH and p.x>FAR_EAST) or (p.x>-55.5 and p.x<-43.5 and p.z>16.5 and p.z<28.5) or (p.x>-52.5 and p.x<-17.5 and p.z>-166.5 and p.z<-123.5):p=Vector3(rng.randf_range(-63.3,-10.6),.05,rng.randf_range(SOUTH+.2,NORTH_FAR-.2))
  if p.x<PLATFORM_FRONT:p.y=PLATFORM_TOP
  mm.set_instance_transform(i,Transform3D(Basis.IDENTITY,p));mm.set_instance_custom_data(i,Color(rng.randf(),rng.randf(),rng.randf(),rng.randf()))
 rain.multimesh=mm;add_child(rain)

# ---------------------------------------------------------------- anomalies
func configure(id: String) -> void:
 anomaly=id if id in IDS+YardExpansion.IDS else "none"
 wheel.configure(anomaly)
 for train in trains:
  train.set_dark(anomaly=="yard_train_dark")
  train.set_stare(anomaly=="yard_passengers")
  train.set_variant(anomaly)
 if lot:lot.configure(anomaly)
 if expansion:expansion.configure(anomaly)
 for label in signs:label.text=SIGN_WRONG if anomaly=="yard_sign" else SIGN
 var lines: Array=BOARD_WRONG if anomaly=="yard_board" else BOARD
 for i in range(board_lines.size()):board_lines[i].text=lines[i%2]
 car.position=CAR_BAY_WRONG if anomaly=="yard_car" else CAR_BAY
 car.rotation.y=PI*.5

func _chime() -> void:
 for speaker in chimes:speaker.play()
 board_alert=12.

# ---------------------------------------------------------------- per frame
func station_seconds() -> float:
 return START_TIME+(-clock if anomaly=="yard_clock" else clock)

func tick(delta: float,active: bool,player: NightGuard) -> void:
 for speaker in chimes:speaker.stream_paused=not active
 if active:clock+=delta
 wheel.tick(delta,active)
 if lot:lot.tick(delta,active)
 if expansion:expansion.tick(delta,active)
 for train in trains:train.tick(clock,active)
 if not active:return
 rain_material.set_shader_parameter("clock",clock);sky_material.set_shader_parameter("clock",clock)
 # Clock: second hand jumps, minute and hour sweep.
 var t:=station_seconds()
 for set in hands:
  set.second.rotation.z=-floorf(fposmod(t,60.))/60.*TAU
  set.minute.rotation.z=-fposmod(t/60.,60.)/60.*TAU
  set.hour.rotation.z=-fposmod(t/3600.,12.)/12.*TAU
 board_alert=maxf(0,board_alert-delta)
 for i in range(board_lines.size()):
  if i%2==1:board_lines[i].visible=board_alert<=0 or fmod(board_alert,.8)<.55
 for f in flicker:
  var on:=1. if sin(clock*float(f.rate))+sin(clock*float(f.rate)*2.7+1.3)>-.9 else .08
  if f.has("material"):(f.material as StandardMaterial3D).emission_energy_multiplier=float(f.base)*on
  else:(f.light as Light3D).light_energy=float(f.base)*on
 # Signals turn green while a train approaches them, red behind it.
 for s in signals:
  var train: YardTrain=trains[int(s.track)]
  var ahead:=(float(s.z)-train.head)*train.dir
  var go:=train.visible and ahead>-YardTrain.length() and ahead<400.
  (s.green as StandardMaterial3D).emission_energy_multiplier=4. if go else 0.
  (s.red as StandardMaterial3D).emission_energy_multiplier=0. if go else 4.
 # Out in the open the air clears and the night sky opens up.
 var p:=player.global_position
 outdoor=move_toward(outdoor,1. if is_outside(p) else 0.,delta*.9)
 _park_indoor(is_outside(p) and p.x<FACADE_X-3.)
 if player.torch_body:player.torch_body.outdoor=outdoor;torch_ref=player.torch_body
 # 5.9.6: a safety net. Whoever slips through the yard's edge is put back
 # where they last stood instead of being dropped back into the hall.
 if is_outside(p) and player.is_on_floor() and p.y>-.3 and p.y<8.:last_ground=p
 elif is_outside(p) and p.y< -2.5 and last_ground!=Vector3.INF:player.global_position=last_ground+Vector3.UP*.15;player.velocity=Vector3.ZERO
 var env:=w.environment.environment
 if not env_base.is_empty():
  env.volumetric_fog_density=lerpf(float(env_base.volumetric),.026,outdoor)
  env.fog_density=lerpf(float(env_base.fog),.0075,outdoor)
 # Mist drifts slowly; lightning follows the storm's own strike pattern.
 for i in range(mist.size()):
  var home: Vector3=mist[i].get_meta("home")
  mist[i].position=home+Vector3(sin(clock*.05+i)*3.,0,cos(clock*.04+i*1.7)*3.)
 var level:=0.
 if w.storm and w.storm.clock>=0.:
  for i in range(Thunderstorm.PATTERN.size()-1):
   var a: Array=Thunderstorm.PATTERN[i];var b: Array=Thunderstorm.PATTERN[i+1]
   if w.storm.clock>=a[0] and w.storm.clock<b[0]:level=float(a[1])*lerpf(.35,1.,w.storm.strength);break
 lightning.light_energy=level*2.6
 sky_material.set_shader_parameter("flash",level)
 player.camera.far=900.

func safe_pose(p: Vector3) -> bool:
 if p.x< EDGE_X+.1 or p.x>FACADE_X-.1 or p.z<SOUTH+.1 or p.z>NORTH_FAR-.1 or p.y< -.3 or p.y>8.:return false
 if p.x>-51.2 and p.x<-16.8 and p.z<-51.3 and p.z>-63.8:return false
 return is_outside(p)

func snapshot() -> Dictionary:
 return {"anomaly":anomaly,"clock":clock,"outdoor":outdoor,"wheel":wheel.snapshot(),"trains":trains.map(func(t):return t.snapshot()),"sign":signs[0].text if signs.size() else "","board":board_lines[0].text if board_lines.size() else "","car":[car.position.x,car.position.z],"station_time":station_seconds()}