class_name YardExpansion
extends Node3D

# 5.9.5: the brutal-mode yard grows. North: a small station building you can
# walk into and a petrol station at the closed entry road. Across the tracks:
# a footbridge to a second platform. South of the Ferris wheel: a broken-down
# school-trip coach and a camper with its light on, an abandoned fairground
# (carousel, lottery stall, can alley, dodgems) under strings of bulbs, and
# a two-storey car park.
const IDS:=["yard_bus_display","yard_bus_doll","yard_camper_dark","yard_carousel_horse","yard_scooter","yard_prize","yard_counter","yard_fuel_price","yard_garage_car","yard_bridge_light"]
const BUS_TEXT:="Klassenfahrt Happyland"
const BUS_TEXT_WRONG:="Klassenfahrt · Nicht aussteigen"
const PRICES:="SUPER  1,79\nDIESEL 1,69"
const PRICES_WRONG:="SUPER  1,97\nDIESEL 1,69"
const CAROUSEL:=Vector3(-42.,0,-101.)
const HORSES:=12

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
 _station_building();_petrol_station();_footbridge();_bus();_camper();_fairground();_car_park()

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
 var plan:=Label3D.new();plan.text="FAHRPLAN  ·  Happyland\n\nRB 13  Sonderfahrt   —   Durchfahrt\nRB 13  Sonderfahrt   —   Durchfahrt\nRB 13  Sonderfahrt   —   Durchfahrt\n\nKein Halt bis auf Weiteres.";plan.font_size=36;plan.pixel_size=.0042;plan.modulate=Color("1d1d1d");plan.outline_size=0;plan.shaded=true;plan.double_sided=false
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
  var label:=Label3D.new();label.text=PRICES;label.font_size=64;label.pixel_size=.006;label.modulate=Color(1.6,1.2,.4);label.shaded=false;label.outline_size=0;label.double_sided=false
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

# ---------------------------------------------------------------- coach and camper
func _bus() -> void:
 var root:=Node3D.new();root.name="SchoolTripCoach";root.position=Vector3(-36.,0,-76.);root.rotation.y=PI*.5;add_child(root)
 var body:=Node3D.new();body.rotation.z=-.025;root.add_child(body)
 var paint: Material=w.graphics.patina(Color("d9cfae"),.35)
 var stripe:=YardMesh.mat(Color("2b6f8c"),.5,.2)
 var dark:=YardMesh.mat(Color("16181a"),.6,.3)
 var length:=12.;var width:=2.5;var half:=length*.5
 # Hollow lower body, the floor inside, window band, roof.
 box(body,Vector3(0,.62,0),Vector3(width,.55,length),dark)
 for s: float in [-1.,1.]:box(body,Vector3(s*width*.5,1.2,0),Vector3(.08,.9,length),paint)
 box(body,Vector3(0,1.2,-half),Vector3(width,.9,.08),paint);box(body,Vector3(0,1.2,half),Vector3(width,.9,.08),paint)
 for s: float in [-1.,1.]:box(body,Vector3(s*(width*.5+.005),1.25,0),Vector3(.02,.18,length),stripe)
 box(body,Vector3(0,.95,0),Vector3(width-.16,.05,length-.2),YardMesh.mat(Color("3a3f44"),.8))
 box(body,Vector3(0,3.,0),Vector3(width,.3,length),paint)
 for s: float in [-1.,1.]:
  box(body,Vector3(s*width*.5,2.15,0),Vector3(.03,1.0,length-.3),glass_mat(.22))
  var z:=-half+.2
  while z<half:box(body,Vector3(s*width*.5,2.15,z),Vector3(.1,1.,.12),paint);z+=1.6
 box(body,Vector3(0,2.05,half),Vector3(width-.1,1.25,.04),glass_mat(.28))
 box(body,Vector3(0,2.15,-half),Vector3(width-.1,.9,.04),glass_mat(.3))
 # Destination display, headlights, the hazard lights still blinking.
 box(body,Vector3(0,2.83,half+.03),Vector3(1.9,.26,.05),YardMesh.mat(Color("0a0a0a"),.4))
 bus_display=Label3D.new();bus_display.text=BUS_TEXT;bus_display.font_size=44;bus_display.pixel_size=.0042;bus_display.modulate=Color(1.6,.8,.2);bus_display.shaded=false;bus_display.outline_size=0;bus_display.double_sided=false
 bus_display.position=Vector3(0,2.83,half+.06);body.add_child(bus_display)
 for x: float in [-.95,.95]:
  box(body,Vector3(x,.95,half+.04),Vector3(.35,.18,.04),YardMesh.mat(Color("c9c9bf"),.2,.3))
  for e: float in [-1.,1.]:
   var h:=YardMesh.glow(Color("ff9a1a"),4.);hazards.append(h)
   box(body,Vector3(x*1.18,1.25,e*(half+.03)),Vector3(.12,.12,.04),h)
 # Seats with dolls in some of them, rucksacks on the floor and the seats.
 var seat_mesh:=YardTrain._seat()
 var seats: Array=[];var spots: Array=[]
 for r in range(10):
  for x: float in [-.85,-.4,.4,.85]:
   var t:=Transform3D(Basis(Vector3.UP,0.),Vector3(x,.97,-half+1.6+r*.95));seats.append(t);spots.append(t)
 YardMesh.multi(body,"CoachSeats",seat_mesh,seats,null)
 var bunny_scene: PackedScene=load("res://assets/arcade-v4120/prize-bunny.glb")
 for k in range(7):
  var spot: Transform3D=spots.pop_at(rng.randi_range(0,spots.size()-1))
  var doll:=bunny_scene.instantiate() as Node3D;body.add_child(doll);doll.position=spot.origin+Vector3(0,.5,.05);doll.rotation.y=rng.randf_range(-.4,.4)
  fit(doll,.5);dolls.append(doll)
 var bag_colors:=["c0392b","2980b9","f1c40f","8e44ad","27ae60"]
 for k in range(6):
  var spot: Transform3D=spots.pop_at(rng.randi_range(0,spots.size()-1))
  var bag:=box(body,spot.origin+Vector3(0,.68,.02),Vector3(.3,.38,.2),YardMesh.mat(Color(bag_colors[k%5]).darkened(.3),.85))
  bag.rotation=Vector3(rng.randf_range(-.2,.2),rng.randf_range(-.6,.6),rng.randf_range(-.15,.15))
 lamp(body,Vector3(0,2.6,0),Color("9fb8ff"),.6,6.,1.9)
 # Wheels, one flat; a warning triangle behind.
 for z: float in [-half+2.,half-2.6]:
  for s: float in [-1.,1.]:
   var wheel:=MeshInstance3D.new();var c:=CylinderMesh.new();c.top_radius=.52;c.bottom_radius=.52;c.height=.3;c.radial_segments=20;wheel.mesh=c;wheel.material_override=YardMesh.mat(Color("121212"),.85)
   wheel.rotation.z=PI*.5;wheel.position=Vector3(s*(width*.5-.1),.5,z);root.add_child(wheel)
   if s>0 and z>0:wheel.scale=Vector3(1,1,.7);wheel.position.y=.4
 var tri:=Node3D.new();tri.position=Vector3(0,0,-half-6.);root.add_child(tri)
 var red:=YardMesh.glow(Color("d0281c"),.6)
 for k in range(3):
  var a:=TAU*k/3.+PI*.5;var b:=TAU*(k+1)/3.+PI*.5
  w.tube(tri,Vector3(cos(a)*.3,.32+sin(a)*.3,0),Vector3(cos(b)*.3,.32+sin(b)*.3,0),.025,red)
 yard.solid(root,Vector3(0,1.6,0),Vector3(width+.1,3.2,length+.1))

func _camper() -> void:
 var root:=Node3D.new();root.name="Camper";root.position=Vector3(-21.5,0,-76.);root.rotation.y=-PI*.5;add_child(root)
 var paint: Material=w.graphics.patina(Color("e0ddd2"),.3)
 var brown:=YardMesh.mat(Color("6b4a2e"),.6)
 var length:=7.;var width:=2.3;var half:=length*.5
 w.box(root,Vector3(0,1.75,-.4),Vector3(width,2.4,length-.8),paint)
 w.box(root,Vector3(0,1.1,half-.45),Vector3(width-.1,1.3,.9),paint)
 w.box(root,Vector3(0,2.6,half-.6),Vector3(width,.7,1.4),paint)
 box(root,Vector3(0,1.75,half-.02),Vector3(width-.3,.5,.04),YardMesh.mat(Color("0e1214"),.05,.6))
 for s: float in [-1.,1.]:box(root,Vector3(s*(width*.5+.005),1.15,-.4),Vector3(.02,.2,length-.9),brown)
 # Lit windows with drawn curtains; a figure stands behind one of them.
 camper_glow=YardMesh.glow(Color("ffb35a"),2.2)
 var curtain_shader:=Shader.new();curtain_shader.code="shader_type spatial;render_mode unshaded,cull_disabled;uniform vec4 glow:source_color;uniform float energy=2.2;uniform float figure=0.;void fragment(){float folds=.75+.25*sin(UV.x*60.);vec2 c=UV-vec2(.62,.62);float head=step(length(c*vec2(1.,1.3)),.12);float body=step(abs(UV.x-.62),.16)*step(UV.y,1.)*step(.68,UV.y)*(1.-step(.96,UV.y));float sil=max(head,body)*figure;ALBEDO=glow.rgb*energy*folds*(1.-sil*.92);}"
 for spec in [[Vector3(width*.5+.01,1.95,-1.6),1.],[Vector3(width*.5+.01,1.95,.6),0.],[Vector3(-width*.5-.01,1.95,-1.2),0.]]:
  var win:=MeshInstance3D.new();var q:=QuadMesh.new();q.size=Vector2(1.,.7);win.mesh=q
  var m:=ShaderMaterial.new();m.shader=curtain_shader;m.set_shader_parameter("glow",Color("ffb35a"));m.set_shader_parameter("figure",spec[1]);win.material_override=m
  win.position=spec[0];win.rotation.y=PI*.5 if spec[0].x>0 else -PI*.5;root.add_child(win);win.set_meta("curtain",true)
 camper_light=lamp(root,Vector3(0,1.9,-.6),Color("ffb35a"),1.8,7.,2.7)
 # The door ajar, a step, a camping chair and a table outside.
 var door:=Node3D.new();door.position=Vector3(width*.5,0,1.2);door.rotation.y=-.6;root.add_child(door)
 w.box(door,Vector3(0,1.2,.35),Vector3(.05,1.9,.7),paint)
 box(root,Vector3(width*.5+.3,.25,1.55),Vector3(.5,.08,.6),YardMesh.mat(Color("6d6f70"),.4,.7))
 var chair:=Node3D.new();chair.position=Vector3(width*.5+1.6,0,-.4);chair.rotation.y=.8;root.add_child(chair)
 var cloth:=YardMesh.mat(Color("2f5a3a"),.9)
 box(chair,Vector3(0,.45,0),Vector3(.5,.04,.45),cloth);box(chair,Vector3(0,.75,-.22),Vector3(.5,.55,.04),cloth)
 for x: float in [-.22,.22]:w.tube(chair,Vector3(x,0,-.2),Vector3(x,.45,.2),.015,YardMesh.mat(Color("888888"),.4,.8))
 var table:=Node3D.new();table.position=Vector3(width*.5+2.4,0,.6);root.add_child(table)
 w.box(table,Vector3(0,.7,0),Vector3(.7,.04,.7),YardMesh.mat(Color("cfccc0"),.6))
 w.tube(table,Vector3.ZERO,Vector3(0,.7,0),.03,YardMesh.mat(Color("888888"),.4,.8))
 for k in range(2):
  var cup:=MeshInstance3D.new();var c:=CylinderMesh.new();c.top_radius=.04;c.bottom_radius=.035;c.height=.09;cup.mesh=c;cup.material_override=YardMesh.mat(Color("e9e4d6"),.7);cup.position=Vector3(-.15+k*.3,.77,.1);table.add_child(cup)
 for z: float in [-half+1.2,half-1.4]:
  for s: float in [-1.,1.]:
   var wheel:=MeshInstance3D.new();var c:=CylinderMesh.new();c.top_radius=.38;c.bottom_radius=.38;c.height=.24;c.radial_segments=18;wheel.mesh=c;wheel.material_override=YardMesh.mat(Color("121212"),.85)
   wheel.rotation.z=PI*.5;wheel.position=Vector3(s*(width*.5-.08),.38,z);root.add_child(wheel)
 yard.solid(root,Vector3(0,1.5,0),Vector3(width+.1,3.,length))

# ---------------------------------------------------------------- fairground
static func horse_mesh() -> ArrayMesh:
 if cache.has("horse"):return cache.horse
 var mesh:=ArrayMesh.new()
 var coat:=SurfaceTool.new();coat.begin(Mesh.PRIMITIVE_TRIANGLES)
 var saddle:=SurfaceTool.new();saddle.begin(Mesh.PRIMITIVE_TRIANGLES)
 var gold:=SurfaceTool.new();gold.begin(Mesh.PRIMITIVE_TRIANGLES)
 var ball:=SphereMesh.new();ball.radius=1.;ball.height=2.;ball.radial_segments=18;ball.rings=10
 coat.append_from(ball,0,Transform3D(Basis.IDENTITY.scaled(Vector3(.22,.24,.55)),Vector3(0,1.15,0)))
 YardMesh.tube(coat,Vector3(0,1.25,.4),Vector3(0,1.7,.62),.12,12)
 coat.append_from(ball,0,Transform3D(Basis(Vector3.RIGHT,-.6).scaled(Vector3(.1,.13,.27)),Vector3(0,1.75,.78)))
 for spec in [[Vector3(.12,1.,.35),Vector3(.13,.55,.75)],[Vector3(-.12,1.,.35),Vector3(-.13,.75,.55)],[Vector3(.12,1.,-.35),Vector3(.14,.45,-.55)],[Vector3(-.12,1.,-.35),Vector3(-.14,.5,-.45)]]:
  YardMesh.tube(coat,spec[0],spec[1],.05,8)
 YardMesh.tube(coat,Vector3(0,1.25,-.5),Vector3(0,.8,-.75),.05,8)
 YardMesh.cube(saddle,Vector3(0,1.38,-.02),Vector3(.36,.08,.36))
 YardMesh.tube(saddle,Vector3(0,1.7,.6),Vector3(0,1.45,.12),.03,8)
 YardMesh.tube(gold,Vector3(0,0,0),Vector3(0,3.,0),.035,10)
 var bridle:=YardMesh.mat(Color("d9b04a"),.3,.8)
 for pair in [[coat,YardMesh.mat(Color("ece6d8"),.45,.1)],[saddle,YardMesh.mat(Color("b83a4a"),.5,.2)],[gold,bridle]]:
  var st: SurfaceTool=pair[0];st.commit(mesh);mesh.surface_set_material(mesh.get_surface_count()-1,pair[1])
 cache.horse=mesh;return mesh

func _fairground() -> void:
 var root:=Node3D.new();root.name="AbandonedFairground";add_child(root)
 box(root,Vector3(-34.5,-.015,-102.),Vector3(41.,.02,32.),YardMesh.pbr("gravel_stones",Color("6f6a60"),.5),false)
 # Carousel: turning slowly on its own, horses rising and sinking.
 carousel=Node3D.new();carousel.name="Carousel";carousel.position=CAROUSEL;root.add_child(carousel)
 var deck:=MeshInstance3D.new();var cyl:=CylinderMesh.new();cyl.top_radius=5.;cyl.bottom_radius=5.2;cyl.height=.5;cyl.radial_segments=40;deck.mesh=cyl;deck.material_override=YardMesh.mat(Color("5c3a2e"),.6,0.,load("res://assets/wood.png"));deck.position.y=.25;carousel.add_child(deck)
 yard.solid(root,CAROUSEL+Vector3(0,1.5,0),Vector3(10.,3.,10.))
 var spinner:=Node3D.new();spinner.name="Spinner";carousel.add_child(spinner)
 var gold:=YardMesh.mat(Color("d9b04a"),.3,.8)
 var core:=MeshInstance3D.new();var cc:=CylinderMesh.new();cc.top_radius=.9;cc.bottom_radius=.9;cc.height=3.4;core.mesh=cc;core.material_override=YardMesh.mat(Color("7a2a3a"),.5,.2,load("res://assets/paint.png"));core.position.y=2.1;spinner.add_child(core)
 # Striped canopy: alternating segments of a cone.
 var red:=YardMesh.mat(Color("b8353d"),.6,.1,load("res://assets/paint.png"));var cream:=YardMesh.mat(Color("ece0c0"),.6,.1,load("res://assets/paint.png"))
 red.cull_mode=BaseMaterial3D.CULL_DISABLED;cream.cull_mode=BaseMaterial3D.CULL_DISABLED
 var seg:=16
 for i in range(seg):
  var st:=SurfaceTool.new();st.begin(Mesh.PRIMITIVE_TRIANGLES)
  var a0:=TAU*i/seg;var a1:=TAU*(i+1)/seg
  var apex:=Vector3(0,5.6,0);var e0:=Vector3(cos(a0)*5.6,3.9,sin(a0)*5.6);var e1:=Vector3(cos(a1)*5.6,3.9,sin(a1)*5.6)
  for v: Vector3 in [apex,e0,e1]:st.set_normal(Vector3.UP);st.set_uv(Vector2(v.x,v.z)*.2);st.add_vertex(v)
  var valance:=[e0,e1,e0-Vector3(0,.5,0),e1-Vector3(0,.5,0)]
  YardMesh.face(st,valance[0],valance[1],valance[2],valance[3],((e0+e1)*.5).normalized())
  var piece:=MeshInstance3D.new();piece.mesh=st.commit();piece.material_override=red if i%2==0 else cream;spinner.add_child(piece)
 var rim_x: Array=[];var rim_d: Array=[]
 for k in range(48):
  var a:=TAU*k/48.;rim_x.append(Transform3D(Basis.IDENTITY.scaled(Vector3.ONE*.28),Vector3(cos(a)*5.65,3.42,sin(a)*5.65)));rim_d.append(Color(k/48.,0,2.,rng.randf()))
 var quad:=QuadMesh.new();quad.size=Vector2.ONE
 YardMesh.multi(spinner,"CarouselBulbs",quad,rim_x,bulbs,rim_d).cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
 var mesh:=horse_mesh()
 for i in range(HORSES):
  var a:=TAU*i/HORSES
  var horse:=MeshInstance3D.new();horse.name="CarouselHorse";horse.mesh=mesh;horse.position=Vector3(cos(a)*3.6,.5,sin(a)*3.6)
  horse.rotation.y=-a;horse.set_meta("yaw",-a);horse.set_meta("phase",a*2.);spinner.add_child(horse);horses.append(horse)
  if i%3==1:horse.set_surface_override_material(1,YardMesh.mat(Color("3a6a9a"),.5,.2))
 var light:=lamp(carousel,Vector3(0,3.2,0),Color("ffcf86"),1.6,9.)
 # Lottery stall with prizes, can alley next to it.
 var stall:=_stall(root,Vector3(-52.,0,-110.),PI*.5,"LOSE · JEDES LOS GEWINNT")
 var shelf_m:=YardMesh.mat(Color("6b5640"),.7,0.,load("res://assets/wood.png"))
 var bunny_scene: PackedScene=load("res://assets/arcade-v4120/prize-bunny.glb")
 for row in range(2):
  w.box(stall,Vector3(0,1.4+row*.55,-.7),Vector3(2.6,.05,.4),shelf_m)
  for k in range(5):
   var prize:=bunny_scene.instantiate() as Node3D;stall.add_child(prize);prize.position=Vector3(-1.05+k*.52,1.43+row*.55,-.7);fit(prize,.42);prizes.append(prize)
 var cans:=_stall(root,Vector3(-52.,0,-94.),PI*.5,"DOSENWERFEN · 3 BÄLLE 1 €")
 var can:=CylinderMesh.new();can.top_radius=.06;can.bottom_radius=.06;can.height=.14;can.radial_segments=12
 var stack: Array=[]
 for level in range(3):
  for k in range(3-level):stack.append(Transform3D(Basis.IDENTITY,Vector3(-.13+k*.13+level*.065,1.17+level*.14,-.3)))
 YardMesh.multi(cans,"CanPyramid",can,stack,YardMesh.mat(Color("9a9da0"),.35,.8))
 for k in range(3):
  var b:=MeshInstance3D.new();var s:=SphereMesh.new();s.radius=.05;s.height=.1;b.mesh=s;b.material_override=YardMesh.mat(Color("c8352c"),.6);b.position=Vector3(.6+k*.12,1.15,.2);cans.add_child(b)
 # Dodgems: a floor, a roof grid, bumpers, the cars stopped where they were.
 var rink:=Node3D.new();rink.name="Dodgems";rink.position=Vector3(-23.,0,-101.);root.add_child(rink)
 box(rink,Vector3(0,.05,0),Vector3(14.,.1,20.),YardMesh.pbr("metal_plate",Color("6a6d70"),.6,.4),true)
 box(rink,Vector3(0,4.6,0),Vector3(14.4,.12,20.4),YardMesh.pbr("metal_grate_rusty",Color("5e5850"),.8,.6))
 for x: float in [-7.,7.]:
  for z: float in [-10.,-3.3,3.3,10.]:w.box(rink,Vector3(x,2.3,z),Vector3(.25,4.6,.25),YardMesh.mat(Color("2c3a4a"),.5,.5),true)
 for spec in [[Vector3(0,.3,-9.9),Vector3(14.,.4,.15)],[Vector3(0,.3,9.9),Vector3(14.,.4,.15)],[Vector3(-6.9,.3,0),Vector3(.15,.4,20.)],[Vector3(6.9,.3,0),Vector3(.15,.4,20.)]]:
  box(rink,spec[0],spec[1],YardMesh.mat(Color("d9b04a"),.5,.3))
 var colors:=["c0392b","2980b9","f1c40f","27ae60","8e44ad","e67e22"]
 for k in range(6):
  var car:=Node3D.new();car.name="Dodgem";rink.add_child(car)
  car.position=Vector3(rng.randf_range(-5.,5.),.1,rng.randf_range(-8.,8.));car.rotation.y=rng.randf()*TAU
  var paint:=YardMesh.mat(Color(colors[k]).darkened(.25),.35,.3)
  w.box(car,Vector3(0,.35,0),Vector3(1.1,.4,1.6),paint)
  w.box(car,Vector3(0,.62,-.25),Vector3(.8,.4,.3),paint)
  var bumper:=MeshInstance3D.new();var t:=TorusMesh.new();t.inner_radius=.75;t.outer_radius=.9;t.rings=24;bumper.mesh=t;bumper.material_override=YardMesh.mat(Color("151515"),.8);bumper.scale=Vector3(.85,1.,1.15);bumper.position.y=.25;car.add_child(bumper)
  w.tube(car,Vector3(0,.6,-.55),Vector3(0,4.5,-.55),.02,YardMesh.mat(Color("888888"),.4,.8))
  scooters.append(car);scooter_homes.append(car.transform)
  yard.solid(car,Vector3(0,.5,0),Vector3(1.4,1.,1.9))
 yard.sign_text(rink,"AUTOSCOOTER",Vector3(0,4.4,10.25),.6,Color("ffd27a"),0.,true)
 bulb_row(rink,Vector3(-7.,4.5,10.2),Vector3(7.,4.5,10.2),30,.0)
 lamp(rink,Vector3(0,3.8,0),Color("c8d8ff"),1.2,12.,2.1)
 # Strings of bulbs across the whole fairground.
 for spec in [[Vector3(-54.,4.2,-88.),Vector3(-30.,4.2,-90.)],[Vector3(-54.,4.2,-116.),Vector3(-30.,4.4,-112.)],[Vector3(-30.,4.4,-90.),Vector3(-30.,4.4,-112.)],[Vector3(-54.,4.2,-88.),Vector3(-54.,4.2,-116.)],[Vector3(-42.,4.,-88.),Vector3(-42.,4.,-116.)]]:
  bulb_row(root,spec[0],spec[1],42,.9)
 for p: Vector3 in [Vector3(-54.,0,-88.),Vector3(-30.,0,-90.),Vector3(-54.,0,-116.),Vector3(-30.,0,-112.),Vector3(-42.,0,-88.),Vector3(-42.,0,-116.)]:
  w.tube(root,p,p+Vector3.UP*4.5,.07,YardMesh.mat(Color("3a3d40"),.5,.6));yard.solid(root,p+Vector3.UP*1.5,Vector3(.2,3.,.2))
 yard.lot._scatter_on(root,AABB(Vector3(-55,-.003,-118),Vector3(41,0,30)),900)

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
 var tube_on:=YardMesh.glow(Color("dfe8ff"),2.4);var tube_dead:=YardMesh.mat(Color("3a3a3a"),.5)
 var k:=0
 for x: float in [-47.,-39.,-31.]:
  for z: float in [-129.,-145.,-161.]:
   var dead:=k==2 or k==6
   box(root,Vector3(x,top-.38,z),Vector3(.2,.06,1.4),tube_dead if dead else tube_on).cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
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
 if id=="yard_scooter":scooters[1].position=Vector3(-4.8,.1,8.2);scooters[1].rotation.y+=1.3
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
 for horse in horses:horse.position.y=.5+.22*sin(clock*1.6+float(horse.get_meta("phase")))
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