class_name DifficultyStage
extends SubViewportContainer

# 5.9.2: one half of the difficulty screen, a small 3D stage of its own.
# "normal": the party rabbit under a warm spotlight in the dark.
# "brutal": a zombie unicorn on an empty dreamcore meadow under a pastel sky.
var kind:="normal"
var viewport: SubViewport
var camera: Camera3D
var subject: Node3D
var clock:=0.
var hover:=0.
var hovered:=false
var eye_material: StandardMaterial3D
var balloon: Node3D

func build(stage_kind: String,pixel_size: Vector2i) -> void:
 kind=stage_kind;name="Stage_"+kind;stretch=true;mouse_filter=Control.MOUSE_FILTER_IGNORE
 viewport=SubViewport.new();viewport.own_world_3d=true;viewport.size=pixel_size;viewport.msaa_3d=Viewport.MSAA_2X;viewport.render_target_update_mode=SubViewport.UPDATE_ALWAYS;add_child(viewport)
 camera=Camera3D.new();camera.fov=40;camera.near=.05;camera.far=600;viewport.add_child(camera)
 if kind=="normal":_rabbit_room()
 else:_dreamcore()
 _frame()
 set_process(true)

# Places the subject on the ground at a fixed height, whatever its import scale.
func _fit(node: Node3D,height: float) -> void:
 var box:=AABB();var first:=true
 for mesh: MeshInstance3D in node.find_children("*","MeshInstance3D",true,false):
  var xform:=node.global_transform.affine_inverse()*mesh.global_transform if node.is_inside_tree() else mesh.transform
  var b:=xform*mesh.get_aabb()
  box=b if first else box.merge(b);first=false
 if first or box.size.y<=0:return
 var s:=height/box.size.y
 node.scale=Vector3.ONE*s
 var centre:=box.get_center()*s
 node.position=Vector3(-centre.x,-box.position.y*s,-centre.z)

func _rabbit_room() -> void:
 var env:=Environment.new();env.background_mode=Environment.BG_COLOR;env.background_color=Color("070b0c")
 env.ambient_light_source=Environment.AMBIENT_SOURCE_COLOR;env.ambient_light_color=Color("6c7f86");env.ambient_light_energy=.25
 env.tonemap_mode=Environment.TONE_MAPPER_FILMIC;env.glow_enabled=true;env.glow_intensity=.5;env.fog_enabled=true;env.fog_light_color=Color("1a2426");env.fog_density=.04
 var we:=WorldEnvironment.new();we.environment=env;viewport.add_child(we)
 var floor:=MeshInstance3D.new();var plane:=PlaneMesh.new();plane.size=Vector2(40,40);floor.mesh=plane
 var fm:=StandardMaterial3D.new();fm.albedo_texture=load("res://assets/floor.png");fm.albedo_color=Color("6b7c78");fm.roughness=.55;fm.uv1_scale=Vector3(8,8,8);floor.material_override=fm;viewport.add_child(floor)
 var holder:=Node3D.new();holder.name="Rabbit";viewport.add_child(holder)
 subject=(load(QualityAssets.model("mascot-rabbit","res://assets/mascot-v251/mascot-rabbit.glb")) as PackedScene).instantiate();holder.add_child(subject)
 _fit(subject,2.3)
 _rabbit_extras()
 var key:=SpotLight3D.new();key.position=Vector3(.6,5.,2.2);viewport.add_child(key);key.look_at(Vector3(0,1.1,0),Vector3.UP)
 key.light_color=Color("ffd9a0");key.light_energy=7.;key.spot_range=12;key.spot_angle=32;key.shadow_enabled=true;key.light_volumetric_fog_energy=1.
 var rim:=OmniLight3D.new();rim.position=Vector3(-1.8,2.2,-1.6);rim.light_color=Color("7fd0d6");rim.light_energy=1.6;rim.omni_range=5;viewport.add_child(rim)

func _dreamcore() -> void:
 var env:=Environment.new();env.background_mode=Environment.BG_SKY
 var sky:=Sky.new();var sm:=ProceduralSkyMaterial.new()
 sm.sky_top_color=Color("8fc3ff");sm.sky_horizon_color=Color("ffe7f3");sm.ground_horizon_color=Color("e6f3d2");sm.ground_bottom_color=Color("a9d98c");sm.sun_angle_max=12.;sm.sky_curve=.12
 sky.sky_material=sm;env.sky=sky
 env.ambient_light_source=Environment.AMBIENT_SOURCE_SKY;env.ambient_light_energy=.45
 env.tonemap_mode=Environment.TONE_MAPPER_FILMIC;env.tonemap_exposure=.82
 env.fog_enabled=true;env.fog_light_color=Color("f6e9f4");env.fog_density=.004;env.fog_sky_affect=.15
 env.glow_enabled=true;env.glow_intensity=.45;env.glow_bloom=.05;env.glow_hdr_threshold=1.15
 env.adjustment_enabled=true;env.adjustment_saturation=1.18;env.adjustment_contrast=1.02
 var we:=WorldEnvironment.new();we.environment=env;viewport.add_child(we)
 var sun:=DirectionalLight3D.new();sun.rotation=Vector3(-.75,.6,0);sun.light_color=Color("fff4e6");sun.light_energy=.95;sun.shadow_enabled=true;viewport.add_child(sun)
 # The endless meadow.
 var meadow:=MeshInstance3D.new();var plane:=PlaneMesh.new();plane.size=Vector2(900,900);meadow.mesh=plane
 meadow.material_override=YardMesh.pbr("leafy_grass",Color("b5ec84"),.35,.95);viewport.add_child(meadow)
 var rng:=RandomNumberGenerator.new();rng.seed=5920
 for spec in [[YardLot.tuft_mesh(),3200,["7fcf55","9be06a","6cbf4a","b7ef7d"],Vector2(1.,2.2)],[YardLot.flower_mesh(),520,["ffffff","fff6a8","ffd1ea","d9c8ff"],Vector2(.8,1.3)]]:
  var mm:=MultiMesh.new();mm.transform_format=MultiMesh.TRANSFORM_3D;mm.use_colors=true;mm.mesh=spec[0];mm.instance_count=spec[1]
  for i in range(mm.instance_count):
   var r:=sqrt(rng.randf())*26.;var a:=rng.randf()*TAU;var s:=rng.randf_range(spec[3].x,spec[3].y)
   mm.set_instance_transform(i,Transform3D(Basis(Vector3.UP,rng.randf()*TAU).scaled(Vector3.ONE*s),Vector3(cos(a)*r,0,sin(a)*r-6.)))
   mm.set_instance_color(i,Color(spec[2][rng.randi_range(0,spec[2].size()-1)]))
  var node:=MultiMeshInstance3D.new();node.multimesh=mm;node.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF;viewport.add_child(node)
 # Liminal things that should not be here: a lone open door, a small chair,
 # a pastel balloon, low clouds resting on the grass far away.
 var white:=YardMesh.mat(Color("f4f1ee"),.6)
 var door:=Node3D.new();door.position=Vector3(-7.5,0,-14.);door.rotation.y=.35;viewport.add_child(door)
 for spec in [[Vector3(-.55,1.1,0),Vector3(.12,2.2,.18)],[Vector3(.55,1.1,0),Vector3(.12,2.2,.18)],[Vector3(0,2.24,0),Vector3(1.22,.12,.18)]]:
  var post:=MeshInstance3D.new();var b:=BoxMesh.new();b.size=spec[1];post.mesh=b;post.material_override=white;post.position=spec[0];door.add_child(post)
 var leaf:=MeshInstance3D.new();var lb:=BoxMesh.new();lb.size=Vector3(.98,2.1,.05);leaf.mesh=lb;leaf.material_override=YardMesh.mat(Color("e9e4f2"),.5);leaf.position=Vector3(.05,1.06,.45);leaf.rotation.y=-1.1;door.add_child(leaf)
 var chair:=Node3D.new();chair.position=Vector3(4.2,0,-8.);chair.rotation.y=-.6;viewport.add_child(chair)
 var pink:=YardMesh.mat(Color("f7b9d6"),.5)
 for spec in [[Vector3(0,.42,0),Vector3(.42,.05,.42)],[Vector3(0,.72,-.19),Vector3(.42,.55,.05)]]:
  var p:=MeshInstance3D.new();var b:=BoxMesh.new();b.size=spec[1];p.mesh=b;p.material_override=pink;p.position=spec[0];chair.add_child(p)
 for x in [-.18,.18]:
  for z in [-.18,.18]:
   var leg:=MeshInstance3D.new();var c:=CylinderMesh.new();c.top_radius=.02;c.bottom_radius=.02;c.height=.42;leg.mesh=c;leg.material_override=pink;leg.position=Vector3(x,.21,z);chair.add_child(leg)
 balloon=Node3D.new();balloon.position=Vector3(2.6,3.4,-5.);viewport.add_child(balloon)
 var ball:=MeshInstance3D.new();var s:=SphereMesh.new();s.radius=.32;s.height=.74;ball.mesh=s;var bm:=YardMesh.mat(Color("b7e3ff"),.2);bm.clearcoat_enabled=true;bm.clearcoat=1.;ball.material_override=bm;balloon.add_child(ball)
 var string:=MeshInstance3D.new();var sc:=CylinderMesh.new();sc.top_radius=.004;sc.bottom_radius=.004;sc.height=2.;string.mesh=sc;string.material_override=white;string.position=Vector3(0,-1.35,0);balloon.add_child(string)
 var cloud:=YardMesh.mat(Color("ffffff"),1.);cloud.emission_enabled=true;cloud.emission=Color("fff3fa");cloud.emission_energy_multiplier=.35
 for spec in [[Vector3(-30,2.,-70),8.],[Vector3(26,1.5,-60),6.],[Vector3(4,2.5,-110),11.]]:
  for k in range(0):
   var puff:=MeshInstance3D.new();var sp:=SphereMesh.new();sp.radius=1.;sp.height=2.;puff.mesh=sp;puff.material_override=cloud
   var size: float=spec[1]*rng.randf_range(.45,.8);puff.scale=Vector3(size,size*.6,size)
   puff.position=spec[0]+Vector3(rng.randf_range(-1,1)*spec[1],rng.randf_range(0,.4)*spec[1]*.4,rng.randf_range(-.3,.3)*spec[1]);viewport.add_child(puff)
 _dream_extras(rng)
 # The unicorn.
 var holder:=Node3D.new();holder.name="ZombieUnicorn";viewport.add_child(holder)
 subject=(load("res://assets/menu-v592/zombie-unicorn.glb") as PackedScene).instantiate();holder.add_child(subject)
 _fit(subject,2.7)
 # The baked coat reads too pale under the bright pastel sky: darken the hide.
 for mesh: MeshInstance3D in subject.find_children("*","MeshInstance3D",true,false):
  for i in range(mesh.mesh.get_surface_count()):
   var m:=mesh.get_active_material(i) as StandardMaterial3D
   if m and m.albedo_texture:m=m.duplicate();m.albedo_color=Color(.62,.58,.68);mesh.set_surface_override_material(i,m)
 holder.rotation.y=2.6

func _frame() -> void:
 if kind=="normal":camera.position=Vector3(0,1.5,5.2);camera.look_at(Vector3(0,1.2,0),Vector3.UP)
 else:camera.position=Vector3(0,1.45,6.6);camera.look_at(Vector3(0,1.25,0),Vector3.UP)

func _process(delta: float) -> void:
 clock+=delta;hover=move_toward(hover,1. if hovered else 0.,delta*3.)
 var base:=Vector3(0,1.5,5.2) if kind=="normal" else Vector3(0,1.45,6.6)
 camera.position=base*(1.-.12*hover)+Vector3(sin(clock*.25)*.25,sin(clock*.31)*.05,0)
 camera.look_at(Vector3(0,1.2,0),Vector3.UP)
 if subject and kind=="brutal":
  subject.get_parent().rotation.y=2.6+sin(clock*.2)*.06
  subject.get_parent().position.y=sin(clock*1.3)*.008
 if balloon:balloon.position=Vector3(2.6+sin(clock*.4)*.2,3.4+sin(clock*.7)*.12,-5.)
 modulate=Color(1,1,1).lerp(Color(1.08,1.08,1.08),hover)
 _drift(delta)

var swing: Node3D
var motes: Array[Dictionary]=[]
func _mote_layer(count: int,area: AABB,color: Color,size: float) -> void:
 var quad:=QuadMesh.new();quad.size=Vector2.ONE*size
 var m:=StandardMaterial3D.new();m.shading_mode=BaseMaterial3D.SHADING_MODE_UNSHADED;m.billboard_mode=BaseMaterial3D.BILLBOARD_ENABLED;m.transparency=BaseMaterial3D.TRANSPARENCY_ALPHA;m.blend_mode=BaseMaterial3D.BLEND_MODE_ADD
 var img:=Image.create(32,32,false,Image.FORMAT_RGBA8)
 for y in range(32):
  for x in range(32):
   var d:=Vector2(x-15.5,y-15.5).length()/16.;img.set_pixel(x,y,Color(1,1,1,clampf(exp(-d*d*5.),0,1)))
 m.albedo_texture=ImageTexture.create_from_image(img);m.albedo_color=color
 var rng:=RandomNumberGenerator.new();rng.seed=count
 for i in range(count):
  var mote:=MeshInstance3D.new();mote.mesh=quad;mote.material_override=m;mote.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
  var home:=Vector3(rng.randf_range(area.position.x,area.end.x),rng.randf_range(area.position.y,area.end.y),rng.randf_range(area.position.z,area.end.z))
  mote.position=home;viewport.add_child(mote);motes.append({"node":mote,"home":home,"phase":rng.randf()*TAU,"speed":rng.randf_range(.2,.6)})

func _rabbit_extras() -> void:
 # Dust in the spotlight, confetti on the floor, balloons fading in the dark.
 _mote_layer(70,AABB(Vector3(-1.4,.2,-1.),Vector3(2.8,3.6,2.4)),Color(1.,.85,.6,.55),.035)
 var rng:=RandomNumberGenerator.new();rng.seed=5921
 var confetti:=QuadMesh.new();confetti.size=Vector2(.05,.03)
 var colors:=["e8483b","f2c14a","4aa3e8","8fd16a","e86ab8"]
 for i in range(140):
  var piece:=MeshInstance3D.new();piece.mesh=confetti
  var m:=StandardMaterial3D.new();m.albedo_color=Color(colors[i%colors.size()]).darkened(.35);m.roughness=.8;m.cull_mode=BaseMaterial3D.CULL_DISABLED;piece.material_override=m
  var r:=sqrt(rng.randf())*3.;var a:=rng.randf()*TAU
  piece.position=Vector3(cos(a)*r,.003,sin(a)*r+.5);piece.rotation=Vector3(-PI*.5,rng.randf()*TAU,0);viewport.add_child(piece)
 for spec in [[Vector3(-2.6,2.6,-2.6),"7a2a2a"],[Vector3(-2.2,3.1,-3.1),"2a4a6a"],[Vector3(2.4,2.9,-2.8),"6a5a1e"]]:
  var b:=MeshInstance3D.new();var s:=SphereMesh.new();s.radius=.28;s.height=.66;b.mesh=s;var bm:=StandardMaterial3D.new();bm.albedo_color=Color(spec[1]);bm.roughness=.25;bm.clearcoat_enabled=true;b.material_override=bm;b.position=spec[0];viewport.add_child(b)
  var cord:=MeshInstance3D.new();var cc:=CylinderMesh.new();cc.top_radius=.004;cc.bottom_radius=.004;cc.height=spec[0].y;cord.mesh=cc;cord.material_override=bm;cord.position=Vector3(spec[0].x,spec[0].y*.5-.3,spec[0].z);viewport.add_child(cord)

func _dream_extras(rng: RandomNumberGenerator) -> void:
 var white:=YardMesh.mat(Color("f6f2f4"),.55)
 # A pale sun with a soft halo, and a faded rainbow.
 var sun_shader:=Shader.new();sun_shader.code="shader_type spatial;render_mode unshaded,blend_add,depth_draw_never,cull_disabled,fog_disabled;void fragment(){vec2 d=UV*2.-1.;float r=length(d);ALBEDO=vec3(1.,.93,.85)*(smoothstep(.22,.2,r)*1.4+exp(-r*4.)*.55);ALPHA=1.;}"
 var sun_m:=ShaderMaterial.new();sun_m.shader=sun_shader
 var sun:=MeshInstance3D.new();var sq:=QuadMesh.new();sq.size=Vector2(60,60);sun.mesh=sq;sun.material_override=sun_m;viewport.add_child(sun);sun.look_at_from_position(Vector3(48,46,-150),Vector3(0,1.45,6.6),Vector3.UP);sun.rotate_object_local(Vector3.UP,PI)
 var bow_shader:=Shader.new();bow_shader.code="shader_type spatial;render_mode unshaded,blend_add,depth_draw_never,cull_disabled,fog_disabled;varying vec3 p;void vertex(){p=VERTEX;}vec3 hue(float h){return clamp(abs(fract(h+vec3(0.,2./3.,1./3.))*6.-3.)-1.,0.,1.);}void fragment(){float r=length(p.xz);float t=clamp((r-36.)/6.,0.,1.);float edge=smoothstep(0.,.15,t)*smoothstep(1.,.85,t);ALBEDO=hue(t*.8)*edge*.28;ALPHA=1.;}"
 var bow_m:=ShaderMaterial.new();bow_m.shader=bow_shader
 var bow:=MeshInstance3D.new();var torus:=TorusMesh.new();torus.inner_radius=36.;torus.outer_radius=42.;torus.rings=96;torus.ring_segments=4;bow.mesh=torus;bow.material_override=bow_m
 bow.position=Vector3(-20,-4,-120);bow.rotation=Vector3(PI*.5,0,0);bow.scale=Vector3(1,.02,1);viewport.add_child(bow)
 # Clouds high in the sky, big and soft.
 var cloud:=YardMesh.mat(Color("ffffff"),1.);cloud.emission_enabled=true;cloud.emission=Color("fff0f6");cloud.emission_energy_multiplier=.22
 for spec in [[Vector3(-40,28,-120),14.],[Vector3(10,36,-160),18.],[Vector3(55,24,-110),11.],[Vector3(-80,40,-200),22.],[Vector3(30,18,-90),8.]]:
  for k in range(9):
   var puff:=MeshInstance3D.new();var sp:=SphereMesh.new();sp.radius=1.;sp.height=2.;sp.radial_segments=20;sp.rings=10;puff.mesh=sp;puff.material_override=cloud;puff.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
   var size: float=spec[1]*rng.randf_range(.35,.7);puff.scale=Vector3(size,size*.62,size*.8)
   puff.position=spec[0]+Vector3(rng.randf_range(-1,1)*spec[1]*.9,rng.randf_range(-.1,.3)*spec[1]*.5,rng.randf_range(-.3,.3)*spec[1]);viewport.add_child(puff)
 # A staircase that leads nowhere.
 var stairs:=Node3D.new();stairs.position=Vector3(9.,0,-22.);stairs.rotation.y=-.5;viewport.add_child(stairs)
 for k in range(9):
  var step:=MeshInstance3D.new();var b:=BoxMesh.new();b.size=Vector3(1.6,.3,.5);step.mesh=b;step.material_override=white;step.position=Vector3(0,.15+k*.3,-k*.5);stairs.add_child(step)
  var side:=MeshInstance3D.new();var sb:=BoxMesh.new();sb.size=Vector3(1.6,.15+k*.3,.5);side.mesh=sb;side.material_override=white;side.position=Vector3(0,(.15+k*.3)*.5,-k*.5);stairs.add_child(side)
 # More door frames, further and further away.
 for spec in [[Vector3(-16.,0,-30.),.1],[Vector3(-26.,0,-52.),-.2],[Vector3(18.,0,-46.),.6]]:
  var frame:=Node3D.new();frame.position=spec[0];frame.rotation.y=spec[1];viewport.add_child(frame)
  for part in [[Vector3(-.55,1.1,0),Vector3(.12,2.2,.18)],[Vector3(.55,1.1,0),Vector3(.12,2.2,.18)],[Vector3(0,2.24,0),Vector3(1.22,.12,.18)]]:
   var post:=MeshInstance3D.new();var b:=BoxMesh.new();b.size=part[1];post.mesh=b;post.material_override=white;post.position=part[0];frame.add_child(post)
 # A swing set whose swing moves on its own.
 var set_node:=Node3D.new();set_node.position=Vector3(-5.5,0,-9.);set_node.rotation.y=.4;viewport.add_child(set_node)
 var rail:=YardMesh.mat(Color("b9d8ef"),.4,.3)
 for x in [-1.,1.]:
  for z in [-.6,.6]:
   var leg:=MeshInstance3D.new();var c:=CylinderMesh.new();c.top_radius=.04;c.bottom_radius=.04;c.height=2.6;leg.mesh=c;leg.material_override=rail;leg.position=Vector3(x*1.2,1.25,z*.5);leg.rotation.x=z*.4;set_node.add_child(leg)
 var bar:=MeshInstance3D.new();var bc:=CylinderMesh.new();bc.top_radius=.05;bc.bottom_radius=.05;bc.height=2.5;bar.mesh=bc;bar.material_override=rail;bar.position.y=2.45;bar.rotation.z=PI*.5;set_node.add_child(bar)
 swing=Node3D.new();swing.position=Vector3(0,2.45,0);set_node.add_child(swing)
 for x in [-.25,.25]:
  var rope:=MeshInstance3D.new();var rc:=CylinderMesh.new();rc.top_radius=.01;rc.bottom_radius=.01;rc.height=1.9;rope.mesh=rc;rope.material_override=white;rope.position=Vector3(x,-.95,0);swing.add_child(rope)
 var seat:=MeshInstance3D.new();var sb2:=BoxMesh.new();sb2.size=Vector3(.6,.05,.25);seat.mesh=sb2;seat.material_override=YardMesh.mat(Color("f7b9d6"),.5);seat.position.y=-1.9;swing.add_child(seat)
 # Giant daisies close to the camera.
 var flower:=YardLot.flower_mesh()
 for spec in [[Vector3(-2.6,0,3.2),5.5],[Vector3(3.1,0,2.6),4.2],[Vector3(-3.6,0,-1.),3.4],[Vector3(2.,0,-3.5),3.]]:
  var mm:=MultiMesh.new();mm.transform_format=MultiMesh.TRANSFORM_3D;mm.use_colors=true;mm.mesh=flower;mm.instance_count=1
  mm.set_instance_transform(0,Transform3D(Basis(Vector3.UP,rng.randf()*TAU).scaled(Vector3.ONE*spec[1]),spec[0]));mm.set_instance_color(0,Color("fffaf0"))
  var node:=MultiMeshInstance3D.new();node.multimesh=mm;viewport.add_child(node)
 # Light motes drifting over the meadow.
 _mote_layer(90,AABB(Vector3(-8,.2,-14),Vector3(16,4.,18)),Color(1.,.92,.98,.7),.08)

func _drift(delta: float) -> void:
 for m in motes:
  var node: MeshInstance3D=m.node;var home: Vector3=m.home;var ph: float=m.phase;var sp: float=m.speed
  node.position=home+Vector3(sin(clock*sp+ph)*.25,sin(clock*sp*1.3+ph*2.)*.18,cos(clock*sp*.8+ph)*.2)
 if swing:swing.rotation.x=sin(clock*1.35)*.42