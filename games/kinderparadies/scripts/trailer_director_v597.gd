extends RefCounted

# After Play 5.9.7 trailer director "Nachtschicht" (author tool, not in player builds).
#   godot --path . --write-movie trailer.avi --fixed-fps 30 --resolution 1920x1080 -- --trailer --trailer-v597
# Every shot prints "TRAILER MARK <name> <frame>"; tools/make-after-play-trailer-v597.py
# cuts the recording at these frames.
#   act 1  the quiet night shift inside the hall, the glass door opening,
#   act 2  Ultra Brutal: the yard, the wheel, trains, fairground, caravan,
#          coach, the microphone, then flashes of Nightwatch and Partynacht.
var game: Node3D
var cam: Camera3D
var frame:=0
var rng:=RandomNumberGenerator.new()
var yard: HappylandYard
var preview:=false
var shots_dir:=""
var old_director: RefCounted

func _tick() -> void:
 await game.get_tree().process_frame
 frame=Engine.get_frames_drawn()

func wait(seconds: float) -> void:
 for i in range(int(round(seconds*30.))):await _tick()

func mark(id: String) -> void:
 frame=Engine.get_frames_drawn()
 print("TRAILER MARK %s %d"%[id,frame])
 if preview:
  for at in [.4,1.6]:
   game.get_tree().create_timer(at).timeout.connect(func():game.get_viewport().get_texture().get_image().save_png(shots_dir.path_join("%s-%.1f.png"%[id,at])))

func free_cam(far:=140.,torch:=true) -> void:
 cam=Camera3D.new();cam.near=.05;cam.far=far;cam.fov=58.;game.world.add_child(cam);cam.make_current()
 if torch:
  var t:=SpotLight3D.new();t.light_color=Color("d8c9a4");t.light_energy=2.4;t.spot_range=22.;t.spot_angle=40.;t.spot_angle_attenuation=1.4;t.shadow_enabled=true;cam.add_child(t)

func dolly(id: String,a: Vector3,b: Vector3,look_a: Vector3,look_b: Vector3,seconds: float,fov:=58.,lead:=.5) -> void:
 cam.fov=fov;cam.global_position=a;cam.look_at(look_a,Vector3.UP)
 await wait(lead)
 mark(id)
 var n:=int(seconds*30.)
 for i in range(n):
  var k:=smoothstep(0.,1.,float(i)/n)
  cam.global_position=a.lerp(b,k);cam.look_at(look_a.lerp(look_b,k),Vector3.UP)
  await _tick()

func orbit(id: String,center: Vector3,radius: float,a0: float,a1: float,y0: float,y1: float,look_y: float,seconds: float,fov:=55.) -> void:
 cam.fov=fov
 var place:=func(k: float)->void:
  var a:=lerpf(a0,a1,k);cam.global_position=center+Vector3(cos(a)*radius,lerpf(y0,y1,k),sin(a)*radius);cam.look_at(center+Vector3.UP*look_y,Vector3.UP)
 place.call(0.);await wait(.5)
 mark(id)
 var n:=int(seconds*30.)
 for i in range(n):place.call(float(i)/n);await _tick()

# Keep the hidden guard outdoors so the yard clears its fog and opens the sky.
func park_guard(at: Vector3) -> void:
 var p: NightGuard=game.player
 p.global_position=at;p.velocity=Vector3.ZERO

# ---------------------------------------------------------------- run
func run(owner: Node3D) -> void:
 game=owner;rng.seed=597
 preview="--trailer-preview" in OS.get_cmdline_user_args()
 shots_dir=OS.get_environment("TEMP").path_join("after-play-trailer-v597-preview")
 DirAccess.make_dir_recursive_absolute(shots_dir)
 game.settings.quality=2;game.settings.grain=true;game.settings.volume=.85;game.settings.crosshair=false
 game.settings.subtitles=false;game.settings.sign_subtitles=false;game.settings.voice=0.;game._apply_settings()
 old_director=load("res://scripts/trailer_director.gd").new()
 await wait(1.)
 await act_hall()
 await act_yard()
 if not "--yard-only" in OS.get_cmdline_user_args():
  old_director.game=game
  await old_director.act_nightwatch()
  await old_director.act_party()
 mark("end")
 await wait(1.)
 game.get_tree().quit()

func act_hall() -> void:
 game._build_world("none");game._resume()
 game.hud.hide();game.player.active=false;game.player.lamp.hide();game.prompt.text="";game.player.hide()
 Input.mouse_mode=Input.MOUSE_MODE_VISIBLE
 free_cam()
 await wait(2.)
 await dolly("a1",Vector3(-6.6,1.7,3.6),Vector3(-7.4,1.55,6.6),Vector3(-8.4,1.2,9.6),Vector3(-8.9,1.1,10.2),4.5)
 await dolly("a2",Vector3(17.2,2.5,-9.6),Vector3(16.7,2.3,-7.9),Vector3(15.5,1.0,-1.2),Vector3(15.2,1.0,-.8),4.,66.)
 await dolly("a3",Vector3(4.4,2.3,11.4),Vector3(6.0,2.0,12.4),Vector3(11.0,1.1,16.2),Vector3(11.4,1.0,16.4),4.,64.)
 await dolly("a4",Vector3(8.2,1.7,-3.2),Vector3(9.4,1.5,-4.3),Vector3(10.75,.8,-5.95),Vector3(10.9,.8,-6.1),3.5)
 await dolly("a5",Vector3(-5.4,1.9,-25.8),Vector3(-3.4,1.6,-27.3),Vector3(.7,1.0,-30.),Vector3(.9,1.1,-30.2),3.5)

func act_yard() -> void:
 game._start_hard_shift()
 while game.world_loading:await game.get_tree().process_frame
 game.intro.skip();game._resume()
 var guard: NightGuard=game.player
 guard.active=false;guard.hide();guard.lamp.hide();guard.torch_body.hide();game.hud.hide();game.prompt.text=""
 if game.mic_warden:game.mic_warden.reset()
 yard=game.world.yard
 Input.mouse_mode=Input.MOUSE_MODE_VISIBLE
 # The glass door: from the dark hall, it swings open onto the night.
 park_guard(Vector3(-5.,0,8.))
 free_cam(900.)
 await wait(2.)
 cam.fov=52.;cam.global_position=Vector3(-7.2,1.6,9.4);cam.look_at(Vector3(-16.,1.5,9.4),Vector3.UP)
 await wait(.5)
 mark("d1")
 await wait(.6)
 game.world.backstage.interact_exit(guard)
 for i in range(int(3.4*30)):
  var k:=smoothstep(0.,1.,i/(3.4*30.))
  cam.global_position=Vector3(-7.2,1.6,9.4).lerp(Vector3(-9.6,1.6,9.4),k);cam.look_at(Vector3(-16.,1.5,9.4).lerp(Vector3(-20.,1.6,9.),k),Vector3.UP)
  await _tick()
 # Outside now: no torch on the free camera, the yard lights carry the scenes.
 cam.queue_free();park_guard(Vector3(-30.,0,-40.))
 free_cam(900.,false)
 for i in range(40):await _tick()
 # The reveal: step out and tilt up to the Ferris wheel.
 await dolly("y2",Vector3(-19.,1.7,8.5),Vector3(-22.5,4.,4.),Vector3(-34.,4.,-20.),Vector3(-34.,26.,-54.),5.,62.)
 # A train through the station, straight at the lens.
 cam.fov=48.;cam.global_position=Vector3(-61.9,1.5,-24.);cam.look_at(Vector3(-65.,1.6,30.),Vector3.UP)
 await wait(.5)
 yard.clock=(330.-60.)/YardTrain.SPEED
 mark("y3")
 for i in range(int(3.6*30)):
  cam.global_position=Vector3(-61.9,1.5,-24.)+Vector3(sin(i*.9)*.012,cos(i*1.1)*.01,0)*clampf(float(i-50)/20.,0.,1.)
  await _tick()
 # The footbridge, glazed and humming, the train passing below.
 yard.clock=(330.+20.)/YardTrain.SPEED
 await dolly("y4",Vector3(-58.,8.9,-57.4),Vector3(-66.,8.9,-57.4),Vector3(-75.,8.4,-57.4),Vector3(-75.,8.2,-57.4),3.,64.)
 # The neon arch over the fairground entrance.
 await dolly("y5",Vector3(-48.5,1.6,-66.),Vector3(-48.5,2.4,-79.),Vector3(-48.5,4.6,-90.),Vector3(-48.5,5.,-90.),3.,58.)
 # Around the carousel.
 await orbit("y6",Vector3(-42.,0,-101.),9.5,-PI*.5,-PI*.08,2.,3.4,2.6,4.,55.)
 # Through the dodgems.
 await dolly("y7",Vector3(-27.5,1.,-93.),Vector3(-20.5,1.,-103.),Vector3(-21.,.6,-104.),Vector3(-16.5,.6,-109.),3.,60.)
 # Can alley, close.
 await dolly("y8",Vector3(-46.,1.55,-93.4),Vector3(-48.6,1.5,-93.8),Vector3(-53.,1.2,-94.),Vector3(-53.,1.25,-94.),2.4,52.)
 # Along the coach: the dolls still sit by the windows.
 await dolly("y10",Vector3(-40.,2.4,-80.2),Vector3(-32.,2.3,-80.2),Vector3(-38.5,2.1,-76.),Vector3(-30.5,2.1,-76.),3.,52.)
 # Slowly towards the caravan window. Someone is standing behind the curtain.
 await dolly("y9",Vector3(-19.6,1.75,-68.5),Vector3(-19.6,1.93,-72.9),Vector3(-19.6,1.95,-74.85),Vector3(-19.6,1.95,-74.85),4.,50.)
 # Dead end.
 await dolly("y11",Vector3(-59.2,1.9,-75.5),Vector3(-59.2,2.05,-78.9),Vector3(-59.2,2.3,-81.2),Vector3(-59.2,2.4,-81.2),2.4,55.)
 # The petrol station, the lot under its sodium lamps.
 await dolly("y13",Vector3(-36.,1.7,7.),Vector3(-36.,1.8,12.5),Vector3(-36.,2.2,24.),Vector3(-36.,2.4,24.),2.4,60.)
 await dolly("y12",Vector3(-19.,5.,10.),Vector3(-26.,6.5,5.),Vector3(-40.,1.,-22.),Vector3(-42.,1.,-30.),3.,62.)
 # Under the wheel, looking up.
 await dolly("y14",Vector3(-30.,1.2,-46.),Vector3(-36.,1.4,-46.5),Vector3(-34.,30.,-54.),Vector3(-34.,30.,-54.),3.,70.)
 # The microphone hears you: the guard's own view, lamps flicker, the warning.
 cam.queue_free()
 guard.show();guard.torch_body.show();guard.lamp.show();guard.lamp_on=true;guard.camera.make_current()
 guard.global_position=Vector3(-21.,0,-66.);guard.velocity=Vector3.ZERO;guard.rotation.y=.15;guard.camera.rotation.x=.02
 for i in range(30):await _tick()
 mark("y15")
 await wait(.5)
 if game.mic_warden:game.mic_warden.strike()
 await wait(3.)
 if game.mic_warden:game.mic_warden.reset()
 # Tiny: the fuel price changes while you look at it.
 guard.hide();guard.lamp.hide();guard.torch_body.hide();park_guard(Vector3(-30.,0,-40.))
 free_cam(900.,false)
 cam.fov=40.;cam.global_position=Vector3(-26.5,5.4,15.);cam.look_at(Vector3(-31.2,6.,15.),Vector3.UP)
 await wait(.5)
 yard.expansion.flicker=yard.expansion.flicker.filter(func(f):return not f.has("label_pair"))
 for label in yard.expansion.price_labels:label.modulate=Color(1.6,1.2,.4,1.)
 mark("y17")
 for i in range(60):
  cam.global_position=Vector3(-26.5,5.4,15.).lerp(Vector3(-28.6,5.8,15.),smoothstep(0.,1.,i/60.));cam.look_at(Vector3(-31.2,6.,15.),Vector3.UP)
  if i==24:yard.configure("yard_fuel_price")
  await _tick()
 yard.configure("none");cam.queue_free()
 # The finale: high above the fairground, the wheel turning behind it.
 free_cam(900.,false)
 await dolly("y16",Vector3(-12.,14.,-120.),Vector3(-16.,18.,-112.),Vector3(-42.,2.,-100.),Vector3(-36.,10.,-70.),4.,60.)
 cam.queue_free()
