class_name AmbulanceRide
extends Node3D

# 6.0.0: after the collapse the guard wakes up on a stretcher in an ambulance.
# The pager raised the alarm. The paramedic talks (subtitles only), the driver
# swerves for a child standing on the road, the ambulance hits a tree. The
# paramedic is dead, the light flickers, the siren dies. Unbuckle (hold E),
# stoop through the wreck to the rear doors and open them: fog, forest and
# the blue light still turning. Outside, in the fog, the girl from the back
# seat stands on the road with a knife: "Du kannst uns nicht entkommen."
# Mash F to overpower her and bleed out for thirty seconds (secret ending 5),
# or leave her be and wake up at the start of the same round.
# Van coordinates: floor y=0, front partition z=-2, rear doors z=+2, forward -Z.
signal finished(outcome: String)

const ROOT:="res://assets/ambulance-v600/"
const LINES:=[
 [5.0,"SANITÄTER","Hey … hey! Bleib bei mir. Augen auf."],
 [8.8,"SANITÄTER","Ganz ruhig. Du liegst im Rettungswagen."],
 [12.6,"SANITÄTER","Dein Pager hat Alarm geschlagen. Puls über hundertachtzig."],
 [17.0,"SANITÄTER","Wir haben dich in diesem alten Spielparadies gefunden. Auf dem Boden, ganz allein."],
 [22.2,"SANITÄTER","Was macht man da nachts? Da ist doch seit Jahren keiner mehr."],
 [26.6,"FAHRER","Noch acht Minuten bis zur Klinik!"],
 [29.8,"SANITÄTER","Hörst du? Gleich geschafft. Schau mich an."],
 [33.4,"FAHRER","Was zum … da steht ein Kind auf der Straße!"],
]
const BRAKE_AT:=34.6
const IMPACT_AT:=36.1
const WAKE_AT:=42.5
const RIDE_END:=WAKE_AT
const EYE_LYING:=Vector3(-.2,1.2,-1.34)
const STRETCHER_X:=-.2
const HOLD_UNBUCKLE:=1.6
const DOOR_Z:=2.0
const STOOP_EYE:=1.52
const WALK_SPEED:=1.05
# Forest: coordinates of this node (the van body is tilted inside it).
const GROUND_Y:=-.32
const FOREST_EYE:=GROUND_Y+1.6
const FOREST_SPEED:=1.3
const BLEED_SPEED:=.5
const GIRL_POS:=Vector3(1.7,GROUND_Y,11.5)
const MEET_DIST:=2.7
const WAIT_LIMIT:=9.0
const FIGHT_TIME:=7.0
const MASH_GAIN:=.085
const MASH_DRAIN:=.26
const BLEED_TIME:=30.0
const FOREST_STAGES:=["forest","meet","fight","stab","bleed","collapse","lost"]
# 6.0.1: the guard's own body. The eyes sit 8 cm in front of its centre line,
# so a look down shows the belly instead of the chest.
const BODY_BACK:=.08
const STAB_HIT:=.28
const STAB_TIME:=2.4
# The wound on the body (Godot coordinates of guard-body.glb).
const WOUND_AT:=Vector3(.015,1.0,-.072)

var g: Node3D
var stage:="ride"
var clock:=0.0
var wreck_clock:=0.0
var running:=false
var done:=false
var cues: Dictionary={}
var rng:=RandomNumberGenerator.new()
var env: Environment
var attributes: CameraAttributesPractical
var van: Node3D
var body: Node3D
var camera: Camera3D
var head: Node3D
var prior_camera: Camera3D
var yaw:=0.0
var pitch:=0.0
var look_base:=Basis.IDENTITY
var standing:=0.0
var player_pos:=EYE_LYING
var hold:=0.0
var limp_clock:=0.0
var door_open:=0.0
var doors: Array[Node3D]=[]
var paramedic: Node3D
var paramedic_head: Node3D
var paramedic_arms: Array[Node3D]=[]
var paramedic_face: StandardMaterial3D
var ceiling_lights: Array[OmniLight3D]=[]
var ceiling_panels: Array[StandardMaterial3D]=[]
var blue_lights: Array[OmniLight3D]=[]
var window_glass: StandardMaterial3D
var outside_blue: Array[OmniLight3D]=[]
var beacon_material: StandardMaterial3D
var monitor: Node3D
var monitor_screen: AmbulanceMonitor
var monitor_view: SubViewport
var monitor_light: OmniLight3D
var moon: DirectionalLight3D
var iv_bag: Node3D
var loose: Array[Node3D]=[]
var strap_nodes: Array[Node3D]=[]
var outside: Node3D
var tree_spots: Array[Vector3]=[]
var girl: Node3D
var girl_head: Node3D
var girl_arms: Array[Node3D]=[]
var girl_knife: Node3D
var girl_light: OmniLight3D
var forest_pos:=Vector3.ZERO
var forest_clock:=0.0
var roll:=0.0
var meet_clock:=0.0
var fight_clock:=0.0
var fight_fill:=0.0
var bleed_clock:=0.0
var end_clock:=0.0
var line_until:=0.0
var blood_trail: Array[Node3D]=[]
var last_drop:=Vector3.ZERO
var base_brightness:=1.0
var ring_ui: Control
var wound: ColorRect
var guard_body: Node3D
var body_hanging: Node3D
var body_wound: Node3D
var body_knife: Node3D
var stain: Decal
var stab_clock:=0.0
var stab_from:=Vector3.ZERO
# UI
var layer: CanvasLayer
var shade: ColorRect
var lids: ColorRect
var subtitle_panel: PanelContainer
var subtitle: Label
var prompt: Label
var hold_bar: ProgressBar
var skip_label: Label
var skip_hold:=0.0
var can_skip:=false
# Audio
var engine: AudioStreamPlayer
var horn: AudioStreamPlayer
var rain: AudioStreamPlayer
var heart: AudioStreamPlayer
var screech: AudioStreamPlayer
var crash: AudioStreamPlayer
var ring: AudioStreamPlayer
var hiss: AudioStreamPlayer
var click: AudioStreamPlayer
var creak: AudioStreamPlayer
var beep: AudioStreamPlayer
var breath: AudioStreamPlayer
var heart_clock:=0.0
var heart_bpm:=150.0

# ---------------------------------------------------------------- build
func build(game: Node3D, skippable: bool=false) -> void:
 g=game;name="AmbulanceRide";position=Vector3(5000,0,0);rng.seed=600;can_skip=skippable;hide()
 env=Environment.new();env.background_mode=Environment.BG_COLOR;env.background_color=Color("020305")
 env.ambient_light_source=Environment.AMBIENT_SOURCE_COLOR;env.ambient_light_color=Color("1a2230");env.ambient_light_energy=.08
 env.tonemap_mode=Environment.TONE_MAPPER_FILMIC;env.tonemap_exposure=1.0
 env.fog_enabled=true;env.fog_light_color=Color("05070a");env.fog_density=.02
 env.volumetric_fog_enabled=true;env.volumetric_fog_density=.01;env.volumetric_fog_albedo=Color(.55,.58,.62);env.volumetric_fog_length=30;env.volumetric_fog_ambient_inject=.05
 env.glow_enabled=true;env.glow_intensity=.6;env.glow_bloom=.05
 env.ssao_enabled=true;env.ssao_radius=.5;env.ssao_intensity=1.3
 env.adjustment_enabled=true;env.adjustment_brightness=float(g.settings.get("brightness",1.15))/1.15;env.adjustment_saturation=.85;base_brightness=env.adjustment_brightness
 attributes=CameraAttributesPractical.new();attributes.dof_blur_far_enabled=true;attributes.dof_blur_far_distance=.6;attributes.dof_blur_far_transition=1.2;attributes.dof_blur_amount=.25
 van=Node3D.new();van.name="Ambulance";add_child(van)
 body=Node3D.new();body.name="SprungBody";van.add_child(body)
 _interior()
 _stretcher()
 _equipment()
 _paramedic()
 _lights()
 _exterior()
 _girl()
 _guard_body()
 head=Node3D.new();head.name="GuardHead";body.add_child(head)
 camera=Camera3D.new();camera.name="GuardEyes";camera.fov=float(g.settings.get("fov",75));camera.near=.03;camera.far=120;camera.environment=env;camera.attributes=attributes;head.add_child(camera)
 look_base=Basis.from_euler(Vector3(-.12,PI-.15,0))
 _ui()
 _audio()
 _place_head()

func _mat(color: Color, rough: float=.6, metal: float=0.0) -> StandardMaterial3D:
 var m:=StandardMaterial3D.new();m.albedo_color=color;m.roughness=rough;m.metallic=metal;return m

func _textured(folder: String, tint: Color, scale: float, rough: float=.8) -> StandardMaterial3D:
 var m:=StandardMaterial3D.new();m.albedo_texture=load("res://assets/pbr/%s/albedo.jpg"%folder);m.normal_enabled=true;m.normal_texture=load("res://assets/pbr/%s/normal.jpg"%folder)
 m.albedo_color=tint;m.roughness=rough;m.uv1_triplanar=true;m.uv1_scale=Vector3.ONE*scale;return m

func _box(parent: Node3D, p: Vector3, size: Vector3, material: Material, rot: Vector3=Vector3.ZERO) -> MeshInstance3D:
 var mesh:=MeshInstance3D.new();var shape:=BoxMesh.new();shape.size=size;mesh.mesh=shape;mesh.material_override=material;mesh.position=p;mesh.rotation=rot;parent.add_child(mesh);return mesh

func _cyl(parent: Node3D, p: Vector3, radius: float, height: float, material: Material, rot: Vector3=Vector3.ZERO, sides: int=16) -> MeshInstance3D:
 var mesh:=MeshInstance3D.new();var shape:=CylinderMesh.new();shape.top_radius=radius;shape.bottom_radius=radius;shape.height=height;shape.radial_segments=sides;mesh.mesh=shape;mesh.material_override=material;mesh.position=p;mesh.rotation=rot;parent.add_child(mesh);return mesh

# A rail between two points.
func _rail(parent: Node3D, a: Vector3, b: Vector3, radius: float, material: Material) -> MeshInstance3D:
 var mid:=(a+b)*.5;var dir:=(b-a)
 var mesh:=_cyl(parent,mid,radius,dir.length(),material)
 mesh.basis=Basis(Quaternion(Vector3.UP,dir.normalized()))
 return mesh

func _interior() -> void:
 var shell:=Node3D.new();shell.name="PatientCompartment";body.add_child(shell)
 var wall:=_textured("painted_plaster_wall",Color("c9cdcb"),1.2,.55);var panel:=_textured("painted_plaster_wall",Color("b9bebb"),1.6,.6)
 var floor_m:=_textured("rubberized_track",Color("4a4d50"),1.6,.85)
 var grime:=_mat(Color("9fa39f"),.7)
 _box(shell,Vector3(0,-.03,0),Vector3(2.1,.06,4.1),floor_m).name="AntiSlipFloor"
 _box(shell,Vector3(0,1.93,0),Vector3(2.1,.06,4.1),wall).name="Ceiling"
 _box(shell,Vector3(-1.05,.95,0),Vector3(.06,1.9,4.1),wall).name="LeftWall"
 _box(shell,Vector3(1.05,.95,0),Vector3(.06,1.9,4.1),wall).name="RightWall"
 # Front partition with the little window to the cab.
 _box(shell,Vector3(0,.55,-2.03),Vector3(2.1,1.1,.06),panel)
 _box(shell,Vector3(-.68,1.5,-2.03),Vector3(.74,.8,.06),panel);_box(shell,Vector3(.68,1.5,-2.03),Vector3(.74,.8,.06),panel)
 _box(shell,Vector3(0,1.78,-2.03),Vector3(.62,.24,.06),panel)
 var cab_glass:=_mat(Color(.6,.7,.75,.18),.05);cab_glass.transparency=BaseMaterial3D.TRANSPARENCY_ALPHA
 _box(shell,Vector3(0,1.36,-2.03),Vector3(.62,.42,.01),cab_glass).name="CabWindow"
 # Cab behind it: dark, a glowing dashboard and the driver's shoulders.
 var cab:=Node3D.new();cab.name="Cab";shell.add_child(cab)
 _box(cab,Vector3(0,.7,-3.2),Vector3(2.0,.5,.6),_mat(Color("15171a"),.7))
 var dash:=_mat(Color("0c1014"));dash.emission_enabled=true;dash.emission=Color("2a8cff");dash.emission_energy_multiplier=.5
 _box(cab,Vector3(-.45,1.0,-3.0),Vector3(.5,.08,.1),dash)
 var driver:=Node3D.new();driver.name="DriverShoulders";cab.add_child(driver);driver.position=Vector3(-.45,0,-2.55)
 _box(driver,Vector3(0,1.1,0),Vector3(.5,.5,.3),_mat(Color("6a0d0a"),.8));_cyl(driver,Vector3(0,1.5,0),.11,.24,_mat(Color("2a2422"),.9))
 # Wall panelling seams, grab rails, rear doors with frosted windows.
 for z in [-1.4,-.4,.6,1.6]:
  _box(shell,Vector3(-1.015,1.0,z),Vector3(.01,1.6,.01),grime);_box(shell,Vector3(1.015,1.0,z),Vector3(.01,1.6,.01),grime)
 var steel:=_mat(Color("b8bcc0"),.25,.9)
 _rail(shell,Vector3(-.3,1.82,-1.8),Vector3(-.3,1.82,1.8),.016,steel)
 _rail(shell,Vector3(.35,1.82,-1.8),Vector3(.35,1.82,1.8),.016,steel)
 for z in [-1.7,0.0,1.7]:
  _rail(shell,Vector3(-.3,1.82,z),Vector3(-.3,1.9,z),.012,steel);_rail(shell,Vector3(.35,1.82,z),Vector3(.35,1.9,z),.012,steel)
 window_glass=_mat(Color(.82,.86,.9,.75),.35);window_glass.transparency=BaseMaterial3D.TRANSPARENCY_ALPHA;window_glass.emission_enabled=true;window_glass.emission=Color("1f4dff");window_glass.emission_energy_multiplier=0
 for side in [-1,1]:
  var hinge:=Node3D.new();hinge.name="RearDoorHinge"+("L" if side<0 else "R");hinge.position=Vector3(side*1.02,0,DOOR_Z);shell.add_child(hinge)
  var leaf:=Node3D.new();leaf.position=Vector3(-side*.51,0,0);hinge.add_child(leaf)
  _box(leaf,Vector3(0,.55,.02),Vector3(1.0,1.1,.06),panel);_box(leaf,Vector3(0,1.78,.02),Vector3(1.0,.28,.06),panel)
  _box(leaf,Vector3(side*.39,1.4,.02),Vector3(.22,.48,.06),panel);_box(leaf,Vector3(-side*.39,1.4,.02),Vector3(.22,.48,.06),panel)
  _box(leaf,Vector3(0,1.4,.02),Vector3(.56,.48,.012),window_glass).name="FrostedWindow"
  _box(leaf,Vector3(-side*.38,.95,-.03),Vector3(.04,.22,.04),steel).name="DoorHandle"
  doors.append(hinge)
 # Attendant seat on the right, folding seat at the head end.
 var seat_m:=_textured("fabric_leather_01",Color("2c3a4c"),3.0,.6)
 _box(shell,Vector3(.8,.42,-.55),Vector3(.42,.1,.46),seat_m).name="AttendantSeat"
 _box(shell,Vector3(1.0,.8,-.55),Vector3(.08,.7,.46),seat_m)
 _box(shell,Vector3(.8,.18,-.55),Vector3(.3,.36,.3),_mat(Color("3c4046"),.5,.6))
 _box(shell,Vector3(0,.42,-1.82),Vector3(.44,.1,.3),seat_m);_box(shell,Vector3(0,.8,-1.98),Vector3(.44,.6,.06),seat_m)

func _stretcher() -> void:
 var st:=Node3D.new();st.name="Stretcher";st.position=Vector3(STRETCHER_X,0,-.5);body.add_child(st)
 var frame:=_mat(Color("aab0b6"),.3,.85);var black:=_mat(Color("141516"),.6)
 var mattress:=_mat(Color("e0531c"),.55)
 _box(st,Vector3(0,.35,0),Vector3(.5,.06,1.9),frame)
 for z in [-.8,.8]:
  for x in [-.2,.2]:_cyl(st,Vector3(x,.17,z),.02,.34,frame)
 _box(st,Vector3(0,.66,.25),Vector3(.56,.09,1.3),mattress)
 # Raised backrest under the guard's shoulders.
 var back:=_box(st,Vector3(0,.84,-.62),Vector3(.56,.09,.62),mattress);back.rotation.x=-.62
 for x in [-.3,.3]:_rail(st,Vector3(x,.75,-.4),Vector3(x,.75,.7),.014,frame)
 # The guard under a grey blanket, strapped in: chest, hips, knees.
 var blanket:=_textured("dirty_carpet",Color("8a9096"),3.0,.95)
 var chest:=Node3D.new();chest.name="GuardChest";chest.position=Vector3(0,.84,-.62);chest.rotation.x=-.62;st.add_child(chest)
 _box(chest,Vector3(0,.13,.08),Vector3(.46,.16,.46),blanket).name="ChestUnderBlanket"
 _box(st,Vector3(0,.79,.2),Vector3(.44,.14,1.0),blanket).name="LegsUnderBlanket"
 _box(st,Vector3(0,.84,.72),Vector3(.3,.12,.08),blanket).name="Feet"
 for z in [-.45,.05,.5]:
  var strap:=Node3D.new();strap.position=Vector3(0,0,z);st.add_child(strap)
  if z< -.2:
   strap.position=Vector3(0,.84,-.62);strap.rotation.x=-.62
   _box(strap,Vector3(0,.215,.12),Vector3(.6,.012,.06),black);_box(strap,Vector3(0,.225,.12),Vector3(.07,.02,.075),frame).name="Buckle"
  else:
   _box(strap,Vector3(0,.865,0),Vector3(.6,.012,.06),black);_box(strap,Vector3(0,.875,0),Vector3(.07,.02,.075),frame).name="Buckle"
  strap_nodes.append(strap)

func _equipment() -> void:
 var eq:=Node3D.new();eq.name="Equipment";body.add_child(eq)
 var cab_m:=_mat(Color("e6e8e6"),.4);var clear:=_mat(Color(.8,.85,.9,.25),.05);clear.transparency=BaseMaterial3D.TRANSPARENCY_ALPHA
 # Overhead cabinets left and right with see-through fronts and supplies.
 for side in [-1,1]:
  for i in range(4):
   var z:=-1.6+i*.75
   if side>0 and absf(z+.55)<.5:continue
   _box(eq,Vector3(side*.86,1.62,z),Vector3(.3,.42,.7),cab_m)
   _box(eq,Vector3(side*.705,1.62,z),Vector3(.01,.38,.66),clear)
   _box(eq,Vector3(side*.70,1.44,z),Vector3(.015,.025,.18),_mat(Color("2b2d30"),.4,.5))
   _box(eq,Vector3(side*.703,1.8,z-.22),Vector3(.005,.04,.14),_mat(Color("2a6fd1"),.6))
   for k in range(4):
    var colors:=[Color("2f7fd1"),Color("e9e2c8"),Color("d43b2e"),Color("3aa35c"),Color("f2c22e")]
    _box(eq,Vector3(side*.86,1.48+(k%2)*.2,z-.22+k*.15),Vector3(.18,.12,.1),_mat(colors[(i+k+(side+1))%colors.size()],.6))
 # Oxygen bottle, defibrillator bag, suction unit.
 var o2:=_mat(Color("e9ecef"),.35,.2);var green:=_mat(Color("1d7a3a"),.4)
 _cyl(eq,Vector3(-.85,.55,-1.75),.09,1.0,o2);_cyl(eq,Vector3(-.85,1.08,-1.75),.06,.08,green)
 var bag:=_box(eq,Vector3(.75,.16,.6),Vector3(.45,.3,.3),_mat(Color("b81d16"),.7));loose.append(bag)
 var kit:=_box(eq,Vector3(-.75,.12,1.3),Vector3(.4,.24,.3),_mat(Color("e9a823"),.6));loose.append(kit)
 # The monitor on the left wall: the guard's own heart.
 monitor=Node3D.new();monitor.name="PatientMonitor";monitor.position=Vector3(-.96,1.28,-.85);monitor.rotation.y=PI/2;eq.add_child(monitor)
 _box(monitor,Vector3(0,0,0),Vector3(.4,.3,.1),_mat(Color("2b2e33"),.4))
 monitor_view=SubViewport.new();monitor_view.size=Vector2i(512,384);monitor_view.transparent_bg=false;monitor_view.render_target_update_mode=SubViewport.UPDATE_ALWAYS;add_child(monitor_view)
 monitor_screen=AmbulanceMonitor.new();monitor_view.add_child(monitor_screen);monitor_screen.build()
 var screen:=MeshInstance3D.new();var quad:=QuadMesh.new();quad.size=Vector2(.34,.255);screen.mesh=quad;screen.position=Vector3(0,0,.051)
 var glow:=StandardMaterial3D.new();glow.albedo_texture=monitor_view.get_texture();glow.emission_enabled=true;glow.emission_texture=monitor_view.get_texture();glow.emission=Color.WHITE;glow.emission_energy_multiplier=1.4;glow.roughness=.15
 screen.material_override=glow;monitor.add_child(screen)
 monitor_light=OmniLight3D.new();monitor_light.position=Vector3(0,0,.25);monitor_light.light_color=Color("5cff8a");monitor_light.light_energy=.06;monitor_light.omni_range=1.2;monitor.add_child(monitor_light)
 # IV bag swinging from the ceiling rail.
 iv_bag=Node3D.new();iv_bag.name="IVBag";iv_bag.position=Vector3(-.3,1.8,-.5);eq.add_child(iv_bag)
 var saline:=_mat(Color(.85,.9,.95,.45),.1);saline.transparency=BaseMaterial3D.TRANSPARENCY_ALPHA
 _box(iv_bag,Vector3(0,-.18,0),Vector3(.12,.2,.03),saline)
 _rail(iv_bag,Vector3(0,-.28,0),Vector3(.05,-.75,.2),.003,saline)

func _paramedic() -> void:
 var scene: PackedScene=load(ROOT+"paramedic.glb")
 paramedic=scene.instantiate();paramedic.name="Paramedic";body.add_child(paramedic)
 CharacterFinish.dynamic_only(paramedic)
 paramedic.position=Vector3(.8,.5,-.55);paramedic.rotation=Vector3(0,-PI/2,0)
 paramedic_head=paramedic.find_child("HeadRig",true,false)
 for key in ["ArmL","ArmR"]:
  var arm:=paramedic.find_child(key,true,false) as Node3D
  if arm:paramedic_arms.append(arm)
 for mesh: MeshInstance3D in paramedic.find_children("*","MeshInstance3D",true,false):
  for i in range(mesh.get_surface_override_material_count()):
   var m:=mesh.mesh.surface_get_material(i) as StandardMaterial3D
   if m and m.albedo_texture and str(m.resource_name).contains("face"):
    paramedic_face=m.duplicate();mesh.set_surface_override_material(i,paramedic_face)

func _lights() -> void:
 for z in [-1.0,.8]:
  var light:=OmniLight3D.new();light.position=Vector3(0,1.8,z);light.light_color=Color("cfe0f0");light.light_energy=.5;light.omni_range=3.0;light.shadow_enabled=true;body.add_child(light);ceiling_lights.append(light)
  var lens:=_mat(Color("f4f8ff"),.3);lens.emission_enabled=true;lens.emission=Color("eaf2ff");lens.emission_energy_multiplier=1.2
  _box(body,Vector3(0,1.895,z),Vector3(.5,.02,.24),lens);ceiling_panels.append(lens)
 # Blue light leaking in through the frosted rear windows and the cab window.
 for p in [Vector3(-.5,1.45,1.85),Vector3(.5,1.45,1.85),Vector3(0,1.4,-1.9)]:
  var blue:=OmniLight3D.new();blue.position=p;blue.light_color=Color("1f4dff");blue.light_energy=0;blue.omni_range=3.2;body.add_child(blue);blue_lights.append(blue)

func _exterior() -> void:
 outside=Node3D.new();outside.name="ForestOutside";add_child(outside);outside.hide()
 # A white box body with red and fluorescent stripes and a light bar.
 var shell:=Node3D.new();shell.name="AmbulanceShell";body.add_child(shell)
 var white:=_mat(Color("e9ebea"),.35,.1);var red:=_mat(Color("c3120c"),.4);var yellow:=_mat(Color("d8e21a"),.5)
 # Five outer faces; the back stays open for the rear doors.
 _box(shell,Vector3(0,2.08,0),Vector3(2.26,.08,4.26),white).name="Roof"
 _box(shell,Vector3(-1.1,1.0,0),Vector3(.06,2.12,4.26),white);_box(shell,Vector3(1.1,1.0,0),Vector3(.06,2.12,4.26),white)
 _box(shell,Vector3(0,1.0,-2.1),Vector3(2.26,2.12,.06),white).name="FrontFace"
 _box(shell,Vector3(0,-.12,0),Vector3(2.26,.18,4.26),_mat(Color("2a2c2e"),.6)).name="Underbody"
 # The crumpled cab in front of the box, against the tree.
 _box(shell,Vector3(0,.75,-2.85),Vector3(2.1,1.5,1.4),white,Vector3(.06,0,.05)).name="CrumpledCab"
 _box(shell,Vector3(0,1.25,-3.3),Vector3(1.9,.6,.5),_mat(Color(.1,.12,.14,.8),.1),Vector3(.5,0,.05)).name="Windscreen"
 var outer:=Node3D.new();shell.add_child(outer)
 for side in [-1,1]:
  _box(outer,Vector3(side*1.125,.55,0),Vector3(.01,.18,4.2),red);_box(outer,Vector3(side*1.125,.73,0),Vector3(.01,.18,4.2),yellow)
 beacon_material=_mat(Color("1235c8"),.2);beacon_material.emission_enabled=true;beacon_material.emission=Color("2457ff");beacon_material.emission_energy_multiplier=0
 for x in [-.8,.8]:
  _box(outer,Vector3(x,2.14,-2.0),Vector3(.3,.12,.18),beacon_material);_box(outer,Vector3(x,2.14,2.0),Vector3(.2,.1,.12),beacon_material)
 for p in [Vector3(-1.4,2.2,-2.2),Vector3(1.4,2.2,-2.2),Vector3(-1.2,2.2,2.4),Vector3(1.2,2.2,2.4)]:
  var blue:=OmniLight3D.new();blue.position=p;blue.light_color=Color("2457ff");blue.light_energy=0;blue.omni_range=16;blue.light_volumetric_fog_energy=.2;blue.shadow_enabled=outside_blue.size()<2;body.add_child(blue);outside_blue.append(blue)
 # A cold glow over the treetops, so trunks stand out against the fog.
 moon=DirectionalLight3D.new();moon.name="ColdSky";moon.rotation=Vector3(-.9,.5,0);moon.light_color=Color("8ea4cc");moon.light_energy=.12;moon.shadow_enabled=true;moon.light_volumetric_fog_energy=.4;add_child(moon);moon.visible=false
 # Forest floor, trunks and thick fog all around the wreck.
 var ground:=MeshInstance3D.new();var plane:=PlaneMesh.new();plane.size=Vector2(120,120);plane.subdivide_width=40;plane.subdivide_depth=40;ground.mesh=plane
 var floor_m:=ShaderMaterial.new();floor_m.shader=load("res://assets/drive-v430/forest_floor.gdshader");ground.material_override=floor_m;ground.position=Vector3(0,-.32,0);outside.add_child(ground)
 var road:=_textured("asphalt_02",Color("3a3a38"),.4,.9)
 _box(outside,Vector3(2.2,-.3,-10),Vector3(6.5,.04,80),road).name="ForestRoad"
 var bark:=StandardMaterial3D.new();bark.albedo_texture=load("res://assets/wood.png");bark.albedo_color=Color("1d1916");bark.roughness=.95;bark.uv1_scale=Vector3(1,8,1)
 var needles:=_mat(Color("08100a"),.95)
 var trunk_mesh:=CylinderMesh.new();trunk_mesh.top_radius=.1;trunk_mesh.bottom_radius=.3;trunk_mesh.height=18;trunk_mesh.radial_segments=10;trunk_mesh.material=bark
 var crown_mesh:=CylinderMesh.new();crown_mesh.top_radius=0;crown_mesh.bottom_radius=1.45;crown_mesh.height=3.4;crown_mesh.radial_segments=14;crown_mesh.material=needles
 var trunks: Array[Transform3D]=[];var crowns: Array[Transform3D]=[]
 # The tree the ambulance hit, right at its nose.
 trunks.append(Transform3D(Basis.IDENTITY.scaled(Vector3(1.6,1,1.6)),Vector3(-.3,8.7,-2.9)));tree_spots.append(Vector3(-.3,-2.9,.5))
 while trunks.size()<260:
  var p:=Vector3(rng.randf_range(-45,45),0,rng.randf_range(-50,45))
  if absf(p.x-2.2)<4.2 or (absf(p.x)<3.5 and absf(p.z)<6.0):continue
  var size:=rng.randf_range(.7,1.3);tree_spots.append(Vector3(p.x,p.z,.3*size))
  trunks.append(Transform3D(Basis.IDENTITY.rotated(Vector3.UP,rng.randf()*TAU).scaled(Vector3(size,rng.randf_range(.85,1.1),size)),p+Vector3(0,8.4,0)))
  for tier in range(5):
   var s:=(1.3-tier*.2)*size
   crowns.append(Transform3D(Basis.IDENTITY.rotated(Vector3.UP,rng.randf()*TAU).scaled(Vector3(s,s*.9,s)),p+Vector3(0,5.5+tier*1.9,0)))
 for entry in [[trunk_mesh,trunks,"Trunks"],[crown_mesh,crowns,"Needles"]]:
  var mm:=MultiMesh.new();mm.transform_format=MultiMesh.TRANSFORM_3D;mm.mesh=entry[0];mm.instance_count=entry[1].size()
  for i in range(entry[1].size()):mm.set_instance_transform(i,entry[1][i])
  var node:=MultiMeshInstance3D.new();node.name=entry[2];node.multimesh=mm;outside.add_child(node)
 var mist:=FogVolume.new();mist.name="ForestMist";mist.size=Vector3(90,4,90);mist.position=Vector3(0,.8,0);mist.shape=RenderingServer.FOG_VOLUME_SHAPE_BOX
 var haze:=FogMaterial.new();haze.density=.12;haze.albedo=Color(.5,.53,.58);haze.height_falloff=.6;haze.edge_fade=.4
 var drift:=FastNoiseLite.new();drift.frequency=.04;var noise_tex:=NoiseTexture3D.new();noise_tex.noise=drift;noise_tex.width=64;noise_tex.height=24;noise_tex.depth=64;noise_tex.seamless=true
 haze.density_texture=noise_tex;mist.material=haze;outside.add_child(mist)

# The girl from the back seat, waiting on the road behind the wreck.
func _girl() -> void:
 var scene: PackedScene=load(ROOT+"forest-girl.glb")
 girl=scene.instantiate();girl.name="ForestGirl";outside.add_child(girl)
 CharacterFinish.dynamic_only(girl)
 girl.position=GIRL_POS;girl.rotation.y=PI
 girl_head=girl.find_child("HeadRig",true,false)
 for key in ["ArmL","ArmR"]:
  var arm:=girl.find_child(key,true,false) as Node3D
  if arm:girl_arms.append(arm)
 girl_knife=girl.find_child("Knife",true,false)
 # A pale light behind her, so the fog draws her outline before her face.
 girl_light=OmniLight3D.new();girl_light.name="GirlBacklight";girl_light.position=GIRL_POS+Vector3(0,1.6,2.2);girl_light.light_color=Color("b8c6dc");girl_light.light_energy=.7;girl_light.omni_range=5.5;girl_light.light_volumetric_fog_energy=.8;outside.add_child(girl_light)
 # And a faint cold glow on her face once the guard is close.
 var face:=OmniLight3D.new();face.name="GirlFaceGlow";face.position=Vector3(0,1.35,.9);face.light_color=Color("9fb2d6");face.light_energy=.45;face.omni_range=2.2;face.light_volumetric_fog_energy=0;girl.add_child(face)

# The guard's uniform, belt with the pager, hands; the knife once it is in.
func _guard_body() -> void:
 var scene: PackedScene=load(ROOT+"guard-body.glb")
 guard_body=scene.instantiate();guard_body.name="GuardBody";add_child(guard_body);guard_body.hide()
 CharacterFinish.dynamic_only(guard_body)
 body_hanging=guard_body.find_child("ArmsHanging",true,false)
 body_wound=guard_body.find_child("ArmsWound",true,false)
 body_knife=guard_body.find_child("BellyKnife",true,false)
 if body_wound:body_wound.hide()
 if body_knife:body_knife.hide()
 # Never let the body cast shadows into the guard's own eyes.
 for mesh: MeshInstance3D in guard_body.find_children("*","MeshInstance3D",true,false):mesh.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
 # A faint cold light from above, so the guard can see his own hands at night.
 var glow:=OmniLight3D.new();glow.name="BodyMoonlight";glow.position=Vector3(.1,1.9,-.55);glow.light_color=Color("aab8d6");glow.light_energy=.55;glow.omni_range=1.6;glow.light_volumetric_fog_energy=0;glow.shadow_enabled=false;guard_body.add_child(glow)
 # A spreading stain, projected from the front onto shirt, hands and trousers.
 stain=Decal.new();stain.name="WoundStain";stain.texture_albedo=_stain_texture();stain.modulate=Color(.55,.03,.04);stain.albedo_mix=1.0
 stain.rotation.x=-PI/2;stain.position=WOUND_AT+Vector3(0,0,-.05);stain.size=Vector3(.01,.22,.01);stain.upper_fade=.05;stain.lower_fade=.05;stain.hide()
 guard_body.add_child(stain)

func _stain_texture() -> ImageTexture:
 var noise:=FastNoiseLite.new();noise.seed=601;noise.frequency=.035;noise.fractal_octaves=4
 var size:=192;var img:=Image.create(size,size,false,Image.FORMAT_RGBA8)
 for y in range(size):
  for x in range(size):
   var u:=(x-size*.5)/(size*.5);var v:=(y-size*.5)/(size*.5)
   # Wider at the bottom where it runs down.
   var r:=Vector2(u*(1.0+maxf(0,v)*.35),v*.85).length()
   var edge:=r+noise.get_noise_2d(x,y)*.38
   var drip:=0.0
   for k in range(5):
    var cx:=-.55+k*.27+noise.get_noise_1d(k*31.0)*.1
    if v>0 and absf(u-cx)<.045*(1.0-v*.4):drip=maxf(drip,1.0-smoothstep(.4+k*.11,.95,v))
   var a:=maxf(1.0-smoothstep(.55,.72,edge),drip)
   var dark:=.65+.35*(1.0-smoothstep(0,.6,r))
   img.set_pixel(x,y,Color(dark,dark*.92,dark*.92,a))
 return ImageTexture.create_from_image(img)

func _ui() -> void:
 layer=CanvasLayer.new();layer.name="AmbulanceUI";layer.layer=15;add_child(layer)
 var root:=Control.new();root.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT);root.mouse_filter=Control.MOUSE_FILTER_IGNORE;layer.add_child(root)
 lids=ColorRect.new();lids.name="Eyelids";lids.mouse_filter=Control.MOUSE_FILTER_IGNORE;lids.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
 var shader:=Shader.new();shader.code="shader_type canvas_item;\nuniform float open=0.0;\nvoid fragment(){float d=abs(UV.y-.5)*2.0;float lid=smoothstep(open-.08,open+.02,d+.15*pow(abs(UV.x-.5)*2.0,2.0));COLOR=vec4(0,0,0,lid);}"
 var lid_m:=ShaderMaterial.new();lid_m.shader=shader;lids.material=lid_m;root.add_child(lids)
 shade=ColorRect.new();shade.name="AmbulanceShade";shade.color=Color.BLACK;shade.mouse_filter=Control.MOUSE_FILTER_IGNORE;shade.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT);root.add_child(shade)
 subtitle_panel=PanelContainer.new();subtitle_panel.set_anchors_and_offsets_preset(Control.PRESET_CENTER_BOTTOM);subtitle_panel.offset_left=-660;subtitle_panel.offset_right=660;subtitle_panel.offset_top=-215;subtitle_panel.offset_bottom=-125;subtitle_panel.mouse_filter=Control.MOUSE_FILTER_IGNORE
 var style:=StyleBoxFlat.new();style.bg_color=Color(0,0,0,.84);style.content_margin_left=24;style.content_margin_right=24;style.content_margin_top=12;style.content_margin_bottom=12;style.set_corner_radius_all(5);subtitle_panel.add_theme_stylebox_override("panel",style)
 subtitle=Label.new();subtitle.name="AmbulanceSubtitle";subtitle.auto_translate_mode=Node.AUTO_TRANSLATE_MODE_DISABLED;subtitle.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART;subtitle.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER;subtitle.vertical_alignment=VERTICAL_ALIGNMENT_CENTER
 subtitle.add_theme_font_size_override("font_size",27);subtitle.add_theme_color_override("font_color",Color("f1ebdc"));subtitle_panel.add_child(subtitle);root.add_child(subtitle_panel);subtitle_panel.hide()
 prompt=Label.new();prompt.name="AmbulancePrompt";prompt.auto_translate_mode=Node.AUTO_TRANSLATE_MODE_DISABLED;prompt.set_anchors_and_offsets_preset(Control.PRESET_CENTER_BOTTOM);prompt.offset_left=-400;prompt.offset_right=400;prompt.offset_top=-100;prompt.offset_bottom=-65;prompt.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
 prompt.add_theme_font_size_override("font_size",21);prompt.add_theme_color_override("font_color",Color("eee7d6"));root.add_child(prompt)
 hold_bar=ProgressBar.new();hold_bar.set_anchors_and_offsets_preset(Control.PRESET_CENTER_BOTTOM);hold_bar.offset_left=-160;hold_bar.offset_right=160;hold_bar.offset_top=-58;hold_bar.offset_bottom=-50;hold_bar.show_percentage=false;hold_bar.max_value=1;root.add_child(hold_bar);hold_bar.hide()
 skip_label=Label.new();skip_label.auto_translate_mode=Node.AUTO_TRANSLATE_MODE_DISABLED;skip_label.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_RIGHT);skip_label.offset_left=-420;skip_label.offset_right=-30;skip_label.offset_top=-60;skip_label.offset_bottom=-30;skip_label.horizontal_alignment=HORIZONTAL_ALIGNMENT_RIGHT
 # Pulsing red edges while bleeding.
 wound=ColorRect.new();wound.name="WoundVignette";wound.mouse_filter=Control.MOUSE_FILTER_IGNORE;wound.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
 var wound_shader:=Shader.new();wound_shader.code="shader_type canvas_item;\nuniform float amount=0.0;\nvoid fragment(){vec2 c=(UV-.5)*vec2(1.6,1.0);float d=length(c);float edge=smoothstep(.9-amount*.55,1.35,d);COLOR=vec4(mix(vec3(.32,0.0,.01),vec3(0.0),smoothstep(.95,1.25,d)),clamp(edge*(.4+amount),0.0,1.0)*step(.001,amount));}"
 var wound_m:=ShaderMaterial.new();wound_m.shader=wound_shader;wound.material=wound_m;root.add_child(wound);root.move_child(wound,0)
 # The struggle: a ring that fills with every press of F.
 ring_ui=Control.new();ring_ui.name="FightRing";ring_ui.mouse_filter=Control.MOUSE_FILTER_IGNORE;ring_ui.set_anchors_and_offsets_preset(Control.PRESET_CENTER);ring_ui.offset_left=-90;ring_ui.offset_right=90;ring_ui.offset_top=150;ring_ui.offset_bottom=330;root.add_child(ring_ui);ring_ui.hide()
 ring_ui.draw.connect(_draw_ring)
 skip_label.add_theme_font_size_override("font_size",18);skip_label.add_theme_color_override("font_color",Color(.93,.9,.84,.7));skip_label.text=AfterPlayLanguage.t("Leertaste halten · Überspringen");root.add_child(skip_label);skip_label.visible=can_skip

func _player(stream: AudioStream, db: float, loop: bool=false) -> AudioStreamPlayer:
 var p:=AudioStreamPlayer.new();p.playback_type=AudioServer.PLAYBACK_TYPE_STREAM
 if loop:
  stream=stream.duplicate()
  if stream is AudioStreamOggVorbis:(stream as AudioStreamOggVorbis).loop=true
  if stream is AudioStreamWAV:(stream as AudioStreamWAV).loop_mode=AudioStreamWAV.LOOP_FORWARD;(stream as AudioStreamWAV).loop_end=(stream as AudioStreamWAV).data.size()/2
 p.stream=stream;p.volume_db=db;add_child(p);return p

func _audio() -> void:
 engine=_player(load("res://assets/drive-v430/drive-loop.ogg"),-60,true)
 horn=_player(AmbulanceSounds.martinshorn(),-60,true)
 rain=_player(load("res://assets/weather-v352/soft-roof-rain.ogg"),-60,true)
 heart=_player(GuardVitals.heartbeat_wav(),-8)
 screech=_player(AmbulanceSounds.screech(),-4)
 crash=_player(AmbulanceSounds.crash(),0)
 ring=_player(AmbulanceSounds.tinnitus(),-60)
 hiss=_player(AmbulanceSounds.hiss(),-60,true)
 click=_player(AmbulanceSounds.buckle(),-6)
 creak=_player(load("res://assets/ambient-v527/metal-creak-1.ogg"),-8)
 beep=_player(AmbulanceSounds.monitor_beep(),-20)
 breath=_player(load("res://assets/player-v402/breathing.ogg"),-60,true)

# ---------------------------------------------------------------- running
func start() -> void:
 prior_camera=get_viewport().get_camera_3d()
 if is_instance_valid(g.world):g.world.hide()
 show();camera.make_current();running=true;clock=0.0;stage="ride";shade.color.a=1
 Input.mouse_mode=Input.MOUSE_MODE_CAPTURED if not (OS.has_feature("editor") and "--self-test" in OS.get_cmdline_user_args()) else Input.MOUSE_MODE_VISIBLE
 for p in [engine,horn,rain,breath]:p.play()

func _unhandled_input(event: InputEvent) -> void:
 if not running:return
 if event is InputEventMouseMotion and Input.mouse_mode==Input.MOUSE_MODE_CAPTURED:look(event.relative)

func look(relative: Vector2) -> void:
 var s:=float(g.settings.get("sensitivity",.0022))
 yaw-=relative.x*s;pitch=clampf(pitch-relative.y*s*(-1.0 if bool(g.settings.get("invert_y",false)) else 1.0),-1.2,1.2)
 if standing<1.0 and stage!="outside":
  yaw=clampf(yaw,-1.9,1.9);pitch=clampf(pitch,-.7,.9)

func _process(delta: float) -> void:
 if running and not done:tick(minf(delta,.1))

func tick(delta: float) -> void:
 clock+=delta
 if is_instance_valid(g.world) and g.world.visible:g.world.hide()
 if not camera.current:camera.make_current()
 _skip(delta)
 match stage:
  "ride":_ride(delta)
  "black":_black(delta)
  "wreck","free":_wreck(delta)
  _:_forest(delta)
 _beacons()
 _place_head()
 _heart(delta)
 monitor_screen.tick(delta)

func _skip(delta: float) -> void:
 if not can_skip or stage in FOREST_STAGES:return
 skip_hold=skip_hold+delta if Input.is_action_pressed("jump") else 0.0
 if skip_hold>.8:skip_to_forest()

# Seen it before: straight to the open rear doors.
func skip_to_forest() -> void:
 if stage in FOREST_STAGES:return
 if not cues.has("wreck"):cues["wreck"]=true;_set_wreck()
 for p in [engine,horn,screech,crash,ring,hiss]:p.stop()
 if not breath.playing:breath.play()
 breath.volume_db=-14;rain.volume_db=-12
 clock=maxf(clock,RIDE_END+12.0);shade.color=Color(0,0,0,0);subtitle_panel.hide();prompt.text="";hold_bar.hide();skip_label.hide()
 attributes.dof_blur_amount=.05;camera.h_offset=0;camera.v_offset=0
 for i in range(strap_nodes.size()):_drop_strap(i)
 door_open=1.0;doors[0].rotation.y=-1.9;doors[1].rotation.y=1.9
 standing=1.0;look_base=Basis.from_euler(Vector3(0,PI,0));yaw=PI;pitch=0.0
 stage="free";player_pos=Vector3(0,STOOP_EYE,DOOR_Z+.3);_place_head()
 _step_out()

func _cue(id: String, at: float) -> bool:
 if clock>=at and not cues.has(id):cues[id]=true;return true
 return false

func _say(at: float, speaker: String, line: String, length: float=3.6) -> void:
 if clock>=at and clock<at+length:
  var text:=AfterPlayLanguage.t(speaker)+": "+AfterPlayLanguage.t(line)
  if subtitle.text!=text:subtitle.text=text
  subtitle_panel.show()

func _ride(delta: float) -> void:
 var t:=clock
 # Eyes open slowly, twice, the picture swims.
 shade.color.a=1.0-smoothstep(2.6,3.4,t)
 var open:=0.0
 if t>3.0:open=smoothstep(3.0,4.2,t)*(1.0-smoothstep(4.6,5.0,t)*(1.0-smoothstep(5.2,6.4,t)))
 lids.material.set_shader_parameter("open",open*1.1)
 attributes.dof_blur_amount=lerpf(.35,.0,smoothstep(4.0,14.0,t))
 var fade:=smoothstep(0,3.5,t)
 engine.volume_db=linear_to_db(maxf(.0001,fade*db_to_linear(-12)));horn.volume_db=linear_to_db(maxf(.0001,fade*db_to_linear(-19)));rain.volume_db=linear_to_db(maxf(.0001,fade*db_to_linear(-22)))
 breath.volume_db=linear_to_db(maxf(.0001,fade*db_to_linear(-16)))
 heart_bpm=lerpf(156.0,118.0,smoothstep(3.0,30.0,t))
 monitor_screen.bpm=heart_bpm;monitor_screen.spo2=roundi(lerpf(88,95,smoothstep(4,30,t)))
 subtitle_panel.hide()
 for row in LINES:_say(float(row[0]),str(row[1]),str(row[2]),3.7 if float(row[0])<33 else 1.6)
 # The road: a steady sway, small bumps, the IV bag swinging with it.
 if t<BRAKE_AT:
  body.position=Vector3(0,.01*sin(t*2.1)+.006*sin(t*5.3),0)
  body.rotation=Vector3(.006*sin(t*1.3),.004*sin(t*.7),.012*sin(t*.9)+.005*sin(t*2.7))
  iv_bag.rotation=Vector3(.12*sin(t*1.1),0,.18*sin(t*.9+.4))
  _paramedic_alive(t)
 else:
  _crash(t)
 if t>=RIDE_END:
  stage="black";wreck_clock=0.0

func _paramedic_alive(t: float) -> void:
 if not paramedic_head:return
 # Leaning in, watching the guard's face; nods while talking.
 var eye:=camera.global_position
 var talk:=0.0
 for row in LINES:
  if str(row[1])=="SANITÄTER" and t>=float(row[0]) and t<float(row[0])+3.4:talk=1.0
 var aim:=paramedic_head.global_transform.looking_at(eye,Vector3.UP,true)
 paramedic_head.global_basis=paramedic_head.global_basis.slerp(aim.basis,.08).orthonormalized()
 paramedic_head.rotation.x+=.05*sin(t*6.0)*talk
 paramedic.rotation=Vector3(-.18+.01*sin(t*1.9),-PI/2,0)
 if paramedic_arms.size()==2:
  paramedic_arms[0].rotation=Vector3(-.15+.12*sin(t*2.3)*talk,0,.1)
  paramedic_arms[1].rotation=Vector3(-.45+.05*sin(t*1.4),0,-.1)

func _crash(t: float) -> void:
 var k:=t-BRAKE_AT
 if _cue("brake",BRAKE_AT):screech.play();horn.pitch_scale=1.0
 # Hard braking and swerving: the nose dips, the body throws left and right.
 var swerve:=sin(k*5.2)*exp(-k*.4)
 body.rotation=Vector3(-.05*minf(k*3,1),.08*swerve,.16*swerve)
 body.position=Vector3(.04*swerve,0,0)
 camera.h_offset=randf_range(-1,1)*.01;camera.v_offset=randf_range(-1,1)*.01
 iv_bag.rotation=Vector3(-.9*minf(k*2,1),0,.6*swerve)
 for i in range(loose.size()):loose[i].position.z-=delta_for_slide(k)*(1.0+i*.3)
 if paramedic:paramedic.position=paramedic.position.lerp(Vector3(.55,.55,-1.55),minf(1,k*.4))
 if paramedic:paramedic.rotation.z=lerpf(0,.5,minf(1,k*.6))
 if _cue("impact",IMPACT_AT):
  crash.play();screech.stop();ring.play();ring.volume_db=-8
  for p in [engine,horn,breath]:p.stop()
  rain.volume_db=-40
  shade.color=Color(1,1,1,1)
 if t>=IMPACT_AT:
  shade.color=Color(1,1,1,1).lerp(Color.BLACK,clampf((t-IMPACT_AT)/.18,0,1));shade.color.a=1
  camera.h_offset=0;camera.v_offset=0
  subtitle_panel.hide()

func delta_for_slide(k: float) -> float:
 return .02*minf(k,1.0)

func _black(delta: float) -> void:
 wreck_clock+=delta
 if _cue("wreck",RIDE_END):_set_wreck()
 ring.volume_db=lerpf(-8,-22,smoothstep(0,4,wreck_clock))
 heart_bpm=lerpf(62,92,smoothstep(0,6,wreck_clock))
 if wreck_clock>3.5:
  stage="wreck";wreck_clock=0.0
  hiss.play();hiss.volume_db=-24;breath.play();breath.volume_db=-14;rain.volume_db=-18

# Everything after the impact: the van stands nose-down against the tree.
func _set_wreck() -> void:
 body.position=Vector3.ZERO;body.rotation=Vector3(-.11,.0,-.08)
 iv_bag.rotation=Vector3(-.5,0,.3)
 for light in ceiling_lights:light.light_energy=0
 env.ambient_light_color=Color("1c2640");env.ambient_light_energy=.22
 monitor_light.light_energy=.14
 moon.visible=true
 for lens in ceiling_panels:lens.emission_energy_multiplier=0
 if paramedic:
  # Thrown against the partition, slumped on the floor, head hanging.
  # On the floor against the right wall, legs under the stretcher.
  paramedic.position=Vector3(.55,.2,-1.15);paramedic.basis=Basis.from_euler(Vector3(0,-PI/2,0))*Basis.from_euler(Vector3(-.45,0,.15))
  if paramedic_head:paramedic_head.rotation=Vector3(.75,.35,.4)
  if paramedic_arms.size()==2:
   paramedic_arms[0].rotation=Vector3(.35,0,.25);paramedic_arms[1].rotation=Vector3(.1,.2,-.15)
  if paramedic_face:paramedic_face.albedo_texture=load(ROOT+"paramedic-face-dead.png")
 monitor.rotation=Vector3(.35,PI/2,.4);monitor.position.y=1.12
 monitor_screen.flatline=true
 for i in range(loose.size()):loose[i].position=Vector3(-.2+i*.6,.14,-1.4-i*.1);loose[i].rotation=Vector3(0,.7*i,.3)
 look_base=Basis.from_euler(Vector3(-.1,PI-.3,0));yaw=.0;pitch=.0
 outside.show()

func _wreck(delta: float) -> void:
 wreck_clock+=delta
 var w:=wreck_clock
 shade.color=Color(0,0,0,1.0-smoothstep(0,4.0,w))
 lids.material.set_shader_parameter("open",smoothstep(0,2.5,w)*(1.0-smoothstep(2.8,3.1,w)*(1.0-smoothstep(3.3,4.5,w)))*1.1)
 attributes.dof_blur_amount=lerpf(.3,.05,smoothstep(0,8,w))
 ring.volume_db=lerpf(-18,-40,smoothstep(0,10,w))
 # The one ceiling light that still works flickers; the siren winds down once.
 var flick:=1.0 if fmod(clock*7.3,1.0)<.18 and randf()<.6 else 0.0
 ceiling_lights[0].light_energy=.07+flick*.55;ceiling_panels[0].emission_energy_multiplier=.15+flick*1.3
 if _cue("siren_dies",RIDE_END+5.5):horn.pitch_scale=1.0;horn.volume_db=-20;horn.play()
 if cues.has("siren_dies") and horn.playing:
  var d:=clock-(RIDE_END+5.5)
  horn.pitch_scale=maxf(.2,1.0-d*.22);horn.volume_db=-20-d*4
  if d>3.6:horn.stop()
 if _cue("creak",RIDE_END+9.0):creak.play()
 heart_bpm=lerpf(92,104,smoothstep(0,20,w))
 if fmod(clock,1.0)<delta and monitor_screen.flatline:beep.play()
 match stage:
  "wreck":_unbuckle(delta)
  "free":_walk(delta)

func _unbuckle(delta: float) -> void:
 if wreck_clock<5.0:prompt.text="";return
 prompt.text=AfterPlayLanguage.t("E halten · Gurte lösen")
 if Input.is_action_pressed("interact"):
  hold+=delta;hold_bar.show();hold_bar.value=hold/HOLD_UNBUCKLE
  if int(hold/HOLD_UNBUCKLE*3)>int((hold-delta)/HOLD_UNBUCKLE*3) and hold<HOLD_UNBUCKLE:click.play();_drop_strap(int(hold/HOLD_UNBUCKLE*3)-1)
 else:
  hold=maxf(0,hold-delta*2);hold_bar.value=hold/HOLD_UNBUCKLE
  if hold<=0:hold_bar.hide()
 if hold>=HOLD_UNBUCKLE:
  click.play();_drop_strap(2);hold_bar.hide();prompt.text=""
  stage="free";standing=0.0;player_pos=EYE_LYING

func _drop_strap(i: int) -> void:
 if i>=0 and i<strap_nodes.size():
  var strap:=strap_nodes[i];strap.rotation.z=1.2*(1 if i%2 else -1);strap.position.x=.32*(1 if i%2 else -1);strap.position.y=-.2

func unbuckle_now() -> void:
 hold=HOLD_UNBUCKLE;_unbuckle(0.0)

func _walk(delta: float) -> void:
 # Sitting up, swinging the legs off the stretcher, standing stooped.
 if standing<1.0:
  standing=minf(1.0,standing+delta/2.2)
  var k:=standing*standing*(3.0-2.0*standing)
  player_pos=EYE_LYING.lerp(Vector3(.4,STOOP_EYE,-.9),k)
  if standing>=1.0:look_base=Basis.from_euler(Vector3(0,PI,0));yaw=.0
  prompt.text=""
  return
 var input:=Input.get_vector("left","right","forward","back")
 var heading:=Basis.from_euler(Vector3(0,yaw,0))*look_base
 var move:=heading*Vector3(input.x,0,input.y)
 move.y=0
 if move.length()>.01:
  limp_clock+=delta*5.0
  player_pos+=move.normalized()*WALK_SPEED*delta*input.length()
 player_pos=_clamp_inside(player_pos)
 # Limping: a heavy dip on one leg.
 var dip:=maxf(0,sin(limp_clock))*.05 if move.length()>.01 else 0.0
 player_pos.y=STOOP_EYE-dip
 var at_door:=player_pos.z>1.45 and door_open<1.0
 prompt.text=AfterPlayLanguage.t("E · Hecktür öffnen") if at_door and door_open==0.0 else ""
 if at_door and door_open==0.0 and Input.is_action_just_pressed("interact"):open_doors()
 if door_open>0.0:
  door_open=minf(1.0,door_open+delta/1.4)
  var e:=1.0-pow(1.0-door_open,3)
  doors[0].rotation.y=-e*1.9;doors[1].rotation.y=e*1.9
 if door_open>=1.0 and player_pos.z>DOOR_Z+.2:_step_out()

func open_doors() -> void:
 if door_open>0.0:return
 door_open=.001;creak.stream=load("res://assets/quality-v410/audio/hinge-2.ogg");creak.play()
 rain.volume_db=-12

func _clamp_inside(p: Vector3) -> Vector3:
 # Free aisle beside the stretcher and the open space at the doors.
 var limit_z:=DOOR_Z+.6 if door_open>=1.0 else DOOR_Z-.25
 p.z=clampf(p.z,-1.55,limit_z)
 if p.z<.6:p.x=clampf(p.x,.2,.62)
 else:p.x=clampf(p.x,-.8,.8)
 return p

func _place_head() -> void:
 if stage in FOREST_STAGES:
  head.position=forest_pos
  head.basis=Basis.from_euler(Vector3(0,yaw,0))*Basis.from_euler(Vector3(pitch,0,0))*Basis.from_euler(Vector3(0,0,roll))
  if guard_body:
   var turn:=Basis.from_euler(Vector3(0,yaw,0))
   guard_body.position=Vector3(forest_pos.x,forest_pos.y-1.6,forest_pos.z)+turn*Vector3(0,0,BODY_BACK)
   guard_body.basis=turn*Basis.from_euler(Vector3(0,0,roll*.35))
  return
 head.position=player_pos if stage=="free" else EYE_LYING
 head.basis=Basis.from_euler(Vector3(0,yaw,0))*look_base*Basis.from_euler(Vector3(pitch,0,0))

# ---------------------------------------------------------------- forest
# Out of the tilted van into this node's own frame: level ground, trees, fog.
func _step_out() -> void:
 if stage in FOREST_STAGES:return
 var eye:=to_local(head.global_position)
 var forward:=global_basis.inverse()*(-camera.global_basis.z)
 head.reparent(self,true)
 stage="forest";forest_clock=0.0;roll=0.0
 if guard_body:guard_body.show()
 forest_pos=Vector3(eye.x,eye.y,maxf(eye.z,2.35))
 yaw=atan2(-forward.x,-forward.z);look_base=Basis.IDENTITY
 pitch=clampf(asin(clampf(forward.normalized().y,-1,1)),-1.2,1.2)
 lids.material.set_shader_parameter("open",1.1);shade.color.a=0;prompt.text=""
 attributes.dof_blur_far_distance=6.0;attributes.dof_blur_far_transition=6.0;attributes.dof_blur_amount=.06
 hiss.stop();rain.volume_db=-11;breath.volume_db=-15;last_drop=forest_pos
 _place_head()

func girl_distance() -> float:
 return Vector2(forest_pos.x-girl.position.x,forest_pos.z-girl.position.z).length() if girl else 999.0

func _forest(delta: float) -> void:
 forest_clock+=delta
 _flicker()
 subtitle_panel.visible=clock<line_until
 match stage:
  "stab":_stab(delta)
  "forest","meet":
   _forest_walk(delta,FOREST_SPEED)
   _girl_watch(delta)
   heart_bpm=lerpf(96,148,1.0-smoothstep(MEET_DIST,14.0,girl_distance()))
   if stage=="forest" and girl_distance()<MEET_DIST+.6:_meet()
   if stage=="meet":_meeting(delta)
  "fight":_fight(delta)
  "bleed":_bleed(delta)
  "collapse":_collapse(delta)
  "lost":_lost(delta)
 _place_head()

func _flicker() -> void:
 var flick:=1.0 if fmod(clock*7.3,1.0)<.18 and randf()<.6 else 0.0
 ceiling_lights[0].light_energy=.07+flick*.55;ceiling_panels[0].emission_energy_multiplier=.15+flick*1.3

func _say_now(speaker: String, line: String, length: float=3.6) -> void:
 subtitle.text=AfterPlayLanguage.t(speaker)+": "+AfterPlayLanguage.t(line);line_until=clock+length;subtitle_panel.show()

func _forest_walk(delta: float, speed: float) -> void:
 var input:=Input.get_vector("left","right","forward","back")
 var move:=Basis.from_euler(Vector3(0,yaw,0))*Vector3(input.x,0,input.y)
 move.y=0
 var moving:=move.length()>.01
 if moving:
  limp_clock+=delta*(5.0 if speed>1.0 else 3.2)
  forest_pos+=move.normalized()*speed*delta*minf(1.0,input.length())
 forest_pos=_clamp_forest(forest_pos)
 var dip:=maxf(0,sin(limp_clock))*(.05 if speed>1.0 else .09) if moving else 0.0
 forest_pos.y=move_toward(forest_pos.y,FOREST_EYE-dip,delta*1.6)

func _clamp_forest(p: Vector3) -> Vector3:
 # Stay in the fog bubble around the wreck.
 var flat:=Vector2(p.x,p.z)
 if flat.length()>34.0:flat=flat.normalized()*34.0
 # The wreck itself, plus the crumpled cab against the tree.
 var lo:=Vector2(-1.35,-3.8);var hi:=Vector2(1.35,2.25)
 if flat.x>lo.x and flat.x<hi.x and flat.y>lo.y and flat.y<hi.y:
  var pushes: Array[float]=[flat.x-lo.x,hi.x-flat.x,flat.y-lo.y,hi.y-flat.y]
  var least: float=pushes.min()
  if least==pushes[0]:flat.x=lo.x
  elif least==pushes[1]:flat.x=hi.x
  elif least==pushes[2]:flat.y=lo.y
  else:flat.y=hi.y
 for spot in tree_spots:
  var d:=flat-Vector2(spot.x,spot.y);var r:=spot.z+.3
  if d.length_squared()<r*r and d.length_squared()>0.000001:flat=Vector2(spot.x,spot.y)+d.normalized()*r
 # Never through the girl.
 if girl and girl.visible and stage!="lost":
  var to_girl:=flat-Vector2(girl.position.x,girl.position.z)
  if to_girl.length()<.75 and to_girl.length()>0.000001:flat=Vector2(girl.position.x,girl.position.z)+to_girl.normalized()*.75
 return Vector3(flat.x,p.y,flat.y)

func _girl_watch(delta: float) -> void:
 if not girl:return
 # She always turns to face the guard; the head follows a little faster.
 var to:=forest_pos-girl.position
 girl.rotation.y=lerp_angle(girl.rotation.y,atan2(to.x,to.z),minf(1,delta*.8))
 if girl_head:
  var eye:=head.global_position
  var aim:=girl_head.global_transform.looking_at(eye,Vector3.UP,true)
  girl_head.global_basis=girl_head.global_basis.slerp(aim.basis,minf(1,delta*3)).orthonormalized()
 if girl_arms.size()==2:girl_arms[1].rotation=Vector3(.04*sin(forest_clock*.9),0,0)

func _meet() -> void:
 stage="meet";meet_clock=0.0
 _say_now("KIND","Du kannst uns nicht entkommen.",4.2)
 heart_bpm=150

func _meeting(delta: float) -> void:
 meet_clock+=delta
 if meet_clock>1.2:prompt.text=AfterPlayLanguage.t("F · Angreifen") if girl_distance()<MEET_DIST+1.2 else ""
 if meet_clock>1.2 and girl_distance()<MEET_DIST+1.2 and Input.is_action_just_pressed("torch"):start_fight();return
 # Walking off or waiting it out: she comes for the guard.
 if girl_distance()>9.0 or meet_clock>WAIT_LIMIT:lose()

func start_fight() -> void:
 if stage!="meet":return
 stage="fight";fight_clock=0.0;fight_fill=.12;line_until=0.0;subtitle_panel.hide();prompt.text=AfterPlayLanguage.t("F schnell drücken · Wehr dich!")
 ring_ui.show();ring_ui.queue_redraw();creak.stream=load("res://assets/ambient-v527/metal-creak-1.ogg")
 click.pitch_scale=.7;click.play()

func attack_press() -> void:
 if stage!="fight":return
 fight_fill=minf(1.0,fight_fill+MASH_GAIN)
 if fight_fill>=1.0:_stabbed();return
 camera.h_offset=randf_range(-1,1)*.02;camera.v_offset=randf_range(-1,1)*.02

func _fight(delta: float) -> void:
 fight_clock+=delta
 if Input.is_action_just_pressed("torch"):attack_press()
 # She pushes back the whole time.
 fight_fill=maxf(0.0,fight_fill-MASH_DRAIN*delta)
 var to:=girl.position-forest_pos
 # Pulled in close: she is right there.
 var close:=girl.position-Vector3(to.x,0,to.z).normalized()*1.05
 forest_pos.x=lerpf(forest_pos.x,close.x,minf(1,delta*3));forest_pos.z=lerpf(forest_pos.z,close.z,minf(1,delta*3))
 yaw=lerp_angle(yaw,atan2(-to.x,-to.z),minf(1,delta*6));pitch=lerpf(pitch,_pitch_to_girl(),minf(1,delta*4))
 var shake:=.6+fight_fill
 girl.position=GIRL_POS+Vector3(randf_range(-1,1)*.015*shake,0,randf_range(-1,1)*.015*shake)
 if girl_arms.size()==2:
  girl_arms[0].rotation=Vector3(-.9+.35*sin(fight_clock*17.0),0,.3*sin(fight_clock*11.0))
  girl_arms[1].rotation=Vector3(-1.1+.4*sin(fight_clock*13.0+1.0),0,-.25*sin(fight_clock*9.0))
 if girl_head:girl_head.rotation.z=.25*sin(fight_clock*9.0)
 camera.h_offset=lerpf(camera.h_offset,0,minf(1,delta*10));camera.v_offset=lerpf(camera.v_offset,0,minf(1,delta*10))
 heart_bpm=lerpf(heart_bpm,172,minf(1,delta))
 ring_ui.queue_redraw()
 if fight_fill>=1.0:_stabbed()
 elif fight_clock>FIGHT_TIME:ring_ui.hide();lose()

func _pitch_to_girl() -> float:
 var face:=girl_head.global_position if girl_head else girl.global_position+Vector3(0,1.1,0)
 var d:=to_local(face)-forest_pos
 return atan2(d.y,Vector2(d.x,d.z).length())

func _draw_ring() -> void:
 var c:=ring_ui.size*.5;var r:=minf(c.x,c.y)-10
 ring_ui.draw_circle(c,r+8,Color(0,0,0,.45))
 ring_ui.draw_arc(c,r,0,TAU,72,Color(1,1,1,.18),9,true)
 if fight_fill>0:ring_ui.draw_arc(c,r,-PI/2,-PI/2+TAU*fight_fill,72,Color("d42a1e").lerp(Color("ffd9c4"),fight_fill*.4),11,true)
 var font:=ThemeDB.fallback_font
 ring_ui.draw_string(font,c+Vector2(-40,18),"F",HORIZONTAL_ALIGNMENT_CENTER,80,52,Color("f1ebdc"))

# Overpowered, she drives the knife in anyway. The guard looks down at it.
func _stabbed() -> void:
 stage="stab";stab_clock=0.0;ring_ui.hide();prompt.text="";stab_from=girl.position
 camera.h_offset=0;camera.v_offset=0
 if girl_arms.size()==2:girl_arms[1].rotation=Vector3(-.5,0,0)

func _stab(delta: float) -> void:
 stab_clock+=delta
 var t:=stab_clock
 var to:=Vector3(forest_pos.x-stab_from.x,0,forest_pos.z-stab_from.z)
 if t<STAB_HIT:
  # One lunge: right up to the guard, the knife arm thrusting.
  var k:=smoothstep(0,STAB_HIT,t)
  girl.position=stab_from+to.normalized()*maxf(0,to.length()-.5)*k
  if girl_arms.size()==2:girl_arms[1].rotation=Vector3(lerpf(-.5,-1.45,k),0,0)
  pitch=lerpf(pitch,-.55,minf(1,delta*8))
 elif not cues.has("stab_hit"):
  cues["stab_hit"]=true
  crash.pitch_scale=1.7;crash.volume_db=-12;crash.play()
  ring.volume_db=-14;ring.play()
  shade.color=Color(.55,0,0,.85)
  if girl_knife:girl_knife.hide()
  if body_knife:body_knife.show()
  if body_hanging:body_hanging.hide()
  if body_wound:body_wound.show();body_wound.position=Vector3(0,-.28,.06)
  stain.show();stain.size=Vector3(.05,.22,.06)
  heart_bpm=165
 if t>=STAB_HIT:
  shade.color=Color(shade.color.r,0,0,maxf(0,shade.color.a-delta*1.4))
  # Looking down at it; the hands come up to the wound.
  pitch=lerpf(pitch,-1.12 if t<1.7 else -.3,minf(1,delta*(5.0 if t<1.7 else 2.2)))
  if body_wound:body_wound.position=body_wound.position.lerp(Vector3.ZERO,minf(1,delta*7))
  stain.size=Vector3(.05,.22,.06).lerp(Vector3(.09,.22,.11),smoothstep(STAB_HIT,STAB_TIME,t))
  roll=sin(t*3.0)*.03
 if t>=1.2 and not cues.has("girl_falls"):
  cues["girl_falls"]=true;_girl_falls()
 if t>=STAB_TIME:stage="bleed";bleed_clock=0.0

func _girl_falls() -> void:
 if girl_arms.size()==2:girl_arms[0].rotation=Vector3(.2,0,.3);girl_arms[1].rotation=Vector3(.2,0,-.3)
 var fall:=create_tween().set_parallel()
 fall.tween_property(girl,"rotation:x",-PI/2+.08,.8).set_ease(Tween.EASE_IN).set_trans(Tween.TRANS_QUAD)
 fall.tween_property(girl,"position:y",GROUND_Y+.08,.8).set_ease(Tween.EASE_IN)
 girl_light.light_energy=.25
 heart_bpm=160

func _bleed(delta: float) -> void:
 bleed_clock+=delta
 var k:=clampf(bleed_clock/BLEED_TIME,0,1)
 shade.color=Color(shade.color.r,0,0,maxf(0,shade.color.a-delta*.9))
 _forest_walk(delta,lerpf(BLEED_SPEED,BLEED_SPEED*.6,k))
 # Swaying, drifting, the picture smears, red closes in with every beat.
 roll=sin(bleed_clock*.7)*.05*(1.0+k*2.5)
 yaw+=sin(bleed_clock*.43)*.05*delta*(1.0+k*3.0)
 heart_bpm=lerpf(150,38,smoothstep(0,BLEED_TIME,bleed_clock))
 var beat:=pow(maxf(0,1.0-heart_clock*3.0),2)
 var grow:=smoothstep(0,BLEED_TIME*.8,bleed_clock)
 stain.size=Vector3(lerpf(.09,.3,grow),.22,lerpf(.11,.46,grow))
 stain.position=WOUND_AT+Vector3(0,-stain.size.z*.28,-.05)
 if body_wound:body_wound.position=Vector3(0,-.004*beat,-.003*beat)
 wound.material.set_shader_parameter("amount",clampf(.18+k*.55+beat*.2,0,1))
 attributes.dof_blur_far_distance=lerpf(6.0,.9,k);attributes.dof_blur_far_transition=lerpf(6,2,k);attributes.dof_blur_amount=lerpf(.08,.4,k)
 attributes.dof_blur_near_enabled=true;attributes.dof_blur_near_distance=.4
 env.adjustment_brightness=base_brightness*lerpf(1.0,.55,k);env.adjustment_saturation=lerpf(.85,.35,k)
 rain.volume_db=lerpf(-11,-26,k);breath.volume_db=lerpf(-12,-20,k);breath.pitch_scale=lerpf(1.1,.85,k)
 # Blood on the forest floor behind the guard.
 var flat:=Vector2(forest_pos.x-last_drop.x,forest_pos.z-last_drop.z)
 if flat.length()>.5 or (bleed_clock>.4 and blood_trail.is_empty()):_drop_blood()
 # She is gone once the guard stops looking at her.
 if girl.visible and bleed_clock>4.0 and not camera.is_position_in_frustum(girl.global_position+Vector3(0,.3,0)):girl.hide();girl_light.hide()
 if bleed_clock>16.0 and not cues.has("voices"):cues["voices"]=true;_say_now("STIMMEN","Du kannst uns nicht entkommen …",3.8)
 if bleed_clock>=BLEED_TIME:stage="collapse";end_clock=0.0;prompt.text=""

func _drop_blood() -> void:
 last_drop=forest_pos
 if blood_trail.size()>=90:return
 var drop:=MeshInstance3D.new();var disc:=CylinderMesh.new();var r:=rng.randf_range(.04,.09);disc.top_radius=r;disc.bottom_radius=r;disc.height=.004;disc.radial_segments=10;drop.mesh=disc
 var m:=_mat(Color("2d0203"),.25);drop.material_override=m
 drop.position=Vector3(forest_pos.x+rng.randf_range(-.12,.12),GROUND_Y+.012,forest_pos.z+rng.randf_range(-.12,.12));drop.scale=Vector3(1,1,rng.randf_range(.7,1.4));outside.add_child(drop);blood_trail.append(drop)

func _collapse(delta: float) -> void:
 end_clock+=delta
 var k:=smoothstep(0,1.6,end_clock)
 if guard_body and end_clock>.45:guard_body.hide()
 forest_pos.y=lerpf(FOREST_EYE,GROUND_Y+.2,k);roll=lerpf(roll,1.35,minf(1,delta*2.5));pitch=lerpf(pitch,.05,minf(1,delta*2))
 heart_bpm=lerpf(38,18,smoothstep(0,4,end_clock))
 wound.material.set_shader_parameter("amount",.85)
 if end_clock>1.5 and not cues.has("fallen"):
  cues["fallen"]=true;click.pitch_scale=.45;click.volume_db=-2;click.play()
  if not g.ending_preview:g.album.discover(5);g.album.capture(5,camera)
 shade.color=Color(0,0,0,smoothstep(2.0,5.0,end_clock))
 if end_clock>=6.0:finish("bled_out")

func lose() -> void:
 if stage in ["lost","stab","bleed","collapse"]:return
 stage="lost";end_clock=0.0;prompt.text="";ring_ui.hide();subtitle_panel.hide();line_until=0
 # One step and she is right in the guard's face.
 var ahead:=Basis.from_euler(Vector3(0,yaw,0))*Vector3(0,0,-.62)
 girl.position=Vector3(forest_pos.x+ahead.x,GROUND_Y+.32,forest_pos.z+ahead.z);girl.rotation=Vector3(0,atan2(-ahead.x,-ahead.z),0);girl.show()
 if girl_head:girl_head.rotation=Vector3(-.25,0,.2)
 if girl_arms.size()==2:girl_arms[1].rotation=Vector3(-1.3,0,0)
 pitch=-.2;crash.pitch_scale=1.25;crash.volume_db=-2;crash.play();ring.volume_db=-10;ring.play()

func _lost(delta: float) -> void:
 end_clock+=delta
 camera.h_offset=randf_range(-1,1)*.03*(1.0-smoothstep(0,.4,end_clock));camera.v_offset=randf_range(-1,1)*.03*(1.0-smoothstep(0,.4,end_clock))
 if end_clock>.45:shade.color=Color(0,0,0,1)
 if end_clock>=1.8:finish("restart")

func _beacons() -> void:
 # Two quick double flashes per second, alternating sides.
 var t:=clock*1.25
 var phase:=fmod(t,1.0)
 var flash_a:=1.0 if (phase<.06 or (phase>.12 and phase<.18)) else 0.0
 var flash_b:=1.0 if (phase>.5 and phase<.56) or (phase>.62 and phase<.68) else 0.0
 var on:=stage!="black" and clock>2.5
 var inside:=(flash_a+flash_b)*(1.0 if on else 0.0)
 for i in range(blue_lights.size()):blue_lights[i].light_energy=(flash_a if i%2==0 else flash_b)*((1.4 if stage=="ride" else 2.6) if on else 0.0)
 for i in range(outside_blue.size()):outside_blue[i].light_energy=(flash_a if i%2==0 else flash_b)*(3.2 if on else 0.0)
 window_glass.emission_energy_multiplier=inside*1.8
 beacon_material.emission_energy_multiplier=inside*6.0

func _heart(delta: float) -> void:
 heart_clock+=delta*heart_bpm/60.0
 if heart_clock>=1.0:
  heart_clock-=1.0
  if stage!="ride" or clock<IMPACT_AT:heart.volume_db=-6 if stage=="ride" else (-3 if stage in ["bleed","collapse","fight"] else -9);heart.play()

func finish(outcome: String="outside") -> void:
 if done:return
 done=true;running=false
 for p in [engine,horn,rain,heart,screech,crash,ring,hiss,click,creak,beep,breath]:
  if is_instance_valid(p):p.stop()
 finished.emit(outcome)

func dispose() -> void:
 if is_instance_valid(prior_camera) and prior_camera.is_inside_tree():prior_camera.make_current()
 queue_free()

func snapshot() -> Dictionary:
 return {"body":guard_body!=null and guard_body.visible,"belly_knife":body_knife!=null and body_knife.visible,"hands_on_wound":body_wound!=null and body_wound.visible,"stain":stain.size.z if stain and stain.visible else 0.0,"girl_distance":snappedf(girl_distance(),.01),"fight_fill":fight_fill,"bleed":snappedf(bleed_clock,.01),"girl_visible":girl!=null and girl.visible,"knife_in_hand":girl_knife!=null and girl_knife.visible,"blood":blood_trail.size(),"forest_pos":forest_pos,"stage":stage,"clock":snappedf(clock,.01),"subtitle":subtitle.text if subtitle_panel.visible else "","prompt":prompt.text,"standing":standing,"door_open":door_open,
  "paramedic_dead":paramedic_face!=null and paramedic_face.albedo_texture!=null and paramedic_face.albedo_texture.resource_path.ends_with("dead.png"),"flatline":monitor_screen.flatline,"done":done}
