class_name YardLot
extends Node3D

# 5.9.0: the brutal-mode parking lot, dressed: parked cars (some under
# covers, one on a flat tyre), planted islands with trees, bushes and
# flowers, planters, weeds in the cracks, leaves, puddles and oil stains,
# drains, cones, shopping trolleys, a pay station, signs, speed bumps and a
# lost balloon still tied to a lamp post.
const ROW_A:=-43.5
const ROW_B:=-51.
const ROW_C:=-34.5
const ROW_D:=-27.5
const PAINTS:=["8c2f2a","3e5a6b","c49a3a","2c2f33","5b6b4f","7a7f86","c9c4b4","6b3f5e"]

static var cache: Dictionary={}

var yard: HappylandYard
var w: PlayWorld
var rng:=RandomNumberGenerator.new()
var balloon: Node3D
var balloon_string: MeshInstance3D
var clock:=0.
var cars: Array[Node3D]=[]
var car_paints: Array[Material]=[]
var lamp_nodes: Array[Dictionary]=[]
var fallen_cones: Array[Node3D]=[]
var shutter: MeshInstance3D
var balloon_rubber: StandardMaterial3D
var anomaly:="none"

static func bay(row: float,start: float,i: int) -> Vector3:
 return Vector3(row,0,start+(i+.5)*2.5)

func build(owner_yard: HappylandYard) -> void:
 yard=owner_yard;w=yard.w;name="ParkingLotDressing";rng.seed=5903
 _rows();_islands();_planters();_cars();_ground_detail();_street_furniture();_balloon()
 _lamps();_billboard();_food_truck();_decay()

# ---------------------------------------------------------------- bays
func _rows() -> void:
 var line:=YardMesh.mat(Color("c9c6b6"),.85,0.,load("res://assets/paint.png"))
 var blue:=YardMesh.mat(Color("2f5f9e"),.8,0.,load("res://assets/paint.png"))
 for row in [[-37.,-32.,false],[-30.,-25.,true]]:
  var x0: float=row[0];var x1: float=row[1]
  for i in range(13):
   var z:=-36.+i*2.5
   yard.slab(self,Vector3((x0+x1)*.5,-.021,z),Vector3(5.,.002,.1),line,false)
   if i<12:
    var label:=w.venue.text(self,"%02d"%(i+1+(36 if row[2] else 24)),Vector3(x0+.8 if row[2] else x1-.8,-.017,z+1.25),.38,Color("a6a493"))
    label.rotation=Vector3(-PI*.5,-PI*.5 if row[2] else PI*.5,0)
 # Two accessible bays at the end of row C, painted blue with a white
 # wheelchair sign. 5.9.6: paint layers stacked with clear gaps (asphalt top
 # -.03, blue -.026, sign -.022, lines -.02) so nothing flickers any more.
 var white:=YardMesh.mat(Color("d9d6c8"),.8,0.,load("res://assets/paint.png"))
 for i in range(2):
  var c:=Vector3(ROW_C,0,-36.+(i+.5)*2.5)
  yard.slab(self,c+Vector3(0,-.027,0),Vector3(4.9,.002,2.5),blue,false)
  _wheelchair(c+Vector3(.6,-.0225,0),white)
 # Driving arrows in the aisles.
 for spec in [[Vector3(-39.,-.017,-20.),0.],[Vector3(-39.,-.017,-6.),PI],[Vector3(-22.5,-.017,-24.),0.],[Vector3(-47.25,-.017,8.),PI*.5]]:
  var arrow:=w.venue.text(self,"↑",spec[0],1.6,Color("bcb9a8"));arrow.rotation=Vector3(-PI*.5,spec[1],0)
 # Speed bumps, yellow and black.
 var yellow:=YardMesh.mat(Color("c9a23a"),.6);var black:=YardMesh.mat(Color("1b1b1b"),.7)
 for z: float in [-14.,-28.]:
  # Rubber segments: half-round, lying flat on the asphalt across the aisle.
  for k in range(8):
   var piece:=MeshInstance3D.new();var c:=CylinderMesh.new();c.top_radius=.16;c.bottom_radius=.16;c.height=.48;c.radial_segments=18
   piece.mesh=c;piece.material_override=yellow if k%2==0 else black;piece.rotation.z=PI*.5;piece.scale=Vector3(.35,1.,1.)
   piece.position=Vector3(-40.76+k*.5+.25,-.03,z);add_child(piece)
   for b in [-.17,.17]:
    var bolt:=MeshInstance3D.new();var bc:=CylinderMesh.new();bc.top_radius=.018;bc.bottom_radius=.022;bc.height=.02;bolt.mesh=bc;bolt.material_override=YardMesh.mat(Color("6d6f70"),.4,.8)
    bolt.position=Vector3(-40.76+k*.5+.25+b,.025,z);add_child(bolt)

# A white wheelchair sign painted flat on the bay (wheel, seat, back, head).
func _wheelchair(at: Vector3,paint: Material) -> void:
 var root:=Node3D.new();root.name="WheelchairSign";root.position=at;add_child(root)
 var ring:=MeshInstance3D.new();var t:=TorusMesh.new();t.inner_radius=.36;t.outer_radius=.46;t.rings=32;t.ring_segments=6;ring.mesh=t;ring.material_override=paint;ring.scale=Vector3(1,.01,1);ring.position=Vector3(.05,0,.12);root.add_child(ring)
 for spec in [[Vector3(-.1,0,-.2),Vector3(.12,.002,.62)],[Vector3(.12,0,-.04),Vector3(.5,.002,.12)],[Vector3(.38,0,.1),Vector3(.12,.002,.4)],[Vector3(.3,0,.3),Vector3(.3,.002,.1)]]:
  yard.slab(root,spec[0],spec[1],paint,false)
 var head:=MeshInstance3D.new();var c:=CylinderMesh.new();c.top_radius=.11;c.bottom_radius=.11;c.height=.002;c.radial_segments=20;head.mesh=c;head.material_override=paint;head.position=Vector3(-.12,0,-.66);root.add_child(head)

# ---------------------------------------------------------------- planting
static func flower_mesh() -> ArrayMesh:
 if cache.has("flower"):return cache.flower
 var mesh:=ArrayMesh.new()
 var stem:=SurfaceTool.new();stem.begin(Mesh.PRIMITIVE_TRIANGLES)
 var bloom:=SurfaceTool.new();bloom.begin(Mesh.PRIMITIVE_TRIANGLES)
 YardMesh.tube(stem,Vector3.ZERO,Vector3(0,.32,0),.006,4)
 for a in range(2):YardMesh.face(stem,Vector3(0,.08,0),Vector3(.07*cos(a*2.1),.13,.07*sin(a*2.1)),Vector3(0,.1,0),Vector3(.05*cos(a*2.1),.17,.05*sin(a*2.1)),Vector3.UP)
 for k in range(5):
  var a:=TAU*k/5.
  var tip:=Vector3(cos(a)*.055,.335,sin(a)*.055);var side:=Vector3(-sin(a),0,cos(a))*.022
  var tri:=[Vector3(0,.33,0),tip+side,tip-side]
  for v: Vector3 in tri:bloom.set_normal(Vector3.UP);bloom.set_uv(Vector2.ZERO);bloom.add_vertex(v)
  tri.reverse()
  for v: Vector3 in tri:bloom.set_normal(Vector3.DOWN);bloom.set_uv(Vector2.ZERO);bloom.add_vertex(v)
 var centre:=SphereMesh.new();centre.radius=.014;centre.height=.028;centre.radial_segments=6;centre.rings=3
 bloom.append_from(centre,0,Transform3D(Basis.IDENTITY,Vector3(0,.335,0)))
 var green:=YardMesh.mat(Color("3d5a2a"),.9);green.cull_mode=BaseMaterial3D.CULL_DISABLED
 var petals:=StandardMaterial3D.new();petals.vertex_color_use_as_albedo=true;petals.roughness=.8;petals.cull_mode=BaseMaterial3D.CULL_DISABLED
 stem.commit(mesh);mesh.surface_set_material(0,green);bloom.commit(mesh);mesh.surface_set_material(1,petals)
 cache.flower=mesh;return mesh

static func tuft_mesh() -> ArrayMesh:
 if cache.has("tuft"):return cache.tuft
 var st:=SurfaceTool.new();st.begin(Mesh.PRIMITIVE_TRIANGLES)
 var r:=RandomNumberGenerator.new();r.seed=77
 for k in range(9):
  var a:=r.randf()*TAU;var lean:=Vector3(cos(a),0,sin(a))*r.randf_range(.03,.09);var h:=r.randf_range(.12,.3)
  var side:=Vector3(-sin(a),0,cos(a))*.012
  var tri:=[side,-side,lean+Vector3.UP*h]
  for v: Vector3 in tri:st.set_normal(Vector3.UP);st.set_uv(Vector2.ZERO);st.add_vertex(v)
 var m:=StandardMaterial3D.new();m.vertex_color_use_as_albedo=true;m.roughness=.95;m.cull_mode=BaseMaterial3D.CULL_DISABLED
 var mesh:=st.commit();mesh.surface_set_material(0,m);cache.tuft=mesh;return mesh

func _scatter(id: String,mesh: Mesh,area: AABB,count: int,colors: Array,scale_range: Vector2,y: float) -> MultiMeshInstance3D:
 var mm:=MultiMesh.new();mm.transform_format=MultiMesh.TRANSFORM_3D;mm.use_colors=true;mm.mesh=mesh;mm.instance_count=count
 for i in range(count):
  var p:=Vector3(rng.randf_range(area.position.x,area.end.x),y,rng.randf_range(area.position.z,area.end.z))
  var s:=rng.randf_range(scale_range.x,scale_range.y)
  mm.set_instance_transform(i,Transform3D(Basis(Vector3.UP,rng.randf()*TAU).scaled(Vector3(s,s*rng.randf_range(.8,1.2),s)),p))
  mm.set_instance_color(i,Color(colors[rng.randi_range(0,colors.size()-1)]).lightened(rng.randf_range(-.08,.1)))
 var node:=MultiMeshInstance3D.new();node.name=id;node.multimesh=mm;node.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF;add_child(node);return node

func _bed(area: AABB,density: float,trees: int) -> void:
 # A kerbed bed: soil, grass, bushes, flowers and a few small trees.
 var kerb:=yard.concrete;var soil:=YardMesh.mat(Color("2b231b"),.95,0.,load("res://assets/aged-plaster.png"))
 var c:=area.get_center();var size:=area.size
 yard.slab(self,Vector3(c.x,.07,c.z),Vector3(size.x,.16,size.z),kerb,false)
 yard.slab(self,Vector3(c.x,.155,c.z),Vector3(size.x-.24,.02,size.z-.24),soil,false)
 yard.solid(self,Vector3(c.x,.5,c.z),Vector3(size.x,1.,size.z))
 var inner:=AABB(Vector3(area.position.x+.18,0,area.position.z+.18),Vector3(size.x-.36,0,size.z-.36))
 var surface:=size.x*size.z
 _scatter("BedGrass",tuft_mesh(),inner,int(surface*14*density),["3f5a2e","566b34","2f4524","6b6a3a"],Vector2(.8,1.5),.16)
 _scatter("BedFlowers",flower_mesh(),inner,int(surface*9*density),["e8d34a","d9483b","f0f0e6","9a5fd0","f08ab0","f29a38"],Vector2(.7,1.25),.16)
 var bush:=SphereMesh.new();bush.radius=.5;bush.height=.8;bush.radial_segments=10;bush.rings=6
 var leaves:=YardMesh.mat(Color("2a3a22"),.95)
 var bushes: Array=[]
 for k in range(int(surface*.35*density)+1):
  var p:=Vector3(rng.randf_range(inner.position.x+.3,inner.end.x-.3),.35,rng.randf_range(inner.position.z+.3,inner.end.z-.3))
  for b in range(3):
   var s:=rng.randf_range(.55,1.1)
   bushes.append(Transform3D(Basis(Vector3.UP,rng.randf()*TAU).scaled(Vector3(s,s*.85,s)),p+Vector3(rng.randf_range(-.35,.35),0,rng.randf_range(-.35,.35))))
 YardMesh.multi(self,"BedBushes",bush,bushes,leaves)
 var bark:=YardMesh.mat(Color("3a2e24"),.95,0.,load("res://assets/wood.png"))
 var crown:=YardMesh.mat(Color("34482a"),.9)
 for k in range(trees):
  var t:=(k+.5)/trees
  var p:=Vector3(lerpf(inner.position.x,inner.end.x,.5),.16,lerpf(inner.position.z,inner.end.z,t)) if size.z>size.x else Vector3(lerpf(inner.position.x,inner.end.x,t),.16,lerpf(inner.position.z,inner.end.z,.5))
  w.tube(self,p,p+Vector3(rng.randf_range(-.1,.1),3.,rng.randf_range(-.1,.1)),.09,bark)
  var crowns: Array=[]
  for b in range(7):
   var s:=rng.randf_range(.8,1.3)
   crowns.append(Transform3D(Basis.IDENTITY.scaled(Vector3(s,s*.8,s)),p+Vector3(rng.randf_range(-.8,.8),rng.randf_range(2.9,4.),rng.randf_range(-.8,.8))))
  var ball:=SphereMesh.new();ball.radius=.85;ball.height=1.5;ball.radial_segments=12;ball.rings=6
  YardMesh.multi(self,"TreeCrown",ball,crowns,crown)

func _islands() -> void:
 _bed(AABB(Vector3(-48.4,0,-26),Vector3(2.3,0,30)),1.,4)
 _bed(AABB(Vector3(-32.,0,-36),Vector3(2.,0,30)),1.,4)
 # The wild strip along the service wing, between the bins and the corner.
 _bed(AABB(Vector3(-19.4,0,-24.5),Vector3(1.3,0,8.5)),.8,0)
 _bed(AABB(Vector3(-19.4,0,-14.),Vector3(1.3,0,11.5)),.8,0)
 _bed(AABB(Vector3(-19.4,0,-35.6),Vector3(1.3,0,3.6)),.8,0)
 # Weeds in the verges along the fences, thick and tall.
 for spec in [AABB(Vector3(-55,0,11.9),Vector3(37,0,1.4)),AABB(Vector3(-55,0,-81.9),Vector3(41,0,1.4)),AABB(Vector3(-15.35,0,-81),Vector3(1.25,0,44.6))]:
  _scatter("VergeWeeds",tuft_mesh(),spec,int(spec.size.x*spec.size.z*10),["4b5f33","5d6a3a","6f6c40","3a4a2a"],Vector2(1.,2.2),.0)
  _scatter("VergeFlowers",flower_mesh(),spec,int(spec.size.x*spec.size.z*1.6),["e8d34a","f0f0e6","9a5fd0","e8e8e8"],Vector2(.8,1.3),.0)

func _planters() -> void:
 var trough:=yard.concrete;var soil:=YardMesh.mat(Color("2b231b"),.95)
 var spots:=[Vector3(-26.,0,6.1),Vector3(-32.,0,6.1),Vector3(-26.,0,12.7),Vector3(-32.,0,12.7),Vector3(-12.,0,12.6),Vector3(-17.2,0,5.5)]
 for p: Vector3 in spots:
  w.box(self,p+Vector3(0,.32,0),Vector3(2.4,.64,.9),trough)
  yard.slab(self,p+Vector3(0,.63,0),Vector3(2.2,.02,.7),soil,false)
  yard.solid(self,p+Vector3(0,.5,0),Vector3(2.4,1.,.9))
  var area:=AABB(p+Vector3(-1.,0,-.27),Vector3(2.,0,.54))
  _scatter("PlanterFlowers",flower_mesh(),area,46,["d9483b","e8d34a","f08ab0","f0f0e6","9a5fd0"],Vector2(.9,1.5),.64)
  _scatter("PlanterLeaves",tuft_mesh(),area,26,["3f5a2e","566b34"],Vector2(.9,1.4),.64)

# ---------------------------------------------------------------- cars
static func car_mesh(kind: String) -> ArrayMesh:
 if cache.has("car_"+kind):return cache["car_"+kind]
 var mesh:=ArrayMesh.new()
 var paint:=SurfaceTool.new();paint.begin(Mesh.PRIMITIVE_TRIANGLES)
 var glass:=SurfaceTool.new();glass.begin(Mesh.PRIMITIVE_TRIANGLES)
 var dark:=SurfaceTool.new();dark.begin(Mesh.PRIMITIVE_TRIANGLES)
 var lamp:=SurfaceTool.new();lamp.begin(Mesh.PRIMITIVE_TRIANGLES)
 var red:=SurfaceTool.new();red.begin(Mesh.PRIMITIVE_TRIANGLES)
 var metal:=SurfaceTool.new();metal.begin(Mesh.PRIMITIVE_TRIANGLES)
 var length:=4.5 if kind=="sedan" else 3.95 if kind=="hatch" else 4.8
 var width:=1.78 if kind!="van" else 1.92
 var belt:=.86 if kind!="van" else 1.1
 var half:=length*.5;var hw:=width*.5
 # Lower body with slightly drawn-in ends.
 YardMesh.cube(paint,Vector3(0,(belt+.3)*.5,0),Vector3(width,belt-.3,length-.3))
 YardMesh.cube(paint,Vector3(0,(belt+.3)*.5-.04,half-.13),Vector3(width-.12,belt-.38,.26))
 YardMesh.cube(paint,Vector3(0,(belt+.3)*.5-.04,-half+.13),Vector3(width-.12,belt-.38,.26))
 YardMesh.cube(dark,Vector3(0,.36,half-.02),Vector3(width-.1,.16,.08))
 YardMesh.cube(dark,Vector3(0,.36,-half+.02),Vector3(width-.1,.16,.08))
 YardMesh.cube(dark,Vector3(0,.22,0),Vector3(width-.2,.16,length-.9))
 # Glasshouse: a tapered prism, glass all round under a painted roof.
 var c0:float;var c1:float;var t0:float;var t1:float;var top:float
 match kind:
  "sedan":c0=-1.35;c1=1.05;t0=-.95;t1=.42;top=1.42
  "hatch":c0=-1.72;c1=.75;t0=-1.62;t1=.12;top=1.5
  _:c0=-2.3;c1=1.25;t0=-2.25;t1=.75;top=2.02
 var inset:=.06;var narrow:=.18
 var b: Array[Vector3]=[Vector3(-hw+inset,belt,c0),Vector3(hw-inset,belt,c0),Vector3(hw-inset,belt,c1),Vector3(-hw+inset,belt,c1)]
 var t: Array[Vector3]=[Vector3(-hw+narrow,top,t0),Vector3(hw-narrow,top,t0),Vector3(hw-narrow,top,t1),Vector3(-hw+narrow,top,t1)]
 for k in range(4):
  var k2:=(k+1)%4
  var n: Vector3=((b[k]+b[k2]+t[k]+t[k2])*.25-Vector3(0,(belt+top)*.5,(c0+c1)*.5));n.y=maxf(n.y,0.);n=n.normalized()
  YardMesh.face(glass,b[k],b[k2],t[k],t[k2],n)
 YardMesh.face(paint,t[0],t[1],t[3],t[2],Vector3.UP)
 # Pillars over the glass.
 for s: float in [-1.,1.]:
  var xb:=s*(hw-inset)+s*.005;var xt:=s*(hw-narrow)+s*.005
  for z in [[c0,t0],[c1,t1],[lerpf(c0,c1,.52),lerpf(t0,t1,.52)]]:
   YardMesh.tube(paint,Vector3(xb,belt,z[0]),Vector3(xt,top,z[1]),.05,6)
 # Lamps, plates, door lines, mirrors, handles.
 for s: float in [-1.,1.]:
  YardMesh.cube(lamp,Vector3(s*(hw-.25),belt-.12,half-.005),Vector3(.36,.12,.03))
  YardMesh.cube(red,Vector3(s*(hw-.2),belt-.1,-half+.005),Vector3(.3,.14,.03))
  YardMesh.cube(dark,Vector3(s*(hw+.005),(belt+.3)*.5,lerpf(c0,c1,.52)),Vector3(.01,belt-.36,.02))
  YardMesh.cube(dark,Vector3(s*(hw+.005),(belt+.3)*.5,c1+.05),Vector3(.01,belt-.36,.02))
  YardMesh.cube(paint,Vector3(s*(hw+.08),belt+.08,c1-.05),Vector3(.12,.09,.16))
  YardMesh.cube(metal,Vector3(s*(hw+.012),belt-.12,lerpf(c0,c1,.3)),Vector3(.02,.03,.16))
 for e: float in [-1.,1.]:YardMesh.cube(metal,Vector3(0,.42,e*(half+.045)),Vector3(.52,.12,.02))
 for pair in [[paint,null],[glass,YardMesh.mat(Color("0d1216"),.06,.75)],[dark,YardMesh.mat(Color("141516"),.7,.2)],[lamp,YardMesh.mat(Color("c9c9bf"),.2,.3)],[red,YardMesh.mat(Color("5a1410"),.3,.2)],[metal,YardMesh.mat(Color("b9bbb8"),.3,.8)]]:
  var st: SurfaceTool=pair[0];st.generate_tangents();st.commit(mesh)
  if pair[1]:mesh.surface_set_material(mesh.get_surface_count()-1,pair[1])
 cache["car_"+kind]=mesh;return mesh

func _car(kind: String,at: Vector3,yaw: float,paint_hex: String,flat:=false,leaves:=false) -> Node3D:
 var root:=Node3D.new();root.name="ParkedCar";root.position=at;root.rotation.y=yaw;add_child(root);cars.append(root)
 var body:=MeshInstance3D.new();body.mesh=car_mesh(kind)
 var paint: Material=w.graphics.patina(Color(paint_hex).darkened(.15),.3);car_paints.append(paint)
 body.set_surface_override_material(0,paint);root.add_child(body)
 var length:=4.5 if kind=="sedan" else 3.95 if kind=="hatch" else 4.8
 var width:=1.78 if kind!="van" else 1.92
 var tyre:=YardMesh.mat(Color("121212"),.85);var hub:=YardMesh.mat(Color("8d9091"),.35,.8)
 var front:=length*.5-.78;var back:=-length*.5+.72
 for z in [front,back]:
  for s: float in [-1.,1.]:
   var wheel:=MeshInstance3D.new();var c:=CylinderMesh.new();c.top_radius=.32;c.bottom_radius=.32;c.height=.22;c.radial_segments=18;wheel.mesh=c;wheel.material_override=tyre
   wheel.rotation.z=PI*.5;wheel.position=Vector3(s*(width*.5-.1),.32,z);root.add_child(wheel)
   var cap:=MeshInstance3D.new();var d:=CylinderMesh.new();d.top_radius=.19;d.bottom_radius=.19;d.height=.02;d.radial_segments=14;cap.mesh=d;cap.material_override=hub
   cap.rotation.z=PI*.5;cap.position=Vector3(s*(width*.5+.02),.32,z);root.add_child(cap)
   if flat and s>0 and z==front:
    wheel.scale=Vector3(1,1,.72);wheel.position.y=.24;cap.position.y=.24
 if flat:body.rotation.z=.035;body.position.y=-.03
 var plate:=Label3D.new();plate.text="HL-AP %d"%rng.randi_range(10,99);plate.font_size=48;plate.pixel_size=.0032;plate.modulate=Color("1b1b1b");plate.outline_size=0;plate.shaded=true;plate.double_sided=false
 plate.position=Vector3(0,.42,length*.5+.057);root.add_child(plate)
 if leaves:
  var top:=1.43 if kind=="sedan" else 1.51 if kind=="hatch" else 2.03
  _scatter_on(root,AABB(Vector3(-.6,top,-.6),Vector3(1.2,0,1.)),30)
 yard.solid(root,Vector3(0,.8,0),Vector3(width,1.6 if kind!="van" else 2.,length))
 return root

func _cars() -> void:
 var specs:=[
  ["sedan",bay(ROW_A,-26.,1),-PI*.5,"8c2f2a",false,true],["hatch",bay(ROW_A,-26.,9),PI*.5,"3e5a6b",false,false],
  ["van",bay(ROW_B,-26.,6),PI*.5,"c9c4b4",false,false],["hatch",bay(ROW_C,-36.,3),-PI*.5,"c49a3a",true,true],
  ["sedan",bay(ROW_C,-36.,8),PI*.5,"2c2f33",false,false],["sedan",bay(ROW_D,-36.,10),-PI*.5,"5b6b4f",false,true],
  ["hatch",Vector3(-19.2,0,3.975),-PI*.5,"7a7f86",false,false]]
 for s in specs:_car(s[0],s[1],s[2],s[3],s[4],s[5])
 for spec in [[bay(ROW_B,-26.,11),PI*.5],[bay(ROW_D,-36.,4),-PI*.5]]:
  var covered:=yard.model(self,"covered_car",spec[0],spec[1]);cars.append(covered)
  yard.solid(covered,Vector3(0,.75,-.03),Vector3(1.85,1.5,4.4))

# ---------------------------------------------------------------- ground
static func leaf_mesh() -> ArrayMesh:
 if cache.has("leaf"):return cache.leaf
 var st:=SurfaceTool.new();st.begin(Mesh.PRIMITIVE_TRIANGLES)
 var pts:=[Vector3(0,0,-.05),Vector3(.022,0,0),Vector3(0,0,.045),Vector3(-.022,0,0)]
 for tri in [[0,1,2],[0,2,3]]:
  for k in tri:st.set_normal(Vector3.UP);st.set_uv(Vector2.ZERO);st.add_vertex(pts[k])
 var m:=StandardMaterial3D.new();m.vertex_color_use_as_albedo=true;m.roughness=.9;m.cull_mode=BaseMaterial3D.CULL_DISABLED
 var mesh:=st.commit();mesh.surface_set_material(0,m);cache.leaf=mesh;return mesh

func _scatter_on(parent: Node3D,area: AABB,count: int) -> void:
 var mm:=MultiMesh.new();mm.transform_format=MultiMesh.TRANSFORM_3D;mm.use_colors=true;mm.mesh=leaf_mesh();mm.instance_count=count
 for i in range(count):
  var p:=Vector3(rng.randf_range(area.position.x,area.end.x),area.position.y+.003,rng.randf_range(area.position.z,area.end.z))
  var s:=rng.randf_range(1.,2.4)
  mm.set_instance_transform(i,Transform3D(Basis(Vector3.UP,rng.randf()*TAU).rotated(Vector3(rng.randf(),0,rng.randf()).normalized(),rng.randf_range(0,.3)).scaled(Vector3.ONE*s),p))
  mm.set_instance_color(i,Color(["7a4a1e","9a6a24","5e3a1c","a8862e","6b5a2a"][rng.randi_range(0,4)]))
 var node:=MultiMeshInstance3D.new();node.name="FallenLeaves";node.multimesh=mm;node.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF;parent.add_child(node)

func _ground_detail() -> void:
 # Leaves everywhere, thicker under the island trees.
 _scatter_on(self,AABB(Vector3(-55,-.021,-80),Vector3(37,0,92)),2200)
 for spec in [AABB(Vector3(-51,-.021,-27),Vector3(7.5,0,32)),AABB(Vector3(-35,-.021,-37),Vector3(8,0,32))]:_scatter_on(self,spec,900)
 # Weeds growing out of the cracks.
 _scatter("CrackWeeds",tuft_mesh(),AABB(Vector3(-55,0,-80),Vector3(37,0,92)),520,["4b5f33","5d6a3a","6f6c40"],Vector2(.6,1.2),-.03)
 _scatter("CrackFlowers",flower_mesh(),AABB(Vector3(-55,0,-80),Vector3(37,0,92)),90,["e8d34a","f0f0e6"],Vector2(.5,.9),-.03)
 # Puddles: glossy and dark, catching the floodlights.
 var water:=StandardMaterial3D.new();water.albedo_color=Color("0b0d0e");water.roughness=.02;water.metallic=.4;water.metallic_specular=1.
 var disc:=CylinderMesh.new();disc.top_radius=1.;disc.bottom_radius=1.;disc.height=.002;disc.radial_segments=24
 var puddles: Array=[]
 for k in range(34):
  var p:=Vector3(rng.randf_range(-54,-12),-.0265,rng.randf_range(-80,12))
  if p.x>-51 and p.x<-17 and p.z<-45:continue
  if p.x>-39. and p.x<-30. and p.z>-38. and p.z<-29.:continue
  for blob in range(rng.randi_range(1,3)):
   puddles.append(Transform3D(Basis(Vector3.UP,rng.randf()*TAU).scaled(Vector3(rng.randf_range(.5,1.8),1,rng.randf_range(.35,1.1))),p+Vector3(rng.randf_range(-.6,.6),.001*blob,rng.randf_range(-.6,.6))))
 YardMesh.multi(self,"Puddles",disc,puddles,water).cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
 # Oil stains in the bays.
 var oil:=StandardMaterial3D.new();oil.albedo_color=Color(.03,.03,.025,.7);oil.transparency=BaseMaterial3D.TRANSPARENCY_ALPHA;oil.roughness=.25
 var stains: Array=[]
 for row in [ROW_A,ROW_B,ROW_C,ROW_D]:
  for i in range(12):
   if rng.randf()<.5 and not (row==ROW_C and i<2):
    var c:=Vector3(row+rng.randf_range(-.6,.6),-.025,(-26. if row<-40 else -36.)+(i+.5)*2.5+rng.randf_range(-.3,.3))
    stains.append(Transform3D(Basis(Vector3.UP,rng.randf()*TAU).scaled(Vector3(rng.randf_range(.25,.6),1,rng.randf_range(.2,.45))),c))
 YardMesh.multi(self,"OilStains",disc,stains,oil).cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
 # Manholes and drain grates.
 var grate:=YardMesh.pbr("metal_grate_rusty",Color("6b5a4a"),1.2,.6)
 var plate:=YardMesh.pbr("metal_plate",Color("4a4d4e"),.8,.5)
 for p in [Vector3(-39.,-.02,-2.),Vector3(-22.5,-.02,-34.),Vector3(-44.,-.02,9.4)]:
  var lid:=MeshInstance3D.new();var c:=CylinderMesh.new();c.top_radius=.32;c.bottom_radius=.32;c.height=.02;c.radial_segments=24;lid.mesh=c;lid.material_override=plate;lid.position=p;add_child(lid)
 for p in [Vector3(-39.,-.02,-31.),Vector3(-39.,-.02,-12.),Vector3(-22.5,-.02,-8.),Vector3(-47.25,-.02,6.),Vector3(-15.,-.02,-50.),Vector3(-30.,-.02,-70.)]:
  yard.slab(self,p,Vector3(.42,.02,.62),grate,false)
 # Litter: crushed cans and paper cups.
 var can:=CylinderMesh.new();can.top_radius=.033;can.bottom_radius=.033;can.height=.12;can.radial_segments=10
 var cups: Array=[];var cans: Array=[]
 for k in range(40):
  var p:=Vector3(rng.randf_range(-54,-12),-.0,rng.randf_range(-80,12))
  var t:=Transform3D(Basis(Vector3(rng.randf(),0,rng.randf()).normalized(),PI*.5).rotated(Vector3.UP,rng.randf()*TAU),p)
  if k%3==0:cups.append(t.scaled_local(Vector3(1.3,.9,1.3)))
  else:cans.append(t)
 YardMesh.multi(self,"Cans",can,cans,YardMesh.mat(Color("a83a2e"),.3,.7))
 YardMesh.multi(self,"Cups",can,cups,YardMesh.mat(Color("e9e4d6"),.8))

# ---------------------------------------------------------------- furniture
func _cone(at: Vector3,fallen:=false) -> void:
 var root:=Node3D.new();root.position=at;add_child(root)
 if fallen:fallen_cones.append(root);root.set_meta("ground",at);root.rotation=Vector3(0,rng.randf()*TAU,PI*.5);root.position.y=.18
 var body:=MeshInstance3D.new();var c:=CylinderMesh.new();c.top_radius=.03;c.bottom_radius=.17;c.height=.7;c.radial_segments=14;body.mesh=c;body.material_override=YardMesh.mat(Color("d4561c"),.6);body.position.y=.37;root.add_child(body)
 var band:=MeshInstance3D.new();var b:=CylinderMesh.new();b.top_radius=.085;b.bottom_radius=.11;b.height=.12;b.radial_segments=14;band.mesh=b;band.material_override=YardMesh.mat(Color("e8e6dc"),.3,.2);band.position.y=.45;root.add_child(band)
 var foot:=MeshInstance3D.new();var f:=BoxMesh.new();f.size=Vector3(.4,.03,.4);foot.mesh=f;foot.material_override=YardMesh.mat(Color("1a1a1a"),.8);foot.position.y=.015;root.add_child(foot)

func _trolley(at: Vector3,yaw: float,tipped: bool) -> void:
 var root:=Node3D.new();root.name="ShoppingTrolley";root.position=at;root.rotation.y=yaw;add_child(root)
 if tipped:root.rotation.z=PI*.5;root.position.y=.45
 var m:=YardMesh.mat(Color("a9adb0"),.3,.85)
 var lo:=[Vector3(-.26,.42,-.42),Vector3(.26,.42,-.42),Vector3(.3,.42,.45),Vector3(-.3,.42,.45)]
 var hi:=[Vector3(-.3,.95,-.48),Vector3(.3,.95,-.48),Vector3(.34,.95,.52),Vector3(-.34,.95,.52)]
 for k in range(4):
  w.tube(root,lo[k],lo[(k+1)%4],.012,m);w.tube(root,hi[k],hi[(k+1)%4],.012,m);w.tube(root,lo[k],hi[k],.012,m)
 for k in range(1,6):
  var t:=k/6.
  w.tube(root,lo[0].lerp(lo[1],t),hi[0].lerp(hi[1],t),.006,m);w.tube(root,lo[3].lerp(lo[2],t),hi[3].lerp(hi[2],t),.006,m)
  w.tube(root,lo[0].lerp(lo[3],t),hi[0].lerp(hi[3],t),.006,m);w.tube(root,lo[1].lerp(lo[2],t),hi[1].lerp(hi[2],t),.006,m)
 w.tube(root,Vector3(-.3,1.05,.6),Vector3(.3,1.05,.6),.018,YardMesh.mat(Color("2a5d9a"),.5))
 for x: float in [-.3,.3]:w.tube(root,Vector3(x,.95,.52),Vector3(x,1.05,.6),.012,m)
 for p in [Vector3(-.22,.07,-.38),Vector3(.22,.07,-.38),Vector3(-.26,.07,.4),Vector3(.26,.07,.4)]:
  w.tube(root,p,p+Vector3(0,.35,0),.01,m)
  var wheel:=MeshInstance3D.new();var c:=CylinderMesh.new();c.top_radius=.06;c.bottom_radius=.06;c.height=.03;wheel.mesh=c;wheel.material_override=YardMesh.mat(Color("151515"),.8);wheel.rotation.z=PI*.5;wheel.position=p;root.add_child(wheel)
 if not tipped:yard.solid(root,Vector3(0,.5,0),Vector3(.65,1.,1.1))

func _street_furniture() -> void:
 for p in [Vector3(-39.,0,-17.),Vector3(-38.6,0,-17.8),Vector3(-22.5,0,-44.),Vector3(-23.3,0,-44.3),Vector3(-53.,0,-30.)]:_cone(p)
 for p in [Vector3(-39.6,0,-18.4),Vector3(-21.6,0,-43.6)]:_cone(p,true)
 _trolley(Vector3(-40.5,0,-9.),.6,false);_trolley(Vector3(-24.,0,-30.5),2.2,true)
 # Pay station by the walkway.
 var pay:=Node3D.new();pay.name="PayStation";pay.position=Vector3(-28.,0,6.6);add_child(pay)
 w.box(pay,Vector3(0,.8,0),Vector3(.5,1.6,.4),YardMesh.mat(Color("2b4f7e"),.4,.4))
 yard.slab(pay,Vector3(0,1.15,.205),Vector3(.3,.2,.01),YardMesh.glow(Color("7fd0ff"),1.4),false)
 yard.sign_text(pay,"P",Vector3(0,1.45,.21),.2,Color("f2f2ea"),0.,true)
 yard.sign_text(pay,"Parkschein",Vector3(0,.92,.21),.07,Color("e6e6de"),0.,true)
 yard.solid(pay,Vector3(0,.8,0),Vector3(.5,1.6,.4))
 # P signs and the lot rules.
 var blue:=YardMesh.mat(Color("1f4d8c"),.4,.2)
 for p in [Vector3(-48.,0,4.5),Vector3(-36.5,0,-4.5)]:
  w.tube(self,p,p+Vector3.UP*2.7,.04,yard.steel)
  var board:=yard.slab(self,p+Vector3(0,2.45,.03),Vector3(.6,.6,.03),blue,false)
  yard.sign_text(board,"P",Vector3(0,0,.02),.45,Color("f4f4ee"),0.,true)
 var rules:=Vector3(-17.,0,12.4)
 for x: float in [-.7,.7]:w.tube(self,rules+Vector3(x,0,0),rules+Vector3(x,2.,0),.04,yard.steel)
 var panel:=yard.slab(self,rules+Vector3(0,1.55,.03),Vector3(1.7,.8,.03),YardMesh.mat(Color("e8e4d6"),.7,0.,load("res://assets/paint.png")),false)
 var text:=yard.sign_text(panel,"PARKPLATZ HAPPYLAND\nNur für Besucher\nEltern haften für ihre Kinder\nKein Winterdienst",Vector3(0,0,-.02),.09,Color("1c1c1c"),PI)
 text.shaded=true
 # Bike rack and a bench by the planters.
 var rack_m:=YardMesh.mat(Color("8d9195"),.35,.8)
 for k in range(5):
  var p:=Vector3(-37.+k*.8,0,12.9)
  w.tube(self,p+Vector3(-.3,0,0),p+Vector3(-.3,.7,0),.025,rack_m);w.tube(self,p+Vector3(.3,0,0),p+Vector3(.3,.7,0),.025,rack_m);w.tube(self,p+Vector3(-.3,.7,0),p+Vector3(.3,.7,0),.025,rack_m)
 yard.solid(self,Vector3(-35.4,.4,12.9),Vector3(4.,.8,.2))
 var bench:=yard.model(self,"modular_street_seating",Vector3(-28.,0,13.),PI)
 for part: Node in bench.find_children("*","MeshInstance3D",true,false):
  if part.name.begins_with("connector") or part.name.begins_with("suspended") or part.name=="seat_bench":part.hide()
 yard.solid(self,Vector3(-29.,.45,12.7),Vector3(2.3,.9,.7))

func _balloon() -> void:
 # A red party balloon, still tied to the island lamp post.
 balloon=Node3D.new();balloon.name="LostBalloon";balloon.position=Vector3(-31.,0,-20.);add_child(balloon)
 var ball:=MeshInstance3D.new();var s:=SphereMesh.new();s.radius=.24;s.height=.56;s.radial_segments=20;s.rings=10;ball.mesh=s
 var rubber:=YardMesh.mat(Color("b81c1c"),.25,.1);rubber.clearcoat_enabled=true;rubber.clearcoat=.8;ball.material_override=rubber;balloon_rubber=rubber;ball.name="Balloon";balloon.add_child(ball)
 balloon_string=MeshInstance3D.new();balloon.add_child(balloon_string)
 _pose_balloon()

func _pose_balloon() -> void:
 var anchor:=Vector3(0,2.6,0)
 var drift:=Vector3(.35*sin(clock*.7)+.12*sin(clock*1.9),0,.25*sin(clock*.53+1.))
 var ball: MeshInstance3D=balloon.get_node("Balloon");ball.position=anchor+Vector3(0,1.5,0)+drift
 var length:=anchor.distance_to(ball.position-Vector3(0,.26,0))
 var c:=CylinderMesh.new();c.top_radius=.003;c.bottom_radius=.003;c.height=length;c.radial_segments=4
 balloon_string.mesh=c;balloon_string.material_override=YardMesh.mat(Color("dcd6c8"),.8)
 var end:=ball.position-Vector3(0,.26,0)
 balloon_string.position=(anchor+end)*.5;balloon_string.quaternion=Quaternion(Vector3.UP,(end-anchor).normalized())

func tick(delta: float,active: bool) -> void:
 if not active:return
 clock+=delta
 for f in lamp_flicker:
  var rate: float=f.rate
  var on:=1. if sin(clock*rate)+sin(clock*rate*2.3+1.1)+.4*sin(clock*rate*7.)>-.6 else .05
  var light: Light3D=f.light
  light.light_energy=float(f.get("light_base",4.4))*on
  (f.glass as StandardMaterial3D).emission_energy_multiplier=float(f.get("base",5.))*on
 # The dead neon letter sputters back for a moment now and then.
 if neon_dead>=0:neon_letters[neon_dead].emission_energy_multiplier=6. if fmod(clock,9.3)<.12 or (fmod(clock,9.3)>.3 and fmod(clock,9.3)<.36) else 0.
 var ball: MeshInstance3D=balloon.get_node("Balloon")
 var drift:=Vector3(.35*sin(clock*.7)+.12*sin(clock*1.9),0,.25*sin(clock*.53+1.))
 ball.position=Vector3(0,4.1,0)+drift
 var end:=ball.position-Vector3(0,.26,0);var anchor:=Vector3(0,2.6,0)
 balloon_string.position=(anchor+end)*.5;balloon_string.quaternion=Quaternion(Vector3.UP,(end-anchor).normalized())
 (balloon_string.mesh as CylinderMesh).height=anchor.distance_to(end)

# ---------------------------------------------------------------- warm street lamps
var lamp_flicker: Array[Dictionary]=[]
func _lamps() -> void:
 var pole:=YardMesh.mat(Color("2c3a33"),.55,.5,load("res://assets/paint.png"))
 var warm:=YardMesh.glow(Color("ffb24a"),5.)
 var points:=[Vector3(-39.,0,-32.),Vector3(-39.,0,-20.),Vector3(-39.,0,-8.),Vector3(-39.,0,3.),Vector3(-22.5,0,-34.),Vector3(-22.5,0,-22.),Vector3(-22.5,0,-10.),
  Vector3(-20.5,0,12.9),Vector3(-44.5,0,12.9),Vector3(-15.6,0,-76.),Vector3(-34.,0,-73.),Vector3(-50.,0,-72.),Vector3(-53.,0,-55.),Vector3(-53.,0,-4.),
  # 5.9.7: more old sodium lamps towards the fairground, the car park and the north.
  Vector3(-53.,0,-18.),Vector3(-53.,0,-40.),Vector3(-53.,0,-61.5),Vector3(-43.,0,-82.5),Vector3(-27.,0,-82.5),Vector3(-16.,0,-48.),Vector3(-33.,0,-86.5),Vector3(-36.,0,-121.5),Vector3(-52.,0,30.5),Vector3(-24.,0,-14.),Vector3(-47.25,0,-14.)]
 for i in range(points.size()):
  var p: Vector3=points[i]
  var root:=Node3D.new();root.name="WarmStreetLamp";root.position=p;add_child(root)
  w.tube(root,Vector3.ZERO,Vector3(0,5.6,0),.075,pole)
  w.tube(root,Vector3(0,.0,0),Vector3(0,.55,0),.13,pole)
  # A swan-neck arm and a lantern head.
  var arm:=[Vector3(0,5.6,0),Vector3(.25,6.05,0),Vector3(.75,6.2,0),Vector3(1.15,6.05,0)]
  for k in range(3):w.tube(root,arm[k],arm[k+1],.04,pole)
  w.box(root,Vector3(1.2,5.92,0),Vector3(.62,.16,.38),pole)
  var broken:=i==11
  var glass:=yard.slab(root,Vector3(1.2,5.83,0),Vector3(.5,.03,.3),YardMesh.mat(Color("2a2722"),.4) if broken else warm,false)
  glass.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
  yard.solid(root,Vector3(0,1.5,0),Vector3(.26,3.,.26))
  lamp_nodes.append({"glass":glass,"spot":null,"lit":glass.material_override})
  var spot:=SpotLight3D.new();spot.name="WarmLampLight";spot.position=Vector3(1.2,5.75,0);spot.rotation.x=-PI*.5
  spot.light_color=Color("ffb04a");spot.light_energy=4.4;spot.spot_range=16.;spot.spot_angle=72.;spot.spot_attenuation=.9;spot.shadow_enabled=false;spot.light_volumetric_fog_energy=.8;root.add_child(spot);lamp_nodes[-1].spot=spot
  if i==4 or i==9:
   var own:=warm.duplicate() as StandardMaterial3D;glass.material_override=own
   lamp_flicker.append({"light":spot,"glass":own,"rate":2.3+i*.4})
 # The broken one: shards of its glass on the asphalt below.
 var shard:=QuadMesh.new();shard.size=Vector2(.05,.035)
 var shards: Array=[]
 for k in range(40):
  var c: Vector3=points[11]+Vector3(1.2+rng.randf_range(-.7,.7),-.024,rng.randf_range(-.7,.7))
  shards.append(Transform3D(Basis(Vector3.RIGHT,-PI*.5).rotated(Vector3.UP,rng.randf()*TAU).scaled(Vector3.ONE*rng.randf_range(.6,1.6)),c))
 var glass_m:=YardMesh.mat(Color("c9d2d4"),.03,.6);glass_m.cull_mode=BaseMaterial3D.CULL_DISABLED
 YardMesh.multi(self,"BrokenGlass",shard,shards,glass_m)

# ---------------------------------------------------------------- neon billboard
var neon_letters: Array[StandardMaterial3D]=[]
var neon_dead:=-1
func _billboard() -> void:
 var root:=Node3D.new();root.name="NeonBillboard";root.position=Vector3(-53.6,0,-31.);add_child(root)
 var rust: Material=w.graphics.patina(Color("3a3d3f"),.85)
 # Tall mast with a ladder, a catwalk and the double-sided board on top.
 w.tube(root,Vector3.ZERO,Vector3(0,12.,0),.42,rust)
 w.box(root,Vector3(0,.5,0),Vector3(1.6,1.,1.6),yard.concrete,true)
 for k in range(30):w.tube(root,Vector3(.48,.6+k*.38,-.22),Vector3(.48,.6+k*.38,.22),.02,rust)
 for z: float in [-.22,.22]:w.tube(root,Vector3(.48,.6,z),Vector3(.48,12.,z),.025,rust)
 w.box(root,Vector3(0,11.9,0),Vector3(1.6,.12,12.4),rust)
 for z: float in [-6.,6.]:w.tube(root,Vector3(0,9.,0),Vector3(0,11.9,z*.85),.12,rust)
 w.box(root,Vector3(0,14.6,0),Vector3(.5,5.2,12.4),rust)
 var board:=YardMesh.mat(Color("141517"),.6,.4,load("res://assets/aged-plaster.png"))
 var pink:=YardMesh.glow(Color("ff3fa4"),6.);var cyan:=YardMesh.glow(Color("39e6ff"),5.);var amber:=YardMesh.glow(Color("ffb648"),5.)
 for side: float in [-1.,1.]:
  var face:=Node3D.new();face.position=Vector3(side*.27,14.6,0);face.rotation.y=side*PI*.5;root.add_child(face)
  yard.slab(face,Vector3(0,0,0),Vector3(12.,5.,.02),board,false)
  # Neon frame, partly gone dark.
  var frame:=[Vector3(-5.8,2.3,.06),Vector3(5.8,2.3,.06),Vector3(5.8,-2.3,.06),Vector3(-5.8,-2.3,.06)]
  for k in range(4):
   var tube:=w.tube(face,frame[k],frame[(k+1)%4],.045,cyan)
   if k==2:tube.material_override=YardMesh.mat(Color("1d3a40"),.3,.3)
  var word:="HAPPYLAND"
  if neon_letters.is_empty():
   for i in range(word.length()):neon_letters.append(pink.duplicate() as StandardMaterial3D)
  for i in range(word.length()):
   var letter:=w.venue.text(face,word[i],Vector3(-4.6+i*1.15,.55,.07),2.1,Color("ff3fa4"));letter.material_override=neon_letters[i]
   (letter.mesh as TextMesh).depth=.05
  var line:=w.venue.text(face,"RIESENRAD · ZUCKERWATTE · SPASS",Vector3(0,-1.35,.07),.62,Color("39e6ff"));line.material_override=cyan;(line.mesh as TextMesh).depth=.03
  for star in [Vector3(-5.1,1.75,.07),Vector3(5.1,1.75,.07),Vector3(5.1,-1.8,.07)]:
   for a in range(4):w.tube(face,star,star+Vector3(cos(a*PI*.5+.4),sin(a*PI*.5+.4),0)*.35,.03,amber)
 neon_dead=5
 neon_letters[neon_dead].emission_energy_multiplier=0.
 var spill:=OmniLight3D.new();spill.position=Vector3(2.5,14.,0);spill.light_color=Color("ff5fb4");spill.light_energy=2.2;spill.omni_range=22.;spill.shadow_enabled=false;root.add_child(spill)
 var spill2:=OmniLight3D.new();spill2.position=Vector3(-2.5,14.,0);spill2.light_color=Color("ff5fb4");spill2.light_energy=2.2;spill2.omni_range=22.;spill2.shadow_enabled=false;root.add_child(spill2)
 lamp_flicker.append({"light":spill,"glass":neon_letters[2],"rate":6.1,"base":6.,"light_base":2.2})

# ---------------------------------------------------------------- food truck
func _food_truck() -> void:
 var root:=Node3D.new();root.name="AbandonedFoodTruck";root.position=Vector3(-46.,0,-38.);root.rotation.y=-PI*.5;add_child(root)
 var body:=Node3D.new();body.rotation.z=.035;root.add_child(body)
 var paint: Material=w.graphics.patina(Color("8fb5a2"),.45)
 var dark:=YardMesh.mat(Color("1a1c1d"),.7,.3);var steel:=YardMesh.mat(Color("8f9396"),.35,.8)
 # Box body and cab, front towards -z.
 w.box(body,Vector3(0,1.85,.6),Vector3(2.3,2.5,4.4),paint)
 w.box(body,Vector3(0,1.3,-2.25),Vector3(2.2,1.4,1.4),paint)
 w.box(body,Vector3(0,2.25,-2.05),Vector3(2.15,.6,1.0),paint)
 yard.slab(body,Vector3(0,2.2,-2.56),Vector3(1.9,.55,.02),YardMesh.mat(Color("0e1316"),.05,.6),false)
 w.box(body,Vector3(0,.55,0),Vector3(2.1,.3,6.),dark)
 # Serving hatch: a dark opening, a counter, the shutter half down, a torn awning.
 yard.slab(body,Vector3(1.155,2.05,.6),Vector3(.02,1.1,2.8),YardMesh.mat(Color("0c0c0c"),.9),false)
 w.box(body,Vector3(1.3,1.45,.6),Vector3(.35,.08,3.),steel)
 var shutter:=YardMesh.pbr("corrugated_iron_02",Color("8d8a7e"),1.2,.5)
 self.shutter=yard.slab(body,Vector3(1.17,2.35,.6),Vector3(.03,.55,2.85),shutter,false)
 var awning:=YardMesh.mat(Color("b8443a"),.8,0.,load("res://assets/paint.png"));awning.cull_mode=BaseMaterial3D.CULL_DISABLED
 var cover:=yard.slab(body,Vector3(1.75,3.05,-.1),Vector3(1.2,.02,1.5),awning,false);cover.rotation.z=-.35
 var torn:=yard.slab(body,Vector3(1.85,2.75,1.3),Vector3(.02,.9,.6),awning,false);torn.rotation=Vector3(.2,0,.15)
 for z: float in [-.9,1.6]:w.tube(body,Vector3(1.16,3.15,z),Vector3(2.3,2.75,z),.025,steel)
 var name_text:=w.venue.text(body,"HAPPY SNACK",Vector3(1.17,2.85,.6),.42,Color("e9d9a2"));name_text.rotation.y=PI*.5
 var menu:=Label3D.new();menu.text="POMMES ........ 2,50\nBRATWURST ...... 3,–\nZUCKERWATTE .... 2,–\nCOLA ........... 1,50";menu.font_size=40;menu.pixel_size=.0018;menu.modulate=Color("2a2a2a");menu.outline_size=0;menu.shaded=true;menu.double_sided=false
 w.box(body,Vector3(1.17,1.9,2.55),Vector3(.03,.9,.9),YardMesh.mat(Color("d8d0b6"),.8,0.,load("res://assets/paint.png")))
 menu.position=Vector3(1.19,1.9,2.55);menu.rotation.y=PI*.5;body.add_child(menu)
 var closed:=Label3D.new();closed.text="GESCHLOSSEN";closed.font_size=56;closed.pixel_size=.004;closed.modulate=Color("a01f1a");closed.outline_size=0;closed.shaded=true;closed.double_sided=false
 closed.position=Vector3(1.2,1.62,.6);closed.rotation=Vector3(0,PI*.5,.12);body.add_child(closed)
 # Rust runs below the hatch and on the cab.
 for spec in [[Vector3(1.16,1.1,-.4),Vector3(.02,.7,.08)],[Vector3(1.16,1.05,1.7),Vector3(.02,.8,.1)],[Vector3(1.11,.95,-2.4),Vector3(.02,.5,.12)]]:
  yard.slab(body,spec[0],spec[1],YardMesh.mat(Color("5b3420"),.95),false)
 # Flat tyres, a gas bottle, two tipped chairs and a table.
 for spec in [[Vector3(-1.05,.3,-2.1),1.],[Vector3(1.05,.24,-2.1),.7],[Vector3(-1.05,.3,1.8),1.],[Vector3(1.05,.22,1.8),.65]]:
  var tyre:=MeshInstance3D.new();var c:=CylinderMesh.new();c.top_radius=.36;c.bottom_radius=.36;c.height=.24;c.radial_segments=16;tyre.mesh=c;tyre.material_override=YardMesh.mat(Color("121212"),.85)
  tyre.rotation.z=PI*.5;tyre.position=spec[0];tyre.scale=Vector3(1,1,spec[1]);root.add_child(tyre)
 var bottle:=MeshInstance3D.new();var bc:=CylinderMesh.new();bc.top_radius=.16;bc.bottom_radius=.16;bc.height=.6;bottle.mesh=bc;bottle.material_override=YardMesh.mat(Color("6b6f70"),.4,.6);bottle.position=Vector3(1.6,.3,-1.);root.add_child(bottle)
 var plastic:=YardMesh.mat(Color("d8d5c8"),.7)
 for spec in [[Vector3(2.6,.25,.2),Vector3(PI*.5,.4,0)],[Vector3(3.3,.22,1.4),Vector3(.2,1.2,PI*.5)]]:
  var chair:=Node3D.new();chair.position=spec[0];chair.rotation=spec[1];root.add_child(chair)
  w.box(chair,Vector3(0,.45,0),Vector3(.45,.05,.45),plastic);w.box(chair,Vector3(0,.75,-.22),Vector3(.45,.5,.04),plastic)
  for x: float in [-.2,.2]:
   for z: float in [-.2,.2]:w.tube(chair,Vector3(x,0,z),Vector3(x,.45,z),.02,plastic)
 w.box(root,Vector3(2.9,.72,-.9),Vector3(.8,.04,.8),plastic);w.tube(root,Vector3(2.9,0,-.9),Vector3(2.9,.72,-.9),.04,plastic)
 yard.solid(root,Vector3(0,1.6,0),Vector3(2.4,3.2,6.2))
 yard.solid(root,Vector3(2.9,.4,-.9),Vector3(.8,.8,.8))
 _scatter_on(root,AABB(Vector3(-1.,3.12,-.8),Vector3(2.,0,3.)),60)

# ---------------------------------------------------------------- decay
# Spray paint: the words are rendered once into a texture (a handwritten
# font for scribbles, a condensed one for tags), then sprayed by a shader
# with rough edges, overspray, drips and flaking.
var graffiti: Array[MeshInstance3D]=[]
func _graffiti(parent: Node3D,text: String,at: Vector3,yaw: float,size: float,color: Color,tilt:=0.) -> void:
 var hand:=text!=text.to_upper()
 var font: Font=load("res://assets/backstage-v270/Caveat.ttf") if hand else load("res://assets/Oswald.ttf")
 var px:=160
 var measure:=font.get_string_size(text,HORIZONTAL_ALIGNMENT_LEFT,-1,px)
 var pad:=Vector2(70,60)
 var view:=SubViewport.new();view.transparent_bg=true;view.size=Vector2i(int(measure.x+pad.x*2),int(measure.y*1.9+pad.y));view.render_target_update_mode=SubViewport.UPDATE_ONCE;view.disable_3d=true;add_child(view)
 var label:=Label.new();label.text=text;label.add_theme_font_override("font",font);label.add_theme_font_size_override("font_size",px);label.add_theme_color_override("font_color",Color.WHITE)
 label.position=Vector2(pad.x,pad.y*.5);label.rotation=deg_to_rad(rng.randf_range(-3.,3.));view.add_child(label)
 var m:=ShaderMaterial.new();m.shader=load("res://assets/yard-v590/spray-paint.gdshader")
 m.set_shader_parameter("text_tex",view.get_texture());m.set_shader_parameter("paint",color);m.set_shader_parameter("seed",rng.randf()*50.)
 var aspect:=float(view.size.x)/view.size.y;m.set_shader_parameter("aspect",Vector2(aspect,1.))
 var quad:=MeshInstance3D.new();var q:=QuadMesh.new();var h:=size*2.7;q.size=Vector2(h*aspect,h);quad.mesh=q;quad.material_override=m
 quad.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF;quad.position=at-Vector3(0,size*.35,0);quad.rotation=Vector3(0,yaw,tilt);parent.add_child(quad);graffiti.append(quad)

func _decay() -> void:
 # Graffiti on the noise wall (seen from the platform), the wing and the booth.
 var wall_x:=HappylandYard.WALL_X+.14
 for spec in [["SIE SIND NOCH HIER",-28.,Color("d8d4c8"),.9,-.04],["13",-14.,Color("c22a22"),2.2,.08],["NICHT EINSTEIGEN",-47.,Color("e0c23a"),.7,.03],["Kyoko",-6.,Color("6fb6d8"),1.2,-.1],["wo seid ihr?",-58.,Color("c8c8c8"),.6,0.],["HAPPY?",4.,Color("d06aa8"),1.,.05]]:
  _graffiti(self,spec[0],Vector3(wall_x,1.7,spec[1]),PI*.5,spec[3],spec[2],spec[4])
 var wing_x:=HappylandYard.WING_X-.115
 for spec in [["LAUF",-6.,Color("c22a22"),1.1,.06],["Kevin war hier",-20.,Color("7fbf6a"),.45,-.02],["ANOMALIE",-32.,Color("e6e1d0"),.8,.0]]:
  _graffiti(self,spec[0],Vector3(wing_x,1.6,spec[1]),-PI*.5,spec[3],spec[2],spec[4])
 _graffiti(self,"HILFE",Vector3(HappylandYard.FACADE_X-.06,1.4,14.5),-PI*.5,.9,Color("c22a22"),.04)
 # Cracks across the asphalt.
 var crack:=BoxMesh.new();crack.size=Vector3(1.,.002,.035)
 var cracks: Array=[]
 for k in range(70):
  var p:=Vector3(rng.randf_range(-54,-12),-.0285,rng.randf_range(-80,12))
  var a:=rng.randf()*TAU
  for seg in range(rng.randi_range(3,7)):
   var length:=rng.randf_range(.3,1.1);a+=rng.randf_range(-.7,.7)
   var d:=Vector3(cos(a),0,sin(a))
   cracks.append(Transform3D(Basis(Vector3.UP,-a).scaled(Vector3(length,1,rng.randf_range(.6,1.4))),p+d*length*.5));p+=d*length
 YardMesh.multi(self,"AsphaltCracks",crack,cracks,YardMesh.mat(Color("0d0e0e"),.95)).cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
 # Torn warning tape on the wheel enclosure, sagging between the posts.
 var red:=YardMesh.mat(Color("c42a20"),.6);var white:=YardMesh.mat(Color("e4e1d6"),.6)
 for k in range(26):
  var x:=-50.5+k*.5
  if x>-43.5 and x<-40.5:continue
  var sag:=.18*sin(fmod(k,6.)/6.*PI)
  var piece:=yard.slab(self,Vector3(x,1.05-sag,-45.05),Vector3(.5,.07,.01),red if k%2==0 else white,false);piece.rotation.z=.05*sin(k)
 for k in range(3):
  var hang:=yard.slab(self,Vector3(-41.2,.75-k*.2,-45.04),Vector3(.06,.22,.01),red if k%2==0 else white,false);hang.rotation.z=.2*k
 # A tipped bin with its rubbish spilled.
 var bin:=yard.model(self,"metal_trash_can",Vector3(-36.6,.3,-2.2),0.);bin.rotation=Vector3(PI*.5,0,.4)
 var bag:=SphereMesh.new();bag.radius=.3;bag.height=.5;bag.radial_segments=10;bag.rings=6
 var bags: Array=[]
 for k in range(5):bags.append(Transform3D(Basis(Vector3.UP,rng.randf()*TAU).scaled(Vector3(rng.randf_range(.7,1.2),rng.randf_range(.6,.9),rng.randf_range(.7,1.1))),Vector3(-35.4+rng.randf_range(-.9,.9),.18,-2.+rng.randf_range(-.8,.8))))
 YardMesh.multi(self,"RubbishBags",bag,bags,YardMesh.mat(Color("17191a"),.25,.1))
 _scatter_on(self,AABB(Vector3(-36.8,-.021,-3.2),Vector3(2.6,0,2.4)),80)

# ---------------------------------------------------------------- anomalies
const NEON_DEAD:=5
const NEON_DEAD_WRONG:=1
const LAMP_OFF:=6
func configure(id: String) -> void:
 anomaly=id
 balloon_rubber.albedo_color=Color("2a63c9") if id=="yard_balloon" else Color("b81c1c")
 for m in neon_letters:m.emission_energy_multiplier=6.
 neon_dead=NEON_DEAD_WRONG if id=="yard_neon_letter" else NEON_DEAD
 neon_letters[neon_dead].emission_energy_multiplier=0.
 var lamp: Dictionary=lamp_nodes[LAMP_OFF]
 if lamp.spot:(lamp.spot as Light3D).visible=id!="yard_lamp_off"
 (lamp.glass as MeshInstance3D).material_override=YardMesh.mat(Color("2a2722"),.4) if id=="yard_lamp_off" else lamp.lit
 (car_paints[0] as ShaderMaterial).set_shader_parameter("paint",Color("3f6a34") if id=="yard_car_color" else Color("8c2f2a").darkened(.15))
 for cone in fallen_cones:
  if id=="yard_cone" and cone==fallen_cones[0]:cone.rotation=Vector3.ZERO;cone.position=cone.get_meta("ground")
  elif cone.rotation==Vector3.ZERO:cone.rotation=Vector3(0,1.,PI*.5);cone.position=cone.get_meta("ground")+Vector3(0,.18,0)
 shutter.visible=id!="yard_truck_open"