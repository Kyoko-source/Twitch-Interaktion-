class_name YardExpansion
extends Node3D

# 5.9.5: the brutal-mode yard grows. North: a small station building you can
# walk into and a petrol station at the closed entry road. Across the tracks:
# a footbridge to a second platform. South of the Ferris wheel: a broken-down
# school-trip coach and a camper with its light on, an abandoned fairground
# (carousel, lottery stall, can alley, dodgems) under strings of bulbs, and
# a two-storey car park.
# 5.9.6: coach, caravan, carousel, can alley and dodgems rebuilt in detail.
const IDS:=["yard_bus_display","yard_bus_doll","yard_camper_dark","yard_carousel_horse","yard_scooter","yard_prize","yard_counter","yard_fuel_price","yard_garage_car","yard_bridge_light"]
const BUS_TEXT:="Klassenfahrt Happyland"
const BUS_TEXT_WRONG:="Klassenfahrt · Nicht aussteigen"
const PRICES:="SUPER  1,79\nDIESEL 1,69"
const PRICES_WRONG:="SUPER  1,97\nDIESEL 1,69"
const CAROUSEL:=Vector3(-42.,0,-101.)
const HORSES:=12
# Dodgem resting spots in the rink: (x, z, yaw).
const DODGEM_SPOTS:=[Vector3(-3.2,-6.,.4),Vector3(2.6,-4.2,2.6),Vector3(-1.,-1.,4.4),Vector3(3.4,1.8,1.1),Vector3(-3.6,3.6,5.6),Vector3(1.,6.4,3.3)]

static var cache: Dictionary={}

var yard: HappylandYard
var w: PlayWorld
var rng:=RandomNumberGenerator.new()
var clock:=0.
var anomaly:="none"
var bulbs: ShaderMaterial
# Parts the anomalies touch.
var bus_display: Label3D
var dolls: Array[Node3D]=[]
var hazards: Array[StandardMaterial3D]=[]
var camper_light: OmniLight3D
var camper_glow: StandardMaterial3D
var carousel: Node3D
var horses: Array[Node3D]=[]
var inner_horses: Array[Node3D]=[]
var scooters: Array[Node3D]=[]
var scooter_homes: Array[Transform3D]=[]
var prizes: Array[Node3D]=[]
var counter_light: OmniLight3D
var counter_glow: StandardMaterial3D
var price_label: Label3D
var price_labels: Array[Label3D]=[]
var price_glow: StandardMaterial3D
var garage_cars: Array[Node3D]=[]
var bridge_lights: Array[Light3D]=[]
var bridge_tubes: StandardMaterial3D
var flicker: Array[Dictionary]=[]

func build(owner_yard: HappylandYard) -> void:
 yard=owner_yard;w=yard.w;name="YardExpansion";rng.seed=5950
 bulbs=yard.wheel.bulbs
 _station_building();_petrol_station();_footbridge();_bus();_camper();_fairground();_car_park();_wayfinding()
 _merge_static()

# 5.9.8: the expansion was built from thousands of separate boxes and tubes,
# each with its own material and draw call; from the car park the guard saw
# ~9,000 at once. Parts are baked into one mesh per look (identical material
# settings) and 24 m cell. Whatever moves or changes as a whole (carousel
# deck, horses, dodgems, dolls, prizes, the hidden car) is baked within its
# own frame. Hidden parts and parts with metadata stay as they are; an
# emptied node keeps its transform and children (labels hang off boards).
func _merge_static() -> void:
 var frames: Array[Node3D]=[self,carousel.get_node("Spinner")]
 for group: Array in [dolls,horses,inner_horses,scooters,prizes,garage_cars]:
  for n in group:frames.append(n)
 var live: Array[Material]=[bulbs,camper_glow,counter_glow,price_glow,bridge_tubes]
 live.append_array(hazards)
 var looks:={}
 for frame in frames:_merge_frame(frame,frames,live,looks)

func _merge_frame(frame: Node3D,frames: Array[Node3D],live: Array[Material],looks: Dictionary) -> void:
 var batches:={};var inverse:=frame.global_transform.affine_inverse()
 var stack: Array[Node]=frame.get_children()
 while not stack.is_empty():
  var node: Node=stack.pop_back()
  if node in frames or (node is Node3D and not (node as Node3D).visible):continue
  stack.append_array(node.get_children())
  var mesh:=node as MeshInstance3D
  if mesh==null or mesh.mesh==null or not mesh.get_meta_list().is_empty() or mesh.material_overlay!=null:continue
  if mesh.mesh is ArrayMesh and (mesh.mesh as ArrayMesh).get_blend_shape_count()>0:continue
  var xf:=inverse*mesh.global_transform
  var cell:=Vector2i(floori(xf.origin.x/24.),floori(xf.origin.z/24.)) if frame==self else Vector2i.ZERO
  for i in range(mesh.mesh.get_surface_count()):
   var arrays:=mesh.mesh.surface_get_arrays(i);var layout:=0
   for j in range(Mesh.ARRAY_MAX):layout|=(1<<j) if arrays[j]!=null else 0
   var material:=mesh.get_active_material(i)
   var key:=[_look(material,live,looks),cell,mesh.cast_shadow,layout,(mesh.mesh as ArrayMesh).surface_get_primitive_type(i) if mesh.mesh is ArrayMesh else Mesh.PRIMITIVE_TRIANGLES]
   if not batches.has(key):batches[key]=[material]
   batches[key].append([mesh.mesh,i,xf])
  mesh.mesh=null
 if batches.is_empty():return
 var merged:=Node3D.new();merged.name="MergedStatic";frame.add_child(merged)
 for key: Array in batches:
  var parts: Array=batches[key];var st:=SurfaceTool.new()
  for k in range(1,parts.size()):st.append_from(parts[k][0],parts[k][1],parts[k][2])
  var out:=MeshInstance3D.new();out.mesh=st.commit();out.material_override=parts[0];out.cast_shadow=key[2];merged.add_child(out)

# Materials that look the same share a batch; the ones changed at run time
# (anomalies, flicker) and shader materials only batch with themselves.
static func _look(material: Material,live: Array[Material],looks: Dictionary) -> Variant:
 if material==null or material in live or not material is StandardMaterial3D:return material
 if looks.has(material):return looks[material]
 var values: Array=[]
 for property in material.get_property_list():
  if property.usage&PROPERTY_USAGE_STORAGE and property.name not in ["resource_name","resource_path","resource_local_to_scene","script"]:values.append(material.get(property.name))
 looks[material]=values;return values

# ---------------------------------------------------------------- helpers
func box(parent: Node3D,pos: Vector3,size: Vector3,material: Material,collide:=false) -> MeshInstance3D:
 return yard.slab(parent,pos,size,material,collide)

func glass_mat(alpha:=.18) -> StandardMaterial3D:
 var g:=StandardMaterial3D.new();g.transparency=BaseMaterial3D.TRANSPARENCY_ALPHA;g.albedo_color=Color(.55,.65,.7,alpha);g.roughness=.05;g.metallic=.3;g.cull_mode=BaseMaterial3D.CULL_DISABLED;return g

func fit(node: Node3D,height: float) -> void:
 var bounds:=AABB();var first:=true
 for mesh: MeshInstance3D in node.find_children("*","MeshInstance3D",true,false):
  var b:=(node.global_transform.affine_inverse()*mesh.global_transform)*mesh.get_aabb()
  bounds=b if first else bounds.merge(b);first=false
 if first or bounds.size.y<=0:return
 node.scale*=height/bounds.size.y

func bulb_row(parent: Node3D,from: Vector3,to: Vector3,count: int,sag: float) -> void:
 var xforms: Array=[];var data: Array=[]
 for i in range(count):
  var t:=float(i)/maxf(1,count-1)
  xforms.append(Transform3D(Basis.IDENTITY.scaled(Vector3.ONE*.3),from.lerp(to,t)-Vector3(0,sag*4.*t*(1.-t),0)));data.append(Color(t,0,2.,rng.randf()))
 var quad:=QuadMesh.new();quad.size=Vector2.ONE
 YardMesh.multi(parent,"BulbString",quad,xforms,bulbs,data).cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
 for i in range(8):
  var a:=float(i)/8.;var b:=float(i+1)/8.
  w.tube(parent,from.lerp(to,a)-Vector3(0,sag*4.*a*(1.-a),0),from.lerp(to,b)-Vector3(0,sag*4.*b*(1.-b),0),.006,YardMesh.mat(Color("1b1b1b"),.6))

func lamp(parent: Node3D,at: Vector3,color: Color,energy: float,reach: float,flicker_rate:=0.) -> OmniLight3D:
 var l:=OmniLight3D.new();l.position=at;l.light_color=color;l.light_energy=energy;l.omni_range=reach;l.shadow_enabled=false;parent.add_child(l)
 if flicker_rate>0:flicker.append({"light":l,"base":energy,"rate":flicker_rate})
 return l

# ---------------------------------------------------------------- station building
func _station_building() -> void:
 var root:=Node3D.new();root.name="StationBuilding";add_child(root)
 var brick:=YardMesh.pbr("concrete_wall_006",Color("9a8778"),.3)
 var inner:=YardMesh.mat(Color("b9b3a1"),.85,0.,load("res://assets/aged-plaster.png"))
 var floor_m:=YardMesh.pbr("hexagonal_concrete_paving",Color("8a877f"),.6)
 var x0:=-55.;var x1:=-44.;var z0:=17.;var z1:=28.;var top:=.55;var h:=3.6
 box(root,Vector3((x0+x1)*.5,top*.5,(z0+z1)*.5),Vector3(x1-x0,top,z1-z0),floor_m,true)
 box(root,Vector3((x0+x1)*.5,top+h+.15,(z0+z1)*.5),Vector3(x1-x0+.6,.3,z1-z0+.6),YardMesh.mat(Color("2c3033"),.6,.3))
 # Walls: windows towards the platform (west), a door each to platform and lot.
 var t:=.25
 for spec in [[Vector3(x1,top+h*.5,(z0+z1)*.5),Vector3(t,h,z1-z0)],[Vector3((x0+x1)*.5,top+h*.5,z1),Vector3(x1-x0,h,t)],
  [Vector3(-53.,top+h*.5,z0),Vector3(4.,h,t)],[Vector3(-45.75,top+h*.5,z0),Vector3(3.5,h,t)],[Vector3(-49.25,top+h-.4,z0),Vector3(3.5,.8,t)],
  [Vector3(x0,top+.55,(z0+z1)*.5),Vector3(t,1.1,z1-z0)],[Vector3(x0,top+h-.3,(z0+z1)*.5),Vector3(t,.6,z1-z0)],
  [Vector3(x0,top+h*.5,18.),Vector3(t,h,2.)],[Vector3(x0,top+h*.5,24.7),Vector3(t,h,1.)],[Vector3(x0,top+h*.5,27.6),Vector3(t,h,.8)]]:
  w.box(root,spec[0],spec[1],brick,true)
 # The window band towards the tracks, mullions between the panes.
 box(root,Vector3(x0,top+2.2,21.6),Vector3(.04,2.1,5.2),glass_mat(),false)
 box(root,Vector3(x0,top+2.2,26.1),Vector3(.04,2.1,1.8),glass_mat(),false)
 for z: float in [19.,20.3,21.6,22.9,24.2,25.2,26.1,27.]:box(root,Vector3(x0,top+2.2,z),Vector3(.12,2.1,.08),YardMesh.mat(Color("2a2e30"),.5,.4))
 yard.solid(root,Vector3(x0,top+2.2,(z0+z1)*.5),Vector3(.1,2.1,z1-z0))
 # Inside: plaster lining, the ticket counter, lost property, timetables, benches.
 for spec in [[Vector3(x1-.14,top+h*.5,(z0+z1)*.5),Vector3(.02,h,z1-z0-.3)],[Vector3((x0+x1)*.5,top+h*.5,z1-.14),Vector3(x1-x0-.3,h,.02)]]:box(root,spec[0],spec[1],inner)
 var counter:=Node3D.new();counter.name="TicketCounter";counter.position=Vector3(-49.5,top,27.2);root.add_child(counter)
 w.box(counter,Vector3(0,.55,0),Vector3(3.2,1.1,.7),YardMesh.mat(Color("5c4636"),.6,0.,load("res://assets/wood.png")),true)
 box(counter,Vector3(0,1.85,.05),Vector3(3.2,1.5,.04),glass_mat(.25))
 for x: float in [-1.2,-.6,0.,.6,1.2]:w.tube(counter,Vector3(x,1.1,.08),Vector3(x,2.6,.08),.012,YardMesh.mat(Color("4d5255"),.4,.8))
 counter_glow=YardMesh.mat(Color("2b2a26"),.6)
 box(counter,Vector3(0,2.75,.08),Vector3(1.6,.28,.04),counter_glow)
 yard.sign_text(counter,"FAHRKARTEN",Vector3(0,2.75,.11),.16,Color("e8e2cc"),0.,true)
 counter_light=lamp(counter,Vector3(0,2.,-.3),Color("ffe2a8"),1.2,4.);counter_light.visible=false
 var lost:=Node3D.new();lost.name="LostProperty";lost.position=Vector3(x1-.5,top,21.);lost.rotation.y=-PI*.5;root.add_child(lost)
 var wood:=YardMesh.mat(Color("6b5640"),.7,0.,load("res://assets/wood.png"))
 for y: float in [.4,1.1,1.8]:w.box(lost,Vector3(0,y,0),Vector3(2.4,.05,.5),wood)
 for x: float in [-1.15,1.15]:w.box(lost,Vector3(x,1.,0),Vector3(.05,2.,.5),wood)
 yard.sign_text(lost,"FUNDBÜRO",Vector3(0,2.25,.0),.18,Color("2a2a2a"),0.)
 var bunny:=(load("res://assets/arcade-v4120/prize-bunny.glb") as PackedScene).instantiate() as Node3D
 lost.add_child(bunny);bunny.position=Vector3(-.7,1.13,0);fit(bunny,.42)
 w.tube(lost,Vector3(.4,.43,0),Vector3(.9,.43,.05),.025,YardMesh.mat(Color("1a1a3a"),.5))
 w.box(lost,Vector3(-.3,.6,0),Vector3(.32,.38,.2),YardMesh.mat(Color("2f6a9a"),.8))
 w.box(lost,Vector3(.6,1.85,0),Vector3(.22,.12,.1),YardMesh.mat(Color("c83a6a"),.6))
 w.box(lost,Vector3(.2,1.2,0),Vector3(.26,.14,.16),YardMesh.mat(Color("d9cdb0"),.7))
 var board:=box(root,Vector3(-45.75,top+2.,z0+.15),Vector3(2.,1.4,.04),YardMesh.mat(Color("f0eee6"),.8))
 var plan:=Label3D.new();plan.text="FAHRPLAN  ·  Happyland\n\nRB 13  Sonderfahrt   —   Durchfahrt\nRB 13  Sonderfahrt   —   Durchfahrt\nRB 13  Sonderfahrt   —   Durchfahrt\n\nKein Halt bis auf Weiteres.";plan.font_size=36;plan.pixel_size=.0024;plan.modulate=Color("1d1d1d");plan.outline_size=0;plan.shaded=true;plan.double_sided=false
 plan.position=Vector3(0,0,.03);board.add_child(plan)
 for z: float in [20.5,23.5]:
  var bench:=yard.model(root,"modular_street_seating",Vector3(-50.,top,z+1.),-PI*.5)
  for part: Node in bench.find_children("*","MeshInstance3D",true,false):
   if part.name.begins_with("connector") or part.name.begins_with("suspended") or part.name=="seat_bench":part.hide()
  yard.solid(root,Vector3(-50.3,top+.45,z),Vector3(.7,.9,2.3))
 var face_m:=StandardMaterial3D.new();face_m.albedo_texture=HappylandYard.clock_face();face_m.transparency=BaseMaterial3D.TRANSPARENCY_ALPHA_SCISSOR
 var dial:=MeshInstance3D.new();var q:=QuadMesh.new();q.size=Vector2(.6,.6);dial.mesh=q;dial.material_override=face_m;dial.position=Vector3(x1-.16,top+2.7,25.);dial.rotation.y=-PI*.5;root.add_child(dial)
 var tubes:=YardMesh.glow(Color("e9f0ff"),2.4)
 for z: float in [20.,24.5]:box(root,Vector3(-49.5,top+h-.08,z),Vector3(.2,.06,1.6),tubes)
 lamp(root,Vector3(-49.5,top+3.,20.),Color("e6eeff"),1.4,7.);lamp(root,Vector3(-49.5,top+3.,24.5),Color("e6eeff"),1.4,7.,4.7)
 # Ramp up from the lot to the door, a phone box outside.
 var rise:=atan2(top,2.4);var ramp:=MeshInstance3D.new();var rb:=BoxMesh.new();rb.size=Vector3(2.2,.2,2.4/cos(rise));ramp.mesh=rb;ramp.material_override=floor_m
 ramp.position=Vector3(-49.,top*.5-.1/cos(rise),z0-1.2);ramp.rotation.x=-rise;root.add_child(ramp);yard.solid(root,ramp.position,rb.size,ramp.basis)
 var booth:=Node3D.new();booth.name="PhoneBox";booth.position=Vector3(-42.6,0,18.4);root.add_child(booth)
 var yellow:=YardMesh.mat(Color("c9a43a"),.5,.3,load("res://assets/paint.png"))
 for x: float in [-.5,.5]:
  for z: float in [-.5,.5]:w.box(booth,Vector3(x,1.15,z),Vector3(.08,2.3,.08),yellow)
 w.box(booth,Vector3(0,2.35,0),Vector3(1.1,.18,1.1),yellow)
 for spec in [[Vector3(-.5,1.2,0),Vector3(.02,1.9,.95)],[Vector3(0,1.2,.5),Vector3(.95,1.9,.02)],[Vector3(0,1.2,-.5),Vector3(.95,1.9,.02)]]:box(booth,spec[0],spec[1],glass_mat(.22))
 w.box(booth,Vector3(.42,1.4,0),Vector3(.12,.4,.25),YardMesh.mat(Color("2a2c2e"),.4,.4))
 w.tube(booth,Vector3(.36,1.35,.1),Vector3(.36,1.05,.1),.01,YardMesh.mat(Color("111111"),.5))
 yard.sign_text(booth,"TELEFON",Vector3(0,2.35,.56),.12,Color("1d1d1d"),0.)
 lamp(booth,Vector3(0,2.1,0),Color("fff0c8"),.7,3.,6.3)
 yard.solid(booth,Vector3(0,1.15,0),Vector3(1.1,2.3,1.1))

# ---------------------------------------------------------------- petrol station
func _petrol_station() -> void:
 var root:=Node3D.new();root.name="PetrolStation";add_child(root)
 var white:=YardMesh.mat(Color("d6d3c8"),.6,.2,load("res://assets/paint.png"))
 var red:=YardMesh.mat(Color("a52a22"),.55,.2,load("res://assets/paint.png"))
 for p: Vector3 in [Vector3(-40.5,0,17.),Vector3(-32.5,0,17.),Vector3(-40.5,0,24.),Vector3(-32.5,0,24.)]:
  w.box(root,p+Vector3(0,2.3,0),Vector3(.45,4.6,.45),white,true)
 box(root,Vector3(-36.5,4.85,20.5),Vector3(10.5,.5,9.),white)
 box(root,Vector3(-36.5,4.85,20.5),Vector3(10.6,.32,9.1),red)
 var led_on:=YardMesh.glow(Color("eef4ff"),3.);var led_off:=YardMesh.mat(Color("3a3a3a"),.5)
 var k:=0
 for x: float in [-39.5,-36.5,-33.5]:
  for z: float in [18.,20.5,23.]:
   var dead:=k==4 or k==7
   box(root,Vector3(x,4.58,z),Vector3(1.,.04,1.),led_off if dead else led_on).cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
   k+=1
 for x: float in [-39.,-34.]:
  var spot:=SpotLight3D.new();spot.position=Vector3(x,4.5,20.5);spot.rotation.x=-PI*.5;spot.light_color=Color("eef2ff");spot.light_energy=3.;spot.spot_range=9.;spot.spot_angle=70.;spot.shadow_enabled=false;root.add_child(spot)
 # Pump islands.
 for x: float in [-38.,-35.]:
  w.box(root,Vector3(x,.1,20.5),Vector3(1.,.2,4.6),YardMesh.mat(Color("8d8a80"),.8),true)
  for z: float in [19.3,21.7]:
   var pump:=Node3D.new();pump.position=Vector3(x,.2,z);root.add_child(pump)
   w.box(pump,Vector3(0,.85,0),Vector3(.6,1.7,.45),white)
   w.box(pump,Vector3(0,1.75,0),Vector3(.62,.14,.47),red)
   box(pump,Vector3(.31,1.25,0),Vector3(.02,.3,.26),YardMesh.glow(Color("8fd0a8"),.6))
   w.tube(pump,Vector3(.3,1.,.12),Vector3(.5,.35,.3),.02,YardMesh.mat(Color("111111"),.6))
   yard.solid(pump,Vector3(0,.85,0),Vector3(.6,1.7,.45))
 # The dark shop with its fridges still humming.
 var shop:=Node3D.new();shop.name="PetrolShop";shop.position=Vector3(-38.5,0,28.3);root.add_child(shop)
 w.box(shop,Vector3(0,1.6,1.4),Vector3(7.,3.2,.25),white,true)
 for x: float in [-3.45,3.45]:w.box(shop,Vector3(x,1.6,0),Vector3(.25,3.2,3.),white,true)
 w.box(shop,Vector3(0,3.3,0),Vector3(7.4,.25,3.4),red)
 box(shop,Vector3(0,1.4,-1.45),Vector3(6.6,2.6,.04),glass_mat(.2));yard.solid(shop,Vector3(0,1.4,-1.45),Vector3(6.6,2.8,.15))
 box(shop,Vector3(0,.15,-1.45),Vector3(6.9,.3,.2),white)
 for x: float in [-2.,0.,2.]:
  w.box(shop,Vector3(x,.7,.2),Vector3(1.4,1.4,.5),YardMesh.mat(Color("3a3d40"),.6,.3))
  for y: float in [.5,.9,1.3]:
   for i in range(5):box(shop,Vector3(x-.55+i*.27,y,-.1),Vector3(.18,.2,.14),YardMesh.mat(Color(["c0392b","f1c40f","2980b9","27ae60","e67e22"][(i+int(y*10))%5]).darkened(.4),.6))
 box(shop,Vector3(0,1.3,1.2),Vector3(5.,2.,.1),YardMesh.glow(Color("bfe3ff"),.9))
 lamp(shop,Vector3(0,1.6,.6),Color("bfe3ff"),.9,5.)
 yard.sign_text(shop,"SHOP · 24 h",Vector3(0,3.3,-1.72),.3,Color("f2f2ea"),PI,true)
 # Price pylon, flickering.
 var pylon:=Node3D.new();pylon.name="PricePylon";pylon.position=Vector3(-31.2,0,15.);root.add_child(pylon)
 w.tube(pylon,Vector3.ZERO,Vector3(0,5.,0),.12,YardMesh.mat(Color("3a3d40"),.5,.6))
 w.box(pylon,Vector3(0,6.2,0),Vector3(.3,2.6,1.8),red)
 price_glow=YardMesh.glow(Color("ffd76a"),2.2)
 for side: float in [-1.,1.]:
  box(pylon,Vector3(side*.16,6.,0),Vector3(.02,1.6,1.6),YardMesh.mat(Color("0c0c0c"),.4))
  var label:=Label3D.new();label.text=PRICES;label.font_size=64;label.pixel_size=.0034;label.modulate=Color(1.6,1.2,.4);label.shaded=false;label.outline_size=0;label.double_sided=false
  label.position=Vector3(side*.18,6.,0);label.rotation.y=side*PI*.5;pylon.add_child(label)
  price_labels.append(label)
  if side>0:price_label=label
 flicker.append({"label_pair":true,"rate":3.3})
 # The entry road: barrier closed, an empty kiosk.
 box(root,Vector3(-34.,-.02,40.),Vector3(5.,.05,16.),YardMesh.mat(Color("2a2c2c"),.9),false)
 var post:=Vector3(-36.,0,31.4)
 w.box(root,post+Vector3(0,.5,0),Vector3(.3,1.,.3),red,true)
 var arm:=Node3D.new();arm.position=post+Vector3(0,.9,0);root.add_child(arm)
 for i in range(6):box(arm,Vector3(.35+i*.65,0,0),Vector3(.65,.1,.08),red if i%2==0 else white)
 yard.solid(root,Vector3(-34.,1.,31.4),Vector3(4.4,2.,.2))
 var kiosk:=Node3D.new();kiosk.position=Vector3(-30.9,0,30.6);root.add_child(kiosk)
 w.box(kiosk,Vector3(0,1.2,0),Vector3(1.4,2.4,1.4),white,true)
 box(kiosk,Vector3(-.71,1.5,0),Vector3(.02,.8,1.),glass_mat(.3))
 w.box(kiosk,Vector3(0,2.5,0),Vector3(1.7,.15,1.7),red)

# ---------------------------------------------------------------- footbridge and second platform
func _footbridge() -> void:
 var root:=Node3D.new();root.name="Footbridge";add_child(root)
 var concrete:=yard.concrete;var paving:=yard.paving
 var steel:=YardMesh.mat(Color("4b5a62"),.45,.6)
 # Second platform against the noise wall.
 var px0:=-74.6;var px1:=-71.3;var pz0:=-76.;var pz1:=-34.
 box(root,Vector3((px0+px1)*.5,(HappylandYard.PLATFORM_TOP+HappylandYard.BALLAST_TOP-.2)*.5,(pz0+pz1)*.5),Vector3(px1-px0,HappylandYard.PLATFORM_TOP-HappylandYard.BALLAST_TOP+.2,pz1-pz0),paving,true)
 box(root,Vector3(px1-.2,HappylandYard.PLATFORM_TOP+.003,(pz0+pz1)*.5),Vector3(.4,.006,pz1-pz0),YardMesh.mat(Color("e8e6dc"),.6))
 yard.solid(root,Vector3(px1+.05,HappylandYard.PLATFORM_TOP+2.,(pz0+pz1)*.5),Vector3(.1,4.,pz1-pz0))
 for z: float in [pz0,pz1]:yard.solid(root,Vector3((px0+px1)*.5,1.5,z),Vector3(px1-px0,3.,.1))
 # Deck over both tracks, glazed sides and a roof.
 var deck_y:=7.2;var dz0:=-58.6;var dz1:=-56.2;var dx0:=-74.2;var dx1:=-55.8
 box(root,Vector3((dx0+dx1)*.5,deck_y-.15,(dz0+dz1)*.5),Vector3(dx1-dx0,.3,dz1-dz0),paving,true)
 box(root,Vector3((dx0+dx1)*.5,deck_y+2.7,(dz0+dz1)*.5),Vector3(dx1-dx0+.4,.15,dz1-dz0+.4),steel)
 # Each side wall leaves a gap where a staircase arrives.
 for spec in [[dz0,-58.5,-56.1],[dz1,-74.1,-71.8]]:
  var z: float=spec[0]
  for run: Vector2 in [Vector2(dx0,spec[1]),Vector2(spec[2],dx1)]:
   if run.y-run.x<.2:continue
   var cx: float=(run.x+run.y)*.5;var len: float=run.y-run.x
   box(root,Vector3(cx,deck_y+.5,z),Vector3(len,1.,.12),concrete)
   box(root,Vector3(cx,deck_y+1.8,z),Vector3(len,1.6,.03),glass_mat(.15))
   yard.solid(root,Vector3(cx,deck_y+1.3,z),Vector3(len,2.6,.12))
  var x:=dx0
  while x<=dx1:w.tube(root,Vector3(x,deck_y,z),Vector3(x,deck_y+2.7,z),.05,steel);x+=2.3
 # 5.9.6: both ends of the deck are closed (glass over a parapet), and the
 # noise wall behind platform 2 is solid, so nobody falls out of the world.
 for x: float in [dx0,dx1]:
  box(root,Vector3(x,deck_y+.5,(dz0+dz1)*.5),Vector3(.12,1.,dz1-dz0),concrete)
  box(root,Vector3(x,deck_y+1.8,(dz0+dz1)*.5),Vector3(.03,1.6,dz1-dz0),glass_mat(.15))
  yard.solid(root,Vector3(x,deck_y+2.,(dz0+dz1)*.5),Vector3(.3,4.,dz1-dz0+.4))
 yard.solid(root,Vector3(HappylandYard.WALL_X,4.,(pz0+pz1)*.5),Vector3(.4,10.,pz1-pz0+30.))
 yard.solid(root,Vector3(px0-.05,HappylandYard.PLATFORM_TOP+2.,(pz0+pz1)*.5),Vector3(.1,4.,pz1-pz0))
 for x: float in [dx0+.2,dx1-.2]:
  for z: float in [dz0,dz1]:w.box(root,Vector3(x,deck_y*.5-.1,z),Vector3(.35,deck_y+.2,.35),concrete)
 bridge_tubes=YardMesh.glow(Color("e6f0ff"),2.6)
 for x: float in [-72.,-67.,-62.,-57.5]:
  box(root,Vector3(x,deck_y+2.58,(dz0+dz1)*.5),Vector3(1.2,.05,.18),bridge_tubes)
  var l:=OmniLight3D.new();l.position=Vector3(x,deck_y+2.3,(dz0+dz1)*.5);l.light_color=Color("e6f0ff");l.light_energy=1.;l.omni_range=4.5;root.add_child(l);bridge_lights.append(l)
 flicker.append({"light":bridge_lights[2],"base":1.,"rate":5.9})
 # Stairs: visible steps, a smooth ramp underneath for walking.
 _stairs(root,Vector3(-57.3,HappylandYard.PLATFORM_TOP,-78.),Vector3(-57.3,deck_y,dz0),2.3)
 _stairs(root,Vector3(-72.95,deck_y,dz1),Vector3(-72.95,HappylandYard.PLATFORM_TOP,-36.4),2.3)
 yard.sign_text(root,"Gleis 2  →",Vector3(-60.,deck_y+2.3,dz1-.05),.22,Color("f2f2ea"),PI,true)

func _stairs(root: Node3D,a: Vector3,b: Vector3,width: float) -> void:
 var steel:=YardMesh.mat(Color("4b5a62"),.45,.6)
 var d:=b-a;var flat:=Vector3(0,0,d.z);var length:=d.length()
 var ramp:=MeshInstance3D.new();var rb:=BoxMesh.new();rb.size=Vector3(width,.2,length)
 var basis:=Basis.looking_at(-d.normalized(),Vector3.UP)
 ramp.mesh=rb;ramp.material_override=yard.concrete;ramp.basis=basis;ramp.position=(a+b)*.5-basis.y*.16;root.add_child(ramp)
 yard.solid(root,ramp.position+basis.y*.06,rb.size,basis)
 var steps:=int(absf(d.y)/.19)
 var step_mesh:=BoxMesh.new();step_mesh.size=Vector3(width,.19,absf(d.z)/steps)
 var xforms: Array=[]
 for i in range(steps):
  var t:=(i+.5)/steps
  var p:=a.lerp(b,t);var y:=lerpf(a.y,b.y,(i+1.)/steps) if d.y>0 else lerpf(a.y,b.y,float(i)/steps)
  xforms.append(Transform3D(Basis.IDENTITY,Vector3(p.x,y-.095,p.z)))
 YardMesh.multi(root,"Steps",step_mesh,xforms,yard.paving)
 for side: float in [-1.,1.]:
  var off:=Vector3(side*width*.5,0,0)
  w.tube(root,a+off+Vector3.UP*1.,b+off+Vector3.UP*1.,.03,steel)
  yard.solid(root,(a+b)*.5+off+Vector3.UP*.8,Vector3(.1,1.8,length),basis)
  for k in range(5):var p:=a.lerp(b,k/4.)+off;w.tube(root,p,p+Vector3.UP*1.,.03,steel)

# ---------------------------------------------------------------- shape helpers (5.9.6)
static func xf_up() -> Transform3D:
 # Outline (x,z) seen from above, extruded upwards.
 return Transform3D(Basis(Vector3(1,0,0),Vector3(0,0,1),Vector3(0,1,0)),Vector3.ZERO)

static func xf_side() -> Transform3D:
 # Outline (z,y) seen from the side, extruded across x.
 return Transform3D(Basis(Vector3(0,0,1),Vector3(0,1,0),Vector3(1,0,0)),Vector3.ZERO)

static func obox(st: SurfaceTool,center: Vector3,size: Vector3,basis:=Basis.IDENTITY) -> void:
 YardMesh.prism(st,YardMesh.rounded_rect(Vector2(size.x,size.y),0.),-size.z*.5,size.z*.5,Transform3D(basis,center))

func cyl(parent: Node3D,pos: Vector3,top: float,bottom: float,height: float,material: Material,rot:=Vector3.ZERO,seg:=24) -> MeshInstance3D:
 var m:=MeshInstance3D.new();var c:=CylinderMesh.new();c.top_radius=top;c.bottom_radius=bottom;c.height=height;c.radial_segments=seg;c.rings=1
 m.mesh=c;m.material_override=material;m.position=pos;m.rotation=rot;parent.add_child(m);return m

func gloss(color: Color,rough:=.3,metal:=.15) -> StandardMaterial3D:
 var m:=YardMesh.mat(color,rough,metal,load("res://assets/paint.png"));m.clearcoat_enabled=true;m.clearcoat=.6;m.clearcoat_roughness=.25;return m

func tinted_glass(alpha:=.55) -> StandardMaterial3D:
 var g:=StandardMaterial3D.new();g.transparency=BaseMaterial3D.TRANSPARENCY_ALPHA;g.albedo_color=Color(.05,.07,.08,alpha);g.roughness=.04;g.metallic=.6;g.metallic_specular=1.;return g

# A road wheel lying along x: tyre, a dark arch disc on the body side and a hub.
func road_wheel(parent: Node3D,at: Vector3,radius: float,width: float,side: float,arch: float,flat:=false) -> void:
 var tyre:=YardMesh.mat(Color("121212"),.85);var rim:=YardMesh.mat(Color("a7aaa9"),.3,.85);var dark:=YardMesh.mat(Color("0b0b0c"),.9)
 var w_:=cyl(parent,at,radius,radius,width,tyre,Vector3(0,0,PI*.5),24)
 var hub_y:=at.y
 if flat:w_.scale=Vector3(.78,1,1);w_.position.y-=radius*.22;hub_y-=radius*.15
 if arch>0:cyl(parent,Vector3(at.x+side*(width*.5+.012),at.y,at.z),arch,arch,.012,dark,Vector3(0,0,PI*.5),28)
 cyl(parent,Vector3(at.x+side*(width*.5+.024),hub_y,at.z),radius*.56,radius*.56,.02,rim,Vector3(0,0,PI*.5),20)
 cyl(parent,Vector3(at.x+side*(width*.5+.04),hub_y,at.z),radius*.18,radius*.2,.03,rim,Vector3(0,0,PI*.5),12)
 for k in range(6):
  var a:=TAU*k/6.
  cyl(parent,Vector3(at.x+side*(width*.5+.036),hub_y+sin(a)*radius*.34,at.z+cos(a)*radius*.34),.018,.018,.02,dark,Vector3(0,0,PI*.5),8)

# ---------------------------------------------------------------- coach and camper
# 5.9.6: a proper touring coach. Rounded body, raked windscreen, rabbit-ear
# mirrors, luggage bays, livery, three axles, and seats you see through the
# tinted glass with the dolls still sitting in them.
func _coach_mesh() -> ArrayMesh:
 var paint:=YardMesh.tool();var glass:=YardMesh.tool();var black:=YardMesh.tool();var trim:=YardMesh.tool()
 var lamp_st:=YardMesh.tool();var red:=YardMesh.tool();var blue:=YardMesh.tool();var yellow:=YardMesh.tool();var cabin:=YardMesh.tool()
 var hw:=1.25;var half:=6.
 var up:=xf_up()
 # Lower body (luggage deck), the dashboard nose, the rear engine block.
 YardMesh.prism(paint,YardMesh.round_poly([Vector2(-hw,-half),Vector2(hw,-half),Vector2(hw,half),Vector2(-hw,half)],[.3,.3,.2,.2]),.34,1.45,up)
 YardMesh.prism(paint,YardMesh.round_poly([Vector2(-hw,half-1.3),Vector2(hw,half-1.3),Vector2(hw,half),Vector2(-hw,half)],[0.,0.,.2,.2]),1.45,1.8,up)
 YardMesh.prism(paint,YardMesh.round_poly([Vector2(-hw,-half),Vector2(hw,-half),Vector2(hw,-half+.9),Vector2(-hw,-half+.9)],[.3,.3,0.,0.]),1.45,2.94,up)
 # Roof with rounded edges, a roof-top air conditioner and a hatch.
 YardMesh.prism(paint,YardMesh.round_poly([Vector2(-hw,2.92),Vector2(hw,2.92),Vector2(hw,3.3),Vector2(-hw,3.3)],[0.,0.,.22,.22]),-half+.06,half-.27)
 YardMesh.prism(paint,YardMesh.rounded_rect(Vector2(1.5,.26),.1),-3.1,-.5,Transform3D(Basis.IDENTITY,Vector3(0,3.42,0)))
 obox(black,Vector3(0,3.552,-1.8),Vector3(1.15,.01,2.1))
 obox(trim,Vector3(0,3.33,2.2),Vector3(.7,.06,.7))
 for s: float in [-1.,1.]:
  # Sill, glass band and its frame, pillars.
  obox(paint,Vector3(s*(hw-.03),1.625,-.2),Vector3(.06,.35,9.8))
  obox(glass,Vector3(s*(hw-.015),2.37,.03),Vector3(.04,1.14,11.2))
  obox(black,Vector3(s*(hw-.002),1.83,.03),Vector3(.03,.06,11.2))
  obox(black,Vector3(s*(hw-.002),2.91,.03),Vector3(.03,.05,11.2))
  var z:=-5.2
  while z<4.4:obox(black,Vector3(s*(hw-.001),2.37,z),Vector3(.03,1.1,.07));z+=1.55
  # Livery: a blue sweep with a yellow pinstripe.
  obox(blue,Vector3(s*(hw+.004),1.2,-.7),Vector3(.01,.2,9.8))
  obox(yellow,Vector3(s*(hw+.004),1.36,-.7),Vector3(.01,.045,9.8))
  obox(blue,Vector3(s*(hw+.004),1.62,-5.35),Vector3(.01,.34,1.1))
  # Luggage bay doors: seams and handles.
  for zz: float in [-2.3,-.8,.7,2.2]:obox(black,Vector3(s*(hw+.006),.8,zz),Vector3(.01,.78,.025))
  obox(black,Vector3(s*(hw+.006),.42,-.05),Vector3(.01,.025,4.5))
  for zz: float in [-1.55,-.05,1.45]:obox(trim,Vector3(s*(hw+.012),.62,zz),Vector3(.02,.035,.2))
  # Indicator repeaters and the fuel flap.
  obox(lamp_st,Vector3(s*(hw+.006),1.05,3.2),Vector3(.01,.05,.14))
  if s<0:obox(trim,Vector3(s*(hw+.006),.75,-3.9),Vector3(.01,.22,.3))
 # Front door, glazed and framed, on the right.
 obox(black,Vector3(hw+.006,1.64,half-.95),Vector3(.012,2.48,.95))
 obox(glass,Vector3(hw+.014,1.64,half-.95),Vector3(.01,2.38,.85))
 obox(black,Vector3(hw+.02,1.64,half-.95),Vector3(.01,2.38,.025))
 # Raked windscreen with its centre pillar and frame.
 var tilt:=Basis(Vector3.RIGHT,-.22)
 obox(glass,Vector3(0,2.37,half-.19),Vector3(2.28,1.18,.03),tilt)
 obox(black,Vector3(0,2.37,half-.18),Vector3(.05,1.18,.035),tilt)
 obox(black,Vector3(0,1.83,half-.06),Vector3(2.32,.06,.07))
 obox(black,Vector3(0,3.13,half-.23),Vector3(1.94,.27,.05))
 # Nose: bumper, grille, headlamps, plate holder, badge.
 obox(black,Vector3(0,.5,half+.03),Vector3(2.05,.26,.1))
 obox(trim,Vector3(0,1.12,half+.003),Vector3(1.22,.44,.01))
 for k in range(5):obox(black,Vector3(0,.95+k*.085,half+.008),Vector3(1.16,.035,.012))
 for s: float in [-1.,1.]:
  obox(lamp_st,Vector3(s*.76,.8,half+.012),Vector3(.44,.16,.03))
  obox(black,Vector3(s*.76,.8,half+.006),Vector3(.5,.21,.02))
  obox(black,Vector3(s*.97,.31,half-.4),Vector3(.25,.04,.5))
 obox(trim,Vector3(0,1.48,half+.004),Vector3(.5,.08,.01))
 # Rear: window, tail light clusters, engine grille, bumper.
 obox(glass,Vector3(0,2.45,-half-.006),Vector3(1.7,.72,.02))
 for s: float in [-1.,1.]:
  obox(red,Vector3(s*.86,1.3,-half-.012),Vector3(.15,.62,.03))
  obox(lamp_st,Vector3(s*.86,.92,-half-.012),Vector3(.15,.1,.03))
 for k in range(6):obox(black,Vector3(0,1.55+k*.075,-half-.01),Vector3(1.2,.03,.02))
 obox(black,Vector3(0,.5,-half-.03),Vector3(1.9,.24,.1))
 # Inside: floor, dashboard, luggage racks above the seats.
 obox(cabin,Vector3(0,1.462,-.2),Vector3(2.38,.02,10.2))
 obox(black,Vector3(0,1.87,half-.6),Vector3(2.2,.14,.7))
 for s: float in [-1.,1.]:obox(black,Vector3(s*(hw-.27),2.74,-.4),Vector3(.38,.04,9.4))
 var mesh:=YardMesh.build([[paint,gloss(Color("e9e4d4"),.3,.2)],[glass,tinted_glass(.5)],[black,YardMesh.mat(Color("121314"),.55,.2)],[trim,YardMesh.mat(Color("b4b7b5"),.28,.85)],
  [lamp_st,YardMesh.mat(Color("d9d7cd"),.12,.4)],[red,YardMesh.mat(Color("6d1610"),.25,.1)],[blue,gloss(Color("235f8f"),.3,.25)],[yellow,gloss(Color("e2ae3a"),.35,.1)],[cabin,YardMesh.mat(Color("2b3034"),.85)]])
 return mesh

func _bus() -> void:
 # The whole coach leans towards its flat front tyre.
 var root:=Node3D.new();root.name="SchoolTripCoach";root.position=Vector3(-36.,.02,-76.);root.rotation=Vector3(0,PI*.5,-.022);add_child(root)
 var body:=Node3D.new();root.add_child(body)
 var length:=12.;var width:=2.5;var half:=length*.5;var hw:=width*.5
 var shell:=MeshInstance3D.new();shell.name="CoachBody";shell.mesh=_coach_mesh();body.add_child(shell)
 # Destination display above the windscreen.
 bus_display=Label3D.new();bus_display.text=BUS_TEXT;bus_display.font_size=44;bus_display.pixel_size=.0042;bus_display.modulate=Color(1.6,.8,.2);bus_display.shaded=false;bus_display.outline_size=0;bus_display.double_sided=false
 bus_display.position=Vector3(0,3.13,half-.2);body.add_child(bus_display)
 for s: float in [-1.,1.]:
  var name_text:=yard.sign_text(body,"Happyland Reisen",Vector3(s*(hw+.012),1.62,-1.2),.24,Color("1f5585"),s*PI*.5)
  name_text.shaded=true
 var plate:=Label3D.new();plate.text="HL-KF 13";plate.font_size=48;plate.pixel_size=.0035;plate.modulate=Color("1b1b1b");plate.outline_size=0;plate.shaded=true;plate.double_sided=false
 var plate_bg:=box(body,Vector3(0,.5,half+.085),Vector3(.52,.12,.01),YardMesh.mat(Color("e9e7dc"),.5));plate.position=Vector3(0,0,.007);plate_bg.add_child(plate)
 # Hazard lights still blinking, front and rear.
 for e: float in [-1.,1.]:
  for x: float in [-1.,1.]:
   var h:=YardMesh.glow(Color("ff9a1a"),4.);hazards.append(h)
   box(body,Vector3(x*(.92 if e>0 else .86),.62 if e>0 else 1.72,e*(half+.02)),Vector3(.18,.07,.03),h)
 # Rabbit-ear mirrors and wipers.
 var arm:=YardMesh.mat(Color("1a1b1c"),.4,.4)
 for s: float in [-1.,1.]:
  var a:=Vector3(s*(hw-.12),3.05,half-.4);var b:=Vector3(s*(hw+.24),2.98,half+.02);var c:=Vector3(s*(hw+.26),2.55,half+.22)
  w.tube(body,a,b,.025,arm);w.tube(body,b,c,.025,arm)
  box(body,c+Vector3(0,-.18,.02),Vector3(.1,.38,.2),arm)
  box(body,c+Vector3(0,-.18,.075),Vector3(.08,.34,.01),YardMesh.mat(Color("9aa3a8"),.03,.9))
  w.tube(body,Vector3(s*.12,1.86,half-.08),Vector3(s*.82,2.05,half-.12),.012,arm)
 # Seats with dolls in some of them, rucksacks on the floor and the seats.
 var seat_mesh:=YardTrain._seat()
 var seats: Array=[];var spots: Array=[]
 for r in range(10):
  for x: float in [-.85,-.4,.4,.85]:
   var t:=Transform3D(Basis.IDENTITY,Vector3(x,1.47,-4.7+r*.9));seats.append(t);spots.append(t)
 seats.append(Transform3D(Basis.IDENTITY,Vector3(-.72,1.47,4.25)))
 YardMesh.multi(body,"CoachSeats",seat_mesh,seats,null)
 var wheel_ring:=MeshInstance3D.new();var tr:=TorusMesh.new();tr.inner_radius=.17;tr.outer_radius=.2;tr.rings=24;wheel_ring.mesh=tr;wheel_ring.material_override=arm
 wheel_ring.position=Vector3(-.72,2.12,4.9);wheel_ring.rotation.x=PI*.5-.5;body.add_child(wheel_ring)
 w.tube(body,Vector3(-.72,1.9,5.1),Vector3(-.72,2.1,4.92),.03,arm)
 var bunny_scene: PackedScene=load("res://assets/arcade-v4120/prize-bunny.glb")
 for k in range(7):
  var spot: Transform3D=spots.pop_at(rng.randi_range(0,spots.size()-1))
  var doll:=bunny_scene.instantiate() as Node3D;body.add_child(doll);doll.position=spot.origin+Vector3(0,.52,.05);doll.rotation.y=rng.randf_range(-.4,.4)
  fit(doll,.5);dolls.append(doll)
 var bag_colors:=["c0392b","2980b9","f1c40f","8e44ad","27ae60"]
 for k in range(6):
  var spot: Transform3D=spots.pop_at(rng.randi_range(0,spots.size()-1))
  var bag:=box(body,spot.origin+Vector3(0,.7,.02),Vector3(.3,.38,.2),YardMesh.mat(Color(bag_colors[k%5]).darkened(.3),.85))
  bag.rotation=Vector3(rng.randf_range(-.2,.2),rng.randf_range(-.6,.6),rng.randf_range(-.15,.15))
 lamp(body,Vector3(0,2.7,0),Color("9fb8ff"),.6,6.,1.9)
 # Three axles, the front right tyre flat; a warning triangle behind.
 for z: float in [half-2.1,-half+2.9,-half+1.8]:
  for s: float in [-1.,1.]:
   road_wheel(root,Vector3(s*(hw-.14),.5,z),.5,.3,s,.6,s>0 and z>0)
 var tri:=Node3D.new();tri.position=Vector3(0,0,-half-6.);root.add_child(tri)
 var red:=YardMesh.glow(Color("d0281c"),.6)
 for k in range(3):
  var a:=TAU*k/3.+PI*.5;var b:=TAU*(k+1)/3.+PI*.5
  w.tube(tri,Vector3(cos(a)*.3,.32+sin(a)*.3,0),Vector3(cos(b)*.3,.32+sin(b)*.3,0),.025,red)
 for x: float in [-.25,.25]:w.tube(tri,Vector3(x,0,-.15),Vector3(x*.3,.08,0),.01,YardMesh.mat(Color("333333"),.5,.5))
 yard.solid(root,Vector3(0,1.7,0),Vector3(width+.1,3.4,length+.1))

# 5.9.6: a classic touring caravan instead of the boxy camper. Rounded shell
# with a raked front window, two-tone stripes, an A-frame drawbar with a gas
# locker and jockey wheel, an awning over the door, corner steadies, an aerial.
func _caravan_mesh() -> ArrayMesh:
 var paint:=YardMesh.tool();var stripe:=YardMesh.tool();var stripe2:=YardMesh.tool();var black:=YardMesh.tool();var metal:=YardMesh.tool();var red:=YardMesh.tool();var glass:=YardMesh.tool()
 var hw:=1.15
 var outline:=YardMesh.round_poly([Vector2(-3.1,.5),Vector2(3.,.5),Vector2(3.3,1.45),Vector2(2.95,2.65),Vector2(-3.1,2.65)],[.12,.3,.7,.5,.35],7)
 YardMesh.prism(paint,outline,-hw,hw,xf_side())
 for s: float in [-1.,1.]:
  obox(stripe,Vector3(s*(hw+.004),1.12,-.1),Vector3(.01,.16,5.9))
  obox(stripe2,Vector3(s*(hw+.004),1.27,-.1),Vector3(.01,.04,5.9))
  obox(black,Vector3(s*(hw+.004),.56,-.05),Vector3(.01,.08,6.))
  # Awning rail and the window frames.
  obox(metal,Vector3(s*(hw+.01),2.56,-.2),Vector3(.02,.03,5.6))
 for spec in [[1.,-1.9,Vector2(1.16,.78)],[1.,1.55,Vector2(.96,.66)],[-1.,-1.2,Vector2(1.36,.78)],[-1.,1.4,Vector2(.96,.66)]]:
  var s: float=spec[0];var size: Vector2=spec[2]
  YardMesh.prism(black,YardMesh.rounded_rect(size,.12,5),-.012,.012,Transform3D(Basis(Vector3.UP,PI*.5),Vector3(s*(hw+.004),1.95,spec[1])))
 # Door opening on the right, rear lights and window, front window frame.
 obox(black,Vector3(hw+.004,1.42,-.35),Vector3(.012,1.78,.7))
 YardMesh.prism(black,YardMesh.rounded_rect(Vector2(1.02,.5),.1,5),-.012,.012,Transform3D(Basis.IDENTITY,Vector3(0,1.95,-3.104)))
 for s: float in [-1.,1.]:
  obox(red,Vector3(s*.9,.82,-3.105),Vector3(.18,.32,.02))
  obox(metal,Vector3(s*(hw-.25),.45,-2.75),Vector3(.12,.08,.4))
 YardMesh.prism(black,YardMesh.rounded_rect(Vector2(1.62,.6),.14,5),-.014,.014,Transform3D(Basis(Vector3.RIGHT,-.284),Vector3(0,1.97,3.18)))
 # Roof: skylight, vent, aerial base.
 YardMesh.prism(metal,YardMesh.rounded_rect(Vector2(.7,.7),.1,4),2.64,2.72,Transform3D(xf_up().basis,Vector3(0,0,-.9)))
 YardMesh.prism(glass,YardMesh.rounded_rect(Vector2(.6,.6),.1,4),2.72,2.82,Transform3D(Basis(Vector3(1,0,0),Vector3(0,0,1),Vector3(0,1,0)),Vector3(0,0,-.9)))
 YardMesh.prism(metal,YardMesh.rounded_rect(Vector2(.42,.42),.06,3),2.64,2.74,Transform3D(Basis(Vector3(1,0,0),Vector3(0,0,1),Vector3(0,1,0)),Vector3(0,0,1.6)))
 # Drawbar under a rounded gas locker.
 YardMesh.prism(paint,YardMesh.round_poly([Vector2(-.6,3.05),Vector2(.6,3.05),Vector2(.6,3.75),Vector2(-.6,3.75)],[0.,0.,.25,.25],5),.55,1.05,xf_up())
 obox(black,Vector3(0,.8,3.752),Vector3(.9,.03,.01))
 var mesh:=YardMesh.build([[paint,gloss(Color("ebe6d6"),.38,.05)],[stripe,gloss(Color("7a3b2a"),.4,.1)],[stripe2,gloss(Color("c99a4a"),.4,.1)],[black,YardMesh.mat(Color("1a1b1c"),.5,.2)],
  [metal,YardMesh.mat(Color("a8acab"),.3,.8)],[red,YardMesh.mat(Color("7a1a12"),.25,.1)],[glass,tinted_glass(.35)]])
 return mesh

func _camper() -> void:
 var root:=Node3D.new();root.name="Camper";root.position=Vector3(-21.5,0,-76.);root.rotation.y=-PI*.5;add_child(root)
 var hw:=1.15
 var shell:=MeshInstance3D.new();shell.name="CaravanShell";shell.mesh=_caravan_mesh();root.add_child(shell)
 var steel:=YardMesh.mat(Color("5a5e60"),.4,.7);var rubber:=YardMesh.mat(Color("151515"),.85)
 # Lit windows with drawn curtains; a figure stands behind one of them.
 camper_glow=YardMesh.glow(Color("ffb35a"),2.2)
 var curtain_shader:=Shader.new();curtain_shader.code="shader_type spatial;render_mode unshaded,cull_disabled;uniform vec4 glow:source_color;uniform float energy=2.2;uniform float figure=0.;void fragment(){float folds=.75+.25*sin(UV.x*60.);vec2 c=(UV-vec2(.62,.47))*vec2(1.,.8);float head=1.-smoothstep(.07,.1,length(c));float neck=(1.-smoothstep(.03,.05,abs(UV.x-.62)))*step(.5,UV.y)*step(UV.y,.64);float w=mix(.05,.2,smoothstep(.6,.74,UV.y))+.02*sin(UV.y*9.);float body=(1.-smoothstep(w-.03,w,abs(UV.x-.62)))*smoothstep(.58,.62,UV.y);float sil=max(max(head,neck),body)*figure;float edge=smoothstep(0.,.06,UV.x)*smoothstep(1.,.94,UV.x)*smoothstep(0.,.08,UV.y)*smoothstep(1.,.92,UV.y);ALBEDO=glow.rgb*energy*folds*(1.-sil*.92)*mix(.55,1.,edge);}"
 for spec in [[Vector3(hw+.018,1.95,-1.9),1.,Vector2(1.04,.66),PI*.5,0.],[Vector3(hw+.018,1.95,1.55),0.,Vector2(.84,.54),PI*.5,0.],[Vector3(-hw-.018,1.95,-1.2),0.,Vector2(1.24,.66),-PI*.5,0.],[Vector3(-hw-.018,1.95,1.4),0.,Vector2(.84,.54),-PI*.5,0.],
  [Vector3(0,1.95,-3.12),0.,Vector2(.9,.4),PI,0.],[Vector3(0,1.97,3.2),0.,Vector2(1.5,.48),0.,-.284]]:
  var win:=MeshInstance3D.new();var q:=QuadMesh.new();q.size=spec[2];win.mesh=q
  var m:=ShaderMaterial.new();m.shader=curtain_shader;m.set_shader_parameter("glow",Color("ffb35a"));m.set_shader_parameter("figure",spec[1]);win.material_override=m
  win.position=spec[0];win.rotation=Vector3(spec[4],spec[3],0);root.add_child(win);win.set_meta("curtain",true)
  # A thin pane of glass over each curtain catches the street lamps.
  var pane:=MeshInstance3D.new();var pq:=QuadMesh.new();pq.size=spec[2];pane.mesh=pq;pane.material_override=tinted_glass(.12);pane.rotation=win.rotation
  pane.position=spec[0]+(Basis.from_euler(win.rotation)*Vector3(0,0,.006));root.add_child(pane)
 camper_light=lamp(root,Vector3(0,1.9,-.6),Color("ffb35a"),1.8,7.,2.7)
 # The door ajar with its little window, the step below.
 var door:=Node3D.new();door.position=Vector3(hw+.02,0,-.7);door.rotation.y=.75;root.add_child(door)
 var door_paint:=gloss(Color("ebe6d6"),.38,.05)
 w.box(door,Vector3(.02,1.42,.35),Vector3(.04,1.76,.68),door_paint)
 box(door,Vector3(.045,1.85,.35),Vector3(.01,.42,.4),YardMesh.mat(Color("1a1b1c"),.5))
 box(door,Vector3(.05,1.85,.35),Vector3(.01,.36,.34),tinted_glass(.4))
 box(door,Vector3(.05,1.3,.12),Vector3(.03,.05,.12),steel)
 w.box(root,Vector3(hw+.32,.3,-.35),Vector3(.42,.05,.62),YardMesh.pbr("metal_plate",Color("8a8c8d"),.8,.4))
 for z: float in [-.6,-.1]:w.tube(root,Vector3(hw+.12,.3,z),Vector3(hw+.12,0,z),.015,steel)
 # Single axle, corner steadies, the drawbar with jockey wheel and coupling.
 for s: float in [-1.,1.]:road_wheel(root,Vector3(s*(hw-.1),.33,-.15),.33,.2,s,.42)
 for s: float in [-1.,1.]:
  for z: float in [-2.8,2.75]:
   w.tube(root,Vector3(s*(hw-.25),.52,z),Vector3(s*(hw-.15),.03,z+(.2 if z<0 else -.2)),.03,steel)
   box(root,Vector3(s*(hw-.15),.015,z+(.2 if z<0 else -.2)),Vector3(.16,.03,.16),steel)
 for s: float in [-1.,1.]:w.tube(root,Vector3(s*.7,.48,2.9),Vector3(0,.48,4.45),.045,steel)
 cyl(root,Vector3(0,.48,4.55),.07,.07,.24,steel,Vector3(PI*.5,0,0),14)
 var cap:=MeshInstance3D.new();var sp:=SphereMesh.new();sp.radius=.075;sp.height=.15;cap.mesh=sp;cap.material_override=steel;cap.position=Vector3(0,.5,4.68);root.add_child(cap)
 w.tube(root,Vector3(.12,.75,4.05),Vector3(.12,.1,4.05),.04,steel)
 cyl(root,Vector3(.12,.08,4.05),.08,.08,.06,rubber,Vector3(0,0,PI*.5),16)
 # Two gas bottles peeking out of the locker hatch.
 for x: float in [-.25,.25]:cyl(root,Vector3(x,1.18,3.4),.13,.13,.36,YardMesh.mat(Color("b8452c"),.5,.3),Vector3.ZERO,16)
 # Aerial on the roof.
 w.tube(root,Vector3(-.4,2.65,-2.2),Vector3(-.4,3.45,-2.2),.02,steel)
 w.tube(root,Vector3(-.4,3.4,-2.6),Vector3(-.4,3.4,-1.8),.012,steel)
 for k in range(5):var z:=-2.55+k*.18;w.tube(root,Vector3(-.62,3.4,z),Vector3(-.18,3.4,z),.008,steel)
 # Roll-out awning over the door: striped canvas, valance, poles, a bulb string.
 var green:=YardMesh.mat(Color("3d6b4a"),.85);var cream:=YardMesh.mat(Color("ddd3b4"),.85);green.cull_mode=BaseMaterial3D.CULL_DISABLED;cream.cull_mode=BaseMaterial3D.CULL_DISABLED
 var depth:=2.3;var z0:=-2.6;var z1:=1.0;var drop:=.42
 var slope:=atan2(drop,depth)
 for k in range(9):
  var za:=lerpf(z0,z1,k/9.);var zb:=lerpf(z0,z1,(k+1)/9.)
  var strip:=box(root,Vector3(hw+depth*.5,2.56-drop*.5,(za+zb)*.5),Vector3(depth/cos(slope),.012,zb-za),green if k%2==0 else cream);strip.rotation.z=-slope
  box(root,Vector3(hw+depth+.01,2.56-drop-.09,(za+zb)*.5),Vector3(.01,.18,zb-za),green if k%2==0 else cream)
 w.tube(root,Vector3(hw+depth,2.56-drop,z0),Vector3(hw+depth,2.56-drop,z1),.03,steel)
 for z: float in [z0+.05,z1-.05]:w.tube(root,Vector3(hw+depth,2.56-drop,z),Vector3(hw+depth+.05,0,z),.025,steel)
 bulb_row(root,Vector3(hw+depth-.05,2.56-drop-.05,z0+.1),Vector3(hw+depth-.05,2.56-drop-.05,z1-.1),12,.12)
 # Under the awning: a folding chair, a round table, cups, a mat.
 box(root,Vector3(hw+1.,.004,-.4),Vector3(1.4,.008,2.),YardMesh.mat(Color("5a4a3a"),.95,0.,load("res://assets/aged-plaster.png")))
 var chair:=Node3D.new();chair.position=Vector3(hw+1.5,0,-1.6);chair.rotation.y=.9;root.add_child(chair)
 var cloth:=YardMesh.mat(Color("2f5a3a"),.9);var frame:=YardMesh.mat(Color("888888"),.4,.8)
 box(chair,Vector3(0,.45,0),Vector3(.5,.04,.45),cloth);var back:=box(chair,Vector3(0,.78,-.24),Vector3(.5,.6,.03),cloth);back.rotation.x=-.18
 for x: float in [-.25,.25]:
  w.tube(chair,Vector3(x,0,-.22),Vector3(x,.45,.22),.014,frame);w.tube(chair,Vector3(x,0,.22),Vector3(x,.45,-.22),.014,frame)
  w.tube(chair,Vector3(x,.62,-.2),Vector3(x,.62,.2),.018,frame);w.tube(chair,Vector3(x,.62,.2),Vector3(x,.45,.2),.014,frame)
 var table:=Node3D.new();table.position=Vector3(hw+1.6,0,-.3);root.add_child(table)
 cyl(table,Vector3(0,.7,0),.38,.38,.03,YardMesh.mat(Color("d6d1c2"),.5),Vector3.ZERO,24)
 w.tube(table,Vector3.ZERO,Vector3(0,.7,0),.025,frame)
 for a: float in [0.,TAU/3.,TAU*2./3.]:w.tube(table,Vector3(0,.02,0),Vector3(cos(a)*.3,0,sin(a)*.3),.015,frame)
 for k in range(2):cyl(table,Vector3(-.12+k*.24,.765,.08),.04,.035,.09,YardMesh.mat(Color("e9e4d6"),.7),Vector3.ZERO,14)
 yard.solid(root,Vector3(0,1.5,-.05),Vector3(hw*2.+.1,3.,6.5))
 yard.solid(root,Vector3(0,.6,3.9),Vector3(1.3,1.2,1.4))

# ---------------------------------------------------------------- fairground
# 5.9.6: a carved galloper horse in mid-leap: barrel, chest and haunches,
# an arched neck with a mane, a long head with ears and eyes, folded and
# stretched legs with hooves, a flowing tail, saddle, blanket, bridle, reins
# and stirrups. Forward is +z; the brass pole runs through the origin.
# Surfaces: 0 coat, 1 saddle, 2 gold, 3 mane, 4 hooves/eyes, 5 blanket.
static func horse_mesh() -> ArrayMesh:
 if cache.has("horse"):return cache.horse
 var coat:=YardMesh.tool();var saddle:=YardMesh.tool();var gold:=YardMesh.tool();var mane:=YardMesh.tool();var dark:=YardMesh.tool();var blanket:=YardMesh.tool()
 _e(coat,Vector3(0,1.22,0),Vector3(.19,.22,.48))
 _e(coat,Vector3(0,1.26,.34),Vector3(.18,.24,.25))
 _e(coat,Vector3(0,1.28,-.36),Vector3(.2,.24,.27))
 _e(coat,Vector3(0,1.56,.55),Vector3(.11,.3,.14),.55)
 _e(coat,Vector3(0,1.8,.78),Vector3(.085,.1,.21),.9)
 _e(coat,Vector3(0,1.66,.92),Vector3(.075,.08,.1))
 for s: float in [-1.,1.]:
  _e(coat,Vector3(s*.045,1.95,.7),Vector3(.022,.07,.03),-.35)
  _e(dark,Vector3(s*.072,1.83,.8),Vector3(.016,.02,.022))
  _e(dark,Vector3(s*.03,1.63,1.0),Vector3(.012,.012,.012))
 # Legs: front pair folded high, hind pair stretched back.
 var legs:=[[Vector3(.1,1.1,.4),Vector3(.1,.93,.64),Vector3(.1,.77,.55)],[Vector3(-.1,1.1,.4),Vector3(-.1,.9,.66),Vector3(-.1,.7,.74)],
  [Vector3(.11,1.14,-.42),Vector3(.11,.86,-.6),Vector3(.11,.62,-.74)],[Vector3(-.11,1.14,-.42),Vector3(-.11,.83,-.5),Vector3(-.11,.6,-.58)]]
 for leg in legs:
  YardMesh.tube(coat,leg[0],leg[1],.055,10,true);YardMesh.tube(coat,leg[1],leg[2],.038,10,true)
  _e(coat,leg[0],Vector3(.07,.1,.09));_e(coat,leg[1],Vector3(.045,.045,.045))
  var hoof: Vector3=leg[2];var dir:=((leg[2] as Vector3)-(leg[1] as Vector3)).normalized()
  _e(dark,hoof+dir*.03,Vector3(.045,.04,.055))
 # Mane along the neck, forelock, tail.
 for k in range(7):
  var t:=k/6.
  _e(mane,Vector3(0,lerpf(1.9,1.4,t),lerpf(.68,.4,t)),Vector3(.045,.1,.065),.6+t*.3)
 _e(mane,Vector3(0,1.93,.79),Vector3(.04,.05,.06),.4)
 var tail:=[Vector3(0,1.36,-.6),Vector3(0,1.3,-.72),Vector3(0,1.14,-.82),Vector3(0,.96,-.86),Vector3(0,.82,-.83)]
 for k in range(tail.size()-1):YardMesh.tube(mane,tail[k],tail[k+1],.055-k*.008,10,true)
 _e(mane,Vector3(0,.82,-.83),Vector3(.04,.08,.05))
 # Saddle on a blanket, pommel and cantle, stirrups.
 _e(blanket,Vector3(0,1.37,-.02),Vector3(.205,.07,.27))
 _e(saddle,Vector3(0,1.43,-.02),Vector3(.16,.05,.19))
 _e(gold,Vector3(0,1.48,.15),Vector3(.05,.05,.04));_e(gold,Vector3(0,1.48,-.19),Vector3(.11,.05,.035))
 for s: float in [-1.,1.]:
  YardMesh.tube(gold,Vector3(s*.19,1.38,-.02),Vector3(s*.21,1.02,0.),.01,6)
  YardMesh.tube(gold,Vector3(s*.21,1.02,-.06),Vector3(s*.21,1.02,.06),.014,6)
  # Bridle and reins.
  YardMesh.tube(gold,Vector3(s*.075,1.7,.94),Vector3(s*.08,1.86,.74),.011,6)
  YardMesh.tube(gold,Vector3(s*.075,1.66,.93),Vector3(s*.1,1.47,.18),.009,6)
 YardMesh.tube(gold,Vector3(-.08,1.69,.93),Vector3(.08,1.69,.93),.011,6)
 YardMesh.tube(gold,Vector3(-.09,1.88,.72),Vector3(.09,1.88,.72),.011,6)
 # Gold collar on the chest.
 YardMesh.tube(gold,Vector3(-.17,1.4,.42),Vector3(.17,1.4,.42),.03,8,true)
 var mesh:=YardMesh.build([[coat,YardMesh.mat(Color("ece6d8"),.32,.1)],[saddle,YardMesh.mat(Color("b0303e"),.4,.2)],[gold,YardMesh.mat(Color("d9b04a"),.25,.85)],
  [mane,YardMesh.mat(Color("c9a24e"),.35,.6)],[dark,YardMesh.mat(Color("1a1512"),.3,.2)],[blanket,YardMesh.mat(Color("2a5a8a"),.5,.2)]])
 cache.horse=mesh;return mesh

static func _e(st: SurfaceTool,c: Vector3,r: Vector3,tilt:=0.) -> void:
 YardMesh.ellipsoid(st,c,r,Basis(Vector3.RIGHT,tilt),14)

static func can_mesh(label: Color) -> ArrayMesh:
 var key:="can"+label.to_html()
 if cache.has(key):return cache[key]
 var body:=YardMesh.tool();var tin:=YardMesh.tool()
 YardMesh.tube(body,Vector3(0,.018,0),Vector3(0,.102,0),.056,14)
 YardMesh.tube(tin,Vector3(0,0,0),Vector3(0,.018,0),.054,14,true);YardMesh.tube(tin,Vector3(0,.102,0),Vector3(0,.12,0),.054,14,true)
 var band:=YardMesh.tool();YardMesh.tube(band,Vector3(0,.052,0),Vector3(0,.068,0),.0565,14)
 var mesh:=YardMesh.build([[body,YardMesh.mat(label,.4,.3)],[tin,YardMesh.mat(Color("c4c8ca"),.25,.9)],[band,YardMesh.mat(Color("f0ead8"),.45,.1)]])
 cache[key]=mesh;return mesh

func _fairground() -> void:
 var root:=Node3D.new();root.name="AbandonedFairground";add_child(root)
 box(root,Vector3(-34.5,-.015,-102.),Vector3(41.,.02,32.),YardMesh.pbr("gravel_stones",Color("6f6a60"),.5),false)
 _carousel(root)
 # Lottery stall with prizes.
 var stall:=_stall(root,Vector3(-52.,0,-110.),PI*.5,"LOSE · JEDES LOS GEWINNT")
 var shelf_m:=YardMesh.mat(Color("6b5640"),.7,0.,load("res://assets/wood.png"))
 var bunny_scene: PackedScene=load("res://assets/arcade-v4120/prize-bunny.glb")
 for row in range(2):
  w.box(stall,Vector3(0,1.4+row*.55,-.7),Vector3(2.6,.05,.4),shelf_m)
  for k in range(5):
   var prize:=bunny_scene.instantiate() as Node3D;stall.add_child(prize);prize.position=Vector3(-1.05+k*.52,1.43+row*.55,-.7);fit(prize,.42);prizes.append(prize)
 _can_alley(root,Vector3(-50.3,0,-94.),PI*.5)
 _dodgems(root)
 # Strings of bulbs round the fairground (none across the carousel roof).
 var corners:=[Vector3(-54.6,0,-88.),Vector3(-31.,0,-88.6),Vector3(-54.6,0,-116.),Vector3(-31.,0,-113.2)]
 for spec in [[0,1],[2,3],[0,2]]:
  bulb_row(root,corners[spec[0]]+Vector3.UP*4.3,corners[spec[1]]+Vector3.UP*4.3,42,.8)
 for p: Vector3 in corners:
  w.tube(root,p,p+Vector3.UP*4.5,.07,YardMesh.mat(Color("3a3d40"),.5,.6));yard.solid(root,p+Vector3.UP*1.5,Vector3(.2,3.,.2))
 yard.lot._scatter_on(root,AABB(Vector3(-55,-.003,-118),Vector3(41,0,30)),900)

# A Victorian galloper: stepped plinth, turning deck with brass poles, a
# mirrored centre column, sweeps, striped tent roof with a crown and a
# finial, rounding boards ringed with bulbs, scalloped drapes, an outer and
# an inner row of horses, a low fence and an entrance arch.
func _carousel(root: Node3D) -> void:
 carousel=Node3D.new();carousel.name="Carousel";carousel.position=CAROUSEL;root.add_child(carousel)
 var gold:=YardMesh.mat(Color("d9b04a"),.25,.85);var red:=gloss(Color("9e2a33"),.4,.1);var cream:=gloss(Color("ece0c0"),.45,.05)
 var wood:=YardMesh.mat(Color("6a4632"),.6,0.,load("res://assets/wood.png"))
 # Static plinth with a step.
 cyl(carousel,Vector3(0,.09,0),5.75,5.85,.18,YardMesh.mat(Color("4a4540"),.85,0.,load("res://assets/aged-plaster.png")),Vector3.ZERO,48)
 for k in range(3):
  var r:=5.35;var c:=TAU*k/3.
  var basis:=Basis(Vector3.UP,c)
  var body:=StaticBody3D.new();body.name="YardSolid";body.position=CAROUSEL+Vector3(0,1.6,0);body.basis=basis;root.add_child(body)
  var shape:=CollisionShape3D.new();var bs:=BoxShape3D.new();bs.size=Vector3(r*2.,3.2,r*2.*tan(PI/6.));shape.shape=bs;body.add_child(shape)
 var spinner:=Node3D.new();spinner.name="Spinner";carousel.add_child(spinner)
 # Deck: planks, a red skirt with gold beading.
 cyl(spinner,Vector3(0,.34,0),5.3,5.3,.32,wood,Vector3.ZERO,48)
 var skirt:=cyl(spinner,Vector3(0,.34,0),5.32,5.32,.24,red,Vector3.ZERO,48);(skirt.mesh as CylinderMesh).cap_top=false;(skirt.mesh as CylinderMesh).cap_bottom=false
 for y: float in [.22,.46]:
  var bead:=MeshInstance3D.new();var t:=TorusMesh.new();t.inner_radius=5.3;t.outer_radius=5.36;t.rings=64;t.ring_segments=6;bead.mesh=t;bead.material_override=gold;bead.position.y=y;spinner.add_child(bead)
 # Centre column: mirror panels between painted panels and gold pilasters.
 cyl(spinner,Vector3(0,2.2,0),1.0,1.0,3.4,red,Vector3.ZERO,24)
 var mirror:=YardMesh.mat(Color("c9d0d4"),.04,1.);var green:=gloss(Color("2f5a4a"),.4,.1)
 for k in range(12):
  var a:=TAU*k/12.;var dir:=Vector3(cos(a),0,sin(a))
  var panel:=box(spinner,dir*1.02+Vector3(0,2.1,0),Vector3(.02,1.5,.42),mirror if k%2==0 else green);panel.rotation.y=-a
  var frame:=box(spinner,dir*1.01+Vector3(0,2.1,0),Vector3(.02,1.6,.5),gold);frame.rotation.y=-a
  w.tube(spinner,Vector3(cos(a+PI/12.)*1.02,.5,sin(a+PI/12.)*1.02),Vector3(cos(a+PI/12.)*1.02,3.9,sin(a+PI/12.)*1.02),.035,gold)
 for y: float in [1.25,2.95,3.85]:
  var ring:=MeshInstance3D.new();var t:=TorusMesh.new();t.inner_radius=.98;t.outer_radius=1.08;t.rings=32;ring.mesh=t;ring.material_override=gold;ring.position.y=y;spinner.add_child(ring)
 # Sweeps carrying the roof, with bulbs along their undersides.
 var sweep_bulbs: Array=[];var sweep_data: Array=[]
 for k in range(16):
  var a:=TAU*k/16.;var dir:=Vector3(cos(a),0,sin(a))
  var beam:=box(spinner,dir*3.35+Vector3(0,4.02,0),Vector3(4.7,.16,.1),red);beam.rotation.y=-a
  var edge:=box(spinner,dir*3.35+Vector3(0,3.935,0),Vector3(4.7,.02,.12),gold);edge.rotation.y=-a
  for j in range(4):
   sweep_bulbs.append(Transform3D(Basis.IDENTITY.scaled(Vector3.ONE*.18),dir*(1.6+j*1.1)+Vector3(0,3.88,0)));sweep_data.append(Color(float(k)/16.,0,2.,rng.randf()))
 var quad:=QuadMesh.new();quad.size=Vector2.ONE
 YardMesh.multi(spinner,"SweepBulbs",quad,sweep_bulbs,bulbs,sweep_data).cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
 # Striped tent roof: a cone, its underside shaded, a crown and a finial.
 var red_cloth:=YardMesh.mat(Color("a8303a"),.75,0.,load("res://assets/paint.png"));var cream_cloth:=YardMesh.mat(Color("eadfc2"),.75,0.,load("res://assets/paint.png"))
 red_cloth.cull_mode=BaseMaterial3D.CULL_DISABLED;cream_cloth.cull_mode=BaseMaterial3D.CULL_DISABLED
 var seg:=32
 for i in range(seg):
  var st:=YardMesh.tool()
  var a0:=TAU*i/seg;var a1:=TAU*(i+1)/seg
  var rings:=[[5.8,4.36],[4.2,4.9],[2.6,5.45],[1.15,5.95]]
  for r in range(rings.size()-1):
   var ra: float=rings[r][0];var ya: float=rings[r][1];var rb: float=rings[r+1][0];var yb: float=rings[r+1][1]
   var p00:=Vector3(cos(a0)*ra,ya,sin(a0)*ra);var p01:=Vector3(cos(a1)*ra,ya,sin(a1)*ra);var p10:=Vector3(cos(a0)*rb,yb,sin(a0)*rb);var p11:=Vector3(cos(a1)*rb,yb,sin(a1)*rb)
   var n:=Vector3(cos((a0+a1)*.5)*(yb-ya),ra-rb,sin((a0+a1)*.5)*(yb-ya)).normalized()
   YardMesh.face(st,p00,p01,p10,p11,n,.5)
  var piece:=MeshInstance3D.new();piece.mesh=st.commit();piece.material_override=red_cloth if i%2==0 else cream_cloth;spinner.add_child(piece)
 cyl(spinner,Vector3(0,6.15,0),1.05,1.15,.45,red,Vector3.ZERO,24)
 var crown_bulbs: Array=[];var crown_data: Array=[]
 for k in range(16):
  var a:=TAU*k/16.;crown_bulbs.append(Transform3D(Basis.IDENTITY.scaled(Vector3.ONE*.2),Vector3(cos(a)*1.17,6.15,sin(a)*1.17)));crown_data.append(Color(k/16.,0,2.,rng.randf()))
 YardMesh.multi(spinner,"CrownBulbs",quad,crown_bulbs,bulbs,crown_data).cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
 var cap:=MeshInstance3D.new();var cone:=CylinderMesh.new();cone.top_radius=.02;cone.bottom_radius=1.2;cone.height=.9;cone.radial_segments=16;cap.mesh=cone;cap.material_override=red_cloth;cap.position.y=6.82;spinner.add_child(cap)
 var finial:=MeshInstance3D.new();var ball:=SphereMesh.new();ball.radius=.14;ball.height=.28;finial.mesh=ball;finial.material_override=gold;finial.position.y=7.35;spinner.add_child(finial)
 w.tube(spinner,Vector3(0,7.4,0),Vector3(0,8.1,0),.02,gold)
 var flag:=box(spinner,Vector3(.25,7.95,0),Vector3(.45,.26,.01),YardMesh.mat(Color("c23a3a"),.7));flag.rotation.y=.2
 # Rounding boards with two rows of bulbs, drapes hanging below.
 var board:=cyl(spinner,Vector3(0,4.05,0),5.82,5.82,.62,cream,Vector3.ZERO,48);(board.mesh as CylinderMesh).cap_top=false;(board.mesh as CylinderMesh).cap_bottom=false
 for y: float in [3.74,4.36]:
  var trim:=MeshInstance3D.new();var t:=TorusMesh.new();t.inner_radius=5.8;t.outer_radius=5.9;t.rings=64;t.ring_segments=6;trim.mesh=t;trim.material_override=gold;trim.position.y=y;spinner.add_child(trim)
 for k in range(16):
  var a:=TAU*(k+.5)/16.;var dir:=Vector3(cos(a),0,sin(a))
  var medal:=box(spinner,dir*5.84+Vector3(0,4.05,0),Vector3(.02,.34,.7),red);medal.rotation.y=-a
 var rim_x: Array=[];var rim_d: Array=[]
 for k in range(96):
  var a:=TAU*k/96.;var y:=3.88 if k%2==0 else 4.22
  rim_x.append(Transform3D(Basis.IDENTITY.scaled(Vector3.ONE*.24),Vector3(cos(a)*5.86,y,sin(a)*5.86)));rim_d.append(Color(k/96.,0,2.,rng.randf()))
 YardMesh.multi(spinner,"CarouselBulbs",quad,rim_x,bulbs,rim_d).cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
 var drape_a:=YardMesh.tool();var drape_b:=YardMesh.tool()
 var scallop:=YardMesh.round_poly([Vector2(-.36,0),Vector2(.36,0),Vector2(.36,-.12),Vector2(0,-.36),Vector2(-.36,-.12)],[0.,0.,.2,.25,.2],4)
 for k in range(48):
  var a:=TAU*k/48.;var dir:=Vector3(cos(a),0,sin(a))
  YardMesh.prism(drape_a if k%2==0 else drape_b,scallop,-.01,.01,Transform3D(Basis(Vector3.UP,-a+PI*.5),dir*5.81+Vector3(0,3.73,0)))
 var da:=MeshInstance3D.new();da.mesh=YardMesh.build([[drape_a,red_cloth]]);spinner.add_child(da)
 var db:=MeshInstance3D.new();db.mesh=YardMesh.build([[drape_b,cream_cloth]]);spinner.add_child(db)
 # Brass poles; an outer row of twelve horses and an inner row of six.
 var mesh:=horse_mesh()
 var coats:=[Color("ece6d8"),Color("d9cbb0"),Color("8f6a4a"),Color("f2efe8"),Color("3c3a38"),Color("c9b28c")]
 for row in range(2):
  var count:=HORSES if row==0 else 6;var radius:=4.15 if row==0 else 2.55
  for i in range(count):
   var a:=TAU*(i+(.5 if row==1 else 0.))/count
   var pole_at:=Vector3(cos(a)*radius,0,sin(a)*radius)
   w.tube(spinner,pole_at+Vector3(0,.5,0),pole_at+Vector3(0,3.94,0),.032,gold)
   for y: float in [.55,3.85]:
    var collar:=MeshInstance3D.new();var cs:=SphereMesh.new();cs.radius=.06;cs.height=.12;collar.mesh=cs;collar.material_override=gold;collar.position=pole_at+Vector3(0,y,0);spinner.add_child(collar)
   var horse:=MeshInstance3D.new();horse.name="CarouselHorse";horse.mesh=mesh;horse.position=pole_at+Vector3(0,.5,0)
   horse.rotation.y=PI-a;horse.set_meta("yaw",PI-a);horse.set_meta("phase",a*2.+row*1.3);horse.scale=Vector3.ONE*(.82 if row==0 else .72);spinner.add_child(horse)
   var k:=(i*5+row*2)%coats.size()
   horse.set_surface_override_material(0,YardMesh.mat(coats[k],.32,.1))
   if i%3==1:horse.set_surface_override_material(1,YardMesh.mat(Color("2f5f8f"),.4,.2));horse.set_surface_override_material(5,YardMesh.mat(Color("8a2a38"),.5,.2))
   if coats[k].v<.5:horse.set_surface_override_material(3,YardMesh.mat(Color("e6e0d0"),.4,.1))
   if row==0:horses.append(horse)
   else:inner_horses.append(horse)
 lamp(carousel,Vector3(0,3.4,0),Color("ffcf86"),2.2,11.)
 # A low fence with an entrance arch facing the bulb-lit path.
 var rail:=YardMesh.mat(Color("2f4a3b"),.5,.4,load("res://assets/paint.png"))
 var gap:=PI*.5
 var steps:=28
 for k in range(steps):
  var a0:=TAU*k/steps;var a1:=TAU*(k+1)/steps
  if absf(wrapf((a0+a1)*.5-gap,-PI,PI))<.22:continue
  var p0:=Vector3(cos(a0)*7.,0,sin(a0)*7.);var p1:=Vector3(cos(a1)*7.,0,sin(a1)*7.)
  w.tube(carousel,p0,p0+Vector3.UP*.9,.03,rail)
  w.tube(carousel,p0+Vector3.UP*.85,p1+Vector3.UP*.85,.025,rail);w.tube(carousel,p0+Vector3.UP*.45,p1+Vector3.UP*.45,.02,rail)
 var arch:=Node3D.new();arch.position=Vector3(0,0,7.);carousel.add_child(arch)
 for x: float in [-.85,.85]:w.tube(arch,Vector3(x,0,0),Vector3(x,2.6,0),.06,rail)
 var sign:=box(arch,Vector3(0,2.75,0),Vector3(2.2,.42,.06),YardMesh.mat(Color("1d1d1d"),.5))
 yard.sign_text(sign,"KARUSSELL",Vector3(0,0,.035),.22,Color("ffd27a"),0.,true)
 yard.sign_text(sign,"KARUSSELL",Vector3(0,0,-.035),.22,Color("ffd27a"),PI,true)
 bulb_row(arch,Vector3(-1.05,3.0,0),Vector3(1.05,3.0,0),11,0.)

func _stall(root: Node3D,at: Vector3,yaw: float,title: String) -> Node3D:
 var stall:=Node3D.new();stall.name="Stall";stall.position=at;stall.rotation.y=yaw;root.add_child(stall)
 var wood:=YardMesh.mat(Color("7a5a3a"),.7,0.,load("res://assets/wood.png"))
 var stripe_a:=YardMesh.mat(Color("2f6a9a"),.6);var stripe_b:=YardMesh.mat(Color("ece0c0"),.6)
 w.box(stall,Vector3(0,1.4,-1.),Vector3(3.,2.8,.1),wood,true)
 for x: float in [-1.5,1.5]:w.box(stall,Vector3(x,1.4,-.3),Vector3(.1,2.8,1.5),wood,true)
 w.box(stall,Vector3(0,.55,.35),Vector3(3.,1.1,.2),wood,true)
 for i in range(6):
  var piece:=box(stall,Vector3(-1.25+i*.5,2.95,.25),Vector3(.5,.04,1.4),stripe_a if i%2==0 else stripe_b);piece.rotation.x=.25
 var sign:=box(stall,Vector3(0,3.35,-.95),Vector3(2.9,.4,.06),YardMesh.mat(Color("1d1d1d"),.5))
 yard.sign_text(sign,title,Vector3(0,0,.04),.16,Color("ffd27a"),0.,true)
 bulb_row(stall,Vector3(-1.45,3.6,-.9),Vector3(1.45,3.6,-.9),14,.0)
 lamp(stall,Vector3(0,2.4,-.2),Color("ffcf86"),.9,4.5)
 return stall

# A proper can alley: a deep booth with a counter and ball buckets, a
# striped backdrop, two tiers of stands with can pyramids, knocked-over
# cans, plush prizes on hooks, a scalloped awning and a lit price board.
func _can_alley(root: Node3D,at: Vector3,yaw: float) -> void:
 var booth:=Node3D.new();booth.name="CanAlley";booth.position=at;booth.rotation.y=yaw;root.add_child(booth)
 var wood:=YardMesh.mat(Color("6e4e34"),.7,0.,load("res://assets/wood.png"));var dark_wood:=YardMesh.mat(Color("3e2a1e"),.75,0.,load("res://assets/wood.png"))
 var teal:=gloss(Color("1f5d63"),.5,.05);var red:=gloss(Color("a3302c"),.45,.05);var cream:=gloss(Color("ece0c0"),.5,.05);var yellow:=gloss(Color("e0b040"),.45,.05)
 var half:=2.1;var back:=-3.6
 # Floor, walls with painted panels outside, the slanted roof.
 box(booth,Vector3(0,.08,back*.5),Vector3(half*2.,.16,-back),dark_wood)
 w.box(booth,Vector3(0,1.6,back),Vector3(half*2.+.2,3.2,.12),wood,true)
 for s: float in [-1.,1.]:
  w.box(booth,Vector3(s*half,1.6,back*.5),Vector3(.12,3.2,-back),wood,true)
  for k in range(4):box(booth,Vector3(s*(half+.065),.9+k*.5,back*.5),Vector3(.01,.22,-back-.3),red if k%2==0 else cream)
  var side_text:=yard.sign_text(booth,"DOSENWERFEN",Vector3(s*(half+.075),2.75,back*.5),.34,Color("ffd27a"),s*PI*.5)
  side_text.shaded=true
 var roof:=box(booth,Vector3(0,3.3,back*.5),Vector3(half*2.+.3,.08,-back+.3),teal);roof.rotation.x=-.06
 # Striped backdrop and a star-spangled frieze.
 for k in range(14):
  box(booth,Vector3(-half+.15+k*.3,1.7,back+.07),Vector3(.3,2.9,.02),red if k%2==0 else cream)
 for k in range(9):
  var star:=Vector3(-1.6+k*.4,2.85,back+.09)
  for a in range(3):var arm:=box(booth,star,Vector3(.22,.04,.01),yellow);arm.rotation.z=a*PI/3.
 # Two tiers of stands, each with can pyramids.
 var stand_cloth:=YardMesh.mat(Color("2a2f5a"),.85)
 for tier in [[1.0,back+.75,.7,.16],[1.55,back+.3,.5,1.0]]:
  var top: float=tier[0];var z: float=tier[1];var depth: float=tier[2];var low: float=tier[3]
  box(booth,Vector3(0,top-.03,z),Vector3(half*2.-.3,.06,depth),wood)
  box(booth,Vector3(0,(top-.06+low)*.5,z+depth*.5),Vector3(half*2.-.3,top-.06-low,.02),stand_cloth)
  for x: float in [-1.4,1.4]:box(booth,Vector3(x,(top-.06)*.5+.08,z),Vector3(.06,top-.16,.06),dark_wood)
 var colours:=[Color("c0392b"),Color("2c7fb8"),Color("e0b13a"),Color("27ae60"),Color("ece6d8")]
 var groups: Array=[[],[],[],[],[]]
 var pyramids:=[[Vector3(-1.2,1.0,back+.75),3],[Vector3(0,1.0,back+.75),4],[Vector3(1.2,1.0,back+.75),3],[Vector3(-.7,1.55,back+.3),3],[Vector3(.7,1.55,back+.3),3]]
 for p in pyramids:
  var base: Vector3=p[0];var n: int=p[1]
  for level in range(n):
   for k in range(n-level):
    var x:=(k-(n-level-1)*.5)*.115
    groups[posmod(k+level*2+int(base.x*3.),5)].append(Transform3D(Basis(Vector3.UP,rng.randf()*TAU),base+Vector3(x,level*.121,0)))
 # Knocked-over cans on the floor and the counter.
 for k in range(6):
  var p:=Vector3(rng.randf_range(-1.6,1.6),.16+.056,rng.randf_range(back+1.,back+2.3))
  groups[k%5].append(Transform3D(Basis(Vector3.RIGHT,PI*.5).rotated(Vector3.UP,rng.randf()*TAU),p))
 for i in range(5):
  if not groups[i].is_empty():YardMesh.multi(booth,"Cans%d"%i,can_mesh(colours[i]),groups[i],null)
 # Counter with stripes, a price board and buckets of balls.
 w.box(booth,Vector3(0,.55,.1),Vector3(half*2.,1.1,.3),wood,true)
 for k in range(8):box(booth,Vector3(-half+.26+k*.52,.55,.256),Vector3(.26,.9,.01),red if k%2==0 else yellow)
 box(booth,Vector3(0,1.13,.05),Vector3(half*2.+.2,.06,.55),dark_wood)
 var price:=box(booth,Vector3(1.25,1.45,.24),Vector3(.9,.55,.03),YardMesh.mat(Color("1d1d1d"),.5));price.rotation.x=-.15
 var price_text:=Label3D.new();price_text.text="3 WÜRFE\n1 €";price_text.font_size=48;price_text.pixel_size=.0042;price_text.modulate=Color("f2e6c2");price_text.shaded=true;price_text.outline_size=0;price_text.double_sided=false;price_text.position=Vector3(0,0,.02);price.add_child(price_text)
 w.tube(booth,Vector3(1.25,1.16,.24),Vector3(1.25,1.2,.24),.02,dark_wood)
 var ball_m:=YardMesh.mat(Color("c8352c"),.45,.05);var ball_m2:=YardMesh.mat(Color("e8e0c8"),.5,.05)
 var ball:=SphereMesh.new();ball.radius=.045;ball.height=.09;ball.radial_segments=12;ball.rings=6
 var balls_a: Array=[];var balls_b: Array=[]
 for x: float in [-1.3,-.4]:
  var bucket:=cyl(booth,Vector3(x,1.27,.05),.14,.11,.22,YardMesh.mat(Color("2f6a9a"),.4,.4),Vector3.ZERO,18)
  var rim:=MeshInstance3D.new();var t:=TorusMesh.new();t.inner_radius=.13;t.outer_radius=.15;t.rings=18;rim.mesh=t;rim.material_override=YardMesh.mat(Color("c9cccd"),.3,.8);rim.position=Vector3(0,.11,0);bucket.add_child(rim)
  for k in range(7):
   var a:=k*2.4;var r:=.06 if k>0 else 0.
   (balls_a if k%3!=0 else balls_b).append(Transform3D(Basis.IDENTITY,Vector3(x+cos(a)*r,1.39+(.03 if k==0 else 0.),.05+sin(a)*r)))
 for k in range(3):balls_a.append(Transform3D(Basis.IDENTITY,Vector3(.25+k*.11,1.205,-.05)))
 YardMesh.multi(booth,"Balls",ball,balls_a,ball_m);YardMesh.multi(booth,"BallsWhite",ball,balls_b,ball_m2)
 # Plush prizes on hooks along the side walls.
 var bunny_scene: PackedScene=load("res://assets/arcade-v4120/prize-bunny.glb")
 for s: float in [-1.,1.]:
  w.tube(booth,Vector3(s*(half-.12),2.55,-.4),Vector3(s*(half-.12),2.55,back+.4),.015,YardMesh.mat(Color("9a9da0"),.3,.8))
  for k in range(3):
   var bunny:=bunny_scene.instantiate() as Node3D;booth.add_child(bunny);bunny.position=Vector3(s*(half-.2),2.1,-.7-k*.8);bunny.rotation.y=-s*PI*.5+rng.randf_range(-.3,.3);fit(bunny,.42)
   w.tube(booth,Vector3(s*(half-.12),2.55,-.7-k*.8),Vector3(s*(half-.2),2.48,-.7-k*.8),.006,YardMesh.mat(Color("9a9da0"),.3,.8))
 # Scalloped awning, title board, bulbs, lights.
 for i in range(8):
  var strip:=box(booth,Vector3(-half-.05+(i+.5)*(half*2.+.1)/8.,3.08,.55),Vector3((half*2.+.1)/8.,.03,1.2),teal if i%2==0 else cream);strip.rotation.x=.28
 var valance:=YardMesh.tool();var valance_b:=YardMesh.tool()
 var scallop:=YardMesh.round_poly([Vector2(-.13,0),Vector2(.13,0),Vector2(.13,-.06),Vector2(0,-.16),Vector2(-.13,-.06)],[0.,0.,.08,.1,.08],3)
 for i in range(16):YardMesh.prism(valance if i%2==0 else valance_b,scallop,-.008,.008,Transform3D(Basis.IDENTITY,Vector3(-half+.13+i*.262,2.92,1.13)))
 var va:=MeshInstance3D.new();va.mesh=YardMesh.build([[valance,teal]]);booth.add_child(va)
 var vb:=MeshInstance3D.new();vb.mesh=YardMesh.build([[valance_b,cream]]);booth.add_child(vb)
 var title:=box(booth,Vector3(0,3.6,.3),Vector3(3.6,.5,.08),YardMesh.mat(Color("1d1d1d"),.5))
 yard.sign_text(title,"DOSENWERFEN · 3 BÄLLE 1 €",Vector3(0,0,.045),.2,Color("ffd27a"),0.,true)
 bulb_row(booth,Vector3(-1.75,3.92,.3),Vector3(1.75,3.92,.3),18,0.)
 bulb_row(booth,Vector3(-half,2.95,1.15),Vector3(half,2.95,1.15),16,.06)
 lamp(booth,Vector3(0,2.6,back+1.4),Color("ffd9a0"),1.6,5.)
 var spot:=SpotLight3D.new();spot.position=Vector3(0,2.9,-.3);spot.basis=Basis.looking_at(Vector3(0,-.55,-1.).normalized(),Vector3.UP);spot.light_color=Color("ffe2b0");spot.light_energy=3.;spot.spot_range=6.;spot.spot_angle=34.;spot.shadow_enabled=false;booth.add_child(spot)
 yard.solid(booth,Vector3(0,1.6,back*.5),Vector3(half*2.,3.2,-back))

# Dodgem pavilion: a raised steel floor fenced by a rubber bumper rail, a
# ceiling grid the cars draw power from, columns, fascia boards ringed with
# bulbs, a big lit sign, a chequered back wall, a cash booth and six cars.
static func dodgem_mesh() -> ArrayMesh:
 if cache.has("dodgem"):return cache.dodgem
 var paint:=YardMesh.tool();var chrome:=YardMesh.tool();var seat:=YardMesh.tool();var dark:=YardMesh.tool();var lamp_st:=YardMesh.tool()
 var side:=xf_side()
 YardMesh.prism(paint,YardMesh.round_poly([Vector2(-.85,.2),Vector2(.9,.2),Vector2(.86,.56),Vector2(-.85,.56)],[.08,.12,.22,.08],5),-.52,.52,side)
 YardMesh.prism(paint,YardMesh.round_poly([Vector2(.2,.5),Vector2(.88,.5),Vector2(.8,.84),Vector2(.32,.88)],[0.,.12,.22,.15],5),-.46,.46,side)
 YardMesh.prism(paint,YardMesh.round_poly([Vector2(-.88,.5),Vector2(-.42,.5),Vector2(-.5,1.12),Vector2(-.86,1.22)],[0.,0.,.18,.14],5),-.5,.5,side)
 obox(seat,Vector3(0,.62,-.2),Vector3(.78,.12,.45))
 obox(seat,Vector3(0,.88,-.44),Vector3(.78,.48,.1),Basis(Vector3.RIGHT,-.12))
 for s: float in [-1.,1.]:obox(chrome,Vector3(s*.525,.5,.02),Vector3(.012,.04,1.6))
 YardMesh.tube(chrome,Vector3(0,.82,.5),Vector3(0,.98,.36),.02,8)
 YardMesh.tube(dark,Vector3(0,.2,-.78),Vector3(0,1.6,-.78),.03,8)
 for k in range(7):
  var y:=1.25+k*.05;YardMesh.tube(chrome,Vector3(.05,y,-.78),Vector3(-.05,y+.025,-.78),.012,6)
 YardMesh.ellipsoid(lamp_st,Vector3(0,.72,.89),Vector3(.09,.06,.03))
 var mesh:=YardMesh.build([[paint,YardMesh.mat(Color("ffffff"),.18,.55)],[chrome,YardMesh.mat(Color("cfd2d3"),.15,.95)],[seat,YardMesh.mat(Color("1d1a1a"),.6,.1)],[dark,YardMesh.mat(Color("2a2b2c"),.4,.6)],[lamp_st,YardMesh.glow(Color("ffe6a8"),1.2)]])
 cache.dodgem=mesh;return mesh

func _dodgems(root: Node3D) -> void:
 var rink:=Node3D.new();rink.name="Dodgems";rink.position=Vector3(-23.,0,-101.);root.add_child(rink)
 var hx:=7.;var hz:=10.;var roof_y:=4.6
 var steel:=YardMesh.mat(Color("2c3a4a"),.45,.6);var gold:=YardMesh.mat(Color("d9b04a"),.3,.8)
 var red:=gloss(Color("a3262c"),.45,.1);var yellow:=gloss(Color("e6b23a"),.45,.1);var blue:=gloss(Color("1f3f7a"),.45,.1)
 # Floor and the outer walkway.
 box(rink,Vector3(0,.075,0),Vector3(hx*2.,.15,hz*2.),YardMesh.pbr("metal_plate",Color("7a7d80"),.6,.35),true)
 box(rink,Vector3(0,.152,0),Vector3(hx*2.-1.8,.004,hz*2.-1.8),YardMesh.mat(Color("4a4d50"),.25,.8))
 # Rubber bumper rail round the track, a gap at the front.
 var rubber:=YardMesh.mat(Color("141414"),.8);var stripe_m:=YardMesh.mat(Color("d6a62e"),.6)
 var ix:=hx-.9;var iz:=hz-.9
 for spec in [[Vector3(0,0,-iz),Vector3(ix*2.,0,0)],[Vector3(-ix,0,0),Vector3(0,0,iz*2.)],[Vector3(ix,0,0),Vector3(0,0,iz*2.)],[Vector3(-ix*.5-.6,0,iz),Vector3(ix-1.2,0,0)],[Vector3(ix*.5+.6,0,iz),Vector3(ix-1.2,0,0)]]:
  var c: Vector3=spec[0];var span: Vector3=spec[1]
  var size:=Vector3(maxf(span.x,.3),.4,maxf(span.z,.3))
  box(rink,c+Vector3(0,.35,0),size,rubber);box(rink,c+Vector3(0,.56,0),size+Vector3(.02,-.38,.02),stripe_m)
  yard.solid(rink,c+Vector3(0,.5,0),Vector3(size.x,1.,size.z))
 # Columns with gold collars and knee braces.
 var posts:=[]
 for x: float in [-hx,hx]:
  for z: float in [-hz,-hz/3.,hz/3.,hz]:posts.append(Vector3(x,0,z))
 for p: Vector3 in posts:
  cyl(rink,p+Vector3(0,roof_y*.5,0),.16,.18,roof_y,blue,Vector3.ZERO,16);yard.solid(rink,p+Vector3(0,roof_y*.5,0),Vector3(.36,roof_y,.36))
  for y: float in [.3,roof_y-.3]:cyl(rink,p+Vector3(0,y,0),.21,.21,.1,gold,Vector3.ZERO,16)
  var inward:=Vector3(-signf(p.x),0,0)
  w.tube(rink,p+Vector3(0,roof_y-.9,0),p+inward*.9+Vector3(0,roof_y-.05,0),.04,steel)
 # Ceiling grid and roof above it.
 box(rink,Vector3(0,roof_y,0),Vector3(hx*2.+.4,.1,hz*2.+.4),YardMesh.pbr("metal_grate_rusty",Color("6e665c"),.8,.6))
 box(rink,Vector3(0,roof_y+.75,0),Vector3(hx*2.+.8,.12,hz*2.+.8),YardMesh.pbr("corrugated_iron_02",Color("6f6f6a"),.6,.5))
 # Fascia boards on all sides, a bulb row along each.
 for spec in [[Vector3(0,0,hz+.25),Vector3(hx*2.+.8,0,0),0.],[Vector3(0,0,-hz-.25),Vector3(hx*2.+.8,0,0),PI],[Vector3(hx+.25,0,0),Vector3(0,0,hz*2.+.8),PI*.5],[Vector3(-hx-.25,0,0),Vector3(0,0,hz*2.+.8),-PI*.5]]:
  var c: Vector3=spec[0];var span: Vector3=spec[1]
  var size:=Vector3(maxf(span.x,.08),.8,maxf(span.z,.08))
  box(rink,c+Vector3(0,roof_y+.35,0),size,red)
  box(rink,c+Vector3(0,roof_y+.02,0),size+Vector3(.02,-.72,.02),yellow);box(rink,c+Vector3(0,roof_y+.7,0),size+Vector3(.02,-.72,.02),yellow)
  var along:=span.normalized();var n:=Vector3(signf(c.x),0,signf(c.z))
  bulb_row(rink,c-along*(span.length()*.5-.2)+n*.06+Vector3(0,roof_y+.36,0),c+along*(span.length()*.5-.2)+n*.06+Vector3(0,roof_y+.36,0),int(span.length()*1.6),0.)
 # The big sign over the entrance.
 var sign:=Node3D.new();sign.position=Vector3(0,roof_y+.8,hz+.35);rink.add_child(sign)
 box(sign,Vector3(0,.8,0),Vector3(10.,1.6,.12),blue)
 for y: float in [.02,1.58]:box(sign,Vector3(0,y,.07),Vector3(10.,.06,.02),gold)
 var neon:=YardMesh.glow(Color("ffd27a"),3.2)
 var letters:=w.venue.text(sign,"AUTOSCOOTER",Vector3(0,.78,.08),1.,Color("ffd27a"));letters.material_override=neon;(letters.mesh as TextMesh).depth=.06
 bulb_row(sign,Vector3(-4.8,1.45,.09),Vector3(4.8,1.45,.09),40,0.);bulb_row(sign,Vector3(-4.8,.15,.09),Vector3(4.8,.15,.09),40,0.)
 for x: float in [-4.6,4.6]:
  for a in range(4):var ray:=box(sign,Vector3(x,.8,.09),Vector3(.5,.05,.02),yellow);ray.rotation.z=a*PI*.25
 # Chequered back wall with painted panels either side.
 w.box(rink,Vector3(0,1.6,-hz-.05),Vector3(hx*2.,3.,.1),blue,true)
 for i in range(10):
  for j in range(4):
   if (i+j)%2==0:box(rink,Vector3(-2.25+i*.5,1.+j*.5,-hz+.01),Vector3(.5,.5,.01),YardMesh.mat(Color("e8e4d8"),.6))
   else:box(rink,Vector3(-2.25+i*.5,1.+j*.5,-hz+.01),Vector3(.5,.5,.01),YardMesh.mat(Color("151515"),.6))
 for s: float in [-1.,1.]:
  for k in range(3):box(rink,Vector3(s*(3.6+k*1.1),1.6,-hz+.01),Vector3(.8,2.4,.01),red if k%2==0 else yellow)
 # Cash booth at the front corner.
 var kiosk:=Node3D.new();kiosk.position=Vector3(-hx-1.6,0,hz-1.);rink.add_child(kiosk)
 w.box(kiosk,Vector3(0,1.2,0),Vector3(1.5,2.4,1.5),red,true)
 box(kiosk,Vector3(0,1.45,.76),Vector3(1.,.7,.02),tinted_glass(.4))
 box(kiosk,Vector3(0,2.5,0),Vector3(1.8,.12,1.8),yellow)
 var kasse:=box(kiosk,Vector3(0,2.2,.77),Vector3(1.,.3,.02),YardMesh.mat(Color("1d1d1d"),.5))
 yard.sign_text(kasse,"KASSE",Vector3(0,0,.015),.16,Color("ffd27a"),0.,true)
 lamp(kiosk,Vector3(0,1.6,0),Color("ffcf86"),.6,3.)
 # The cars, stopped where they were.
 var colours:=["c0392b","2980b9","f1c40f","27ae60","8e44ad","e67e22"]
 var car_mesh:=dodgem_mesh()
 var bumper:=TorusMesh.new();bumper.inner_radius=.62;bumper.outer_radius=.78;bumper.rings=32;bumper.ring_segments=10
 for k in range(6):
  var car:=Node3D.new();car.name="Dodgem";rink.add_child(car)
  # 5.9.8: fixed spots at least 4.8 m apart; random ones let cars overlap.
  # The rng still advances so everything built after keeps its old layout.
  rng.randf_range(-4.6,4.6);rng.randf_range(-7.4,7.4);rng.randf()
  var spot: Vector3=DODGEM_SPOTS[k];car.position=Vector3(spot.x,.15,spot.y);car.rotation.y=spot.z
  var body:=MeshInstance3D.new();body.mesh=car_mesh;body.set_surface_override_material(0,gloss(Color(colours[k]).darkened(.15),.18,.5));car.add_child(body)
  var ring:=MeshInstance3D.new();ring.mesh=bumper;ring.material_override=rubber;ring.scale=Vector3(.85,1.4,1.3);ring.position.y=.22;car.add_child(ring)
  var wheel_ring:=MeshInstance3D.new();var t:=TorusMesh.new();t.inner_radius=.13;t.outer_radius=.16;t.rings=20;wheel_ring.mesh=t;wheel_ring.material_override=rubber;wheel_ring.position=Vector3(0,1.0,.33);wheel_ring.rotation.x=PI*.5-.6;car.add_child(wheel_ring)
  w.tube(car,Vector3(0,1.6,-.78),Vector3(0,roof_y-.2,-.78),.018,YardMesh.mat(Color("888888"),.4,.8))
  box(car,Vector3(0,roof_y-.18,-.78),Vector3(.08,.06,.2),YardMesh.mat(Color("3a3a3a"),.4,.6))
  var num:=yard.sign_text(car,str(k+1),Vector3(0,.95,-.885),.22,Color("f2f2ea"),PI);num.shaded=true
  scooters.append(car);scooter_homes.append(car.transform)
  yard.solid(car,Vector3(0,.5,0),Vector3(1.4,1.,2.2))
 lamp(rink,Vector3(0,3.9,0),Color("c8d8ff"),1.4,13.,2.1)
 # Work lights under the grid: warm panels and the light they throw.
 var panel_m:=YardMesh.glow(Color("ffe3b0"),2.6)
 for x: float in [-3.5,3.5]:
  for z: float in [-6.,0.,6.]:
   box(rink,Vector3(x,roof_y-.08,z),Vector3(1.2,.05,.25),panel_m).cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
   lamp(rink,Vector3(x,roof_y-.4,z),Color("ffdcaa"),1.1,7.5)
 for spec in [[Vector3(-3.,4.4,-4.),Color("ffd9b0")],[Vector3(3.,4.4,4.),Color("ffe7c8")]]:
  var spot:=SpotLight3D.new();spot.position=spec[0];spot.rotation.x=-PI*.5;spot.light_color=spec[1];spot.light_energy=2.2;spot.spot_range=6.;spot.spot_angle=40.;spot.shadow_enabled=false;rink.add_child(spot)

# ---------------------------------------------------------------- car park
func _car_park() -> void:
 var root:=Node3D.new();root.name="CarPark";add_child(root)
 var concrete:=YardMesh.pbr("concrete_wall_006",Color("8a8780"),.25)
 var x0:=-52.;var x1:=-18.;var z0:=-166.;var z1:=-124.;var top:=3.2
 # Columns on a grid, the upper deck with a hole over the ramp, parapets.
 for x: float in [-51.,-43.,-35.,-27.]:
  for z: float in [-125.,-133.,-141.,-149.,-157.,-165.]:
   w.box(root,Vector3(x,top*.5,z),Vector3(.5,top,.5),concrete,true)
 for z: float in [-153.,-159.,-165.]:w.box(root,Vector3(-19.,top*.5,z),Vector3(.5,top,.5),concrete,true)
 box(root,Vector3((x0-24.)*.5,top-.175,(z0+z1)*.5),Vector3(-24.-x0,.35,z1-z0),concrete,true)
 box(root,Vector3(-21.,top-.175,(z0-150.)*.5),Vector3(6.,.35,-150.-z0),concrete,true)
 for spec in [[Vector3((x0+x1)*.5,top+.55,z0),Vector3(x1-x0,1.1,.25)],[Vector3(x0,top+.55,(z0+z1)*.5),Vector3(.25,1.1,z1-z0)],[Vector3((x0-24.)*.5,top+.55,z1),Vector3(-24.-x0,1.1,.25)],[Vector3(x1,top+.55,(z0-150.)*.5),Vector3(.25,1.1,-150.-z0)],[Vector3(-24.,top+.55,(z1-150.)*.5),Vector3(.25,1.1,z1+150.)]]:
  w.box(root,spec[0],spec[1],concrete,true)
 # Lower level: low walls on three sides; entrance on the north.
 for spec in [[Vector3((x0+x1)*.5,.55,z0),Vector3(x1-x0,1.1,.25)],[Vector3(x0,.55,(z0+z1)*.5),Vector3(.25,1.1,z1-z0)],[Vector3(x1,.55,(z0-150.)*.5),Vector3(.25,1.1,-150.-z0)]]:
  w.box(root,spec[0],spec[1],concrete,true)
 # Ramp up along the east side.
 var a:=Vector3(-21.,0,-124.);var b:=Vector3(-21.,top,-150.)
 var d:=b-a;var basis:=Basis.looking_at(-d.normalized(),Vector3.UP)
 var ramp:=MeshInstance3D.new();var rb:=BoxMesh.new();rb.size=Vector3(5.6,.3,d.length());ramp.mesh=rb;ramp.material_override=concrete;ramp.basis=basis;ramp.position=(a+b)*.5-basis.y*.15;root.add_child(ramp)
 yard.solid(root,ramp.position,rb.size,basis)
 for side: float in [-1.,1.]:yard.solid(root,(a+b)*.5+Vector3(side*2.9,.8,0),Vector3(.15,1.6,d.length()),basis)
 # Paint, signs, lights. The upper level under the open sky.
 var line:=YardMesh.mat(Color("c9c6b6"),.85,0.,load("res://assets/paint.png"))
 for level: float in [0.,top]:
  for x: float in [-47.,-39.,-31.]:
   for i in range(8):box(root,Vector3(x,level+.004,-163.+i*2.6),Vector3(4.8,.006,.1),line)
 for z: float in [-125.,-141.,-157.]:
  for x: float in [-51.,-35.]:
   yard.sign_text(root,"P1" if z>-140. else "P2",Vector3(x,1.8,z+.26),.3,Color("f2f2ea"),0.,true)
 yard.sign_text(root,"AUSFAHRT  →",Vector3(-30.,2.6,-124.3),.3,Color("8fe08f"),0.,true)
 var tube_on:=YardMesh.glow(Color("dfe8ff"),2.4);var tube_dead:=YardMesh.mat(Color("3a3a3a"),.5);var housing:=YardMesh.mat(Color("8d9091"),.45,.5)
 var k:=0
 for x: float in [-47.,-39.,-31.]:
  for z: float in [-129.,-145.,-161.]:
   var dead:=k==2 or k==6
   # 5.9.8: a housing screwed to the deck; the bare tube looked like a floating bar.
   box(root,Vector3(x,top-.41,z),Vector3(.32,.12,1.62),housing)
   box(root,Vector3(x,top-.485,z),Vector3(.22,.03,1.44),tube_dead if dead else tube_on).cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
   if not dead:lamp(root,Vector3(x,top-.6,z),Color("dfe8ff"),.9,7.,4.1 if k==4 else 0.)
   k+=1
 var exit_m:=YardMesh.glow(Color("2fcf6a"),2.)
 w.box(root,Vector3(-50.,1.6,-163.5),Vector3(3.,3.2,4.),concrete,true)
 box(root,Vector3(-48.48,2.4,-163.5),Vector3(.04,.22,.5),exit_m)
 for p: Vector3 in [Vector3(-46.,top,-130.),Vector3(-30.,top,-160.)]:
  w.tube(root,p,p+Vector3.UP*5.,.08,YardMesh.mat(Color("3a3d40"),.5,.6))
  var spot:=SpotLight3D.new();spot.position=p+Vector3(0,5.,0);spot.rotation.x=-PI*.5;spot.light_color=Color("ffb14e");spot.light_energy=3.;spot.spot_range=12.;spot.spot_angle=70.;spot.shadow_enabled=false;root.add_child(spot)
  box(root,p+Vector3(0,5.05,0),Vector3(.5,.1,.3),YardMesh.glow(Color("ffb24a"),4.))
 # Parked cars on both levels.
 for spec in [["sedan",Vector3(-47.,0,-155.2),"5a5f66"],["hatch",Vector3(-39.,0,-134.4),"7a2a2a"],["van",Vector3(-31.,0,-160.4),"c9c4b4"],["sedan",Vector3(-39.,top,-147.4),"2e3f5a"],["hatch",Vector3(-47.,top,-131.8),"5b6b4f"],["sedan",Vector3(-31.,top,-139.6),"8c7a5a"]]:
  var car:=yard.lot._car(spec[0],spec[1],PI*.5,spec[2]);car.reparent(root);garage_cars.append(car)
 var covered:=yard.model(root,"covered_car",Vector3(-39.,0,-160.4),PI*.5);yard.solid(covered,Vector3(0,.75,-.03),Vector3(1.85,1.5,4.4));garage_cars.append(covered)

# ---------------------------------------------------------------- wayfinding (5.9.7)
# Neon signs that lead from the lot to the fairground, a neon arch over its
# entrance, a DEAD END sign at the south end of platform 1 and ground behind it.
func _neon_sign(at: Vector3,arrow: String,words: String,color: Color,height:=3.) -> void:
 var root:=Node3D.new();root.name="NeonSign";root.position=at;add_child(root)
 var pole:=YardMesh.mat(Color("2c2f31"),.5,.6)
 w.tube(root,Vector3.ZERO,Vector3(0,height+.95,0),.07,pole);yard.solid(root,Vector3(0,1.5,0),Vector3(.24,3.,.24))
 var width:=maxf(2.6,words.length()*.3+.8)
 box(root,Vector3(0,height+.4,0),Vector3(width,1.05,.12),YardMesh.mat(Color("101114"),.6,.3))
 var glow:=YardMesh.glow(color,5.5);var frame:=YardMesh.glow(Color("39e6ff"),3.5)
 for side: float in [-1.,1.]:
  var face:=Node3D.new();face.position=Vector3(0,height+.4,side*.07);face.rotation.y=0. if side>0 else PI;root.add_child(face)
  # The north face (seen walking towards the fairground) carries the arrow.
  var t:=w.venue.text(face,words,Vector3(0,.16 if side>0 else 0.,0),.36,color);t.material_override=glow;(t.mesh as TextMesh).depth=.03
  if side>0:var a:=w.venue.text(face,arrow,Vector3(0,-.27,0),.42,color);a.material_override=glow;(a.mesh as TextMesh).depth=.03
  var c:=[Vector3(-width*.5+.08,.45,.03),Vector3(width*.5-.08,.45,.03),Vector3(width*.5-.08,-.45,.03),Vector3(-width*.5+.08,-.45,.03)]
  for k in range(4):w.tube(face,c[k],c[(k+1)%4],.025,frame)
 var spill:=OmniLight3D.new();spill.position=Vector3(0,height,0);spill.light_color=color;spill.light_energy=1.6;spill.omni_range=8.;spill.shadow_enabled=false;root.add_child(spill)

func _wayfinding() -> void:
 # Pointing south (towards the fairground) along the lot's three walkways.
 var pink:=Color("ff4fb0")
 _neon_sign(Vector3(-22.5,0,-2.),"↑","RUMMELPLATZ",pink)
 _neon_sign(Vector3(-16.6,0,-40.),"↑","AUTOSCOOTER",pink)
 # A neon arch over the fairground entrance.
 var arch:=Node3D.new();arch.name="FairgroundArch";arch.position=Vector3(-48.5,0,-85.);add_child(arch)
 var red:=gloss(Color("8e1f2a"),.45,.1);var gold:=YardMesh.mat(Color("d9b04a"),.3,.8)
 for x: float in [-4.6,4.6]:
  cyl(arch,Vector3(x,2.3,0),.14,.17,4.6,red,Vector3.ZERO,16);yard.solid(arch,Vector3(x,1.5,0),Vector3(.34,3.,.34))
  for y: float in [.3,4.5]:cyl(arch,Vector3(x,y,0),.22,.22,.12,gold,Vector3.ZERO,16)
 box(arch,Vector3(0,5.05,0),Vector3(10.2,1.25,.16),YardMesh.mat(Color("15121a"),.6,.3))
 var neon:=YardMesh.glow(Color("ff4fb0"),6.);var cyan:=YardMesh.glow(Color("39e6ff"),4.)
 for side: float in [-1.,1.]:
  var face:=Node3D.new();face.position=Vector3(0,5.05,side*.09);face.rotation.y=0. if side>0 else PI;arch.add_child(face)
  var t:=w.venue.text(face,"RUMMELPLATZ",Vector3(0,.06,0),.85,Color("ff4fb0"));t.material_override=neon;(t.mesh as TextMesh).depth=.05
  var c:=[Vector3(-4.95,.55,.03),Vector3(4.95,.55,.03),Vector3(4.95,-.55,.03),Vector3(-4.95,-.55,.03)]
  for k in range(4):w.tube(face,c[k],c[(k+1)%4],.035,cyan)
  bulb_row(face,Vector3(-4.8,.72,.02),Vector3(4.8,.72,.02),36,0.)
 for z: float in [-1.,1.]:
  var l:=OmniLight3D.new();l.position=Vector3(0,4.2,z*1.2);l.light_color=Color("ff7ac0");l.light_energy=2.;l.omni_range=10.;l.shadow_enabled=false;arch.add_child(l)
 # DEAD END at the south end of platform 1.
 var end:=Node3D.new();end.name="DeadEnd";end.position=Vector3(-59.2,HappylandYard.PLATFORM_TOP,-81.2);add_child(end)
 var post:=YardMesh.mat(Color("6d7072"),.4,.7)
 for x: float in [-.9,.9]:w.tube(end,Vector3(x,0,0),Vector3(x,2.3,0),.04,post)
 var board:=box(end,Vector3(0,2.05,0),Vector3(2.2,.7,.04),YardMesh.mat(Color("e0b432"),.6,.1,load("res://assets/paint.png")))
 for side: float in [-1.,1.]:
  var label:=yard.sign_text(board,"DEAD END",Vector3(0,0,side*.025),.34,Color("141414"),0. if side>0 else PI);label.shaded=true
 for k in range(6):box(end,Vector3(-1.25+k*.5,.85,.02),Vector3(.5,.22,.05),YardMesh.mat(Color("c42a20") if k%2==0 else Color("ece8dc"),.6))
 box(end,Vector3(0,2.52,.12),Vector3(.3,.06,.12),YardMesh.glow(Color("fff0c8"),3.))
 var spot:=SpotLight3D.new();spot.position=Vector3(0,2.5,.25);spot.basis=Basis.looking_at(Vector3(0,-1.,-.5).normalized(),Vector3.UP);spot.light_color=Color("ffe2a8");spot.light_energy=2.;spot.spot_range=4.;spot.spot_angle=50.;spot.shadow_enabled=false;end.add_child(spot)
 # Ground south of the platform, between the tracks and the fairground fence.
 yard.slab(self,Vector3((HappylandYard.EDGE_X-55.)*.5,-.18,(HappylandYard.SOUTH+HappylandYard.PLATFORM_SOUTH)*.5),Vector3(-55.-HappylandYard.EDGE_X+.2,.3,HappylandYard.PLATFORM_SOUTH-HappylandYard.SOUTH+.2),yard.grass,false).name="SouthVerge"

# ---------------------------------------------------------------- anomalies
func configure(id: String) -> void:
 anomaly=id
 bus_display.text=BUS_TEXT_WRONG if id=="yard_bus_display" else BUS_TEXT
 dolls[2].visible=id!="yard_bus_doll"
 camper_light.visible=id!="yard_camper_dark"
 for win: Node in find_children("*","MeshInstance3D",true,false):
  if win.has_meta("curtain"):(win.material_override as ShaderMaterial).set_shader_parameter("energy",.04 if id=="yard_camper_dark" else 2.2)
 var turned:=horses[5]
 turned.rotation.y=float(turned.get_meta("yaw"))+(PI if id=="yard_carousel_horse" else 0.)
 for i in range(scooters.size()):scooters[i].transform=scooter_homes[i]
 if id=="yard_scooter":scooters[1].position=Vector3(-4.8,.15,8.2);scooters[1].rotation.y+=1.3
 prizes[6].visible=id!="yard_prize"
 counter_light.visible=id=="yard_counter"
 counter_glow.emission_enabled=id=="yard_counter";counter_glow.emission=Color("ffe2a8");counter_glow.emission_energy_multiplier=1.2
 for label in price_labels:label.text=PRICES_WRONG if id=="yard_fuel_price" else PRICES
 garage_cars[3].visible=id!="yard_garage_car"
 for l in bridge_lights:l.visible=id!="yard_bridge_light"
 bridge_tubes.emission_energy_multiplier=0. if id=="yard_bridge_light" else 2.6

func tick(delta: float,active: bool) -> void:
 if not active:return
 clock+=delta
 var spinner: Node3D=carousel.get_node("Spinner");spinner.rotation.y=clock*.25
 for horse in horses+inner_horses:horse.position.y=.5+.22*sin(clock*1.6+float(horse.get_meta("phase")))
 var blink:=1. if fmod(clock,1.1)<.55 else 0.
 for h in hazards:h.emission_energy_multiplier=4.*blink
 for f in flicker:
  var rate: float=f.rate
  var on:=1. if sin(clock*rate)+sin(clock*rate*2.3+1.1)+.4*sin(clock*rate*7.)>-.6 else .05
  if f.has("light"):(f.light as Light3D).light_energy=float(f.base)*on
  elif f.has("label_pair"):
   for label in price_labels:label.modulate=Color(1.6,1.2,.4,1.)*on
 if anomaly=="yard_bridge_light":
  for l in bridge_lights:l.light_energy=0.

func snapshot() -> Dictionary:
 return {"horses":horses.size(),"scooters":scooters.size(),"prizes":prizes.size(),"dolls":dolls.size(),"garage_cars":garage_cars.size(),"bridge_lights":bridge_lights.size()}