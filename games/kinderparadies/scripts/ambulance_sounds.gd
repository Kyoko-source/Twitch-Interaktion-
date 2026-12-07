class_name AmbulanceSounds
extends RefCounted

# 6.0.0: the ambulance sequence's sounds, synthesised (no recordings needed):
# a muffled German two-tone horn heard from inside, tyres screeching, the
# crash with breaking glass, the ringing in the ears afterwards, a hissing
# radiator, the stretcher buckles and the patient monitor's alarm beep.
const RATE:=22050

static func _wav(samples: PackedFloat32Array) -> AudioStreamWAV:
 var data:=PackedByteArray();data.resize(samples.size()*2)
 for i in range(samples.size()):data.encode_s16(i*2,int(clampf(samples[i],-1,1)*32000))
 var w:=AudioStreamWAV.new();w.format=AudioStreamWAV.FORMAT_16_BITS;w.mix_rate=RATE;w.data=data;return w

# "Tatü-tata": 440 Hz and 585 Hz, 0.75 s each, through the van's walls.
static func martinshorn() -> AudioStreamWAV:
 var n:=int(RATE*3.0);var out:=PackedFloat32Array();out.resize(n)
 var phase:=0.0;var low:=0.0
 for i in range(n):
  var t:=float(i)/RATE
  var f:=440.0 if fmod(t,1.5)<.75 else 585.0
  phase+=TAU*f/RATE
  var tone:=sin(phase)+.45*sin(phase*2.0)+.25*sin(phase*3.0)+.12*sin(phase*5.0)
  # A simple low-pass: the horn sits on the roof, the guard lies inside.
  low+=(tone-low)*.18
  out[i]=low*.38
 return _wav(out)

static func screech() -> AudioStreamWAV:
 var n:=int(RATE*1.6);var out:=PackedFloat32Array();out.resize(n)
 var r:=RandomNumberGenerator.new();r.seed=601
 var p1:=0.0;var p2:=0.0;var band:=0.0
 for i in range(n):
  var t:=float(i)/RATE
  var f:=1650.0+180.0*sin(t*23.0)+120.0*sin(t*57.0)-t*240.0
  p1+=TAU*f/RATE;p2+=TAU*f*1.51/RATE
  band+=(r.randf_range(-1,1)-band)*.35
  var env:=minf(t/.05,1.0)*(1.0-smoothstep(1.3,1.6,t))
  out[i]=(sin(p1)*.5+sin(p2)*.25+band*.35)*env*.55
 return _wav(out)

static func crash() -> AudioStreamWAV:
 var n:=int(RATE*2.8);var out:=PackedFloat32Array();out.resize(n)
 var r:=RandomNumberGenerator.new();r.seed=602
 var phase:=0.0;var low:=0.0
 # Glass: many short bright pings scattered over the first second.
 var pings: Array=[]
 for k in range(90):pings.append([r.randf_range(.02,1.4),r.randf_range(2400,7200),r.randf_range(.15,.6)])
 for i in range(n):
  var t:=float(i)/RATE
  var f:=lerpf(70.0,28.0,minf(t/.6,1.0));phase+=TAU*f/RATE
  var boom:=sin(phase)*minf(t/.004,1.0)*exp(-t*3.2)*1.1
  low+=(r.randf_range(-1,1)-low)*.09
  var crunch:=low*exp(-t*2.2)*2.2+r.randf_range(-1,1)*exp(-t*9.0)*.6
  var metal:=sin(TAU*311.0*t+sin(TAU*7.0*t)*3.0)*exp(-t*1.6)*.18+sin(TAU*523.0*t)*exp(-t*2.4)*.1
  var glass:=0.0
  for p in pings:
   var d:=t-float(p[0])
   if d>0 and d<.25:glass+=sin(TAU*float(p[1])*d)*exp(-d*38.0)*float(p[2])
  out[i]=(boom+crunch+metal)*.75+glass*.35
 return _wav(out)

static func tinnitus() -> AudioStreamWAV:
 var n:=int(RATE*12.0);var out:=PackedFloat32Array();out.resize(n)
 for i in range(n):
  var t:=float(i)/RATE
  out[i]=sin(TAU*3950.0*t)*.22*(.9+.1*sin(t*3.1))*minf(t/.05,1.0)
 return _wav(out)

static func hiss() -> AudioStreamWAV:
 var n:=int(RATE*4.0);var out:=PackedFloat32Array();out.resize(n)
 var r:=RandomNumberGenerator.new();r.seed=603;var hp:=0.0;var prev:=0.0
 for i in range(n):
  var t:=float(i)/RATE
  var x:=r.randf_range(-1,1);hp=.9*(hp+x-prev);prev=x
  # Loops cleanly: the swell follows whole cycles.
  out[i]=hp*.22*(.75+.25*sin(TAU*t/2.0))
 return _wav(out)

static func buckle() -> AudioStreamWAV:
 var n:=int(RATE*.18);var out:=PackedFloat32Array();out.resize(n)
 var r:=RandomNumberGenerator.new();r.seed=604
 for i in range(n):
  var t:=float(i)/RATE;var v:=0.0
  for hit in [0.0,.045]:
   var d:=t-float(hit)
   if d>=0:v+=(sin(TAU*2300.0*d)*.6+r.randf_range(-1,1)*.5)*exp(-d*140.0)
  out[i]=v*.7
 return _wav(out)

static func monitor_beep() -> AudioStreamWAV:
 var n:=int(RATE*.22);var out:=PackedFloat32Array();out.resize(n)
 for i in range(n):
  var t:=float(i)/RATE
  out[i]=sin(TAU*960.0*t)*.4*minf(t/.01,1.0)*(1.0-smoothstep(.17,.22,t))
 return _wav(out)
