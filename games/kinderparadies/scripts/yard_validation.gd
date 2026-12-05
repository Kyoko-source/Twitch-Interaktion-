extends RefCounted

# 5.9.0 brutal mode: difficulty menu, the yard (wheel, station, trains), the
# open glass door without an escape ending, yard anomalies, saves.

func settle(game: Node3D,frames: int=20) -> void:
 for i in range(frames):await game.get_tree().physics_frame

func walk(game: Node3D,to: Vector3,frames: int=700) -> bool:
 var guard: NightGuard=game.player;guard.active=true
 Input.action_press("forward")
 for i in range(frames):
  var d:=to-guard.position;guard.rotation.y=atan2(-d.x,-d.z)
  if Vector2(d.x,d.z).length()<.2:break
  await game.get_tree().physics_frame
 Input.action_release("forward")
 await settle(game,10)
 var reached:=Vector2(guard.position.x-to.x,guard.position.z-to.z).length()<.45
 print("YARD WALK ",to," -> ",guard.position," ",reached)
 return reached

func run(game: Node3D,verify: Callable) -> void:
 # Difficulty menu. Earlier suites may leave the game loop paused.
 game.set_process(true);game.player.set_physics_process(true);game._main_menu();(game.menu.find_child("MainMenuAction0",true,false) as Button).pressed.emit()
 var normal:=game.menu.find_child("Difficulty_normal",true,false) as Button
 var brutal:=game.menu.find_child("Difficulty_brutal",true,false) as Button
 verify.call(game.phase=="difficulty" and normal!=null and brutal!=null,"New night shift does not ask for the difficulty")
 var brutal_name:=game.menu.find_child("DifficultyName_brutal",true,false) as Label;var normal_name:=game.menu.find_child("DifficultyName_normal",true,false) as Label
 verify.call(brutal_name!=null and brutal_name.text==NightMenus.BRUTAL and normal_name.text=="Normal","Difficulty names are wrong")
 verify.call(game.menu.find_children("Stage_*","SubViewportContainer",true,false).size()==2,"The difficulty screen is not split into two 3D stages")
 # Brutal shift.
 var started:=Time.get_ticks_usec()
 game._start_hard_shift()
 while game.world_loading:await game.get_tree().process_frame
 game.intro.skip();game._resume();game.player.active=false
 var w: PlayWorld=game.world;var yard: HappylandYard=w.yard
 print("YARD BUILD ms ",(Time.get_ticks_usec()-started)/1000.)
 verify.call(game.state.hard and yard!=null,"Brutal mode does not build the yard")
 if yard==null:return
 verify.call(yard.wheel.gondolas.size()==32 and yard.trains.size()==2 and yard.chimes.size()==2,"Wheel, trains or platform speakers are missing")
 verify.call(yard.fence_panels.size()>60 and yard.signs.size()==4 and yard.board_lines.size()==4 and yard.hands.size()==2,"Fences, station signs, board or clock are missing")
 verify.call(w.backstage.exit_key_owned and game._exit_unlocked() and not game.archive.parking_key_found,"The glass door is still locked in brutal mode")
 verify.call(game.round_label.text.contains("ULTRA BRUTAL"),"HUD does not show the brutal mode: "+game.round_label.text)
 verify.call(game.mic_wanted(),"The microphone is not forced on in the brutal mode")
 game._refresh_hud()
 # Through the open door into the yard: no escape ending.
 var guard: NightGuard=game.player
 w.backstage.interact_exit(guard);await settle(game,90)
 verify.call(w.backstage.exit_open,"The entrance door does not open")
 guard.position=Vector3(-13.,0,9.4);guard.velocity=Vector3.ZERO;await settle(game,4)
 var out_ok:bool=await walk(game,Vector3(-24.,0,9.4))
 await settle(game,30)
 verify.call(out_ok and game.phase=="play" and not game.secret_ending,"Leaving through the door still ends the shift")
 verify.call(HappylandYard.is_outside(guard.position) and guard.is_on_floor() and guard.position.y>-.1,"The guard is not standing in the yard: "+str(guard.position))
 # Up the ramp onto the platform, then along it.
 var ramp_ok:bool=await walk(game,Vector3(-58.4,0,9.4),1400)
 verify.call(ramp_ok and guard.position.y>HappylandYard.PLATFORM_TOP-.05,"The station ramp does not lead onto the platform: "+str(guard.position))
 var along_ok:bool=await walk(game,Vector3(-58.4,0,-30.),1800)
 verify.call(along_ok,"The platform cannot be walked along")
 var space:=game.get_world_3d().direct_space_state
 var hit:=space.intersect_ray(PhysicsRayQueryParameters3D.create(Vector3(-62.,1.6,-20.),Vector3(-67.,1.6,-20.)))
 verify.call(not hit.is_empty() and absf(hit.position.x-HappylandYard.EDGE_X)<.2,"Nothing keeps the guard off the tracks")
 # 5.9.5: the footbridge, the car park ramp and the station building are walkable.
 guard.position=Vector3(-57.3,.6,-79.);guard.velocity=Vector3.ZERO;await settle(game,6)
 var up_ok:bool=await walk(game,Vector3(-57.3,0,-59.4),900)
 verify.call(up_ok and guard.position.y>6.9,"The footbridge stairs do not lead up: "+str(guard.position))
 var across_ok:bool=await walk(game,Vector3(-72.95,0,-57.4),900)
 verify.call(across_ok and guard.position.y>6.9,"The footbridge deck cannot be crossed: "+str(guard.position))
 var down_ok:bool=await walk(game,Vector3(-72.95,0,-35.),900)
 verify.call(down_ok and absf(guard.position.y-HappylandYard.PLATFORM_TOP)<.1,"The stairs do not lead down to platform 2: "+str(guard.position))
 # 5.9.6: neither the deck ends nor the noise wall let anyone fall out.
 await walk(game,Vector3(-80.,0,-35.),300)
 verify.call(guard.position.x>HappylandYard.WALL_X and guard.position.y>.4,"Platform 2 lets the guard walk through the noise wall: "+str(guard.position))
 guard.position=Vector3(-70.,7.25,-57.4);guard.velocity=Vector3.ZERO;await settle(game,6)
 await walk(game,Vector3(-80.,0,-57.4),300)
 verify.call(guard.position.x>-74.3 and guard.position.y>6.9,"The west end of the footbridge is open: "+str(guard.position))
 guard.position=Vector3(-60.,7.25,-57.4);guard.velocity=Vector3.ZERO;await settle(game,6)
 await walk(game,Vector3(-50.,0,-57.4),300)
 verify.call(guard.position.x< -55.7 and guard.position.y>6.9,"The east end of the footbridge is open: "+str(guard.position))
 var in_yard:=0
 for node: Node in yard.get_children():
  if node is MultiMeshInstance3D and str(node.name).begins_with("Conifers"):
   var mm: MultiMesh=(node as MultiMeshInstance3D).multimesh
   for i in range(mm.instance_count):
    var o:=mm.get_instance_transform(i).origin
    if o.x>HappylandYard.EDGE_X and o.x<HappylandYard.FACADE_X and o.z>HappylandYard.SOUTH and o.z<HappylandYard.NORTH_FAR:in_yard+=1
 verify.call(in_yard==0,"Forest trees grow inside the yard: %d"%in_yard)
 guard.position=Vector3(-21.,0,-121.);guard.velocity=Vector3.ZERO;await settle(game,6)
 var ramp_up:bool=await walk(game,Vector3(-21.,0,-155.),1200)
 verify.call(ramp_up and guard.position.y>3.1,"The car park ramp does not reach the upper deck: "+str(guard.position))
 guard.position=Vector3(-49.,0,12.);guard.velocity=Vector3.ZERO;await settle(game,6)
 var inside_ok:bool=await walk(game,Vector3(-49.,0,22.),600)
 verify.call(inside_ok and guard.position.y>.5,"The station building cannot be entered: "+str(guard.position))
 var ex: YardExpansion=yard.expansion
 verify.call(ex.horses.size()==12 and ex.scooters.size()==6 and ex.prizes.size()==10 and ex.dolls.size()==7 and ex.garage_cars.size()==7,"Fairground, coach or car park is incomplete: "+JSON.stringify(ex.snapshot()))
 # Outdoors the air clears and the view reaches the wheel.
 for i in range(5):yard.tick(1.,true,guard)
 verify.call(yard.outdoor>.99 and guard.camera.far>=800 and w.environment.environment.volumetric_fog_density<.03 and yard.mist.size()==4,"The yard keeps the indoor fog or a short view distance")
 guard.lamp_on=true;guard.torch_body.burst=-1;guard.torch_body.tick(.016,true,0.,guard)
 verify.call(guard.torch_body.outdoor>.99 and guard.lamp.spot_range>40. and guard.lamp.light_energy>GuardTorch.BASE_ENERGY*2.,"The torch is as weak outside as in the hall: "+str([guard.lamp.spot_range,guard.lamp.light_energy]))
 verify.call(guard.lamp.position.distance_to(guard.torch_body.transform*Vector3(0,0,-.28))<.05 and guard.lamp.light_volumetric_fog_energy<2.,"Outside, the torch cone does not start at the lens or glares: "+str([guard.lamp.position,guard.lamp.light_volumetric_fog_energy]))
 verify.call(ex.inner_horses.size()==6 and ex.carousel.get_node("Spinner").get_child_count()>100,"The carousel is not dressed")
 # A train through the station: lit, moving, with passengers in the windows.
 var train: YardTrain=yard.trains[0]
 yard.clock=(330.-HappylandYard.STATION_Z)/YardTrain.SPEED-.05;train.tick(yard.clock,true)
 verify.call(train.visible and absf(train.head-HappylandYard.STATION_Z)<3. and train.speed_now>25.,"Track 1 train does not run through the station at speed: "+JSON.stringify(train.snapshot()))
 verify.call(train.lights.all(func(l):return l.visible) and train.people[0].visible and not train.people[1].visible,"Train interior is dark or shows the wrong passengers")
 verify.call(train.cues.has("chime") and not train.horn.playing,"No platform gong before the run-through, or the train still hoots")
 verify.call(yard.lot!=null and yard.lot.cars.size()>=9 and yard.lot.neon_letters.size()==9 and yard.lot.lamp_flicker.size()>=3,"The parking lot is not dressed")
 verify.call(absf(train.period-YardTrain.CYCLE)<.01 and absf(yard.trains[1].offset-YardTrain.CYCLE*.5)<.01,"Trains do not come every 30 seconds: "+str([train.period,yard.trains[1].offset]))
 # Several trains pass without stopping.
 var heads: Array=[]
 for k in range(6):train.tick(yard.clock+k*.5,true);heads.append(train.head)
 verify.call(heads[5]<heads[0]-60.,"The train does not keep running")
 # Ferris wheel turns, gondolas stay level.
 var a0:=yard.wheel.angle;yard.wheel.tick(2.,true)
 verify.call(yard.wheel.angle>a0 and absf(yard.wheel.gondolas[5].rotation.z)<.05,"The Ferris wheel does not turn or the gondolas tip")
 var bottom:=yard.wheel.position.y-YardWheel.RADIUS-2.45
 verify.call(bottom>.9 and bottom<1.3,"The lowest gondola does not meet the boarding deck: "+str(bottom))
 # Inside again: the hall fog returns.
 guard.position=Vector3(-5.,0,8.);for i in range(4):yard.tick(1.,true,guard)
 verify.call(yard.outdoor<.01,"Indoor fog does not return")
 verify.call(yard.safe_pose(Vector3(-30,0,0)) and not yard.safe_pose(Vector3(-5,0,0)) and not yard.safe_pose(Vector3(-34,0,-56)),"Yard safe poses are wrong")
 # Save and continue keeps the brutal mode and the yard.
 game._save();var saved=JSON.parse_string(game._persistent_text(game.SAVE))
 var check:=PatrolState.new()
 verify.call(saved is Dictionary and check.restore(saved.patrol) and check.hard,"Brutal mode is lost in the save")
 verify.call(game.shift_save_info().get("hard",false),"Continue card does not know the brutal mode")
 # Yard anomalies, each on a freshly built world.
 for id in HappylandYard.IDS+YardExpansion.IDS:
  game.state.current=id;game._build_world(id);game.player.active=false
  var y: HappylandYard=game.world.yard
  verify.call(y!=null and y.anomaly==id,"Yard anomaly is not applied: "+id)
  if y==null:continue
  match id:
   "yard_wheel_reverse":verify.call(y.wheel.spin_speed()<0,"Wheel does not turn backwards")
   "yard_wheel_stopped":verify.call(y.wheel.spin_speed()==0,"Wheel keeps turning")
   "yard_gondola_missing":verify.call(y.wheel.snapshot().visible_gondolas==31,"No gondola is missing")
   "yard_wheel_red":verify.call(float(y.wheel.bulbs.get_shader_parameter("mode"))==1.,"Wheel lights are not red")
   "yard_train_stops":
    var t: YardTrain=y.trains[0]
    var dwell_at:=-1.
    for k in range(1600):
     if t.dwell_time(k*.05)>=4.:dwell_at=k*.05;break
    t.tick(dwell_at-t.offset,true)
    verify.call(t.stopping() and t.speed_now==0. and t.door_open>.9 and absf(t.head-HappylandYard.STOP_HEAD)<.5,"The train does not stop with open doors: "+JSON.stringify(t.snapshot()))
    verify.call(not y.trains[1].stopping(),"Both trains stop")
   "yard_passengers":verify.call(y.trains[0].people[1].visible and not y.trains[0].people[0].visible,"Passengers do not stand at the windows")
   "yard_train_dark":verify.call(y.trains.all(func(t):return t.dark and not t.lights[0].visible and not t.beam.visible),"Trains still have their lights on")
   "yard_clock":
    var s0:=y.station_seconds();y.clock+=10.
    verify.call(y.station_seconds()<s0,"Station clock runs forwards")
   "yard_board":verify.call(y.board_lines[0].text==HappylandYard.BOARD_WRONG[0],"Departure board unchanged")
   "yard_car":verify.call(y.car.position.distance_to(HappylandYard.CAR_BAY_WRONG)<.1,"Covered car did not move")
   "yard_sign":verify.call(y.signs.all(func(l):return l.text==HappylandYard.SIGN_WRONG),"Station sign unchanged")
   "yard_gondola_color":verify.call(y.wheel.gondolas[9].get_surface_override_material(0)!=y.wheel.gondolas[3].get_surface_override_material(0) and y.wheel.gondolas[9].get_surface_override_material(0)!=YardWheel.cache.paints[3],"Gondola colour unchanged")
   "yard_spoke_dark":verify.call(float(y.wheel.bulbs.get_shader_parameter("dark_spoke"))>0.,"No dark spoke")
   "yard_train_display":verify.call(y.trains[0].displays[0].text.begins_with("RB 14"),"Train display unchanged")
   "yard_red_coat":verify.call(y.trains[0].red_coat.visible,"No red coat in the train")
   "yard_balloon":verify.call(y.lot.balloon_rubber.albedo_color.b>.5,"Balloon is not blue")
   "yard_neon_letter":verify.call(y.lot.neon_dead==YardLot.NEON_DEAD_WRONG,"Neon letter unchanged")
   "yard_lamp_off":verify.call(not y.lot.lamp_nodes[YardLot.LAMP_OFF].spot.visible,"Lamp still lit")
   "yard_car_color":verify.call((y.lot.car_paints[0] as ShaderMaterial).get_shader_parameter("paint").g>(y.lot.car_paints[0] as ShaderMaterial).get_shader_parameter("paint").r,"Car still red")
   "yard_cone":verify.call(y.lot.fallen_cones[0].rotation==Vector3.ZERO,"Cone still fallen")
   "yard_truck_open":verify.call(not y.lot.shutter.visible,"Food truck shutter unchanged")
   "yard_bus_display":verify.call(y.expansion.bus_display.text==YardExpansion.BUS_TEXT_WRONG,"Coach display unchanged")
   "yard_bus_doll":verify.call(not y.expansion.dolls[2].visible,"No doll missing in the coach")
   "yard_camper_dark":verify.call(not y.expansion.camper_light.visible,"Camper still lit")
   "yard_carousel_horse":verify.call(absf(y.expansion.horses[5].rotation.y-float(y.expansion.horses[5].get_meta("yaw")))>3.,"Carousel horse not turned")
   "yard_scooter":verify.call(y.expansion.scooters[1].transform!=y.expansion.scooter_homes[1],"Dodgem did not move")
   "yard_prize":verify.call(not y.expansion.prizes[6].visible,"No prize missing")
   "yard_counter":verify.call(y.expansion.counter_light.visible,"Ticket counter still dark")
   "yard_fuel_price":verify.call(y.expansion.price_label.text==YardExpansion.PRICES_WRONG,"Fuel price unchanged")
   "yard_garage_car":verify.call(not y.expansion.garage_cars[3].visible,"No car missing in the car park")
   "yard_bridge_light":verify.call(not y.expansion.bridge_lights[0].visible,"Footbridge still lit")
 # Brutal deck: only quiet catalogue anomalies, details and yard anomalies.
 var deck:=PatrolState.new();deck.hard=true;deck.start(5900)
 var seen: Array=[]
 for r in range(12):
  deck.decide(deck.current!="none")
  if deck.current!="none":seen.append(deck.current)
 verify.call(not seen.is_empty() and seen.all(func(id):return id=="detail" or id.begins_with("yard_") or PatrolState.tier_of(id)>=2),"Brutal mode draws loud anomalies: "+str(seen))
 verify.call(deck.hard_strength()<=.2,"Brutal details are too large")
 # The normal shift has no yard and keeps its escape ending.
 game._request_shift()
 while game.world_loading:await game.get_tree().process_frame
 game.intro.skip();game.player.active=false
 verify.call(not game.state.hard and game.world.yard==null and not game._exit_unlocked(),"Normal mode builds the yard or unlocks the door")
 verify.call(game.player.camera.far<100.,"Normal mode keeps the yard view distance")
 verify.call(not game.mic_wanted() or bool(game.settings.mic),"Microphone forced outside the brutal shift")
 game._main_menu()
