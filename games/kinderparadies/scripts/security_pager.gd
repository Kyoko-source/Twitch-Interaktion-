class_name SecurityPager
extends Control

# 6.0.0: the guard's security pager (the owner's artwork with an empty LCD,
# assets/pager-v600). The LCD is drawn live from GuardVitals: temperature,
# heart rate with a running ECG, stamina with a segment bar.
# Normal shift: small in the bottom left corner, Q holds it up.
# Ultra Brutal: it hangs on the belt and is only readable while Q is held.
const TEXTURE:="res://assets/pager-v600/security-pager-blank.png"
const FONT:="res://assets/pager-v600/VT323-Regular.ttf"
const SIZE:=Vector2(1752,897)
const LCD:=Rect2(197,266,1354,342)
const LED:=Vector2(1546,186)
const SMALL_WIDTH:=430.0
const RAISED_WIDTH:=780.0
const INK:=Color(.06,.11,.05,.88)
const INK_FAINT:=Color(.06,.11,.05,.16)

var vitals: GuardVitals
var texture: Texture2D
var font: Font
var raise:=0.0
var hidden_on_belt:=false
var wanted:=true
var blink_clock:=0.0
var beep: AudioStreamPlayer
var beep_clock:=0.0
var s:=.25
var origin:=Vector2.ZERO

func build(guard_vitals: GuardVitals) -> void:
 vitals=guard_vitals;name="SecurityPager";mouse_filter=Control.MOUSE_FILTER_IGNORE
 set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
 texture=load(TEXTURE);font=load(FONT)
 beep=AudioStreamPlayer.new();beep.name="PagerBeep";beep.stream=beep_wav();beep.volume_db=-14;add_child(beep)

# The alarm chirp: a cheap piezo at 3.1 kHz, two short pulses.
static func beep_wav() -> AudioStreamWAV:
 var rate:=22050;var n:=int(rate*.34);var data:=PackedByteArray();data.resize(n*2)
 for i in range(n):
  var t:=float(i)/rate;var on:=t<.11 or (t>.18 and t<.29)
  var v:=(1.0 if fmod(t*3100.0,1.0)<.5 else -1.0)*.32 if on else 0.0
  data.encode_s16(i*2,int(v*32000))
 var w:=AudioStreamWAV.new();w.format=AudioStreamWAV.FORMAT_16_BITS;w.mix_rate=rate;w.data=data;return w

func tick(delta: float, hard: bool, show_setting: bool) -> void:
 hidden_on_belt=hard;wanted=show_setting or hard
 var holding:=Input.is_action_pressed("pager") and vitals.running
 raise=move_toward(raise,1.0 if holding else 0.0,delta*5.0)
 blink_clock+=delta
 visible=vitals.running and wanted and (not hidden_on_belt or raise>0)
 # The pager chirps as the collapse comes closer, whether it is visible or not.
 # 6.0.1: only while the pulse is actually critical; calmed down, it stops at once.
 if vitals.running and vitals.critical() and vitals.danger()>.5:
  beep_clock-=delta
  if beep_clock<=0:beep.play();beep_clock=lerpf(1.6,.55,(vitals.danger()-.5)/.5)
 else:beep_clock=0
 if visible:queue_redraw()

func _layout() -> void:
 var view:=get_viewport_rect().size
 var e:=ease(raise,-2.0)
 var width:=lerpf(SMALL_WIDTH,RAISED_WIDTH,e)
 s=width/SIZE.x
 var h:=SIZE.y*s
 var small:=Vector2(26,view.y-h-24)
 var up:=Vector2((view.x-width)*.5,view.y-h-70)
 if hidden_on_belt:small=Vector2(up.x,view.y+20)
 origin=small.lerp(up,e)

func _p(x: float,y: float) -> Vector2:
 return origin+Vector2(x,y)*s

func _text(value: String,x: float,y: float,size: float,color: Color=INK,bold: bool=true) -> void:
 var px:=maxi(6,int(size*s))
 draw_string(font,_p(x,y),value,HORIZONTAL_ALIGNMENT_LEFT,-1,px,color)
 if bold:draw_string(font,_p(x,y)+Vector2(maxf(1,size*s*.045),0),value,HORIZONTAL_ALIGNMENT_LEFT,-1,px,color)

func _width(value: String,size: float) -> float:
 return font.get_string_size(value,HORIZONTAL_ALIGNMENT_LEFT,-1,maxi(6,int(size*s))).x/s

func _line(a: Vector2,b: Vector2,width: float,color: Color=INK) -> void:
 draw_line(_p(a.x,a.y),_p(b.x,b.y),color,maxf(1,width*s))

func _draw() -> void:
 if not vitals:return
 _layout()
 draw_texture_rect(texture,Rect2(origin,SIZE*s),false)
 var danger:=vitals.danger()
 var alarm:=alarming()
 var flash:=alarm and fmod(blink_clock,.5)<.25
 # Backlight: a warm flicker as the alarm builds.
 if alarm:draw_rect(Rect2(_p(LCD.position.x,LCD.position.y),LCD.size*s),Color(.9,.25,.1,.07+.08*float(flash)))
 # Header
 _text("AFTER PLAY // "+("ALARM" if alarm else "VITALS"),245,326,62,INK if not flash else INK_FAINT)
 _line(Vector2(233,345),Vector2(1525,345),4)
 for i in range(4):
  var bar_h:=10.0+i*9.0
  draw_rect(Rect2(_p(1322+i*16,326-bar_h),Vector2(10,bar_h)*s),INK)
 draw_rect(Rect2(_p(1428,290),Vector2(84,38)*s),INK,false,maxf(1,4*s))
 draw_rect(Rect2(_p(1512,300),Vector2(8,18)*s),INK)
 draw_rect(Rect2(_p(1436,298),Vector2(68,22)*s),INK)
 # Separators
 _line(Vector2(632,368),Vector2(632,582),4);_line(Vector2(1130,368),Vector2(1130,582),4)
 _temperature()
 _heart(flash)
 _stamina()
 # The red LED: slow blink in service, fast when the alarm is up.
 var led_on:=fmod(blink_clock,2.2)<.12 if not alarm else flash
 if led_on:
  draw_circle(_p(LED.x,LED.y),22*s,Color(1,.15,.1,.35))
  draw_rect(Rect2(_p(LED.x-30,LED.y-12),Vector2(60,24)*s),Color(1,.35,.3,.55))

func _temperature() -> void:
 # Thermometer icon
 var cx:=283.0
 draw_circle(_p(cx,535),26*s,INK)
 draw_rect(Rect2(_p(cx-13,392),Vector2(26,130)*s),INK,false,maxf(1,5*s))
 var fill:=clampf((vitals.temperature+15.0)/45.0,.05,1.0)
 draw_rect(Rect2(_p(cx-6,522-120*fill),Vector2(12,120*fill)*s),INK)
 _text("TEMP",348,418,58)
 var value:="%.1f"%vitals.temperature
 var size:=128.0
 while _width(value,size)>210 and size>70:size-=4
 _text(value,352,530,size)
 _text("°C",360+_width(value,size)+6,486,58)

func _heart(flash: bool) -> void:
 # Heart icon, bigger on each beat
 var c:=Vector2(722,425);var r:=34.0*(1.0+vitals.pulse*.12)
 if not (flash and vitals.critical()):
  draw_circle(_p(c.x-r*.5,c.y-r*.2),r*.55*s,INK);draw_circle(_p(c.x+r*.5,c.y-r*.2),r*.55*s,INK)
  draw_colored_polygon(PackedVector2Array([_p(c.x-r*1.04,c.y-r*.05),_p(c.x+r*1.04,c.y-r*.05),_p(c.x,c.y+r*1.05)]),INK)
 _text("HEART RATE",815,418,58)
 var value:=str(roundi(vitals.bpm))
 _text(value,820,512,118)
 _text("BPM",830+_width(value,118)+4,500,58)
 # Running ECG
 var pts:=PackedVector2Array()
 var n:=vitals.trace.size()
 for i in range(n):
  var x:=668.0+432.0*float(i)/float(n-1)
  pts.append(_p(x,562-vitals.trace[i]*52.0))
 draw_polyline(pts,INK,maxf(1,4*s))

func _stamina() -> void:
 draw_colored_polygon(PackedVector2Array([_p(1232,370),_p(1190,450),_p(1218,450),_p(1196,488),_p(1250,420),_p(1222,420),_p(1246,370)]),INK)
 _text("STAMINA",1305,418,58)
 var value:=str(roundi(vitals.stamina))
 var tired:=vitals.exhausted and fmod(blink_clock,.6)<.3
 _text(value,1308,512,118,INK_FAINT if tired else INK)
 _text("%",1318+_width(value,118)+6,500,58)
 var segments:=12
 var full:=int(ceil(vitals.stamina/100.0*segments-.001))
 for i in range(segments):
  var rect:=Rect2(_p(1160+i*30.5,534),Vector2(25,36)*s)
  if i<full:draw_rect(rect,INK)
  else:draw_rect(rect,INK,false,maxf(1,3*s))

# ALARM on the display: only while the pulse is critical and the collapse is near.
func alarming() -> bool:
 return vitals!=null and vitals.running and vitals.critical() and vitals.danger()>.35
