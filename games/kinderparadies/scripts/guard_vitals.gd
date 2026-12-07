class_name GuardVitals
extends Node

# 6.0.0: the guard's body, read out by the security pager.
# - Temperature: every room has its own normal value (worth memorising),
#   outside is colder, the cold kitchen anomaly drops it to -12 °C.
# - Heart rate: stress builds in darkness, a scare sends it critical. Light
#   and standing still calm it down again. Too long in the critical range and
#   the guard collapses (signal fainted).
# - Stamina: sprinting drains it; empty means walking until it recovers.
# Runs only in the normal shift and on Ultra Brutal.
signal fainted

const REST_BPM:=68.0
const CRITICAL_BPM:=150.0
const FAINT_AFTER:=14.0
const DARK_GRACE:=6.0
const STAMINA_DRAIN:=14.0
const STAMINA_REGEN:=12.0
const STAMINA_DELAY:=1.2
const RECOVERED:=30.0
const COLD_KITCHEN:=-12.0
const TRACE_SAMPLES:=160
const TRACE_SECONDS:=2.6
# Normal room temperatures in °C. Learn them: a warm cinema is wrong.
const ROOM_TEMP:={"hall":21.0,"party":22.5,"kitchen":19.0,"cinema":17.5,"corridor":18.5,"backstage":16.5,"archive":15.5,"service":16.0,"washroom":17.0,"tube":20.0,"entrance":14.0,"outside":6.5,"yard":4.0}

var g: Node
var temperature:=21.0
var bpm:=REST_BPM
var stress:=0.0
var exertion:=0.0
var stamina:=100.0
var exhausted:=false
var rest_clock:=0.0
var dark_time:=0.0
var critical_time:=0.0
var clock:=0.0
var beat_phase:=0.0
var noise_clock:=0.0
var temp_noise:=0.0
var area:="hall"
var dark:=false
var running:=false
var fired:=false
var last_scare_count:=0
var trace: PackedFloat32Array=PackedFloat32Array()
var trace_clock:=0.0
var heart: AudioStreamPlayer
var beat_second:=false
var fx_layer: CanvasLayer
var fx: ColorRect
var fx_material: ShaderMaterial
var pulse:=0.0
var rng:=RandomNumberGenerator.new()

const FX_CODE:="""
shader_type canvas_item;
uniform sampler2D screen: hint_screen_texture, filter_linear_mipmap;
uniform float blur=0.0;
uniform float red=0.0;
uniform float tunnel=0.0;
uniform float pulse=0.0;
void fragment(){
 vec2 uv=SCREEN_UV;
 vec3 c=textureLod(screen,uv,blur).rgb;
 if(blur>0.05){
  vec2 o=vec2(0.004*blur,0.0);
  c=(c*2.0+textureLod(screen,uv+o,blur).rgb+textureLod(screen,uv-o,blur).rgb+textureLod(screen,uv+o.yx*1.8,blur).rgb+textureLod(screen,uv-o.yx*1.8,blur).rgb)/6.0;
 }
 vec2 d=(uv-0.5)*vec2(1.6,1.0);
 float edge=smoothstep(0.32,1.0,length(d));
 float r=red*(0.75+0.25*pulse);
 float grey=dot(c,vec3(0.3,0.59,0.11));
 c=mix(c,vec3(grey),r*0.35);
 c=mix(c,c*vec3(1.25,0.35,0.3)+vec3(0.22,0.0,0.0),edge*r);
 c*=1.0-smoothstep(0.25,1.05,length(d))*tunnel;
 COLOR=vec4(c,1.0);
}
"""

func build(game: Node, root: Control, after: Control) -> void:
 g=game;name="GuardVitals";rng.randomize()
 trace.resize(TRACE_SAMPLES);trace.fill(0.0)
 heart=AudioStreamPlayer.new();heart.name="Heartbeat";heart.stream=heartbeat_wav();heart.volume_db=-40;add_child(heart)
 # Blur and red edges sit above the 3D picture and the cinematic grade but
 # under the HUD, so the pager and prompts stay readable.
 var copy:=BackBufferCopy.new();copy.copy_mode=BackBufferCopy.COPY_MODE_VIEWPORT;copy.name="VitalsBackBuffer"
 root.add_child(copy);root.move_child(copy,after.get_index()+1)
 fx=ColorRect.new();fx.name="VitalsFX";fx.mouse_filter=Control.MOUSE_FILTER_IGNORE;fx.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
 var shader:=Shader.new();shader.code=FX_CODE;fx_material=ShaderMaterial.new();fx_material.shader=shader;fx.material=fx_material
 root.add_child(fx);root.move_child(fx,copy.get_index()+1);fx.hide()

# One lub-dub: two low thumps, the second softer.
static func heartbeat_wav() -> AudioStreamWAV:
 var rate:=22050;var n:=int(rate*.62);var data:=PackedByteArray();data.resize(n*2)
 for i in range(n):
  var t:=float(i)/rate;var v:=0.0
  for hit in [[0.0,1.0,58.0],[.24,.72,52.0]]:
   var s:=t-float(hit[0])
   if s>=0:v+=sin(TAU*float(hit[2])*s*(1.0-s*.9))*minf(s/.008,1.0)*exp(-s*17.0)*float(hit[1])
  data.encode_s16(i*2,int(clampf(v*.95,-1,1)*32000))
 var w:=AudioStreamWAV.new();w.format=AudioStreamWAV.FORMAT_16_BITS;w.mix_rate=rate;w.data=data;return w

func reset() -> void:
 bpm=REST_BPM;stress=0;exertion=0;stamina=100;exhausted=false;rest_clock=0;dark_time=0;critical_time=0;fired=false
 temp_noise=0;running=false
 if g and g.jumpscare:last_scare_count=g.jumpscare.count
 if heart:heart.stop()
 if fx:fx.hide()

# Only the normal shift and Ultra Brutal know the pager.
func enabled() -> bool:
 return g!=null and g.has_session and not g.state.endless and not g.tutoring()

func can_sprint() -> bool:
 return not running or not exhausted

func critical() -> bool:
 return bpm>=CRITICAL_BPM

# 0 while calm, 1 just before the collapse.
func danger() -> float:
 return clampf(critical_time/FAINT_AFTER,0,1)

func room_temperature(room: String) -> float:
 if room=="kitchen" and g and g.state.current==NightDetails.BREATH_ID:return COLD_KITCHEN
 return float(ROOM_TEMP.get(room,20.0))

func tick(delta: float) -> void:
 delta=minf(delta,.1)
 var player: NightGuard=g.player
 running=enabled() and g.phase=="play" and player.active and g.archive.ending!="recording" and is_instance_valid(g.world)
 if not running:
  heart.stop();fx.hide()
  if g.jumpscare:last_scare_count=g.jumpscare.count
  return
 clock+=delta
 var p:=player.global_position
 area="yard" if g.world.yard!=null and HappylandYard.is_outside(p) else g.world.acoustics.area(p)
 # Temperature: a thermometer lags a few seconds behind the room.
 noise_clock-=delta
 if noise_clock<=0:noise_clock=rng.randf_range(1.5,3.0);temp_noise=rng.randf_range(-.15,.15)
 var target_temp:=room_temperature(area)+temp_noise
 temperature=lerpf(temperature,target_temp,1.0-exp(-delta/(2.2 if target_temp<0 else 3.5)))
 # Stress: darkness builds it, light and stillness take it away.
 var blackout: bool=g.world.blackout.dark()
 dark=blackout or not player.lamp_on
 dark_time=dark_time+delta if dark else maxf(0,dark_time-delta*3)
 var still:=Vector2(player.velocity.x,player.velocity.z).length()<.3
 # Already shaken (after a scare) there is no grace: the dark keeps it up.
 if dark and (dark_time>DARK_GRACE or stress>.5):stress+=delta*(.05 if blackout else .035)
 elif not dark:stress-=delta*(.045 if still else .02)
 stress=clampf(maxf(stress,player.fright*.8),0,1)
 if g.jumpscare and g.jumpscare.count!=last_scare_count:
  last_scare_count=g.jumpscare.count;scare()
 # Exertion and stamina.
 var moving:=Vector2(player.velocity.x,player.velocity.z).length()>3.2
 var sprinting:=moving and Input.is_action_pressed("sprint") and not exhausted
 exertion=move_toward(exertion,1.0 if sprinting else 0.0,delta*(.35 if sprinting else .12))
 if sprinting:
  stamina=maxf(0,stamina-STAMINA_DRAIN*delta);rest_clock=0
  if stamina<=0:exhausted=true
 else:
  rest_clock+=delta
  if rest_clock>STAMINA_DELAY:stamina=minf(100,stamina+STAMINA_REGEN*delta*(.55 if critical() else 1.0))
  if exhausted and stamina>=RECOVERED:exhausted=false
 # Heart rate follows stress and exertion: quick to rise, slow to settle.
 var target:=REST_BPM+4.0*sin(clock*.23)+2.0*sin(clock*1.7)+stress*95.0+exertion*38.0
 bpm=move_toward(bpm,target,delta*(18.0 if target>bpm else 3.0))
 if critical():critical_time+=delta
 # 6.0.1: settles four times faster once the pulse is out of the critical range.
 else:critical_time=maxf(0,critical_time-delta*2.0)
 _beat(delta)
 _effects(delta)
 if critical_time>=FAINT_AFTER and not fired:
  fired=true;heart.stop();fainted.emit()

# A jumpscare: the heart jumps straight into the critical range.
func scare() -> void:
 bpm=maxf(bpm,172.0);stress=maxf(stress,.78)

func _beat(delta: float) -> void:
 beat_phase+=delta*bpm/60.0
 if beat_phase>=1.0:
  beat_phase-=1.0;pulse=1.0
  # The heart becomes audible once it races.
  var loud:=clampf((bpm-92.0)/80.0,0,1)
  if loud>0:
   heart.volume_db=lerpf(-30,-3,loud);heart.pitch_scale=lerpf(.95,1.12,loud);heart.play()
 pulse=maxf(0,pulse-delta*4.0)
 trace_clock+=delta
 var step:=TRACE_SECONDS/TRACE_SAMPLES
 while trace_clock>=step:
  trace_clock-=step
  for i in range(TRACE_SAMPLES-1):trace[i]=trace[i+1]
  # Keep the strongest point of the last step so a fast heart keeps its spikes.
  var dp:=step*bpm/60.0;var best:=0.0
  for k in range(5):
   var e:=ecg(fposmod(beat_phase-dp*k/5.0,1.0))
   if absf(e)>absf(best):best=e
  trace[TRACE_SAMPLES-1]=best

# One heartbeat drawn like a monitor: P wave, QRS spike, T wave.
static func ecg(phase: float) -> float:
 var v:=.14*exp(-pow((phase-.14)/.05,2))
 v-=.16*exp(-pow((phase-.29)/.02,2))
 v+=1.0*exp(-pow((phase-.32)/.022,2))
 v-=.36*exp(-pow((phase-.355)/.022,2))
 v+=.26*exp(-pow((phase-.56)/.07,2))
 return v

func _effects(_delta: float) -> void:
 var scale:=1.0 if bool(g.settings.get("vitals_fx",true)) else .35
 var red:=clampf((bpm-118.0)/50.0,0,1)*scale
 var blur:=(clampf((bpm-138.0)/40.0,0,1)*1.6+danger()*1.4)*scale
 var tunnel:=clampf((danger()-.45)/.55,0,1)*.85
 fx.visible=red>.01 or blur>.02 or tunnel>.01
 if not fx.visible:return
 fx_material.set_shader_parameter("red",red)
 fx_material.set_shader_parameter("blur",blur)
 fx_material.set_shader_parameter("tunnel",tunnel)
 fx_material.set_shader_parameter("pulse",pulse)

func snapshot() -> Dictionary:
 return {"running":running,"temperature":snappedf(temperature,.1),"bpm":roundi(bpm),"stress":snappedf(stress,.01),"stamina":roundi(stamina),"exhausted":exhausted,"area":area,"dark":dark,"critical_time":snappedf(critical_time,.1),"fx":fx.visible if fx else false}
