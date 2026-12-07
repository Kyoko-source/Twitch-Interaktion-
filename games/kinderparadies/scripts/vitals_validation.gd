extends RefCounted

# 6.0.0: the security pager and the guard's vitals (scripts/guard_vitals.gd,
# scripts/security_pager.gd): room temperatures, the cold kitchen, stress in
# the dark, the scare spike, stamina, the collapse and the Ultra Brutal belt.
var g: Node3D

func _run_for(seconds: float, step: float=.1) -> void:
 var t:=0.0
 while t<seconds:g.vitals.tick(step);t+=step

func run(game: Node3D,verify: Callable) -> void:
 g=game
 verify.call(game.DEFAULT_SETTINGS.pager==true and game.DEFAULT_SETTINGS.vitals_fx==true,"Pager or pulse effects are off by default")
 var q_bound:=false
 for e in InputMap.action_get_events("pager"):q_bound=q_bound or (e is InputEventKey and e.physical_keycode==KEY_Q)
 verify.call(q_bound,"Q does not raise the pager")
 for line in ["Du bist zusammengebrochen.","Pager anzeigen","Puls-Effekte (Unschärfe und Rot)"]:
  verify.call(AfterPlayLanguage.messages.has(line),"Pager text has no English version: "+line)
 var pager_tex: Texture2D=load(SecurityPager.TEXTURE)
 verify.call(pager_tex!=null and pager_tex.get_size()==SecurityPager.SIZE,"Pager artwork is missing or has the wrong size")
 verify.call(load(SecurityPager.FONT)!=null,"Pager LCD font is missing")

 game._new_shift();game.intro.skip();game.set_process(false)
 game.phase="play";game.player.active=true;game.player.set_physics_process(false)
 var v: GuardVitals=game.vitals
 v.reset();game.player.lamp_on=true;game.player.velocity=Vector3.ZERO;game.player.fright=0
 # Temperature: each room its own value, the cold kitchen anomaly at -12 °C.
 game.state.current="none"
 game.player.global_position=Vector3(-12,0,-27)
 _run_for(25)
 verify.call(v.running,"Vitals do not run in the normal shift")
 verify.call(v.area=="kitchen" and absf(v.temperature-19.0)<.5,"Kitchen is not at its normal 19 °C: %s %.1f"%[v.area,v.temperature])
 game.state.current=NightDetails.BREATH_ID
 _run_for(20)
 verify.call(v.temperature< -11.0,"The cold kitchen anomaly does not reach -12 °C: %.1f"%v.temperature)
 game.state.current="none"
 game.player.global_position=Vector3(0,0,-27)
 _run_for(25)
 verify.call(v.area=="cinema" and absf(v.temperature-17.5)<.5,"Cinema is not at its normal 17.5 °C")
 var rooms: Array=GuardVitals.ROOM_TEMP.keys()
 var distinct:={}
 for r in rooms:distinct[GuardVitals.ROOM_TEMP[r]]=true
 verify.call(distinct.size()>=rooms.size()-1,"Rooms share their temperatures, nothing to memorise")
 verify.call(GuardVitals.ROOM_TEMP.outside<GuardVitals.ROOM_TEMP.hall-8 and GuardVitals.ROOM_TEMP.yard<GuardVitals.ROOM_TEMP.hall-8,"Outside is not colder")
 # Calm: resting pulse.
 game.player.global_position=Vector3(2,0,4)
 _run_for(10)
 verify.call(v.bpm>60 and v.bpm<85 and not v.critical(),"Resting pulse is not calm: %d"%roundi(v.bpm))
 verify.call(not v.fx.visible,"Pulse effects show while calm")
 # Darkness: the pulse climbs after a grace period.
 game.player.lamp_on=false
 _run_for(5)
 verify.call(v.bpm<90,"Darkness hits before its grace period")
 _run_for(25)
 verify.call(v.stress>.5 and v.bpm>110,"Long darkness does not raise the pulse: %d"%roundi(v.bpm))
 verify.call(v.fx.visible,"No red edges or blur with a racing heart")
 # Light and standing still calm it again.
 game.player.lamp_on=true
 _run_for(60)
 verify.call(v.bpm<90 and v.stress<.1,"Light and stillness do not calm the pulse: %d"%roundi(v.bpm))
 # A jumpscare sends it critical; in the light it settles without a collapse.
 JumpscareFX.fire(1.0);_run_for(.1)
 verify.call(v.critical() and v.bpm>=165,"A jumpscare does not send the pulse critical")
 game.jumpscare.stop()
 _run_for(40)
 verify.call(not v.fired and not v.critical(),"One scare in the light already makes the guard collapse")
 # Stamina: sprinting drains it, empty means no sprint until it recovers.
 v.reset()
 Input.action_press("sprint");game.player.velocity=Vector3(4.5,0,0)
 _run_for(3)
 verify.call(v.stamina<70 and v.stamina>40,"Sprinting does not drain stamina: %d"%roundi(v.stamina))
 _run_for(5)
 verify.call(v.exhausted and not v.can_sprint(),"Empty stamina still allows sprinting")
 Input.action_release("sprint");game.player.velocity=Vector3.ZERO
 _run_for(1)
 verify.call(not v.can_sprint(),"Stamina recovers instantly")
 _run_for(4)
 verify.call(v.can_sprint() and v.stamina>=GuardVitals.RECOVERED,"Stamina does not recover")
 _run_for(10)
 verify.call(v.stamina>99,"Stamina does not refill")
 # 6.0.1: calmed down after a close call, the pager stops at once.
 v.reset();v.critical_time=11.0;v.bpm=112.0;game.player.lamp_on=true
 _run_for(.1);game.pager.tick(.1,false,true)
 verify.call(not game.pager.alarming() and game.pager.beep_clock==0,"The pager keeps alarming after the pulse came down")
 _run_for(6)
 verify.call(v.critical_time==0.0,"The collapse timer does not settle after calming down: %.1f"%v.critical_time)
 # Pager: visible in the corner, readable in the normal shift.
 game.pager.raise=0;game.pager.tick(.1,false,true)
 verify.call(game.pager.visible,"Pager is not on screen in the normal shift")
 game.pager.tick(.1,false,false)
 verify.call(not game.pager.visible,"Pager setting does not hide it")
 # Ultra Brutal: on the belt until Q is held.
 game.pager.tick(.1,true,true)
 verify.call(not game.pager.visible,"Ultra Brutal shows the pager without Q")
 Input.action_press("pager");game.pager.tick(.1,true,true)
 verify.call(game.pager.visible and game.pager.raise>0,"Holding Q does not raise the pager")
 Input.action_release("pager");game.pager.tick(1.0,true,true)
 verify.call(not game.pager.visible,"The pager stays up after Q is released")
 # Endless and tutorial do not know the pager.
 game.state.endless=true;_run_for(.2)
 verify.call(not v.running,"Vitals run in the endless mode")
 game.state.endless=false
 # Darkness after a scare: critical, the pager beeps, then the collapse.
 v.reset();game.player.lamp_on=false;game.player.global_position=Vector3(2,0,4)
 var streak: int=game.state.streak
 var current: String=game.state.current
 JumpscareFX.fire(1.0)
 var t:=0.0;var beeped:=false
 while t<GuardVitals.FAINT_AFTER+6 and game.phase=="play":
  v.tick(.1);game.pager.tick(.1,false,true);beeped=beeped or game.pager.beep.playing;t+=.1
 game.jumpscare.stop()
 verify.call(game.phase=="faint","Staying critical in the dark does not make the guard collapse")
 verify.call(t>=GuardVitals.FAINT_AFTER-.5,"The collapse comes too early: %.1f s"%t)
 verify.call(beeped,"The pager does not beep before the collapse")
 var wait:=0.0
 while game.phase=="faint" and wait<12.0:
  await game.get_tree().create_timer(.25).timeout;wait+=.25
 # 6.0.0: the ambulance comes in between (ambulance_validation covers it).
 verify.call(game.phase=="ambulance" and is_instance_valid(game.ambulance),"The collapse does not lead into the ambulance")
 if is_instance_valid(game.ambulance):game.ambulance.finish("outside")
 wait=0.0
 while game.phase=="ambulance" and wait<12.0:
  await game.get_tree().create_timer(.25).timeout;wait+=.25
 verify.call(game.phase=="arrival","After the collapse the guard does not wake for the same round")
 verify.call(game.state.streak==streak and game.state.current==current,"The collapse costs the shift's progress")
 verify.call(not v.fired and v.bpm<80,"Vitals are not reset after waking")
 game.player.lamp_on=true
 var args:=OS.get_cmdline_user_args()
 if "--pager-shot" in args:await shots(game,args[args.find("--pager-shot")+1])
 game.player.set_physics_process(true);game.set_process(true)
 game._main_menu()

# --pager-shot <folder>: pictures of the pager, calm and critical, for review.
func shots(game: Node3D, folder: String) -> void:
 game._resume();game.set_process(false);game.player.set_physics_process(false)
 game.player.global_position=Vector3(2,0,6);game.player.rotation.y=0;game.player.camera.rotation.x=0
 var v: GuardVitals=game.vitals
 v.reset();game.player.lamp_on=true;game.player.lamp.visible=true
 for i in range(60):
  v.tick(1.0/30);game.pager.tick(1.0/30,false,true);await game.get_tree().process_frame
 await RenderingServer.frame_post_draw
 game.get_viewport().get_texture().get_image().save_png(folder+"/pager-calm.png")
 JumpscareFX.fire(1.0);game.jumpscare.stop();v.critical_time=9.0
 Input.action_press("sprint");game.player.velocity=Vector3(4.5,0,0)
 for i in range(90):
  v.tick(1.0/30);game.pager.tick(1.0/30,false,true);await game.get_tree().process_frame
 Input.action_release("sprint");game.player.velocity=Vector3.ZERO
 await RenderingServer.frame_post_draw
 game.get_viewport().get_texture().get_image().save_png(folder+"/pager-critical.png")
 Input.action_press("pager")
 for i in range(20):
  v.tick(1.0/30);game.pager.tick(1.0/30,true,true);await game.get_tree().process_frame
 await RenderingServer.frame_post_draw
 game.get_viewport().get_texture().get_image().save_png(folder+"/pager-raised.png")
 Input.action_release("pager")
