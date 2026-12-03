shader_type spatial;
render_mode unshaded,blend_add,depth_draw_never,cull_disabled,shadows_disabled,fog_disabled;
// Bulbs on the Ferris wheel and its entrance arch (After Play 5.9.0).
// INSTANCE_CUSTOM: x = spoke/position along a ring, y = position along a
// spoke, z = kind (0 spoke, 1 rim, 2 arch), w = per-bulb random.
uniform float mode=0.;   // 0 colour chase, 1 all red, 2 off
uniform float clock=0.;
uniform float bright=1.;
uniform float dark_spoke=-1.;
varying vec4 data;
void vertex(){
 data=INSTANCE_CUSTOM;
 float s=length(MODEL_MATRIX[0].xyz);
 MODELVIEW_MATRIX=VIEW_MATRIX*mat4(INV_VIEW_MATRIX[0]*s,INV_VIEW_MATRIX[1]*s,INV_VIEW_MATRIX[2]*s,MODEL_MATRIX[3]);
}
vec3 hue(float h){return clamp(abs(fract(h+vec3(0.,2./3.,1./3.))*6.-3.)-1.,0.,1.);}
void fragment(){
 vec2 d=UV*2.-1.;float r=dot(d,d);
 float shape=exp(-r*11.)+exp(-r*2.4)*.22;
 vec3 c=vec3(0.);
 if(mode<.5){
  if(data.z<.5){
   float wave=fract(data.y*1.4-clock*.32+data.x*.5);
   c=mix(vec3(1.,.8,.5),hue(fract(data.x*2.+clock*.04)),.55)*(.3+.7*smoothstep(0.,.12,wave)*smoothstep(.55,.12,wave));
  }else if(data.z<1.5){
   c=mix(vec3(1.,.76,.42),hue(fract(clock*.025+data.x)),.3)*(.45+.55*step(.5,fract(data.x*16.-clock*.6)));
  }else{
   c=vec3(1.,.8,.48)*(.5+.5*step(.5,fract(data.x*6.-clock*1.4)));
  }
  c*=.86+.14*sin(clock*11.+data.w*40.);
  if(data.w>.97)c*=.05;
 }else if(mode<1.5){
  c=vec3(1.,.07,.03)*(.75+.25*sin(clock*1.7+data.x*6.283));
  if(data.w>.97)c*=.05;
 }
 if(data.z<.5&&abs(data.x-dark_spoke)<.001)c=vec3(0.);
 ALBEDO=c*shape*bright*2.4;
 ALPHA=clamp(shape,0.,1.);
}
