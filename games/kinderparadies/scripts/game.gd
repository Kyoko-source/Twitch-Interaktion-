extends Node3D

var AUTHOR_TOOLS := OS.has_feature("editor") or OS.has_feature("qa")
var SAVE := "user://qa-%d-nachtwache-save.json"%OS.get_process_id() if AUTHOR_TOOLS and "--self-test" in OS.get_cmdline_user_args() else "user://qa-nachtwache-save.json" if OS.has_feature("qa") else "user://render-qa-save.json" if AUTHOR_TOOLS and "--render-qa" in OS.get_cmdline_user_args() else "user://nachtwache-save.json"
var SETTINGS := "user://qa-%d-nachtwache-settings.json"%OS.get_process_id() if AUTHOR_TOOLS and "--self-test" in OS.get_cmdline_user_args() else "user://qa-nachtwache-settings.json" if OS.has_feature("qa") else "user://render-qa-settings.json" if AUTHOR_TOOLS and "--render-qa" in OS.get_cmdline_user_args() else "user://nachtwache-settings.json"
var state := PatrolState.new()
var archive:=ArchiveState.new()
var archive_selected:=""
var inventory_back:="play"
var archive_input:=""
var chalk_drawing:=""
var party_reboot_until:=0
var world: PlayWorld
var player: NightGuard
var jumpscare: JumpscareFX
var phase := "menu"
var return_phase := "menu"
var ui: CanvasLayer
var menu: Control
var hud: Control
var round_label: Label
var prompt: Label
var notice: Label
var notice_time := 0.0
var post: ColorRect
var room_audio: AudioStreamPlayer
var weather: HappylandWeather
var menu_music: AudioStreamPlayer
var effect: AudioStreamPlayer
var interaction_hit:=Vector3.ZERO
const DEFAULT_SETTINGS={"volume":.7,"brightness":1.15,"sensitivity":.0022,"motion":true,"quality":2,"render_version":2,"fov":75,"render_scale":1.0,"grain":true,"vsync":true,"fps":0,"ambience":.8,"voice":1.0,"menu_music":.35,"invert_y":false,"crosshair":true,"language":"de","subtitles":true,"sign_subtitles":true,"strobe":true,"hand_actions":true,"body_motion":.65,"body_audio":.55,"mic":false,"mic_sensitivity":.5,"mic_device":"Default","pager":true,"vitals_fx":true}
var settings:=DEFAULT_SETTINGS.duplicate()
var settings_tab:="Bild"
var captions: AfterPlayCaptions
var mp: MultiplayerLink
var mp_starting:=false
var dialogue: GuardDialogue
var menu_camera: Camera3D
var menu_light: SpotLight3D
var menu_clock:=0.0
var menu_scare: DoorFailure
var crosshair: Label
var last_result := {}
var qa_callback
var telemetry_clock := 0.0
var has_session := false
var last_target := ""
var inspected_count := -1
var qa_layout := {}
var title_font: FontVariation
var save_clock := 0.0
var transition_shade: ColorRect
var door_failure: DoorFailure
var intro: ElevatorIntro
var intro_pending:=false
var wake_pending:=false
var arrival_pending:=false
var survived:=0
var death_reason:=""
var secret_ending:=false
# Secret plush ending (4.10.0): plushes in the inventory, the reception call.
# Lost on death and with every new shift, like the newspapers.
var plushes_found: Array[String]=[]
var plush_call:=""
var plush_ending: SecretPlushEnding
var death_label: Label
var end_credits: EndCredits
var memories: ArchiveMemories
var menu_reference_ready:=false
var world_loading:=false
var world_revision:=0
var loading_progress:=0.0
var world_build_count:=0
var start_warning: AfterPlayStartWarning
var album:=ShiftAlbum.new()
var anomaly_album:=AnomalyAlbum.new()
var ending_preview:=false
# Endless mode (4.14.0) keeps its own save; the normal shift is never touched.
var NORMAL_SAVE:=""
var ENDLESS_SAVE:=""
var endless_request:=false
var hard_request:=false
var endless_warning:=0
var achievements: AfterPlayAchievements
var nightwatch: Nightwatch
var zombies: ZombiesMode
var mic: MicListener
var mic_warden: MicWarden
var tutorial: AfterPlayTutorial
# 6.0.0: heart rate, temperature and stamina on the security pager.
var vitals: GuardVitals
var pager: SecurityPager
var ambulance: AmbulanceRide

func _ready() -> void:
 AfterPlayLanguage.setup()
 NORMAL_SAVE=SAVE;ENDLESS_SAVE=SAVE.get_basename()+"-endless.json"
 if OS.has_feature("web"): settings.quality=1
 _actions();_read_settings();album.build(self);anomaly_album.build(self)
 var stored_party_text:=_persistent_text(SAVE)
 var stored_party=JSON.parse_string(stored_party_text) if not stored_party_text.is_empty() else null
 if stored_party is Dictionary:party_reboot_until=clampi(int(stored_party.get("party_reboot_until",0)),0,int(Time.get_unix_time_from_system())+HappylandParty.REBOOT_SECONDS)
 var show_warning:=not (AUTHOR_TOOLS and ("--self-test" in OS.get_cmdline_user_args() or "--render-qa" in OS.get_cmdline_user_args() or "--trailer" in OS.get_cmdline_user_args() or "--trailer-preview" in OS.get_cmdline_user_args()))
 if show_warning:AudioServer.set_bus_mute(0,true)
 player=NightGuard.new();add_child(player);player.camera.current=true
 player.unstuck.connect(func(_automatic: bool):_announce("Du hast festgesteckt und bist ein Stück zurückgesetzt worden.",5))
 _build_world("none");player.reset_pose();menu_reference_ready=true
 _audio();_ui();door_failure=DoorFailure.new();player.camera.add_child(door_failure)
 achievements=AfterPlayAchievements.new();add_child(achievements);achievements.build(self)
 intro=ElevatorIntro.new();add_child(intro);intro.build(world,player);intro.finished.connect(_intro_finished)
 world.graphics.equipment(player,intro)
 menu_camera=Camera3D.new();menu_camera.fov=66;menu_camera.near=.06;menu_camera.far=70;add_child(menu_camera)
 menu_light=SpotLight3D.new();menu_light.light_color=Color("c8ba95");menu_light.light_energy=3.0;menu_light.spot_range=24;menu_light.spot_angle=48;menu_light.spot_angle_attenuation=1.5;menu_light.position=Vector3(0,.5,0);menu_camera.add_child(menu_light)
 menu_scare=DoorFailure.new();menu_camera.add_child(menu_scare)
 _apply_settings()
 get_tree().auto_accept_quit=false
 if OS.has_feature("qa"): _install_qa()
 if show_warning:
  phase="warning";menu.hide();hud.hide();world.hide();player.release();menu_camera.current=true;player.lamp.hide();world.atmosphere.set_active(false)
  start_warning=AfterPlayStartWarning.new();add_child(start_warning);start_warning.build(self);_telemetry()
  await start_warning.acknowledged
  start_warning.queue_free();start_warning=null;world.show();AudioServer.set_bus_mute(0,false);_apply_settings()
 _main_menu()
 if AUTHOR_TOOLS and "--self-test" in OS.get_cmdline_user_args(): call_deferred("_self_test")
 if AUTHOR_TOOLS and "--render-qa" in OS.get_cmdline_user_args(): call_deferred("_render_qa")
 if AUTHOR_TOOLS and ("--trailer" in OS.get_cmdline_user_args() or "--trailer-preview" in OS.get_cmdline_user_args()): call_deferred("_trailer")

func _actions() -> void:
 if not InputMap.has_action("crouch"):
  InputMap.add_action("crouch")
  for key in ([KEY_C] if OS.has_feature("web") else [KEY_C,KEY_CTRL]):
   var crouch_key:=InputEventKey.new();crouch_key.physical_keycode=key;InputMap.action_add_event("crouch",crouch_key)
 var keys:={"forward":[KEY_W,KEY_UP],"back":[KEY_S,KEY_DOWN],"left":[KEY_A,KEY_LEFT],"right":[KEY_D,KEY_RIGHT],"sprint":[KEY_SHIFT],"jump":[KEY_SPACE],"grab":[KEY_G],"turn_prop":[KEY_R],"interact":[KEY_E],"torch":[KEY_F],"notes":[KEY_TAB],"pager":[KEY_Q],"pause":[KEY_ESCAPE],"fullscreen":[KEY_F11]}
 for action in keys:
  if not InputMap.has_action(action): InputMap.add_action(action)
  for key in keys[action]:
   var event:=InputEventKey.new();event.physical_keycode=key;InputMap.action_add_event(action,event)

func _build_world(anomaly: String) -> void:
 world_revision+=1;world_loading=false
 menu_reference_ready=false;world_build_count+=1
 if player: player.drop_prop()
 if player and player.hands:player.hands.cancel()
 if world:
  if world.party:party_reboot_until=maxi(party_reboot_until,world.party.reboot_until)
  if world.chalk:chalk_drawing=world.chalk.serialize()
  _stop_scene_audio(world);remove_child(world);_retire_world(world)
 world=PlayWorld.new();world.hide();add_child(world);world.build();_connect_world(anomaly);world.show()

# The replaced world is freed one frame later and outside any of its own
# signals (a round change starts inside the lift's signal).
func _retire_world(old: Node) -> void:
 await get_tree().process_frame
 if is_instance_valid(old): old.free()

func _connect_world(anomaly: String) -> void:
 world.set_anomaly("none" if anomaly=="detail" or anomaly.begins_with("yard_") else anomaly)
 if player:player.camera.far=70.
 # 5.9.0: the brutal mode opens the yard behind the old main entrance.
 if state.hard and not state.endless:world.build_yard(anomaly)
 world.chalk.restore(chalk_drawing)
 world.party.reboot_until=party_reboot_until
 _sync_lift_floor()
 world.passages.boarded.connect(_board_lift);world.passages.sealed.connect(_finish_lift);world.passages.ambushed.connect(_door_death)
 world.horse_hunt.resolved.connect(_horse_resolved)
 world.blackout.restored.connect(_power_restored)
 world.horse_hunt.fatal_started.connect(_horse_attack_started);world.horse_hunt.killed.connect(_horse_killed)
 world.backstage.escaped.connect(_escape_happyland)
 _sync_plushes()
 world.archive.sync(archive,_archive_stage())
 _sync_parking_key()
 world.film.sync(archive.film_found)
 world.brightness(float(settings.brightness))
 world.quality(int(settings.quality))
 if player: player.reset_pose()
 if room_audio: _apply_settings()
 if anomaly=="detail" and (state.endless or state.hard):
  var applied:=EndlessDetails.apply(world,state.detail)
  if not applied.is_empty():state.detail.text=applied.text;state.detail.target=applied.target;state.detail.kind=applied.kind

func _archive_stage() -> int:
 if state.endless:return mini(state.streak+1,13)
 return 14 if state.completed else state.streak+1

func _build_world_responsive(anomaly: String,progress: Callable=Callable(),reveal: bool=true) -> void:
 world_revision+=1
 var revision:=world_revision
 world_loading=true;menu_reference_ready=false;world_build_count+=1;loading_progress=0
 player.drop_prop()
 var old:=world;world=null
 if is_instance_valid(old):
  if old.party:party_reboot_until=maxi(party_reboot_until,old.party.reboot_until)
  if old.chalk:chalk_drawing=old.chalk.serialize()
  _stop_scene_audio(old);remove_child(old);old.queue_free()
 await get_tree().process_frame
 if revision!=world_revision:return
 var next:=PlayWorld.new();next.hide();add_child(next)
 await next.build_responsive(func(value: float):
  loading_progress=value
  if progress.is_valid():progress.call(value)
 ,func():return revision==world_revision)
 if revision!=world_revision:
  _stop_scene_audio(next);remove_child(next);next.queue_free();return
 world=next;_connect_world(anomaly);next.visible=reveal;world_loading=false

func _start_multiplayer_shift(plan: Array) -> void:
 # Player 2 has planned all thirteen rounds on the website.
 if phase not in ["menu","settings","multiplayer"]:return
 state.plan.assign(plan);mp_starting=true;_request_shift();mp_starting=false

# Switches between the normal shift and an endless run. The active session
# is saved to its own file first.
func _use_mode(endless_mode: bool) -> void:
 var target:=ENDLESS_SAVE if endless_mode else NORMAL_SAVE
 if target=="" or SAVE==target:return
 if has_session:_save()
 has_session=false;SAVE=target
 state.endless=endless_mode;state.over=false

func _start_endless() -> void:
 if world_loading:return
 if mp and mp.active():mp.stop()
 _use_mode(true);endless_request=true;_request_shift();endless_request=false

func _continue_shift() -> void:
 _use_mode(false);_continue()

func _continue_endless() -> void:
 _use_mode(true);_continue()

# A saved, unfinished endless run: {"round","lives"} or {}.
func endless_save_info() -> Dictionary:
 if has_session and state.endless and not state.over and not state.completed:return {"round":state.round_number(),"lives":state.lives}
 var text:=_persistent_text(ENDLESS_SAVE)
 var data=JSON.parse_string(text) if not text.is_empty() else null
 if not data is Dictionary:return {}
 var check:=PatrolState.new()
 if not check.restore(data.get("patrol",{})) or not check.endless or check.over or check.completed:return {}
 return {"round":check.round_number(),"lives":check.lives}

func _start_patrol_state() -> void:
 if endless_request:state.hard=false;state.begin_endless()
 else:state.endless=false;state.hard=hard_request and not mp_starting;state.start()

# 5.9.0: "Fotografisches Gedächtnis", the brutal difficulty of the normal shift.
func _start_hard_shift() -> void:
 if world_loading:return
 hard_request=true;_request_shift();hard_request=false

# 5.9.2: Ultra Brutal always listens, whatever the settings say.
func mic_wanted() -> bool:
 return bool(settings.mic) or (state.hard and not state.endless and has_session)

func _exit_unlocked() -> bool:
 return archive.parking_key_found or state.hard

func _request_shift() -> void:
 ending_preview=false
 if world_loading:return
 if not endless_request:_use_mode(false)
 if not mp_starting:
  state.plan.clear()
  if mp and mp.active():mp.stop()
 if menu_reference_ready:_new_shift();return
 secret_ending=false;archive.clear();archive_selected="";archive_input="";_lose_plushes()
 dialogue.reset()
 _start_patrol_state();has_session=true;intro_pending=true;wake_pending=false;arrival_pending=false
 phase="loading";player.release();hud.hide();menu_music.stop()
 for child in menu.get_children():menu.remove_child(child);child.queue_free()
 var shade:=ColorRect.new();shade.color=Color.BLACK;shade.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT);menu.add_child(shade)
 var label:=_label("Die nächste Schicht beginnt …",27);label.position=Vector2(670,500);label.size=Vector2(580,70);label.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER;menu.add_child(label)
 var bar:=ProgressBar.new();bar.position=Vector2(710,590);bar.size=Vector2(500,7);bar.show_percentage=false;menu.add_child(bar);_telemetry()
 await _build_world_responsive(state.current,func(value: float):bar.value=value*100)
 _sync_parking_key();_begin_intro()

func _stop_scene_audio(root: Node) -> void:
 # Retire paused WAV playbacks before removing a room or closing the game.
 for source in root.find_children("*","AudioStreamPlayer",true,false)+root.find_children("*","AudioStreamPlayer3D",true,false):
  source.stop();source.stream=null
 for video in root.find_children("*","VideoStreamPlayer",true,false): video.stop();video.stream=null

func _audio() -> void:
 if not OS.has_feature("web"): player.step_player.bus="Interior"
 room_audio=AudioStreamPlayer.new();room_audio.playback_type=AudioServer.PLAYBACK_TYPE_STREAM;var stream: AudioStreamOggVorbis=load("res://assets/ambience/ventilation.ogg");stream.loop=true;room_audio.stream=stream;room_audio.volume_db=-26;add_child(room_audio)
 effect=AudioStreamPlayer.new();effect.stream=load("res://assets/door.ogg");effect.volume_db=-12;add_child(effect)
 menu_music=AudioStreamPlayer.new();menu_music.name="AbandonedArcadeMenuMusic";menu_music.playback_type=AudioServer.PLAYBACK_TYPE_STREAM
 var tune: AudioStreamMP3=load("res://assets/menu/abandoned-arcade.mp3").duplicate();tune.loop=true;menu_music.stream=tune;add_child(menu_music)
 weather=HappylandWeather.new();add_child(weather);weather.build()
 mic=MicListener.new();mic.name="MicListener";add_child(mic)

func _ui() -> void:
 ui=CanvasLayer.new();add_child(ui)
 var root:=Control.new();root.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT);root.mouse_filter=Control.MOUSE_FILTER_IGNORE;ui.add_child(root)
 var theme:=Theme.new();theme.default_font_size=18;root.theme=theme
 title_font=FontVariation.new();title_font.base_font=load("res://assets/Oswald.ttf");title_font.variation_opentype={"wght":600}
 post=ColorRect.new();post.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT);post.mouse_filter=Control.MOUSE_FILTER_IGNORE
 post.material=CinematicLook.material();root.add_child(post)
 # 5.3.1: full-screen jumpscare above everything, HUD included.
 jumpscare=JumpscareFX.new();add_child(jumpscare)
 # 5.4.0: microphone mode. Too loud for too long wakes something.
 mic_warden=MicWarden.new();add_child(mic_warden);mic_warden.build(self)
 mic_warden.awakened.connect(_mic_awakened);mic_warden.finished.connect(_mic_finished)
 vitals=GuardVitals.new();add_child(vitals);vitals.build(self,root,post);vitals.fainted.connect(_faint)
 hud=Control.new();hud.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT);hud.mouse_filter=Control.MOUSE_FILTER_IGNORE;root.add_child(hud)
 pager=SecurityPager.new();hud.add_child(pager);pager.build(vitals)
 round_label=_label("RUNDE 00 / 13",23);round_label.set_anchors_and_offsets_preset(Control.PRESET_TOP_RIGHT);round_label.offset_left=-275;round_label.offset_right=-30;round_label.offset_top=28;round_label.horizontal_alignment=HORIZONTAL_ALIGNMENT_RIGHT;hud.add_child(round_label)
 crosshair=_label("+",23,Color(1,1,1,.65));var cross:=crosshair;cross.set_anchors_and_offsets_preset(Control.PRESET_CENTER);cross.offset_left=-8;cross.offset_top=-15;hud.add_child(cross)
 prompt=_label("",19);prompt.set_anchors_and_offsets_preset(Control.PRESET_CENTER_BOTTOM);prompt.offset_left=-330;prompt.offset_right=330;prompt.offset_top=-100;prompt.offset_bottom=-65;prompt.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER;hud.add_child(prompt)
 notice=_label("",18,Color("eadfc2"));notice.set_anchors_and_offsets_preset(Control.PRESET_CENTER_TOP);notice.offset_left=-450;notice.offset_right=450;notice.offset_top=25;notice.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER;hud.add_child(notice)
 memories=ArchiveMemories.new();root.add_child(memories);memories.build()
 menu=Control.new();menu.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT);root.add_child(menu)
 transition_shade=ColorRect.new();transition_shade.color=Color(0,0,0,0);transition_shade.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT);transition_shade.mouse_filter=Control.MOUSE_FILTER_STOP;root.add_child(transition_shade);transition_shade.hide()
 death_label=_label("",70);death_label.add_theme_font_override("font",title_font);death_label.set_anchors_and_offsets_preset(Control.PRESET_CENTER);death_label.offset_left=-600;death_label.offset_right=600;death_label.offset_top=-60;death_label.offset_bottom=80;death_label.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER;death_label.vertical_alignment=VERTICAL_ALIGNMENT_CENTER;root.add_child(death_label);death_label.hide()
 captions=AfterPlayCaptions.new();add_child(captions);captions.build()
 mp=MultiplayerLink.new();add_child(mp);mp.build(self);mp.plan_ready.connect(_start_multiplayer_shift)
 dialogue=GuardDialogue.new();add_child(dialogue);dialogue.build(self)
 tutorial=AfterPlayTutorial.new();add_child(tutorial);tutorial.build(self)

func _label(value: String, size: int=18, color: Color=Color("eee7d6")) -> Label:
 var label:=Label.new();label.text=AfterPlayLanguage.t(value);label.add_theme_font_size_override("font_size",size);label.add_theme_color_override("font_color",color);return label

func _paragraph(value: String, size: int=18) -> Label:
 var label:=_label(value,size,Color("bac6c0"));label.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART;label.custom_minimum_size.x=420;return label

func _style(color: Color,border: Color) -> StyleBoxFlat:
 var style:=StyleBoxFlat.new();style.bg_color=color;style.border_color=border;style.set_border_width_all(1);style.set_corner_radius_all(3);style.content_margin_left=18;style.content_margin_right=18;style.content_margin_top=13;style.content_margin_bottom=13;return style

func _button(value: String, action: Callable, primary: bool=false) -> Button:
 var button:=Button.new();button.text=AfterPlayLanguage.t(value);button.custom_minimum_size=Vector2(420,48);button.alignment=HORIZONTAL_ALIGNMENT_LEFT
 button.add_theme_stylebox_override("normal",_style(Color("b6a16d") if primary else Color(.045,.059,.049,.8),Color("b6a16d") if primary else Color("575643")))
 button.add_theme_stylebox_override("hover",_style(Color("e8e1c8") if primary else Color("2c3021"),Color("b6a16d")))
 button.add_theme_stylebox_override("pressed",_style(Color("958354") if primary else Color("383c29"),Color("e8e1c8")))
 button.add_theme_stylebox_override("focus",_style(Color(0,0,0,0),Color("d5d0af")))
 button.add_theme_color_override("font_color",Color("172627") if primary else Color("eee7d6"));button.add_theme_color_override("font_hover_color",Color("172627") if primary else Color.WHITE);button.add_theme_color_override("font_pressed_color",Color("172627") if primary else Color.WHITE)
 button.pressed.connect(action);return button

func _panel(title: String, subtitle: String="") -> VBoxContainer:
 for child in menu.get_children(): child.queue_free()
 menu.show();hud.hide();player.release();world.atmosphere.set_active(false);world.pit_physics.tick(false,player)
 var shade:=ColorRect.new();shade.color=Color(.015,.03,.035,.9);shade.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT);menu.add_child(shade)
 var margin:=MarginContainer.new();margin.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT);margin.offset_left=65;margin.offset_top=65;margin.offset_right=-65;margin.offset_bottom=-45;menu.add_child(margin)
 var scroll:=ScrollContainer.new();scroll.horizontal_scroll_mode=ScrollContainer.SCROLL_MODE_DISABLED;scroll.custom_minimum_size.x=480;margin.add_child(scroll)
 var column:=VBoxContainer.new();column.custom_minimum_size.x=440;column.add_theme_constant_override("separation",14);scroll.add_child(column)
 var heading:=_label(title,96 if title=="NACHTWACHE" else 54);heading.add_theme_font_override("font",title_font);column.add_child(heading)
 if subtitle!="": column.add_child(_paragraph(subtitle,18))
 var spacer:=Control.new();spacer.custom_minimum_size.y=15;column.add_child(spacer)
 room_audio.stream_paused=phase!="menu"
 return column

func _main_menu() -> void:
 ending_preview=false
 if nightwatch:nightwatch.stop()
 if tutorial and tutorial.active:tutorial.stop();transition_shade.hide();transition_shade.color.a=0
 _stop_zombies()
 if is_instance_valid(end_credits):
  if end_credits.afterglow:end_credits.afterglow.dispose()
  if end_credits.prepared_afterglow:end_credits.prepared_afterglow.dispose()
 end_credits=null
 if intro: intro.stop()
 phase="menu";player.lamp.visible=false
 menu_camera.position=Vector3(13.8,2.1,-6.2);menu_camera.fov=60;menu_camera.look_at(Vector3(17.2,2.3,.2));menu_camera.current=true;menu_clock=0
 if is_instance_valid(world):world.show()
 NightMenus.home(self);room_audio.stream_paused=false
 if not menu_music.playing: menu_music.play()
 if not room_audio.playing: room_audio.play()
 _telemetry()

func _menu_jump() -> void:
 if phase!="settings": return
 var previous_camera:=get_viewport().get_camera_3d()
 phase="menu_scare";menu.hide();menu_scare.start(world,previous_camera);menu_scare.audio.stream=load("res://assets/intro/menu-shock.wav");menu_scare.audio.volume_db=-1.5
 # This is a nonlethal menu prank. It never changes patrol state or a setting.
 _telemetry()
 await menu_scare.finished
 if phase=="quitting": return
 phase="settings";NightMenus.settings(self,settings_tab);_telemetry()

func _new_shift() -> void:
 dialogue.reset()
 ending_preview=false
 secret_ending=false
 chalk_drawing=""
 if is_instance_valid(world) and world.chalk:world.chalk.restore("")
 archive.clear();archive_selected="";archive_input="";_lose_plushes()
 if not (mp and mp.active()):state.plan.clear()
 _start_patrol_state();has_session=true;intro_pending=true;wake_pending=false;arrival_pending=false
 if menu_reference_ready and state.current=="none":
  menu_reference_ready=false;world.archive.sync(archive,1);world.film.sync(false);player.reset_pose()
  if state.hard:world.build_yard("none")
 else:menu_reference_ready=false;_build_world(state.current)
 _sync_parking_key();_begin_intro()

func _begin_intro() -> void:
 if is_instance_valid(end_credits):end_credits.queue_free();end_credits=null
 menu_music.stop()
 player.camera.current=true
 phase="intro";menu.hide();hud.hide();room_audio.stop();intro.start();_save();_telemetry()

func _intro_finished() -> void:
 if tutoring() and phase=="arrival":
  _resume();tutorial.arrived();return
 if phase=="arrival":
  wake_pending=false;arrival_pending=false;_resume();_save()
  if state.endless:_announce_endless_round()
  elif state.completed: _announce("Dreizehn Rundgänge. Vor dir liegt eine Zeitung.",7)
  return
 if phase!="intro": return
 intro_pending=false;_resume();_save()
 if state.endless:_announce("Endlosmodus · Runde 1 · 3 Leben. Anfangs sind die Anomalien laut, später winzig.",7)
 elif state.hard:_announce("Fotografisches Gedächtnis · Mikrofon an – sei leise. Die Glastür am alten Haupteingang ist offen.",9)
 else:_announce("Erster Rundgang. Verlasse den Fahrstuhl und präge dir den normalen Zustand ein.",7)

func _persistent_text(path: String) -> String:
 if OS.has_feature("web"):
  var key:=JSON.stringify("after-play:"+path.get_file())
  var cached=JavaScriptBridge.eval("(()=>{try{const raw=localStorage.getItem("+key+");const value=raw&&JSON.parse(raw);return value&&typeof value==='object'&&!Array.isArray(value)?raw:'';}catch(_){return '';}})()")
  if cached is String and not cached.is_empty(): return cached
 return FileAccess.get_file_as_string(path) if FileAccess.file_exists(path) else ""

func _write_persistent_text(path: String, content: String) -> void:
 var file:=FileAccess.open(path,FileAccess.WRITE)
 if file: file.store_string(content);file.close()
 # Godot's IndexedDB sync is asynchronous. Mirror the small JSON immediately
 # so a reload directly after pausing cannot revive the previous save.
 if OS.has_feature("web"):
  var key:=JSON.stringify("after-play:"+path.get_file())
  JavaScriptBridge.eval("(()=>{try{localStorage.setItem("+key+","+JSON.stringify(content)+");}catch(_){}})()")

func _can_continue_shift() -> bool:
 return not shift_save_info().is_empty()

# A saved normal shift: {"round","minutes"} or {} (5.8.0 main menu card).
func shift_save_info() -> Dictionary:
 if has_session and not state.endless:return {"round":state.round_number(),"minutes":int(state.seconds/60.),"hard":state.hard}
 var saved:=_persistent_text(NORMAL_SAVE)
 if saved.is_empty():return {}
 var data=JSON.parse_string(saved)
 var check:=PatrolState.new()
 if not (data is Dictionary and check.restore(data.get("patrol",{})) and not check.endless):return {}
 return {"round":check.round_number(),"minutes":int(check.seconds/60.),"hard":check.hard}

func _can_continue() -> bool:
 if has_session: return true
 var saved:=_persistent_text(SAVE)
 if saved.is_empty(): return false
 var data=JSON.parse_string(saved)
 if not data is Dictionary: return false
 var check:=PatrolState.new()
 return check.restore(data.get("patrol",{}))

func _continue() -> void:
 if has_session:
  if secret_ending: _show_ending(3)
  elif archive.ending=="complete": _show_archive_ending()
  elif state.completed and archive.ending=="idle": _show_patrol_ending()
  elif wake_pending or arrival_pending: _arrival(wake_pending)
  elif intro_pending: _begin_intro()
  else: _resume()
  return
 var data=JSON.parse_string(_persistent_text(SAVE))
 if not data is Dictionary or not state.restore(data.get("patrol",{})): _main_menu();return
 dialogue.restore(data.get("dialogue",{}))
 var stored_archive=data.get("archive",{})
 if stored_archive is Dictionary: archive.restore(stored_archive)
 else: archive.clear()
 party_reboot_until=maxi(party_reboot_until,clampi(int(data.get("party_reboot_until",0)),0,int(Time.get_unix_time_from_system())+HappylandParty.REBOOT_SECONDS))
 has_session=true;_build_world("none" if state.completed else state.current)
 chalk_drawing=str(data.get("chalk",""))
 if not world.chalk.restore(chalk_drawing):chalk_drawing=""
 secret_ending=bool(data.get("secret_ending",false))
 world.backstage.restore(data.get("backstage",{}));world.horse_hunt.restore(data.get("horse_hunt",{}))
 world.party.set_enabled(bool(data.get("party_mode",false)))
 world.passages.restore(data.get("passages",{}) if int(data.get("layout_version",0))>=11 else {})
 world.blackout.restore(data.get("blackout",{}))
 _restore_plushes(data)
 wake_pending=bool(data.get("wake_pending",false));arrival_pending=bool(data.get("arrival_pending",false))
 intro_pending=bool(data.get("intro_pending",false))
 if secret_ending: _show_ending(3);return
 if archive.ending=="complete": _show_archive_ending();return
 if state.completed and archive.ending=="idle": _show_patrol_ending();return
 if wake_pending or arrival_pending: _arrival(wake_pending);return
 if intro_pending: _begin_intro();return
 var pose=data.get("pose",[])
 if int(data.get("layout_version",0)) in [7,8,9,10,11,12,13] and pose is Array and pose.size()==5:
  var p:=Vector3(float(pose[0]),float(pose[1]),float(pose[2]))
  if int(data.get("layout_version",0))<11:
   if p.z< -12.2 and p.x<4: p+=ServiceAnnex.OFFSET
   elif p.z>17 and p.x>5: p=Vector3(-8,0,19.35);pose[3]=0
  elif int(data.get("layout_version",0))<13 and p.z<PatrolPassage.ENTRY_Z and p.z>PatrolPassage.ENTRY_Z-10.8:
   for lane in range(2):
    if absf(p.x-PatrolPassage.CENTERS[lane])<1.04:
     p.x+=PatrolPassage.SHIFTS[lane]*clampf((PatrolPassage.ENTRY_Z-p.z-1.4)/2.6,0.,1.);break
  if p.is_finite() and ((p.x>-10 and p.x<19.5 and p.z>-12 and p.z<17 and p.y>-1 and p.y<7.2) or world.annex.safe_pose(p) or world.archive.safe_pose(p) or world.server_room.safe_pose(p) or world.backstage.safe_pose(p) or world.passages.safe_pose(p) or world.life.safe_pose(p) or (world.yard!=null and world.yard.safe_pose(p)) or (p.x> -9.1 and p.x< -6.9 and p.z>=17 and p.z<20.2 and p.y>-.1 and p.y<2.5)):
   if world.details.clear_pose(p) and world.life.clear_pose(p) and world.revamp.clear_pose(p) and world.venue.clear_pose(p) and world.graphics.clear_pose(p) and world.arrival_design.clear_pose(p) and world.craft.clear_pose(p) and world.party.clear_pose(p): player.position=p
   player.rotation.y=float(pose[3]);player.camera.rotation.x=clampf(float(pose[4]),-1.35,1.35)
   if world.tubes.contains(p) or world.climbing.low_clearance(p): player.set_crouch(true);player.camera.position.y=.8
 _resume();_announce("Nachtschicht wieder aufgenommen.")

func _resume() -> void:
 menu_music.stop()
 player.camera.current=true;player.camera.fov=player.base_fov
 phase="play";menu.hide();hud.show();player.capture();room_audio.stop();world.archive.finale.voice.stream_paused=false
 if mic:mic.enable(mic_wanted())
 player.lamp.visible=player.lamp_on
 world.atmosphere.set_active(true)
 world.pit_physics.tick(true,player)
 _refresh_hud();_telemetry()
 if archive.ending=="recording": _show_recording_memories()

func _show_recording_memories() -> void:
 player.release();player.lamp.hide();hud.hide();Input.mouse_mode=Input.MOUSE_MODE_HIDDEN
 memories.render(archive.recording_position,world.archive.finale.duration,bool(settings.motion))

func _end_recording_memories() -> void:
 memories.hide()
 if phase=="play":
  hud.show();player.capture();player.lamp.visible=player.lamp_on
  if OS.has_feature("web") and Input.mouse_mode!=Input.MOUSE_MODE_CAPTURED: _announce("Aufnahme beendet. Klicke ins Spiel, um dich wieder umzusehen.",7)

func _pause() -> void:
 if phase!="play": return
 phase="pause";world.archive.finale.voice.stream_paused=true;_save()
 var column:=_panel("Dienstpause","Das Tutorial steht still." if tutoring() else "Der Rundgang steht still. Dein Fortschritt ist gespeichert.")
 column.add_child(_button("Rundgang fortsetzen",_resume,true))
 column.add_child(_button("Einstellungen",func():_settings("pause")))
 column.add_child(_button("Dienstanweisung",func():_help("pause")))
 column.add_child(_button("Feststecken? Befreien",_unstick_from_pause))
 column.add_child(_button("Zum Hauptmenü",_main_menu));_telemetry()

func _unstick_from_pause() -> void:
 # Manual rescue reaches further back than the automatic one: it also frees
 # the guard from gaps and pits where nothing overlaps the body.
 var freed:=player.rescue(2.5)
 _resume()
 _announce("Zurückgesetzt an eine sichere Stelle." if freed else "Keine sichere Stelle bekannt. Lauf ein paar Schritte und versuch es nochmal.",5)

func _help(back: String) -> void:
 phase="help";return_phase=back
 var column:=_panel("Dienstanweisung")
 column.add_child(_paragraph("13 Rundgänge. 13 mal der gleiche Raum...oder?...\n\nGeräusche und vom Spieler selbst verschobene Gegenstände zählen natürlich nicht zu den Anomalien.\n\nSterueung\n\nWASD / Pfeiltasten: bewegen\nMaus: umsehen\nLeertaste: springen\nUmschalt: rennen\nG: aufheben/loslassen\nF: Taschenlampe\nE: interagieren\nTAB: Inventar\nF11: Vollbild",22))
 column.add_child(_button("Zurück",_return_from_panel,true));_telemetry()

func _return_from_panel() -> void:
 if return_phase=="play": _resume()
 elif return_phase=="inventory": _inventory(inventory_back)
 elif return_phase=="pause": phase="play";_pause()
 else: _main_menu()

func _settings(back: String) -> void:
 phase="settings";return_phase=back;NightMenus.settings(self)

func _inventory(back: String="play") -> void:
 phase="inventory";inventory_back=back;ArchiveUI.inventory(self,archive_selected)

func _archive_back() -> void:
 if inventory_back=="code": _open_archive_lock()
 else: _resume()

func _open_archive_lock(message: String="") -> void:
 if world.archive.playback_locked(): _announce("Verriegelt. Hör die Aufnahme bis zum Ende.");return
 phase="code";ArchiveUI.keypad(self,message)

func _submit_archive_code() -> void:
 if phase!="code": return
 if archive_input==PatrolPartyOutro.TEST_CODE:
  archive_input="";ending_preview=true;_show_patrol_ending()
  # The preview prepares a clean venue. Continue must reload the saved patrol
  # and its actual anomaly instead of resuming that temporary celebration set.
  has_session=false;return
 if archive_input==HorseHunt.TEST_CODE:
  _force_horse_hunt();return
 if archive_input==PowerBlackout.TEST_CODE:
  _force_blackout();return
 if archive_input==SecretPlushEnding.TEST_CODE:
  _force_plushes();return
 if archive_input.length()!=4: ArchiveUI.keypad(self,"Das Schloss erwartet vier Ziffern.");return
 if archive_input!="0712" and not archive.has_all_papers(): ArchiveUI.keypad(self,"Dir fehlen noch Teile der Geschichte. Finde die vier Zeitungen.");return
 if not archive.try_code(archive_input): ArchiveUI.keypad(self,"Falscher Code. Der Riegel bleibt geschlossen.");return
 archive_input="";world.archive.open();_save();_resume();_announce("Der Riegel gibt nach. Das Archiv ist offen.",5)

func _force_horse_hunt() -> void:
 var pose:=player.transform;var look:=player.camera.rotation
 state.current=HorseHunt.ID;state.horse_override=true
 archive_input="";_build_world(HorseHunt.ID)
 player.transform=pose;player.camera.rotation=look;_resume();_save()
 _announce("Im Kino setzt sich etwas in Bewegung.",5)

func _restore_plushes(data: Dictionary) -> void:
 _lose_plushes()
 var saved=data.get("plushes",[])
 if saved is Array:
  for id in saved:
   if id is String and CreatorPlush.PLUSHES.has(id) and id not in plushes_found:plushes_found.append(id)
 var call=data.get("plush_call","")
 if call in ["ringing","answered"] and plushes_found.size()==CreatorPlush.PLUSHES.size():plush_call=call
 elif plushes_found.size()==CreatorPlush.PLUSHES.size():plush_call="ringing"
 if not plushes_found.is_empty():
  # The world was built before the save was read: take the found ones out again.
  if is_instance_valid(plush_ending):plush_ending.queue_free()
  _sync_plushes()

func _lose_plushes() -> void:
 plushes_found.clear();plush_call=""

# Collected plushes stay out of every rebuilt round; the call keeps its state.
func _sync_plushes() -> void:
 for id in plushes_found:
  var node:=world.atmosphere.find_child(CreatorPlush.PLUSHES[id].node,true,false)
  if node:world.atmosphere.loose.erase(node);node.get_parent().remove_child(node);node.queue_free()
 plush_ending=SecretPlushEnding.new();world.add_child(plush_ending);plush_ending.setup(self)
 plush_ending.finished.connect(_plush_finale_done)
 if plush_call=="ringing":plush_ending.start_ring()
 elif plush_call=="answered":plush_ending.open_chairs()

func _store_plush() -> void:
 var body: NightProp=player.carried;var id:=SecretPlushEnding.plush_id(body)
 if id=="" or id in plushes_found:return
 player.drop_prop();world.atmosphere.loose.erase(body);body.get_parent().remove_child(body);body.queue_free()
 plushes_found.append(id);player.foley.play("paper")
 _announce("%s eingesteckt · %d / %d Puppen"%[CreatorPlush.PLUSHES[id].title,plushes_found.size(),CreatorPlush.PLUSHES.size()],4)
 if plushes_found.size()>=CreatorPlush.PLUSHES.size() and plush_call=="":
  plush_call="ringing";plush_ending.start_ring();_announce("Alle Puppen gefunden · Am Empfang klingelt das Telefon.",6)
  achievements.unlock("plushes")
 _save()

func _answer_phone() -> void:
 if plush_call!="ringing":return
 plush_call="answered";plush_ending.answer();plush_ending.open_chairs();player.foley.play("switch")
 _announce(SecretPlushEnding.CALL_TEXT,9);_save()

func _seat_plush(index: int) -> void:
 if plush_call!="answered":return
 if plush_ending.seat(index,plushes_found):_start_plush_finale()

func _start_plush_finale() -> void:
 if phase!="play":return
 phase="secret_finale";hud.hide();menu.hide();player.release();player.lamp.hide();room_audio.stop();effect.stop();prompt.text=""
 plush_ending.start_finale();_telemetry()

func _plush_finale_done() -> void:
 if phase!="secret_finale":return
 _lose_plushes();_show_ending(4)

func _force_plushes() -> void:
 var pose:=player.transform;var look:=player.camera.rotation
 plushes_found.assign(CreatorPlush.PLUSHES.keys());plush_call="ringing"
 archive_input="";_build_world(state.current)
 player.transform=pose;player.camera.rotation=look;_resume();_save()
 _announce("Alle Puppen gefunden · Am Empfang klingelt das Telefon.",6)

func _power_restored() -> void:
 _save();_announce("Der Strom ist zurück. Die rote Tür ist frei.",5)

func _force_blackout() -> void:
 var pose:=player.transform;var look:=player.camera.rotation
 state.current=PowerBlackout.ID
 archive_input="";_build_world(PowerBlackout.ID)
 player.transform=pose;player.camera.rotation=look;_resume();_save()

func _horse_resolved() -> void:
 _save();_announce("Der Hals verschwindet im Schacht. Die rote Tür ist frei.",5)

func _collect_paper(id: String) -> void:
 if phase!="play" or not archive.take(id,_archive_stage()): return
 archive_selected=id;world.archive.take(id);_save()
 if id=="note":dialogue.request("note")
 elif id in ArchiveState.PAPERS:dialogue.request("newspaper")
 player.foley.play("paper")
 _announce("Eingesammelt: "+str(ArchiveState.document(id).title)+" · TAB zum Lesen",5)

func _slider(parent: VBoxContainer, title: String, low: float, high: float, step: float, value: float, change: Callable) -> void:
 parent.add_child(_label(title,18));var slider:=HSlider.new();slider.set_meta("qa_label",title);slider.min_value=low;slider.max_value=high;slider.step=step;slider.value=value;slider.custom_minimum_size=Vector2(420,36);slider.value_changed.connect(change);parent.add_child(slider)

func _read_settings() -> void:
 var saved:=_persistent_text(SETTINGS)
 if saved.is_empty(): return
 var data=JSON.parse_string(saved)
 if not data is Dictionary: return
 settings.volume=clampf(float(data.get("volume",.7)),0,1);settings.brightness=clampf(float(data.get("brightness",1.15)),.7,1.8);settings.sensitivity=clampf(float(data.get("sensitivity",.0022)),.0007,.0045);settings.motion=bool(data.get("motion",true));settings.quality=clampi(int(data.get("quality",1)),0,2)
 for key in ["fov","render_scale","ambience","voice","menu_music","body_motion","body_audio","mic_sensitivity"]:
  var low:=65.0 if key=="fov" else .65 if key=="render_scale" else 0.0
  var high:=100.0 if key=="fov" else 1.0
  var number=float(data.get(key,DEFAULT_SETTINGS[key]));settings[key]=clampf(number,low,high) if is_finite(number) else DEFAULT_SETTINGS[key]
 for key in ["grain","vsync","invert_y","crosshair","strobe","hand_actions","mic","pager","vitals_fx"]: settings[key]=bool(data.get(key,DEFAULT_SETTINGS[key]))
 settings.fps=int(data.get("fps",0)) if int(data.get("fps",0)) in [0,30,60,120,144] else 0
 settings.language="en" if data.get("language","de")=="en" else "de"
 settings.subtitles=bool(data.get("subtitles",true));settings.sign_subtitles=bool(data.get("sign_subtitles",true))
 settings.mic_device=str(data.get("mic_device","Default"))
 AfterPlayLanguage.choose(settings.language)
 if not OS.has_feature("web") and int(data.get("render_version",0))<2: settings.quality=2

func _apply_settings() -> void:
 AfterPlayLanguage.choose(str(settings.language))
 AudioServer.set_bus_volume_db(0,linear_to_db(float(settings.volume)) if float(settings.volume)>0 else -80)
 Engine.max_fps=int(settings.fps)
 if not OS.has_feature("web"): DisplayServer.window_set_vsync_mode(DisplayServer.VSYNC_ENABLED if settings.vsync else DisplayServer.VSYNC_DISABLED)
 get_viewport().scaling_3d_scale=float(settings.render_scale)
 player.base_fov=float(settings.fov);player.invert_y=bool(settings.invert_y)
 if phase=="play": player.camera.fov=player.base_fov
 if crosshair: crosshair.visible=bool(settings.crosshair)
 for bus_name in ["NightAmbience","NightVoice"]:
  if AudioServer.get_bus_index(bus_name)<0: AudioServer.add_bus();AudioServer.set_bus_name(AudioServer.bus_count-1,bus_name)
  AudioServer.set_bus_send(AudioServer.get_bus_index(bus_name),"Master")
  var amount: float=settings.ambience if bus_name=="NightAmbience" else settings.voice
  AudioServer.set_bus_volume_db(AudioServer.get_bus_index(bus_name),linear_to_db(amount) if amount>0 else -80)
 if world:
  for branch in [world.soundscape,world.annex,world.room_horror,world.archive,world.terrors,world.server_room,world.details,world.film,world.life,world.touch]:
   if branch:
    for source in branch.find_children("*","AudioStreamPlayer3D",true,false):
     if not source.has_meta("scare_bus"): source.bus="NightAmbience"
 if world and world.archive: world.archive.finale.voice.bus="NightVoice"
 if world and world.acoustics:world.acoustics.route()
 if intro: intro.voice.bus="NightVoice"
 if intro:intro.ticket.print_audio.bus="NightAmbience"
 if room_audio: room_audio.bus="NightAmbience"
 if menu_music: menu_music.bus="Master";menu_music.volume_db=linear_to_db(float(settings.menu_music))-9 if float(settings.menu_music)>0 else -80
 if mic:mic.set_device(str(settings.mic_device));mic.enable(mic_wanted())
 player.sensitivity=float(settings.sensitivity);player.motion=bool(settings.motion);player.lamp.shadow_enabled=int(settings.quality)>0
 player.presence.motion_amount=float(settings.body_motion);player.presence.sound_amount=float(settings.body_audio);player.hands.enabled=bool(settings.hand_actions)
 if float(settings.body_audio)<=0:player.presence.breath.stop();player.presence.cloth.stop()
 if not player.hands.enabled:player.hands.cancel()
 # Compatibility shadow maps need back-face rendering to avoid diagonal acne
 # on the crocodile and walls. Forward+ keeps its finer native bias.
 var compatibility=RenderingServer.get_current_rendering_method()=="gl_compatibility"
 player.lamp.shadow_reverse_cull_face=compatibility
 player.lamp.shadow_bias=.15 if compatibility else .025
 if world: world.quality(int(settings.quality))
 if world: world.brightness(float(settings.brightness))
 if post: CinematicLook.configure(post.material,int(settings.quality),bool(settings.grain))
 get_viewport().msaa_3d=[Viewport.MSAA_DISABLED,Viewport.MSAA_2X,Viewport.MSAA_4X][int(settings.quality)]
 get_viewport().use_taa=not OS.has_feature("web") and RenderingServer.get_current_rendering_method()=="forward_plus" and int(settings.quality)>0
 if world and world.native_art and world.native_art.advanced:
  player.lamp.light_size=.025;player.lamp.light_volumetric_fog_energy=.45
  player.lamp.spot_angle=27;player.lamp.spot_angle_attenuation=2.3

func _reset_settings() -> void:
 settings=DEFAULT_SETTINGS.duplicate()
 if OS.has_feature("web"): settings.quality=1
 _apply_settings();_write_settings()

func _write_settings() -> void:
 _write_persistent_text(SETTINGS,JSON.stringify(settings))

func _save(next_round: bool=false) -> void:
 if not has_session or not is_instance_valid(world): return
 if world.chalk:chalk_drawing=world.chalk.serialize()
 party_reboot_until=maxi(party_reboot_until,world.party.reboot_until)
 var pose: Array=[-6.2,0,8.5,0,0] if next_round else [player.position.x,player.position.y,player.position.z,player.rotation.y,player.camera.rotation.x]
 _write_persistent_text(SAVE,JSON.stringify({"patrol":state.serialize(),"archive":archive.serialize(),"dialogue":dialogue.serialize(),"pose":pose,"layout_version":13,"chalk":chalk_drawing,"party_mode":world.party.enabled if not next_round else false,"party_reboot_until":party_reboot_until,"secret_ending":secret_ending,"backstage":{} if next_round else world.backstage.serialize(),"intro_pending":intro_pending,"wake_pending":wake_pending,"arrival_pending":arrival_pending,"passages":{} if next_round else world.passages.serialize(),"horse_hunt":{} if next_round else world.horse_hunt.serialize(),"blackout":{} if next_round else world.blackout.serialize(),"plushes":plushes_found,"plush_call":plush_call}))

func _process(delta: float) -> void:
 if dialogue:dialogue.tick(delta)
 if jumpscare and player:jumpscare.tick(delta,phase not in ["pause","settings","inventory","help","code"],player.camera,settings)
 if mp:mp.tick(delta)
 if player and player.presence:player.presence.set_active(phase=="play" and player.active)
 if player and player.hands:player.hands.tick(delta,phase=="play")
 if is_instance_valid(world) and world.tactile:world.tactile.tick(delta,phase=="play")
 if intro:intro.ticket.tick(delta,phase in ["arrival","play"])
 if is_instance_valid(world) and world.touch:world.touch.tick(delta,phase=="play")
 if is_instance_valid(world) and world.mechanics:world.mechanics.tick(delta,phase=="play")
 if weather:
  weather.storm=world.storm if is_instance_valid(world) else null
  var weather_room: String=world.acoustics.area(player.global_position) if is_instance_valid(world) and world.acoustics else "hall"
  if phase in ["intro","arrival","lift"]:weather_room="elevator"
  weather.tick(delta,phase in ["play","intro","arrival","lift"] and not (phase=="intro" and intro.paused),weather_room,phase=="play" and archive.ending!="recording")
 if phase=="ending" and is_instance_valid(end_credits): end_credits.tick(delta)
 if world_loading:
  if captions:captions.clear()
  telemetry_clock+=delta
  if telemetry_clock>.12:telemetry_clock=0;_telemetry()
  return
 if not world or not player: return
 var tutoring_now:=tutoring()
 if tutorial:tutorial.tick(delta,phase=="play")
 if menu_light: menu_light.visible=phase=="menu"
 if phase in ["intro","arrival"]: intro.tick(delta)
 if phase in ["failure","archive_scare"]: door_failure.tick(delta)
 if phase=="nightwatch" and nightwatch: nightwatch.tick(delta)
 if phase=="zombies" and zombies: zombies.tick(delta)
 if phase=="menu_scare": menu_scare.tick(delta)
 if phase=="menu":
  menu_clock+=delta
  var travel: float=sin(menu_clock*.075)*.18 if settings.motion else 0.0
  menu_camera.position=Vector3(13.8,2.1,-6.2+travel);menu_camera.look_at(Vector3(17.2,2.3,.2))
 world.passages.tick(delta,phase in ["play","lift"],player,state.current!="none",state.completed or tutoring_now)
 world.film.tick(delta,phase=="play")
 world.tick(delta,phase in ["play","surveillance","nightwatch","zombies"])
 world.pit_physics.tick(phase=="play",player)
 world.life.apply_room_audio(player)
 world.tubes.tick(delta,phase=="play",player)
 world.soundscape.tick(delta,phase=="play",player)
 world.ambient.tick(delta,phase=="play",player)
 world.follower.tick(delta,phase=="play" and archive.ending!="recording" and not tutoring_now,player)
 player.foley.tick(phase in ["play","inventory"])
 world.acoustics.tick(delta,phase=="play",player)
 world.horse_hunt.tick(delta,phase in ["play","horse_death"] and archive.ending!="recording" and not tutoring_now,player)
 world.creature_audio.tick(delta,phase=="play" and archive.ending!="recording" and not tutoring_now)
 world.horse_hunt.present_contact(player.camera.current and phase in ["play","horse_death","pause","inventory","settings","help","code"] and archive.ending!="recording")
 world.encounters.tick(delta,phase=="play" and not tutoring_now,player)
 world.terrors.tick(delta,phase=="play" and not tutoring_now,player)
 if mic_warden:mic_warden.tick(delta,phase=="play" and player.active and archive.ending!="recording" and not tutoring_now)
 world.backstage.tick(delta,phase=="play",player)
 if world.yard:world.yard.tick(delta,phase=="play",player)
 var celebrating:=phase=="ending" and is_instance_valid(end_credits) and end_credits.afterglow is PatrolPartyOutro and not end_credits.done
 world.party.tick(delta,celebrating or phase=="play" and archive.ending!="recording",celebrating or phase in ["play","pause","settings","inventory","help","code"],bool(settings.strobe))
 world.archive.tick(delta,phase=="play")
 if archive.ending=="recording" and phase in ["play","pause","inventory","settings","help"]:
  memories.render(archive.recording_position,world.archive.finale.duration,bool(settings.motion))
  if phase=="play": player.active=false;hud.hide()
 else: memories.hide()
 player.fright=maxf(maxf(maxf(world.encounters.shock,world.terrors.shock),maxf(world.backstage.shock,world.horse_hunt.shock)),world.blackout.fright())
 if vitals:
  vitals.tick(delta);player.sprint_allowed=vitals.can_sprint()
  pager.tick(delta,state.hard,bool(settings.get("pager",true)))
 if phase=="play":
  if not tutoring_now:state.seconds+=delta
  if state.endless and state.timed() and not tutoring_now:
   state.round_time+=delta
   _tick_endless_timer()
  save_clock+=delta
  if save_clock>10: save_clock=0;_save()
  for zone in ({} if tutoring_now else world.zones):
   var p: Vector3=world.zones[zone]
   if Vector2(player.position.x-p.x,player.position.z-p.z).length()<2.1 and state.inspect(zone):
    _refresh_hud()
  var target:=_target()
  last_target=target
  prompt.text=""
  if state.completed and target in ["red","green"]: prompt.text="E · Erneut nach den Spuren suchen"
  elif target=="red" and world.red_locked():prompt.text="E · "+world.red_clue()
  elif target=="power_lever":prompt.text=world.blackout.prompt()
  elif target=="reception_phone":prompt.text=plush_ending.phone_prompt()
  elif target.begins_with("plush_chair:"):prompt.text=plush_ending.chair_prompt(int(target.get_slice(":",1)),plushes_found)
  elif world.blackout.dark() and (target in ["party_control","cinema_projector","reception_cctv"] or target.begins_with("mechanical:")):prompt.text="Kein Strom"
  elif target in ["red","green"]: prompt.text="E · "+("Rote Tür – Anomalie" if target=="red" else "Grüne Tür – Normal")
  elif target=="film_reel": prompt.text="E · Alte Happyland-Filmrolle mitnehmen"
  elif target=="cinema_projector": prompt.text="E · Film stoppen" if world.film.playing else "E · Happyland-Film einlegen" if archive.film_found else "Projektor · Eine Filmrolle fehlt"
  elif target=="life:photo": prompt.text="E · Alten Fotostreifen ansehen"
  elif target=="memory_wall": prompt.text="E · Erinnerungswand ansehen"
  elif target=="chalk_board": prompt.text="E · Mit Kreide schreiben"
  elif target.begins_with("mechanical:"):prompt.text=world.mechanics.prompt(target)
  elif target=="parking_key":prompt.text="E · Parkplatzschlüssel mitnehmen"
  elif target=="final_receipt":prompt.text="E · Letzten Kontrollzettel lesen"
  elif target=="party_control":prompt.text=world.party.control_prompt()
  elif target=="reception_cctv": prompt.text="E · Kontrollmonitor bedienen"
  elif target=="life:locked_wc": prompt.text="E · Kabinentür prüfen"
  elif target=="archive_recording": prompt.text="E · Aufnahme abspielen" if archive.ending=="idle" else "Aufnahme läuft · ESC pausiert" if archive.ending=="recording" else "Die Aufnahme ist zu Ende"
  elif target.begins_with("paper:"): prompt.text="E · "+str(ArchiveState.document(target.trim_prefix("paper:")).title)+" einsammeln"
  elif target in ["archive_door","archive_lock"]: prompt.text="Archiv · Verriegelt bis zum Ende der Aufnahme" if world.archive.playback_locked() else "Archiv · Offen" if archive.unlocked else "E · Zahlenschloss untersuchen"
  elif target=="delivery_exit": prompt.text="E · Glastür zum Parkplatz "+("schließen" if world.backstage.exit_open else "öffnen") if _exit_unlocked() else "Glastür verschlossen · Parkplatzschlüssel fehlt"
  elif target.begins_with("story:"): prompt.text="E · "+str(BackstageExpansion.DOCS[target.trim_prefix("story:")].title)+" lesen"
  if target=="":
   if SecretPlushEnding.plush_id(player.carried)!="": prompt.text="E · Ins Inventar   |   G · Loslassen   |   Mausrad / R · Drehen"
   elif is_instance_valid(player.carried): prompt.text="G · Loslassen   |   Linke Maustaste · Werfen   |   Mausrad / R · Drehen"
   else:
    var object:=player.prop_target()
    if object: prompt.text="G · "+object.title+" aufheben"
  if prompt.text=="" and (world.tubes.near_entry(player.position) or world.tubes.inside): prompt.text="C halten · Ducken und durch die Röhre krabbeln"
  if prompt.text=="" and OS.has_feature("web") and Input.mouse_mode!=Input.MOUSE_MODE_CAPTURED: prompt.text="Ins Spiel klicken · Maussteuerung aktivieren"
  prompt.text=AfterPlayLanguage.t(prompt.text)
  if notice_time>0: notice_time-=delta;notice.visible=notice_time>0
 if captions:captions.tick(delta,self)
 telemetry_clock+=delta
 if telemetry_clock>.25: telemetry_clock=0;_telemetry()

func _refresh_hud() -> void:
 _sync_lift_floor()
 if tutoring():
  notice.offset_top=25;round_label.offset_left=-275;round_label.add_theme_color_override("font_color",AfterPlayTutorial.PURPLE);round_label.text=AfterPlayLanguage.t("TUTORIAL");return
 notice.offset_top=78 if state.endless or state.hard else 25
 notice.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART if state.endless else TextServer.AUTOWRAP_OFF
 if state.endless:
  round_label.offset_left=-760
  var text:="ENDLOS · RUNDE %03d / %d · LEBEN %d/%d"%[state.round_number(),PatrolState.ENDLESS_GOAL,state.lives,PatrolState.LIVES]
  if state.timed():
   var left:=ceili(state.time_left())
   text+=" · %02d:%02d"%[left/60,left%60]
  round_label.text=AfterPlayLanguage.t(text)
  round_label.add_theme_color_override("font_color",Color("e0756a") if state.timed() and state.time_left()<=30 else Color("eee7d6"))
  return
 round_label.add_theme_color_override("font_color",Color("eee7d6"))
 round_label.offset_left=-440 if state.completed else -275
 round_label.text=AfterPlayLanguage.t("13 / 13 · ZURÜCK AM ANFANG" if state.completed else "RUNDGANG %02d / 13"%mini(13,state.streak+1))
 if state.hard and not state.completed:
  round_label.offset_left=-560;round_label.add_theme_color_override("font_color",Color("e8a08c"))
  round_label.text=AfterPlayLanguage.t("RUNDGANG %02d / 13 · ULTRA BRUTAL"%mini(13,state.streak+1))

func _sync_lift_floor() -> void:
 var floor_number:=(state.streak%13)+1 if state.endless else clampi(state.streak+1,1,13)
 if is_instance_valid(world) and world.passages:world.passages.set_floor(floor_number)
 if intro:intro.set_floor(floor_number)

func _target() -> String:
 var origin:=player.camera.global_position;var end:=origin-player.camera.global_transform.basis.z*2.7
 var query:=PhysicsRayQueryParameters3D.create(origin,end);query.exclude=[player.get_rid()]
 # A chair's smooth movement hull extends above its cushion. Interaction uses
 # the exact visible seat surfaces instead, preserving occlusion by its back.
 for attempt in range(8):
  var hit:=get_world_3d().direct_space_state.intersect_ray(query)
  if hit.is_empty(): break
  if hit.collider.get_meta("movement_hull",false):
   var excluded:=query.exclude;excluded.append(hit.collider.get_rid());query.exclude=excluded;continue
  if hit.collider.has_meta("interaction"):interaction_hit=hit.position;return str(hit.collider.get_meta("interaction"))
  break
 return ""

func _decide(red: bool) -> void:
 if phase!="play" or world.passages.closing: return
 if red and world.red_locked():_announce(world.red_clue(),5);return
 world.open_door(red);effect.stream=QualityAssets.audio("hinge",randi_range(1,4));effect.play();_save()

func _board_lift(_red: bool) -> void:
 if phase!="play": return
 phase="lift";player.release();hud.hide();player.lamp.show()
 # Face the sliding doors before returning in the matching entrance cabin.
 player.rotation.y=wrapf(player.rotation.y,-PI,PI)
 create_tween().tween_property(player,"rotation:y",PI,.35)
 create_tween().tween_property(player.camera,"rotation:x",0,.35)
 create_tween().tween_property(player,"position",world.passages.boarding_position(),.35)
 _save();_telemetry()

func _finish_lift(red: bool) -> void:
 if phase!="lift": return
 if tutoring():tutorial.door(red);return
 if state.endless:_finish_endless_lift(red);return
 if state.completed: _show_patrol_ending();return
 var finished_round:=state.streak+1
 last_result=state.decide(red);_album_record(last_result)
 if mp:mp.event("Runde %d: %s Tür – %s"%[finished_round,"Rote" if red else "Grüne","richtig" if last_result.get("correct",false) else "falsch"])
 if not last_result.get("correct",false): _door_death(red);return
 if state.completed: _show_patrol_ending();return
 arrival_pending=true;_save(true)
 _build_world(state.current);_arrival(false)

func _arrival(wake: bool) -> void:
 if vitals:vitals.reset()
 intro_pending=false;arrival_pending=not wake;wake_pending=wake
 phase="arrival";menu.hide();hud.hide();player.camera.current=true;intro.start_return(wake);_telemetry()

func _door_death(red: bool) -> void:
 if phase not in ["play","lift"] or tutoring(): return
 if state.endless:_endless_fail(state.miss("door"));return
 survived=state.streak;last_result=state.decide(red)
 if mp:mp.event("Falsche %s Tür in Runde %d – Spieler 1 wurde erwischt. Die Schicht beginnt von vorn."%["rote" if red else "grüne",survived+1])
 phase="failure";hud.hide();menu.hide();player.release();player.lamp.hide();room_audio.stop()
 archive.clear();archive_selected="";archive_input="";_lose_plushes();state.retry();intro_pending=false;wake_pending=true;arrival_pending=false;_save(true)
 door_failure.start_patrol(world,player.camera);_telemetry()
 await door_failure.finished
 await _wake_after_death()

func _horse_attack_started() -> void:
 if phase!="play" or tutoring():return
 if state.endless:
  last_result=state.miss("horse")
  phase="horse_death";hud.hide();menu.hide();player.release();player.lamp.hide();room_audio.stop()
  intro_pending=false;wake_pending=not state.over;arrival_pending=false;_save(true);_telemetry()
  return
 survived=state.streak
 if mp:mp.event("Das Pferd hat Spieler 1 in Runde %d erwischt."%(survived+1))
 phase="horse_death";hud.hide();menu.hide();player.release();player.lamp.hide();room_audio.stop()
 archive.clear();archive_selected="";archive_input="";_lose_plushes();state.retry();intro_pending=false;wake_pending=true;arrival_pending=false;_save(true);_telemetry()

func _horse_killed() -> void:
 if phase=="horse_death":await _wake_after_death()

func _wake_after_death() -> void:
 if phase=="quitting": return
 if state.endless:await _endless_wake();return
 phase="death";await _fade(1,.15)
 if phase=="quitting" or not is_instance_valid(death_label): return
 death_label.text=AfterPlayLanguage.t("%d Runden überlebt"%survived);death_label.modulate.a=0;death_label.show()
 if death_reason=="mic":death_label.text=AfterPlayLanguage.t("Du hast es geweckt.")+"
"+death_label.text
 await create_tween().tween_property(death_label,"modulate:a",1,.45).finished
 await get_tree().create_timer(1.65).timeout
 if phase=="quitting": return
 death_label.hide();_build_world(state.current);_arrival(true);await _fade(0,.7)

# 6.0.0: too long in the critical heart rate range. The guard collapses and
# wakes at the start of the same round; the shift's progress stays.
func _faint() -> void:
 if phase!="play" or tutoring() or state.endless:return
 phase="faint";hud.hide();menu.hide();player.release();prompt.text="";room_audio.stop()
 if mp:mp.event("Spieler 1 ist in Runde %d zusammengebrochen."%(state.streak+1))
 _telemetry()
 var tilt:=create_tween().set_parallel()
 tilt.tween_property(player.camera,"rotation:z",.5,2.2).set_ease(Tween.EASE_IN).set_trans(Tween.TRANS_QUAD)
 tilt.tween_property(player.camera,"position:y",.35,2.2).set_ease(Tween.EASE_IN).set_trans(Tween.TRANS_QUAD)
 await _fade(1,2.4)
 if phase!="faint":return
 player.lamp.hide();player.camera.rotation.z=0
 intro_pending=false;wake_pending=true;arrival_pending=false;_save(true)
 # The pager raised the alarm: wake up in the ambulance.
 phase="ambulance";transition_shade.hide()
 ambulance=AmbulanceRide.new();add_child(ambulance);ambulance.build(self,achievements.has("ambulance"))
 ambulance.start();_telemetry()
 var outcome: String=await ambulance.finished
 achievements.unlock("ambulance")
 if phase!="ambulance":return
 await _fade(1,.6)
 ambulance.dispose();ambulance=null
 if not is_instance_valid(world):return
 if outcome=="bled_out":
  # The secret ending in the forest: the shift ends here.
  _show_ending(5);await _fade(0,.4);return
 world.show();player.camera.current=true
 death_label.text=AfterPlayLanguage.t("Du bist zusammengebrochen.");death_label.modulate.a=0;death_label.show()
 await create_tween().tween_property(death_label,"modulate:a",1,.6).finished
 await get_tree().create_timer(1.6).timeout
 if phase!="ambulance":return
 death_label.hide();_build_world(state.current);_arrival(true);await _fade(0,.7)

# 5.4.0: it woke up. Not an anomaly: the night is simply lost.
func _mic_awakened() -> void:
 if phase!="play":return
 phase="mic_death";hud.hide();menu.hide();player.release();prompt.text="";_telemetry()
 if mp:mp.event("Spieler 1 war zu laut und hat es geweckt.")

func _mic_finished() -> void:
 if phase!="mic_death":return
 death_reason="mic"
 if state.endless:
  var result:=state.miss("mic")
  if result.get("accepted",false):last_result=result
  endless_warning=0;intro_pending=false;wake_pending=not state.over;arrival_pending=false;_save(true)
  mic_warden.reset();await _endless_wake();death_reason="";return
 survived=state.streak
 archive.clear();archive_selected="";archive_input="";_lose_plushes();state.retry();intro_pending=false;wake_pending=true;arrival_pending=false;_save(true)
 mic_warden.reset();await _wake_after_death();death_reason=""

func _fade(alpha: float, duration: float) -> void:
 transition_shade.show()
 await create_tween().tween_property(transition_shade,"color:a",alpha,duration).finished
 if alpha==0 and is_instance_valid(transition_shade): transition_shade.hide()

func _start_archive_scare() -> void:
 if phase!="play": return
 phase="archive_scare";hud.hide();menu.hide();player.release();player.lamp.hide()
 door_failure.start_archive(world,player.camera);_telemetry()
 await door_failure.finished
 if phase=="archive_scare": _show_archive_ending()

func _show_archive_ending() -> void:
 _show_ending(2)

func _escape_happyland() -> void:
 # 5.9.0: on Fotografisches Gedächtnis the yard is part of the patrol.
 if phase!="play" or archive.ending=="recording" or tutoring() or state.hard:return
 secret_ending=true;_show_ending(3)

func _show_patrol_ending() -> void:
 if mp:mp.event("Alle 13 Runden geschafft!")
 if state.hard and not ending_preview:achievements.unlock("brutal_13")
 _show_ending(1)

func _show_ending(number: int) -> void:
 if not ending_preview:album.discover(number);achievements.unlock("ending_%d"%number)
 if state.endless and not ending_preview and not state.over:state.over=true
 menu_music.stop()
 intro_pending=false;wake_pending=false;arrival_pending=false
 phase="ending";NightMenus.clear(self);world.watch.close();world.pit_physics.tick(false,player);room_audio.stop();effect.stop();player.lamp.hide();transition_shade.hide();_save()
 end_credits=EndCredits.new();menu.add_child(end_credits);end_credits.build(self,number);_telemetry()

func _won() -> void:
 _show_patrol_ending()

func _announce(value: String, seconds: float=4.0) -> void:
 notice.text=AfterPlayLanguage.t(value);notice_time=seconds;notice.show()

func _input(event: InputEvent) -> void:
 if phase=="zombies" and zombies and not event.is_action_pressed("pause") and zombies.handle(event):
  get_viewport().set_input_as_handled();return
 if phase=="nightwatch" and nightwatch and nightwatch.handle(event):
  get_viewport().set_input_as_handled();return
 if phase=="chalk" and event.is_action_pressed("pause"):
  _close_chalk();get_viewport().set_input_as_handled();return
 if event.is_action_pressed("pause") and phase in ["inventory","code"]:
  if phase=="inventory": _archive_back()
  else: _resume()
  get_viewport().set_input_as_handled();return
 # TAB must close the reader before GUI focus navigation consumes it.
 if event.is_action_pressed("notes") and phase in ["inventory","code"]:
  if phase=="inventory": _archive_back()
  else: _inventory("code")
  get_viewport().set_input_as_handled()

func _unhandled_input(event: InputEvent) -> void:
 if phase in ["archive_scare","mic_death","ending","failure","horse_death","death","lift","arrival","nightwatch_end","nightwatch_scare","tutorial_end"]:
  if phase=="ending" and event.is_action_pressed("pause") and is_instance_valid(end_credits) and end_credits.clock>end_credits.title_length(): end_credits.finish_scroll()
  get_viewport().set_input_as_handled();return
 if phase=="menu_scare": get_viewport().set_input_as_handled();return
 if event.is_action_pressed("fullscreen"): _fullscreen();get_viewport().set_input_as_handled()
 if phase=="intro":
  if event.is_action_pressed("pause"): intro.paused=not intro.paused
  if event.is_action_pressed("interact"): intro.accept()
  get_viewport().set_input_as_handled();return
 if event.is_action_pressed("pause"):
  if phase=="play": _pause()
  elif phase=="pause": _resume()
  elif phase=="inventory": _archive_back()
  elif phase=="code": _resume()
  elif phase=="surveillance": _close_watch()
  elif phase in ["help","settings"]: _return_from_panel()
  elif phase=="multiplayer": mp.stop();_main_menu()
  elif phase=="nightwatch": _nightwatch_pause()
  elif phase=="nightwatch_pause": _nightwatch_resume()
  elif phase in ["nightwatch_menu","zombies_menu","endless"]: NightMenus.modes(self)
  elif phase in ["nightwatch_over","zombies_over","modes","tutorial_menu","difficulty"]: _main_menu()
  elif phase=="zombies": _zombies_pause()
  elif phase=="zombies_pause": _zombies_resume()
  get_viewport().set_input_as_handled()
 if phase!="play": return
 if archive.ending=="recording" and memories.visible: get_viewport().set_input_as_handled();return
 if event is InputEventMouseButton and event.pressed and Input.mouse_mode!=Input.MOUSE_MODE_CAPTURED: player.capture()
 if event.is_action_pressed("torch"): player.toggle_lamp()
 if event.is_action_pressed("grab"): player.grab_prop();get_viewport().set_input_as_handled()
 if event is InputEventMouseButton and event.button_index==MOUSE_BUTTON_LEFT and event.pressed and is_instance_valid(player.carried): player.drop_prop(true)
 # Turn a carried toy: mouse wheel spins it, Shift + wheel tilts it, R turns it by 45 degrees.
 if is_instance_valid(player.carried):
  if event is InputEventMouseButton and event.pressed and event.button_index in [MOUSE_BUTTON_WHEEL_UP,MOUSE_BUTTON_WHEEL_DOWN]:
   player.turn_carried(1.0 if event.button_index==MOUSE_BUTTON_WHEEL_UP else -1.0,Input.is_key_pressed(KEY_SHIFT));get_viewport().set_input_as_handled()
  elif event.is_action_pressed("turn_prop"): player.turn_carried(3.0,false);get_viewport().set_input_as_handled()
 if event.is_action_pressed("notes"): _inventory("play");get_viewport().set_input_as_handled()
 if event.is_action_pressed("interact") and SecretPlushEnding.plush_id(player.carried)!="":
  _store_plush();get_viewport().set_input_as_handled();return
 if event.is_action_pressed("interact"):
  var target:=_target()
  if not player.hands.kind.is_empty():return
  if player.hands.begin(target,interaction_hit):player.hands.on_contact=func():
   if phase=="play":_interact_target(target)
  else:_interact_target(target)

func _interact_target(target: String) -> void:
 if world.blackout.dark() and (target in ["party_control","cinema_projector","reception_cctv"] or target.begins_with("mechanical:")):
  player.foley.play("switch");_announce("Kein Strom. Nichts reagiert.",3);return
 if target in ["red","green"]: _decide(target=="red")
 elif target=="reception_phone":_answer_phone()
 elif target.begins_with("plush_chair:"):_seat_plush(int(target.get_slice(":",1)))
 elif target=="power_lever":
  if world.blackout.pull():_announce("Der Hauptschalter rastet ein.",3)
 elif target.begins_with("mechanical:"):world.mechanics.interact(target)
 elif target=="film_reel":
  dialogue.request("reel")
  archive.film_found=true;world.film.sync(true);_save();_announce("Filmrolle mitgenommen · Am Projektor im Kino mit E einlegen.",5)
 elif target=="cinema_projector":
  player.foley.play("switch")
  if world.film.playing: world.film.stop()
  elif not archive.film_found: _announce("Auf dem Projektionstisch liegt eine alte Filmrolle.",4)
  elif world.film.start(): _announce("Happyland · Ein Tag voller Abenteuer",4)
 elif target=="archive_recording": player.foley.play("switch");world.archive.finale.interact()
 elif target=="life:photo": _show_booth_photo()
 elif target=="memory_wall": _show_memory_wall()
 elif target=="chalk_board": world.chalk.open(self)
 elif target=="final_receipt": _announce(ShiftTicket.MESSAGE,7)
 elif target=="reception_cctv": _open_watch()
 elif target=="life:locked_wc": _announce(world.life.interact("locked_wc"),4)
 elif target.begins_with("paper:"): _collect_paper(target.trim_prefix("paper:"))
 elif target in ["archive_door","archive_lock"]: _open_archive_lock()
 elif target=="parking_key":
  if archive.parking_key_found:return
  archive.parking_key_found=true;_sync_parking_key();player.foley.play("keys");_save();_announce("Parkplatzschlüssel eingesteckt · Die Glastür lässt sich jetzt öffnen.",5)
 elif target=="party_control":
  player.foley.play("switch")
  if world.party.interact():
   if world.party.enabled:dialogue.request("party")
   _save();_announce("Partymodus eingeschaltet." if world.party.enabled else "Partymodus ausgeschaltet · Systemneustart dauert 15 Minuten.",4)
  else:_announce(world.party.reboot_text(),3)
 elif target=="delivery_exit":
  if not _exit_unlocked():dialogue.request("locked")
  if not _exit_unlocked():_announce("Verschlossen. Der Parkplatzschlüssel hängt am Schlüsselbrett im Personalgang.",5)
  else:player.foley.play("keys");world.backstage.interact_exit(player);_save()
 elif target.begins_with("story:"): _environment_note(target.trim_prefix("story:"))

func _close_chalk() -> void:
 world.chalk.finish_stroke();_save();_resume()

func _sync_parking_key() -> void:
 world.details.sync_parking_key(archive.parking_key_found);world.backstage.exit_key_owned=_exit_unlocked()

func _show_memory_wall() -> void:
 dialogue.request("memories")
 phase="help";return_phase="play"
 var column:=_panel("Die Geburtstage von damals", "Verblasste Erinnerungen. Zwei Abzüge fehlen.")
 var row:=HBoxContainer.new();row.add_theme_constant_override("separation",24);column.add_child(row)
 for cell in [1,3]:
  var region:=AtlasTexture.new();region.atlas=load(ReceptionWatch.ROOT+"birthday-memories.png");var edge:=region.atlas.get_width()/2
  region.region=Rect2((cell%2)*edge,(cell/2)*edge,edge,edge)
  var image:=TextureRect.new();image.texture=region;image.expand_mode=TextureRect.EXPAND_IGNORE_SIZE;image.stretch_mode=TextureRect.STRETCH_KEEP_ASPECT_CENTERED;image.custom_minimum_size=Vector2(460,460);row.add_child(image)
 column.add_child(_paragraph("Geburtstage im Happyland / Unser Team, Sommer 1998",20))
 column.add_child(_button("Zurück zum Rundgang",_return_from_panel,true));_telemetry()

func _open_watch(index: int=0) -> void:
 phase="surveillance";return_phase="play"
 var column:=_panel("Kontrollmonitor", "Alte Kameras. Begrenzte Sichtfelder. Geräusche und Bildrauschen sind keine Anomalien.")
 world.watch.open(index)
 var image:=TextureRect.new();image.name="LiveCCTVPicture";image.texture=world.watch.viewport.get_texture();image.material=world.watch.glass;image.expand_mode=TextureRect.EXPAND_IGNORE_SIZE;image.stretch_mode=TextureRect.STRETCH_KEEP_ASPECT_CENTERED;image.custom_minimum_size=Vector2(960,540);column.add_child(image)
 var caption:=_label(ReceptionWatch.FEEDS[index].label,23);caption.name="CCTVCameraLabel";column.add_child(caption)
 var cameras:=HBoxContainer.new();cameras.add_theme_constant_override("separation",8);column.add_child(cameras)
 for i in range(ReceptionWatch.FEEDS.size()):
  var button:=_button("Kamera %02d"%(i+1),func():
   world.watch._select(i);caption.text=AfterPlayLanguage.t(ReceptionWatch.FEEDS[i].label)
  );button.custom_minimum_size=Vector2(125,46);cameras.add_child(button)
 column.add_child(_button("Monitor verlassen · ESC",_close_watch,true));_telemetry()

func _close_watch() -> void:
 world.watch.close();_resume()

func _show_booth_photo() -> void:
 phase="help";return_phase="play"
 var column:=_panel("Vier Aufnahmen für zwei Mark.","Ein alter Fotostreifen vom Happyland-Fotoautomaten.")
 var photo:=TextureRect.new();photo.name="BoothPhotoReader";photo.texture=load(HappylandLife.ROOT+"photostrip-v2.png");photo.expand_mode=TextureRect.EXPAND_IGNORE_SIZE;photo.stretch_mode=TextureRect.STRETCH_KEEP_ASPECT_CENTERED;photo.custom_minimum_size=Vector2(420,680);column.add_child(photo)
 column.add_child(_button("Zurück zum Rundgang",_return_from_panel,true));_telemetry()

func _environment_note(id: String) -> void:
 if not BackstageExpansion.DOCS.has(id): return
 phase="help";return_phase="play"
 var doc: Dictionary=BackstageExpansion.DOCS[id]
 var column:=_panel(doc.title)
 column.add_child(_paragraph(doc.text,24))
 column.add_child(_button("Zurück zum Rundgang",_return_from_panel,true));_telemetry()

func _equipment_card() -> void:
 phase="help";return_phase="inventory"
 var column:=_panel("Meine Ausrüstung")
 var card:=TextureRect.new();card.name="GuardDutyBadge";card.texture=player.equipment.badge;card.custom_minimum_size=Vector2(600,450);card.expand_mode=TextureRect.EXPAND_IGNORE_SIZE;card.stretch_mode=TextureRect.STRETCH_KEEP_ASPECT_CENTERED;column.add_child(card)
 column.add_child(_paragraph("Dienstausweis 013 · Taschenlampe mit Reparaturband · Dienstschlüssel · Handy\n\nDie Schlüssel gehören zum Dienst. Das Zahlenschloss am Archiv öffnen sie nicht.",21))
 column.add_child(_button("Zurück zu den Fundstücken",_return_from_panel,true));_telemetry()

func _fullscreen() -> void:
 if OS.has_feature("web"): JavaScriptBridge.eval("document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()")
 else: DisplayServer.window_set_mode(DisplayServer.WINDOW_MODE_WINDOWED if DisplayServer.window_get_mode()==DisplayServer.WINDOW_MODE_FULLSCREEN else DisplayServer.WINDOW_MODE_FULLSCREEN)

func _quit() -> void:
 if phase=="quitting": return
 world.soundscape.stop_all();world.ambient.stop_all();world.follower.stop_all()
 _save();_write_settings()
 player.release();room_audio.stop();effect.stop();world.source.stop()
 if OS.has_feature("web"): JavaScriptBridge.eval("window.top.location.href='/#games/after-play'");_main_menu()
 else:
  phase="quitting"
  _stop_scene_audio(self)
  var tree:=get_tree()
  if intro: intro.stop();remove_child(intro);intro.queue_free();intro=null
  if world: remove_child(world);world.queue_free();world=null
  ui.queue_free();player.queue_free();player=null
  await tree.process_frame
  if DisplayServer.get_name()!="headless": await RenderingServer.frame_post_draw
  for frame in range(3): await tree.process_frame
  # Paused/streamed MP3 decoders retire on the audio mixer, after the scene.
  await tree.create_timer(.2).timeout
  tree.quit()

func _notification(what: int) -> void:
 if what==NOTIFICATION_WM_CLOSE_REQUEST: _quit()
 if what==NOTIFICATION_APPLICATION_FOCUS_OUT and phase=="play" and not (AUTHOR_TOOLS and "--render-qa" in OS.get_cmdline_user_args()): _pause()

func _telemetry() -> void:
 if not OS.has_feature("web"): return
 if world_loading or not is_instance_valid(world):
  var pending:={"phase":phase,"streak":state.streak}
  if OS.has_feature("qa"):
   pending.performance={"world_builds":world_build_count,"loading":world_loading,"progress":loading_progress,"pristine_menu":menu_reference_ready}
   pending.ending_credits=end_credits.snapshot() if is_instance_valid(end_credits) else {}
  JavaScriptBridge.eval("Object.assign(window.nachtwacheStatus||={},"+JSON.stringify(pending)+");")
  return
 var data:={"phase":phase,"streak":state.streak,"visited":state.visited,"position":[player.position.x,player.position.y,player.position.z],"yaw":player.rotation.y,"torch":player.lamp_on,"target":last_target,"volume":settings.volume,"held":player.carried.title if is_instance_valid(player.carried) else "","grounded":player.is_on_floor()}
 data.rounds=state.rounds
 data.endless=state.endless
 data.nightwatch=nightwatch.snapshot() if nightwatch else {}
 if state.endless:data.lives=state.lives;data.round=state.round_number();data.time_left=state.time_left() if state.timed() else -1.;data.over=state.over
 if OS.has_feature("qa"):
  data.performance={"world_builds":world_build_count,"loading":world_loading,"progress":loading_progress,"pristine_menu":menu_reference_ready}
  data.anomaly=state.current;data.controls=[]
  data.completed=state.completed
  data.presence=player.presence.snapshot();data.hand_action=player.hands.snapshot()
  data.album=album.snapshot();data.anomaly_album=anomaly_album.snapshot();data.touch=world.touch.snapshot();data.final_receipt={"visible":intro.ticket.paper.visible,"amount":intro.ticket.amount,"text":intro.ticket.text.text}
  data.startup=start_warning.snapshot() if is_instance_valid(start_warning) else {"visible":false}
  if is_instance_valid(start_warning):data.controls=data.startup.controls
  data.instructions=[]
  if phase=="help":
   for line in menu.find_children("*","Label",true,false): data.instructions.append(line.text)
  data.giant_mascots=world.find_children("*","Node3D",true,false).filter(func(n):return n.get_meta("giant_mascot",false)).size()
  data.encounter={"triggered":world.encounters.triggered,"finished":world.encounters.finished,"time":world.encounters.attack_time,"shock":world.encounters.shock}
  data.renderer=RenderingServer.get_current_rendering_method()
  var screen_size:=get_viewport().get_visible_rect().size
  var fresco:=world.find_child("TheFourEmptyChairs",true,false) as Node3D
  data.presentation={"logical_size":[screen_size.x,screen_size.y],"render_size":[get_viewport().get_texture().get_width(),get_viewport().get_texture().get_height()],"fresco":[fresco.global_position.x,fresco.global_position.y,fresco.global_position.z]}
  data.native_assets=ResourceLoader.exists("res://assets/models/SchoolChair_01/SchoolChair_01.gltf")
  data.polish={"floor":FootSurfaces.at(player),"last_surface":player.surface_name,"steps":player.footstep_count,"step_track":player.step_player.stream.resource_path,"step_playing":player.step_player.playing,"phone_state":intro.display.state_label.text,"phone_timer":intro.display.timer_label.text,"mascot":is_instance_valid(world.polish.mascot),"fur":ResourceLoader.exists("res://assets/mascot-v251/mascot-rabbit.glb"),"party_mascot":is_instance_valid(world.polish.party_mascot),"party_position":[world.polish.party_mascot.get_parent().position.x,world.polish.party_mascot.get_parent().position.y,world.polish.party_mascot.get_parent().position.z]}
  data.memories=memories.snapshot()
  data.shared_croc=is_instance_valid(world.playground.croc_visual) and ResourceLoader.exists(ExpandedPlayground.CROCODILE_PATH)
  data.foley=player.foley.snapshot()
  data.creature_foley=world.creature_audio.snapshot()
  data.flashlight={"energy":player.lamp.light_energy,"near_wall":player.torch_body.near_wall}
  data.step_variants=player.surface_sounds.concrete.size()
  data.croc_jaw=world.playground.croc_jaw.rotation.x
  data.crouching=player.crouching;data.tube=world.tubes.inside;data.watcher=world.tubes.watcher.visible;data.ambience=world.soundscape.snapshot();data.ambient_life=world.ambient.snapshot();data.follower=world.follower.snapshot();data.room_mood=world.mood.snapshot()
  var sky:=world.climbing.sky;var sky_path:=[]
  for i in range(ceili(sky.length/.4)+1):
   var at:=sky.route(minf(sky.length,i*.4));sky_path.append([at.x,SkyTube.FLOOR,at.z])
  data.climbing={"length":sky.length,"inside":sky.contains(player.position),"names":world.climbing.carved.size(),"windows":sky.window_count,"path":sky_path}
  data.upgrade={"graphics":world.graphics.snapshot(),"acoustics":world.acoustics.snapshot()}
  data.weather=weather.snapshot()
  data.craft=world.craft.snapshot()
  data.arrival=world.arrival_design.snapshot();data.secret_ending=secret_ending
  data.party=world.party.snapshot();data.parking_key=archive.parking_key_found
  data.fog={"density":world.environment.environment.fog_density,"color":world.environment.environment.fog_light_color.to_html(),"volumetric":world.environment.environment.volumetric_fog_density}
  data.annex={"clock":world.annex.clock,"stirring":not (world.annex.scare or world.annex.settled),"clown":[world.annex.clown.root.position.x,world.annex.clown.root.position.y,world.annex.clown.root.position.z],"pot_taps":world.annex.pot_taps,"grip_error":world.annex.grip_error()}
  data.mechanics=world.mechanics.snapshot()
  data.clown_style={"cap":world.annex.clown.head.has_node("PatchedCostumeCap"),"web_groom":OS.has_feature("web") and ResourceLoader.exists("res://assets/clown-v527/clown-hair-web.glb")}
  data.flashlight={"clock":player.torch_body.clock,"strength":player.torch_body.strength,"count":player.torch_body.count,"near_wall":player.torch_body.near_wall,"landing":player.torch_body.landing,"energy":player.lamp.light_energy}
  data.failure={"running":door_failure.running,"clock":door_failure.clock,"count":door_failure.shown}
  data.intro=intro.snapshot()
  data.room_horror=world.room_horror.snapshot();data.horse_hunt=world.horse_hunt.snapshot();data.blackout=world.blackout.snapshot();data.plush_ending={"found":plushes_found,"call":plush_call,"scene":plush_ending.snapshot() if is_instance_valid(plush_ending) else {}}
  data.archive=world.archive.snapshot();data.archive_reader=archive_selected;data.archive_input=archive_input
  data.ending_credits=end_credits.snapshot() if is_instance_valid(end_credits) else {}
  data.terrors=world.terrors.snapshot();data.tube_watcher_visible=world.tubes.watcher.visible
  data.details=world.details.snapshot()
  data.film=world.film.snapshot()
  data.life=world.life.snapshot()
  data.watch=world.watch.snapshot();data.ball_pit=world.pit_physics.snapshot()
  data.backstage=world.backstage.snapshot();data.passage=world.passages.snapshot();data.survived=survived;data.death_text=death_label.text if death_label.visible else ""
  data.hud_labels=[]
  for label in hud.find_children("*","Label",true,false):
   if label.is_visible_in_tree(): data.hud_labels.append(label.text)
  var notebook:=menu.find_child("PatrolNotebook",true,false) as PatrolNotebook
  data.notebook={"visible":is_instance_valid(notebook) and notebook.is_visible_in_tree(),"visited":notebook.visited if is_instance_valid(notebook) else [],"round":notebook.round_number if is_instance_valid(notebook) else 0}
  data.captions=captions.snapshot();data.language=AfterPlayLanguage.code
  data.dialogue=dialogue.snapshot()
  var article:=menu.find_child("NewspaperBody",true,false) as RichTextLabel
  data.reader_body=article.get_parsed_text() if article else ""
  data.settings=settings.duplicate();data.camera_fov=player.camera.fov;data.menu_prank={"running":menu_scare.running,"count":menu_scare.shown,"audio":is_instance_valid(menu_scare.audio) and menu_scare.audio.playing,"gain":AudioServer.get_bus_volume_db(0)};data.settings_tab=settings_tab
  data.layout=qa_layout
  data.props=[]
  for body in world.atmosphere.loose: data.props.append({"name":body.title,"position":[body.position.x,body.position.y,body.position.z],"velocity":body.linear_velocity.length(),"frozen":body.freeze,"impacts":body.impact_count,"sound_active":body.impact.playing,"sound":body.impact.stream.resource_path})
  for node in menu.find_children("*","Control",true,false)+intro.overlay.find_children("*","Control",true,false):
   if node.is_visible_in_tree() and (node is Button or node is HSlider):
    var rect: Rect2=node.get_global_rect()
    data.controls.append({"text":node.text if node is Button else str(node.get_meta("qa_label","")),"rendered_text":node.tr(node.text) if node is Button else "","kind":"button" if node is Button else "slider","rect":[rect.position.x,rect.position.y,rect.size.x,rect.size.y]})
    if node is OptionButton and node.get_popup().visible:
     var popup: PopupMenu=node.get_popup()
     data.dropdown={"position":[popup.position.x,popup.position.y],"size":[popup.size.x,popup.size.y],"items":range(popup.item_count).map(func(i):return popup.get_item_text(i)),"focused":popup.get_focused_item()}
 JavaScriptBridge.eval("window.nachtwacheStatus="+JSON.stringify(data)+";window.dispatchEvent(new CustomEvent('nachtwache-state',{detail:window.nachtwacheStatus}));")

func _install_qa() -> void:
 qa_callback=JavaScriptBridge.create_callback(_qa_command)
 var window=JavaScriptBridge.get_interface("window")
 if window: window.nachtwacheQA=qa_callback

func _qa_command(args: Array) -> void:
 if not AUTHOR_TOOLS: return
 if args.is_empty(): return
 var command=JSON.parse_string(str(args[0]))
 if not command is Dictionary: return
 match command.get("op",""):
  "look": player.rotation.y=float(command.yaw)
  "voice": world.soundscape.cue_voice(player)
  "party_seek":
   if world.party.enabled:world.party.audio.seek(clampf(float(command.get("time",0)),0,HappylandParty.TRACK.DURATION-.1))
  "flicker": player.torch_body.trigger()
  "audit": qa_layout=SceneAudit.inspect(world)
  "recording_seek":
   if archive.ending=="recording":
    var at:=clampf(float(command.get("time",0)),0,world.archive.finale.duration-.08)
    archive.recording_position=at;world.archive.finale.voice.seek(at)
  "new": _new_shift()
  "show_ending": _show_ending(clampi(int(command.get("number",1)),1,3))
  "warp": player.drop_prop();player.position=Vector3(command.x,float(command.get("y",0)),command.z);player.velocity=Vector3.ZERO;player.rotation.y=float(command.get("yaw",0));player.camera.rotation.x=float(command.get("pitch",0))
  "anomaly": state.current=str(command.id);_build_world(state.current);_resume()
  "inspect":
   for zone in PatrolState.ZONES: state.inspect(zone)
   _refresh_hud()
  "choose":
   var red:=bool(command.red);_decide(red)
   player.position=world.passages.lanes[1 if red else 0].lift.cabin.to_global(Vector3(0,0,.55))
   world.passages.tick(.01,true,player,state.current!="none",state.completed)
  "pause": _pause()
  "resume": _resume()
  "menu": _main_menu()
 _telemetry()

func _self_test() -> void:
 if not AUTHOR_TOOLS: return
 # Silent: the sounds still play (tests check them), the speakers stay quiet.
 AudioServer.set_bus_mute(0,true)
 var validation=load("res://scripts/validation.gd").new()
 var passed: bool=await validation.run(self)
 validation=null
 set_process(false);_stop_scene_audio(self)
 await get_tree().create_timer(.2).timeout
 await get_tree().process_frame
 await get_tree().process_frame
 print("NACHTWACHE SELF TEST: ","PASS" if passed else "FAIL")
 DirAccess.remove_absolute(SAVE);DirAccess.remove_absolute(SETTINGS)
 get_tree().quit(0 if passed else 1)

func _trailer() -> void:
 if not AUTHOR_TOOLS: return
 var director:="res://scripts/trailer_director_v597.gd" if "--trailer-v597" in OS.get_cmdline_user_args() else "res://scripts/trailer_director.gd"
 await load(director).new().run(self)

func _render_qa() -> void:
 if not AUTHOR_TOOLS: return
 await load("res://scripts/native_render_qa.gd").new().run(self)


# ---------------------------------------------------------------- endless mode
func _announce_endless_round() -> void:
 if last_result.get("accepted",false) and not last_result.get("correct",true):
  var cause: String={"timer":"Die Zeit ist abgelaufen.","horse":"Das Pferd hat dich erwischt."}.get(str(last_result.get("reason","")),"Falsche Tür.")
  _announce("%s %s · Noch %d %s."%[cause,str(last_result.get("detail","")),state.lives,"Leben" if state.lives!=1 else "Leben – das letzte"],8)
 elif state.timed():_announce("Runde %d · Fünf Minuten bis zur Tür."%state.round_number(),5)
 else:_announce("Runde %d"%state.round_number(),3)

func _tick_endless_timer() -> void:
 var left:=state.time_left()
 if left<=60 and endless_warning<1:endless_warning=1;_announce("Noch eine Minute.",3)
 elif left<=10 and endless_warning<2:endless_warning=2;_announce("Zehn Sekunden.",3)
 if int(left*4)!=int((left+get_process_delta_time())*4):_refresh_hud()
 if left<=0:_endless_fail(state.miss("timer"))

# A correctly reported anomaly becomes a polaroid in the album (5.2.8).
func _album_record(result: Dictionary) -> void:
 if result.get("correct",false) and result.get("anomaly",false):anomaly_album.record(str(result.get("id","")))

func _finish_endless_lift(red: bool) -> void:
 last_result=state.decide(red);_album_record(last_result)
 if mp:mp.event("Endlos-Runde %d: %s"%[state.round_number(),"richtig" if last_result.get("correct",false) else "falsch"])
 if not last_result.get("correct",false):_endless_fail(last_result);return
 endless_warning=0
 achievements.record_round(state.round_number() if not state.completed else PatrolState.ENDLESS_GOAL)
 if state.flawless>=50:achievements.unlock("flawless")
 if state.detail_row>=25:achievements.unlock("eagle_eye")
 if state.last_life_rounds>=25:achievements.unlock("last_life")
 if last_result.get("timed",false):
  var used:=float(last_result.get("seconds",0.))
  if used>=PatrolState.ROUND_SECONDS-10.:achievements.unlock("clutch")
  if used<60.:achievements.unlock("blitz")
 if state.completed:_endless_over();return
 arrival_pending=true;_save(true)
 _build_world(state.current);_arrival(false)

func _endless_fail(result: Dictionary) -> void:
 if phase not in ["play","lift"] or not result.get("accepted",false):return
 last_result=result;endless_warning=0
 if mp:mp.event("Endlosmodus: Fehler in Runde %d – noch %d Leben."%[state.round_number(),state.lives])
 phase="failure";hud.hide();menu.hide();player.release();player.lamp.hide();room_audio.stop()
 intro_pending=false;wake_pending=not state.over;arrival_pending=false;_save(true)
 door_failure.start_patrol(world,player.camera);_telemetry()
 await door_failure.finished
 await _endless_wake()

func _endless_wake() -> void:
 if phase=="quitting":return
 phase="death";await _fade(1,.15)
 death_label.text=AfterPlayLanguage.t("Lauf beendet · Runde %d"%state.round_number() if state.over else "Noch %d %s"%[state.lives,"Leben" if state.lives>1 else "Leben · das letzte"])
 death_label.modulate.a=0;death_label.show()
 await create_tween().tween_property(death_label,"modulate:a",1,.45).finished
 await get_tree().create_timer(1.65).timeout
 if phase=="quitting":return
 death_label.hide()
 if state.over:_endless_over();await _fade(0,.4);return
 _build_world(state.current);_arrival(true);await _fade(0,.7)

# The run ended: out of lives, all 500 rounds, or an ending.
func _endless_over() -> void:
 achievements.record_round(state.round_number() if state.over else PatrolState.ENDLESS_GOAL)
 intro_pending=false;wake_pending=false;arrival_pending=false
 _save();has_session=false
 NightMenus.endless_summary(self,state.completed)

# ---- Nightwatch Protocol (4.15.0) ----
# A fresh world is built for every watch, so no change can leak into a shift.
# night_value 0: the next night not yet survived.
func _start_nightwatch(night_value: int=0) -> void:
 if world_loading:return
 if night_value<=0:night_value=mini(achievements.nightwatch_night+1,NightwatchConfig.NIGHTS)
 if mp and mp.active():mp.stop()
 if has_session:_save()
 has_session=false;ending_preview=false
 if nightwatch:nightwatch.stop()
 phase="loading";player.release();hud.hide();menu_music.stop()
 for child in menu.get_children():menu.remove_child(child);child.queue_free()
 var shade:=ColorRect.new();shade.color=Color.BLACK;shade.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT);menu.add_child(shade)
 var label:=_label("Die Nachtwache beginnt …",27);label.position=Vector2(670,500);label.size=Vector2(580,70);label.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER;menu.add_child(label)
 var bar:=ProgressBar.new();bar.position=Vector2(710,590);bar.size=Vector2(500,7);bar.show_percentage=false;menu.add_child(bar);_telemetry()
 await _build_world_responsive("none",func(value: float):bar.value=value*100)
 if phase!="loading":return
 if not nightwatch:
  nightwatch=Nightwatch.new();add_child(nightwatch);nightwatch.build(self)
 for child in menu.get_children():menu.remove_child(child);child.queue_free()
 menu.hide();hud.hide();player.lamp.hide();player.active=false;prompt.text=""
 world.atmosphere.set_active(true);room_audio.stream_paused=false
 if not room_audio.playing:room_audio.play()
 phase="nightwatch";nightwatch.start(night_value);_telemetry()

func _nightwatch_pause() -> void:
 if phase!="nightwatch":return
 phase="nightwatch_pause";nightwatch.pause_audio(true)
 var column:=_panel("Pause","Die Nachtwache steht still. Uhr, Strom und alles, was zu dir will, warten.")
 column.add_child(_button("Weiter überwachen",_nightwatch_resume,true))
 column.add_child(_button("Zum Hauptmenü",_main_menu));_telemetry()

func _nightwatch_resume() -> void:
 if phase!="nightwatch_pause":return
 for child in menu.get_children():menu.remove_child(child);child.queue_free()
 menu.hide();phase="nightwatch";nightwatch.pause_audio(false);world.atmosphere.set_active(true);room_audio.stream_paused=false
 Input.mouse_mode=Input.MOUSE_MODE_VISIBLE;_telemetry()

func _nightwatch_results() -> void:
 if not nightwatch:return
 var summary:=nightwatch.results()
 nightwatch.stop();nightwatch.show();nightwatch.cam.current=true
 NightMenus.nightwatch_summary(self,summary)

# ---- Partynacht (5.0.0) ----
func _start_zombies() -> void:
 if world_loading:return
 if mp and mp.active():mp.stop()
 if has_session:_save()
 has_session=false;ending_preview=false
 if nightwatch:nightwatch.stop()
 _stop_zombies()
 phase="loading";player.release();hud.hide();menu_music.stop()
 for child in menu.get_children():menu.remove_child(child);child.queue_free()
 var shade:=ColorRect.new();shade.color=Color.BLACK;shade.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT);menu.add_child(shade)
 var label:=_label("Die Party beginnt …",27);label.position=Vector2(670,500);label.size=Vector2(580,70);label.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER;menu.add_child(label)
 var bar:=ProgressBar.new();bar.position=Vector2(710,590);bar.size=Vector2(500,7);bar.show_percentage=false;menu.add_child(bar);_telemetry()
 await _build_world_responsive("none",func(value: float):bar.value=value*100)
 if phase!="loading":return
 zombies=ZombiesMode.new();add_child(zombies);zombies.build(self)
 for child in menu.get_children():menu.remove_child(child);child.queue_free()
 menu.hide();hud.hide();prompt.text="";player.camera.current=true;player.lamp_on=false;player.lamp.visible=false
 world.atmosphere.set_active(true);room_audio.stream_paused=false
 if not room_audio.playing:room_audio.play()
 phase="zombies";await zombies.start();_telemetry()

func _stop_zombies() -> void:
 if zombies:
  zombies.stop();zombies.queue_free();zombies=null

func _zombies_pause() -> void:
 if phase!="zombies":return
 phase="zombies_pause";zombies.process_mode=Node.PROCESS_MODE_DISABLED;zombies.root3d.process_mode=Node.PROCESS_MODE_DISABLED
 var column:=_panel("Pause","Die Party hält den Atem an.")
 column.add_child(_button("Weiterfeiern",_zombies_resume,true))
 column.add_child(_button("Zum Hauptmenü",_main_menu));_telemetry()

func _zombies_resume() -> void:
 if phase!="zombies_pause":return
 for child in menu.get_children():menu.remove_child(child);child.queue_free()
 menu.hide();phase="zombies";zombies.process_mode=Node.PROCESS_MODE_INHERIT;zombies.root3d.process_mode=Node.PROCESS_MODE_INHERIT;world.atmosphere.set_active(true);room_audio.stream_paused=false
 player.capture();_telemetry()

func _zombies_results(results: Dictionary) -> void:
 _stop_zombies()
 NightMenus.zombies_summary(self,results)

# ---- After Play tutorial (5.7.0) ----
func tutoring() -> bool:
 return tutorial!=null and tutorial.active

# Starts in the lift as usual. Nothing is saved; a running shift is saved
# first and stays exactly as it was.
func _start_tutorial() -> void:
 if world_loading:return
 if mp and mp.active():mp.stop()
 if has_session:_save()
 has_session=false;ending_preview=false;intro_pending=false;wake_pending=false;arrival_pending=false
 menu_music.stop();room_audio.stop()
 tutorial.begin();_tutorial_round(false)

func _tutorial_round(anomaly: bool) -> void:
 _build_world("none")
 if anomaly:tutorial.float_rabbit(world)
 player.camera.current=true;_arrival(false)

# A wrong door in the anomaly round: back in front of the rabbit.
func _tutorial_retry() -> void:
 phase="tutorial_end";player.release();hud.hide()
 await _fade(1,.35)
 if not tutoring():return
 _build_world("none");tutorial.float_rabbit(world)
 if tutorial.wrong>=2:tutorial.show_arrows(world)
 var aim: Vector3=world.polish.party_mascot.global_position-AfterPlayTutorial.RABBIT_VIEW
 player.global_position=AfterPlayTutorial.RABBIT_VIEW;player.rotation.y=atan2(-aim.x,-aim.z);player.camera.rotation=Vector3(.12,0,0)
 _resume();tutorial.retry_text()
 await _fade(0,.5)

func _tutorial_done() -> void:
 phase="tutorial_end";player.release();hud.hide();tutorial.done_text()
 await _fade(.85,.6)
 await get_tree().create_timer(6.).timeout
 if phase=="tutorial_end" and tutoring():_main_menu()

func _tutorial_give_up() -> void:
 phase="tutorial_end";player.release();hud.hide();player.lamp.hide()
 tutorial.give_up_screen(_main_menu);_telemetry()
 await get_tree().create_timer(30.).timeout
 if phase=="tutorial_end" and tutoring():_main_menu()
