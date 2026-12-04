class_name YardMesh
extends RefCounted

# Small SurfaceTool helpers for the brutal-mode yard (5.9.0): faces with
# planar UVs, boxes, tubes and unit-cylinder transforms for MultiMeshes.

static func face(st: SurfaceTool,a: Vector3,b: Vector3,c: Vector3,d: Vector3,n: Vector3,uv:=1.) -> void:
 # a-b along one edge, c-d the opposite edge (a above/below b's partner c).
 for tri in [[a,b,c],[c,b,d]]:
  if (tri[1]-tri[0]).cross(tri[2]-tri[0]).dot(n)>0:tri.reverse()
  for p: Vector3 in tri:
   st.set_normal(n)
   var ax:=absf(n.x);var ay:=absf(n.y);var az:=absf(n.z)
   st.set_uv((Vector2(p.z,p.y) if ax>=ay and ax>=az else Vector2(p.x,p.z) if ay>=az else Vector2(p.x,p.y))*uv)
   st.add_vertex(p)

static func cube(st: SurfaceTool,center: Vector3,size: Vector3,uv:=1.,skip_bottom:=false) -> void:
 var h:=size*.5
 for axis in range(3):
  for s: float in [-1.,1.]:
   if skip_bottom and axis==1 and s<0:continue
   var n:=Vector3.ZERO;n[axis]=s
   var u:=Vector3.ZERO;u[(axis+1)%3]=h[(axis+1)%3]
   var v:=Vector3.ZERO;v[(axis+2)%3]=h[(axis+2)%3]
   var o:=center+n*h[axis]
   face(st,o-u-v,o+u-v,o-u+v,o+u+v,n,uv)

static func tube(st: SurfaceTool,a: Vector3,b: Vector3,r: float,seg:=10,caps:=false) -> void:
 var axis:=(b-a).normalized()
 var x:=axis.cross(Vector3.UP if absf(axis.y)<.95 else Vector3.RIGHT).normalized();var y:=axis.cross(x)
 for i in range(seg):
  var a0:=TAU*i/seg;var a1:=TAU*(i+1)/seg
  var d0:=x*cos(a0)+y*sin(a0);var d1:=x*cos(a1)+y*sin(a1)
  var pts:=[a+d0*r,a+d1*r,b+d0*r,b+d1*r]
  for tri in [[0,1,2],[2,1,3]]:
   var p0: Vector3=pts[tri[0]];var p1: Vector3=pts[tri[1]];var p2: Vector3=pts[tri[2]]
   var mid:=((p0+p1+p2)/3.-a);mid-=axis*mid.dot(axis)
   var order:=[tri[0],tri[1],tri[2]]
   if (p1-p0).cross(p2-p0).dot(mid)>0:order.reverse()
   for k in order:
    var p: Vector3=pts[k];var radial:=(p-a);radial-=axis*radial.dot(axis)
    st.set_normal(radial.normalized());st.set_uv(Vector2(float(i)/seg,(p-a).dot(axis)));st.add_vertex(p)
  if caps:
   for end in [[a,-axis],[b,axis]]:
    var c: Vector3=end[0];var n: Vector3=end[1]
    var tri:=[c,c+d0*r,c+d1*r]
    if (tri[1]-tri[0]).cross(tri[2]-tri[0]).dot(n)>0:tri.reverse()
    for p: Vector3 in tri:st.set_normal(n);st.set_uv(Vector2.ZERO);st.add_vertex(p)

# A unit cylinder (radius 1, height 1 along Y) stretched from a to b.
static func span(a: Vector3,b: Vector3,r: float) -> Transform3D:
 var d:=b-a;var length:=maxf(d.length(),.001);var y:=d/length
 var x:=y.cross(Vector3.FORWARD if absf(y.z)<.9 else Vector3.RIGHT).normalized();var z:=x.cross(y)
 return Transform3D(Basis(x*r,y*length,z*r),(a+b)*.5)

static func unit_cylinder(segments:=8) -> CylinderMesh:
 var c:=CylinderMesh.new();c.top_radius=1.;c.bottom_radius=1.;c.height=1.;c.radial_segments=segments;c.rings=1;c.cap_top=false;c.cap_bottom=false;return c

static func multi(parent: Node3D,id: String,mesh: Mesh,transforms: Array,material: Material,custom: Array=[]) -> MultiMeshInstance3D:
 var mm:=MultiMesh.new();mm.transform_format=MultiMesh.TRANSFORM_3D;mm.use_custom_data=not custom.is_empty();mm.mesh=mesh;mm.instance_count=transforms.size()
 for i in range(transforms.size()):
  mm.set_instance_transform(i,transforms[i])
  if not custom.is_empty():mm.set_instance_custom_data(i,custom[i])
 var node:=MultiMeshInstance3D.new();node.name=id;node.multimesh=mm;node.material_override=material;parent.add_child(node);return node

# 5.9.6: rounded, extruded shapes for the vehicles and rides.
# A convex polygon whose corners are rounded with the given radii.
static func round_poly(corners: Array,radii: Array,seg:=6) -> Array:
 var out: Array=[]
 var n:=corners.size()
 for i in range(n):
  var p: Vector2=corners[i];var r: float=radii[i]
  if r<=.001:out.append(p);continue
  var u:=((corners[(i-1+n)%n] as Vector2)-p).normalized();var v:=((corners[(i+1)%n] as Vector2)-p).normalized()
  var half:=acos(clampf(u.dot(v),-1.,1.))*.5
  var t:=r/tan(half);var c:=p+(u+v).normalized()*r/sin(half)
  var s:=p+u*t;var e:=p+v*t
  var a0:=(s-c).angle();var d:=wrapf((e-c).angle()-a0,-PI,PI)
  for k in range(seg+1):out.append(c+Vector2.from_angle(a0+d*k/seg)*r)
 return out

static func rounded_rect(size: Vector2,r: float,seg:=6) -> Array:
 var h:=size*.5
 return round_poly([Vector2(-h.x,-h.y),Vector2(h.x,-h.y),Vector2(h.x,h.y),Vector2(-h.x,h.y)],[r,r,r,r],seg)

# Extrudes a convex outline (in local XY) from z0 to z1, then applies xf.
# Corners flatter than ~45 degrees are smooth-shaded.
static func prism(st: SurfaceTool,outline: Array,z0: float,z1: float,xf:=Transform3D.IDENTITY,uv:=1.,caps:=true) -> void:
 var n:=outline.size();var c:=Vector2.ZERO
 for p: Vector2 in outline:c+=p
 c/=n
 var normals: Array=[]
 for i in range(n):
  var a: Vector2=outline[i];var b: Vector2=outline[(i+1)%n];var e:=b-a
  var nn:=Vector2(e.y,-e.x).normalized()
  if nn.dot((a+b)*.5-c)<0:nn=-nn
  normals.append(nn)
 var nb:=xf.basis.inverse().transposed()
 for i in range(n):
  var a: Vector2=outline[i];var b: Vector2=outline[(i+1)%n]
  var fn: Vector2=normals[i];var pn: Vector2=normals[(i-1+n)%n];var qn: Vector2=normals[(i+1)%n]
  var na:=(fn+pn).normalized() if fn.dot(pn)>.7 else fn;var nbv:=(fn+qn).normalized() if fn.dot(qn)>.7 else fn
  var pts:=[xf*Vector3(a.x,a.y,z0),xf*Vector3(b.x,b.y,z0),xf*Vector3(a.x,a.y,z1),xf*Vector3(b.x,b.y,z1)]
  var ns:=[(nb*Vector3(na.x,na.y,0)).normalized(),(nb*Vector3(nbv.x,nbv.y,0)).normalized()]
  ns=[ns[0],ns[1],ns[0],ns[1]]
  var along:=[0.,a.distance_to(b),0.,a.distance_to(b)]
  var face_n:=(nb*Vector3(fn.x,fn.y,0)).normalized()
  for tri in [[0,1,2],[2,1,3]]:
   var p0: Vector3=pts[tri[0]];var p1: Vector3=pts[tri[1]];var p2: Vector3=pts[tri[2]]
   var order: Array=tri.duplicate()
   if (p1-p0).cross(p2-p0).dot(face_n)>0:order.reverse()
   for k: int in order:
    st.set_normal(ns[k]);st.set_uv(Vector2(along[k],(z0 if k<2 else z1))*uv);st.add_vertex(pts[k])
 if not caps:return
 for side in [[z0,-1.],[z1,1.]]:
  var z: float=side[0];var cn:=(nb*Vector3(0,0,side[1])).normalized()
  var centre:=xf*Vector3(c.x,c.y,z)
  for i in range(n):
   var a: Vector2=outline[i];var b: Vector2=outline[(i+1)%n]
   var tri:=[centre,xf*Vector3(a.x,a.y,z),xf*Vector3(b.x,b.y,z)];var flat:=[c,a,b]
   if ((tri[1]-tri[0]) as Vector3).cross(tri[2]-tri[0]).dot(cn)>0:tri.reverse();flat.reverse()
   for k in range(3):st.set_normal(cn);st.set_uv((flat[k] as Vector2)*uv);st.add_vertex(tri[k])

# An ellipsoid with correct normals (radii along basis axes).
static func ellipsoid(st: SurfaceTool,center: Vector3,radii: Vector3,basis:=Basis.IDENTITY,segments:=14) -> void:
 var rings:=maxi(4,segments/2)
 var grid: Array=[]
 for r in range(rings+1):
  var lat:=PI*r/rings-PI*.5;var row: Array=[]
  for s in range(segments+1):
   var lon:=TAU*s/segments
   row.append(Vector3(cos(lat)*cos(lon),sin(lat),cos(lat)*sin(lon)))
  grid.append(row)
 for r in range(rings):
  for s in range(segments):
   var quad:=[grid[r][s],grid[r][s+1],grid[r+1][s],grid[r+1][s+1]]
   for tri in [[0,1,2],[2,1,3]]:
    var pts: Array=[];var ns: Array=[]
    for k: int in tri:
     var u: Vector3=quad[k];pts.append(center+basis*(u*radii));ns.append((basis*(u/radii)).normalized())
    var fn: Vector3=(pts[0]+pts[1]+pts[2])/3.-center
    if ((pts[1]-pts[0]) as Vector3).cross(pts[2]-pts[0]).dot(fn)>0:pts.reverse();ns.reverse()
    for k in range(3):st.set_normal(ns[k]);st.set_uv(Vector2.ZERO);st.add_vertex(pts[k])

# A mesh from several SurfaceTools, one material each (all must hold triangles).
static func build(parts: Array) -> ArrayMesh:
 var mesh:=ArrayMesh.new()
 for pair in parts:
  var st: SurfaceTool=pair[0]
  st.commit(mesh);mesh.surface_set_material(mesh.get_surface_count()-1,pair[1])
 return mesh

static func tool() -> SurfaceTool:
 var st:=SurfaceTool.new();st.begin(Mesh.PRIMITIVE_TRIANGLES);return st

static func mat(color: Color,rough:=.7,metal:=0.,texture: Texture2D=null) -> StandardMaterial3D:
 var m:=StandardMaterial3D.new();m.albedo_color=color;m.roughness=rough;m.metallic=metal
 if texture:m.albedo_texture=texture;m.uv1_triplanar=false
 return m

static func glow(color: Color,energy: float) -> StandardMaterial3D:
 var m:=StandardMaterial3D.new();m.albedo_color=color;m.emission_enabled=true;m.emission=color;m.emission_energy_multiplier=energy;m.roughness=.4;return m

static func pbr(id: String,tint: Color,scale: float,rough:=.9) -> StandardMaterial3D:
 var root:="res://assets/pbr/%s/"%id
 var m:=StandardMaterial3D.new();m.albedo_texture=load(root+"albedo.jpg");m.albedo_color=tint;m.roughness=rough
 if not OS.has_feature("web"):
  m.normal_enabled=true;m.normal_texture=load(root+"normal.jpg");m.normal_scale=.8
  m.roughness_texture=load(root+"roughness.jpg");m.roughness_texture_channel=BaseMaterial3D.TEXTURE_CHANNEL_RED
 m.uv1_triplanar=true;m.uv1_scale=Vector3.ONE*scale;m.texture_filter=BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC;return m
