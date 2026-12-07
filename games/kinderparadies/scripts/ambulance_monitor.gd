class_name AmbulanceMonitor
extends Control

# 6.0.0: the patient monitor in the ambulance, drawn into a SubViewport.
# Green ECG of the guard's own heart, the rate, SpO2 and blood pressure.
# After the crash it shows a flat line and "---".
const W:=512.0
const H:=384.0
var bpm:=140.0
var spo2:=90
var flatline:=false
var phase:=0.0
var trace: PackedFloat32Array=PackedFloat32Array()
var cursor:=0
var step_clock:=0.0
var blink:=0.0
var font: Font

func build() -> void:
 size=Vector2(W,H);trace.resize(220);trace.fill(0.0)
 font=load("res://assets/pager-v600/VT323-Regular.ttf")

func tick(delta: float) -> void:
 blink+=delta
 phase+=delta*bpm/60.0
 if phase>=1.0:phase-=1.0
 step_clock+=delta
 # The sweep writes over the old trace, like a real monitor.
 while step_clock>=.012:
  step_clock-=.012
  trace[cursor]=0.0 if flatline else GuardVitals.ecg(phase)
  cursor=(cursor+1)%trace.size()
 queue_redraw()

func _draw() -> void:
 draw_rect(Rect2(0,0,W,H),Color("050806"))
 for y in range(0,int(H),32):draw_line(Vector2(0,y),Vector2(W,y),Color(.1,.25,.12,.35),1)
 var green:=Color("3cff6a");var cyan:=Color("4fd8ff");var red:=Color("ff4a3a")
 draw_string(font,Vector2(14,36),"II   x1   25 mm/s",HORIZONTAL_ALIGNMENT_LEFT,-1,28,Color(green,.7))
 # Draw in two runs so the gap at the sweep cursor stays empty.
 var a:=PackedVector2Array();var b:=PackedVector2Array()
 for i in range(trace.size()):
  var p:=Vector2(12+i*1.55,150-trace[i]*80.0)
  if i<cursor-3:a.append(p)
  elif i>cursor+3:b.append(p)
 if a.size()>1:draw_polyline(a,green,3)
 if b.size()>1:draw_polyline(b,green,3)
 var alarm:=flatline and fmod(blink,1.0)<.5
 draw_string(font,Vector2(16,250),"HF",HORIZONTAL_ALIGNMENT_LEFT,-1,32,green)
 draw_string(font,Vector2(16,330),"---" if flatline else str(roundi(bpm)),HORIZONTAL_ALIGNMENT_LEFT,-1,96,red if alarm else green)
 draw_string(font,Vector2(220,250),"SpO2",HORIZONTAL_ALIGNMENT_LEFT,-1,32,cyan)
 draw_string(font,Vector2(220,330),"--" if flatline else str(spo2),HORIZONTAL_ALIGNMENT_LEFT,-1,96,cyan)
 draw_string(font,Vector2(380,250),"NIBP",HORIZONTAL_ALIGNMENT_LEFT,-1,32,Color("e8e6dc"))
 draw_string(font,Vector2(370,300),"---/--" if flatline else "%d/%d"%[95+roundi(bpm*.2),60+roundi(bpm*.08)],HORIZONTAL_ALIGNMENT_LEFT,-1,44,Color("e8e6dc"))
 if alarm:
  draw_rect(Rect2(0,0,W,46),Color(.8,.05,.03,.85))
  draw_string(font,Vector2(150,36),"ASYSTOLIE",HORIZONTAL_ALIGNMENT_LEFT,-1,36,Color.WHITE)
