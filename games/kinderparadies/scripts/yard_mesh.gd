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
