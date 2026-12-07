extends RefCounted

# 6.0.0: the collapse leads into the ambulance (scripts/ambulance_ride.gd):
# subtitles, the crash, the dead paramedic, unbuckling, walking to the rear
# doors, opening them, stepping out into the forest, the girl with the knife:
# leaving her be restarts the round, overpowering her ends in ending 5.
# --ambulance-shot <folder> also saves pictures of the key moments.
var g: Node3D
var folder:=""

func _advance(ride: AmbulanceRide, seconds: float, step: float=1.0/30.0, frames: bool=false) -> void:
 var t:=0.0
 while t<seconds and not ride.done:
  ride.tick(step);t+=step
  if frames:await g.get_tree().process_frame

func _shot(ride: AmbulanceRide, file: String, target: Vector3=Vector3.INF) -> void:
 if folder.is_empty():return
 if target!=Vector3.INF:
  var eye:=ride.head.global_position
  ride.look_base=Basis.looking_at(ride.body.global_basis.inverse()*(target-eye),Vector3.UP);ride.yaw=0;ride.pitch=0
 for i in range(6):
  ride.tick(1.0/60.0);await g.get_tree().process_frame
 await RenderingServer.frame_post_draw
 g.get_viewport().get_texture().get_image().save_png(folder+"/"+file)

func run(game: Node3D,verify: Callable) -> void:
 g=game
 var args:=OS.get_cmdline_user_args()
 if "--ambulance-shot" in args:folder=args[args.find("--ambulance-shot")+1]
 for line in AmbulanceRide.LINES:
  verify.call(AfterPlayLanguage.messages.has(str(line[2])),"Ambulance line has no English version: "+str(line[2]))
 for line in ["E halten · Gurte lösen","E · Hecktür öffnen","Leertaste halten · Überspringen","SANITÄTER","FAHRER","KIND","STIMMEN","Du kannst uns nicht entkommen.","Du kannst uns nicht entkommen …","F · Angreifen","F schnell drücken · Wehr dich!","Verblutet"]:
  verify.call(AfterPlayLanguage.messages.has(line),"Ambulance text has no English version: "+line)
 verify.call(load(AmbulanceRide.ROOT+"paramedic.glb")!=null,"Paramedic model is missing")
 verify.call(load(AmbulanceRide.ROOT+"paramedic-face-dead.png")!=null,"Dead paramedic face is missing")
 verify.call(load(AmbulanceRide.ROOT+"forest-girl.glb")!=null,"Forest girl model is missing")
 verify.call(load(AmbulanceRide.ROOT+"guard-body.glb")!=null,"Guard body model is missing")
 game.achievements.unlocked.erase("ambulance")

 game._new_shift();game.intro.skip()
 game.state.streak=4;game.state.current="none";game._resume()
 var streak: int=game.state.streak
 game._faint()
 var wait:=0.0
 while game.phase=="faint" and wait<8.0:
  await game.get_tree().create_timer(.2).timeout;wait+=.2
 verify.call(game.phase=="ambulance" and is_instance_valid(game.ambulance),"The collapse does not lead into the ambulance")
 if not is_instance_valid(game.ambulance):return
 var ride: AmbulanceRide=game.ambulance
 ride.set_process(false)
 verify.call(not ride.can_skip,"The first ambulance ride can be skipped")
 verify.call(ride.camera.current and not game.world.visible,"The ambulance does not take over the view")
 await _advance(ride,13.5)
 verify.call(ride.subtitle_panel.visible and "Pager" in ride.subtitle.text,"The paramedic does not mention the pager: "+ride.subtitle.text)
 verify.call(ride.monitor_screen.bpm>120 and not ride.monitor_screen.flatline,"The monitor does not show the racing heart")
 await _shot(ride,"ride-paramedic.png",ride.paramedic_head.global_position if ride.paramedic_head else Vector3.INF)
 await _shot(ride,"ride-feet.png",ride.body.to_global(Vector3(0,1.0,2.0)))
 await _advance(ride,AmbulanceRide.LINES[-1][0]+.4-ride.clock)
 verify.call("Kind" in ride.subtitle.text or "child" in ride.subtitle.text,"The driver does not shout about the child")
 await _advance(ride,AmbulanceRide.IMPACT_AT+.3-ride.clock)
 verify.call(ride.crash.playing and ride.shade.color.a>.9,"No impact: no crash sound or no cut")
 await _advance(ride,AmbulanceRide.RIDE_END+4.0-ride.clock)
 verify.call(ride.stage=="wreck","The ride does not end in the wreck: "+ride.stage)
 verify.call(ride.snapshot().paramedic_dead and ride.monitor_screen.flatline,"The paramedic is not dead or the monitor does not flatline")
 await _advance(ride,7.0)
 verify.call(ride.prompt.text==AfterPlayLanguage.t("E halten · Gurte lösen"),"No prompt to undo the straps: "+ride.prompt.text)
 await _shot(ride,"wreck-paramedic.png",ride.paramedic_head.global_position if ride.paramedic_head else Vector3.INF)
 await _shot(ride,"wreck-doors.png",ride.body.to_global(Vector3(0,1.3,2.0)))
 Input.action_press("interact")
 await _advance(ride,.8)
 verify.call(ride.stage=="wreck" and ride.hold>0,"Holding E does not start undoing the straps")
 await _advance(ride,1.2)
 Input.action_release("interact")
 # Let real frames pass, or the input still counts as "just pressed".
 await g.get_tree().process_frame;await g.get_tree().process_frame
 verify.call(ride.stage=="free","Holding E does not free the guard")
 await _advance(ride,2.6)
 verify.call(ride.standing>=1.0,"The guard does not stand up")
 Input.action_press("forward")
 await _advance(ride,4.0)
 Input.action_release("forward")
 verify.call(ride.player_pos.z>1.45 and ride.prompt.text==AfterPlayLanguage.t("E · Hecktür öffnen"),"The rear door is out of reach: %.2f %s"%[ride.player_pos.z,ride.prompt.text])
 verify.call(ride.player_pos.z<AmbulanceRide.DOOR_Z,"The guard walks through the closed door")
 ride.open_doors()
 await _advance(ride,1.6)
 verify.call(ride.door_open>=1.0,"The rear doors do not open")
 await _shot(ride,"doors-open.png",ride.body.to_global(Vector3(0,1.2,8.0)))
 await _shot(ride,"outside-back.png",ride.body.to_global(Vector3(0,1.0,-6.0)))
 ride.look_base=Basis.from_euler(Vector3(0,PI,0));ride.yaw=0;ride.pitch=0
 Input.action_press("forward")
 await _advance(ride,3.0)
 Input.action_release("forward")
 verify.call(ride.stage=="forest" and not ride.done,"Stepping out does not lead into the forest: "+ride.stage)
 verify.call(ride.head.get_parent()==ride and absf(ride.forest_pos.y-AmbulanceRide.FOREST_EYE)<.4,"Outside the guard does not stand on the forest floor")
 verify.call(ride.girl!=null and ride.girl.visible and ride.girl_knife!=null and ride.girl_knife.visible,"The girl with the knife is not waiting in the forest")
 await _shot_forest(ride,"forest-girl-far.png",ride.girl.global_position+Vector3(0,1.0,0))
 # Walk up to her.
 _aim(ride,ride.girl.global_position+Vector3(0,1.0,0))
 Input.action_press("forward")
 var walked:=0.0
 while ride.stage=="forest" and walked<16.0:
  _aim(ride,ride.girl.global_position+Vector3(0,1.0,0));await _advance(ride,.25);walked+=.25
 Input.action_release("forward")
 verify.call(ride.stage=="meet","Walking up to the girl does not start the encounter: %s %.2f"%[ride.stage,ride.girl_distance()])
 verify.call("entkommen" in ride.subtitle.text or "escape" in ride.subtitle.text,"The girl does not say her line: "+ride.subtitle.text)
 verify.call(ride.girl_distance()>=.7,"The guard walks into the girl")
 await _advance(ride,1.5)
 verify.call(ride.prompt.text==AfterPlayLanguage.t("F · Angreifen"),"No prompt to attack the girl: "+ride.prompt.text)
 await _shot_forest(ride,"forest-girl-near.png",ride.girl.global_position+Vector3(0,1.0,0))
 # Leaving her be: she comes for the guard, and the round starts again.
 await _advance(ride,AmbulanceRide.WAIT_LIMIT)
 verify.call(ride.stage=="lost" or ride.done,"Not attacking does not end the encounter: "+ride.stage)
 await _shot_forest(ride,"forest-lost.png")
 await _advance(ride,3.0)
 verify.call(ride.done,"The forest does not end after leaving the girl be")
 wait=0.0
 while game.phase=="ambulance" and wait<10.0:
  await game.get_tree().create_timer(.2).timeout;wait+=.2
 verify.call(game.phase=="arrival","After the ambulance the guard does not wake for the same round")
 verify.call(game.state.streak==streak,"The ambulance costs the shift's progress")
 verify.call(game.achievements.has("ambulance"),"No achievement for the ambulance ride")
 verify.call(not is_instance_valid(game.ambulance),"The ambulance stays in memory")
 # Second time: the ride can be skipped, straight into the forest. Attack.
 game.achievements.unlocked.erase("ending_5");game.album.entries.erase("5")
 game._resume();game._faint()
 wait=0.0
 while game.phase=="faint" and wait<8.0:
  await game.get_tree().create_timer(.2).timeout;wait+=.2
 if not is_instance_valid(game.ambulance):verify.call(false,"No ambulance on the second collapse");game._main_menu();return
 ride=game.ambulance
 verify.call(ride.can_skip,"A seen ambulance ride cannot be skipped")
 ride.set_process(false)
 Input.action_press("jump");ride.tick(.5);ride.tick(.5);Input.action_release("jump")
 verify.call(ride.stage=="forest" and not ride.done,"Holding Space does not skip to the forest: "+ride.stage)
 ride.forest_pos=ride.girl.position+Vector3(0,AmbulanceRide.FOREST_EYE-AmbulanceRide.GROUND_Y,2.4)
 _aim(ride,ride.girl.global_position+Vector3(0,1.0,0))
 await _advance(ride,1.6)
 verify.call(ride.stage=="meet","The encounter does not start after the skip")
 ride.start_fight()
 verify.call(ride.stage=="fight" and ride.ring_ui.visible,"Attacking does not start the struggle")
 await _advance(ride,2.0)
 verify.call(ride.fight_fill<.12,"The girl does not resist: the ring does not drain")
 for i in range(6):
  ride.attack_press();await _advance(ride,.06)
 await _shot_forest(ride,"forest-fight.png")
 var presses:=0
 while ride.stage=="fight" and presses<40:
  ride.attack_press();await _advance(ride,.06);presses+=1
 verify.call(ride.stage=="stab","Mashing F does not overpower the girl: "+ride.stage)
 verify.call(ride.guard_body.visible and ride.body_hanging.visible and not ride.body_knife.visible,"Before the stab the guard's own body is not there, arms down")
 await _advance(ride,AmbulanceRide.STAB_HIT+.5)
 verify.call(not ride.girl_knife.visible and ride.body_knife.visible,"The knife does not move from her hand into the guard's belly")
 verify.call(ride.body_wound.visible and not ride.body_hanging.visible and ride.stain.visible,"No hands on the wound or no blood on the shirt")
 verify.call(ride.pitch<-.8,"The guard does not look down at the knife: %.2f"%ride.pitch)
 await _shot_forest(ride,"forest-stab.png")
 await _advance(ride,AmbulanceRide.STAB_TIME)
 verify.call(ride.stage=="bleed","The stab does not hand over to bleeding: "+ride.stage)
 var stain_start: float=ride.stain.size.z
 await _advance(ride,2.0)
 Input.action_press("forward")
 await _advance(ride,6.0)
 Input.action_release("forward")
 verify.call(ride.blood_trail.size()>=3,"No blood on the forest floor: %d"%ride.blood_trail.size())
 verify.call(ride.stain.size.z>stain_start+.05,"The blood stain does not spread")
 ride.pitch=-1.1;await _shot_forest(ride,"forest-wound-down.png")
 verify.call(ride.heart_bpm<130 and float(ride.wound.material.get_shader_parameter("amount"))>.2,"Bleeding shows no slowing heart or red edges")
 await _shot_forest(ride,"forest-bleeding.png")
 await _advance(ride,AmbulanceRide.BLEED_TIME-ride.bleed_clock-.5)
 verify.call(ride.stage=="bleed" and not ride.done,"The guard collapses before thirty seconds")
 await _advance(ride,1.0)
 verify.call(ride.stage=="collapse","The guard does not collapse after thirty seconds")
 await _advance(ride,3.0)
 await _shot_forest(ride,"forest-collapse.png")
 await _advance(ride,5.0)
 verify.call(ride.done,"The collapse does not end the scene")
 wait=0.0
 while game.phase=="ambulance" and wait<10.0:
  await game.get_tree().create_timer(.2).timeout;wait+=.2
 verify.call(game.phase=="ending" and is_instance_valid(game.end_credits) and game.end_credits.ending_number==5,"Bleeding out does not lead to ending 5")
 if is_instance_valid(game.end_credits):verify.call(game.end_credits.end_title()==AfterPlayLanguage.t("Verblutet"),"Ending 5 is not titled Verblutet")
 verify.call(game.album.entries.has("5") and game.achievements.has("ending_5"),"Ending 5 is not in the album or achievements")
 if not folder.is_empty() and is_instance_valid(game.end_credits):
  await game.get_tree().create_timer(1.6).timeout
  await RenderingServer.frame_post_draw
  g.get_viewport().get_texture().get_image().save_png(folder+"/ending-5-title.png")
  game.end_credits.finish_scroll();await game.get_tree().create_timer(.8).timeout
  await RenderingServer.frame_post_draw
  g.get_viewport().get_texture().get_image().save_png(folder+"/ending-5-card.png")
 # The end card rebuilds the venue underneath; let it finish first.
 wait=0.0
 while is_instance_valid(game.end_credits) and not (game.end_credits.preparation_done or game.end_credits.done) and wait<20.0:
  await game.get_tree().create_timer(.2).timeout;wait+=.2
 game.achievements.unlocked.erase("ending_5");game.album.entries.erase("5")
 game._main_menu()

func _aim(ride: AmbulanceRide, target: Vector3) -> void:
 var d:=ride.global_basis.inverse()*(target-ride.head.global_position)
 ride.yaw=atan2(-d.x,-d.z);ride.pitch=atan2(d.y,Vector2(d.x,d.z).length())

func _shot_forest(ride: AmbulanceRide, file: String, target: Vector3=Vector3.INF) -> void:
 if folder.is_empty():return
 if target!=Vector3.INF:_aim(ride,target)
 for i in range(6):
  ride.tick(1.0/60.0);await g.get_tree().process_frame
 await RenderingServer.frame_post_draw
 g.get_viewport().get_texture().get_image().save_png(folder+"/"+file)
