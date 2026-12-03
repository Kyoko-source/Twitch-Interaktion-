shader_type spatial;
render_mode cull_back,depth_draw_never;
// Graffiti sprayed onto a wall (After Play 5.9.4). The text is rendered once
// into text_tex; this shader turns it into spray paint: wobbling strokes,
// speckled edges, a soft overspray halo, drips running down from the
// letters, and paint that has flaked and faded in patches.
uniform sampler2D text_tex:filter_linear_mipmap,repeat_disable;
uniform vec4 paint:source_color=vec4(.8,.1,.1,1.);
uniform float seed=0.;
uniform vec2 aspect=vec2(4.,1.);
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p);vec2 f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
void fragment(){
 vec2 scale=aspect*vec2(10.,10.);
 vec2 uv=UV+(vec2(noise(UV*scale*.8+seed),noise(UV*scale*.8+seed+7.))-.5)*vec2(.004,.012);
 float core=texture(text_tex,uv).a;
 float halo=0.;
 for(int i=0;i<8;i++){float a=float(i)*.785;halo+=texture(text_tex,uv+vec2(cos(a),sin(a))*vec2(.01/aspect.x*4.,.045)).a;}
 halo/=8.;
 float grain=noise(UV*scale*14.+seed);
 float speck=hash(floor(UV*scale*40.)+seed);
 float body=smoothstep(.38,.62,core+(grain-.5)*.45);
 // Drips: a few thin columns run down below the strokes.
 float columns=aspect.x*36.;
 float col=floor(UV.x*columns);
 float run=hash(vec2(col,seed))>.78?hash(vec2(col+3.,seed))*.5+.05:0.;
 float drip=0.;
 for(int k=1;k<=14;k++){
  float d=float(k)/14.*run;
  float above=texture(text_tex,vec2((col+.5)/columns,uv.y-d)).a;
  drip=max(drip,step(.55,above)*(1.-float(k)/15.));
 }
 float thin=smoothstep(.42,.12,abs(fract(UV.x*columns)-.5));
 float drips=step(.01,drip)*thin*smoothstep(0.,.25,drip);
 // Weathering: whole patches faded, little flakes missing.
 float worn=mix(.45,1.,smoothstep(.25,.6,noise(UV*scale*.35+seed*3.)));
 float flakes=step(.12,noise(UV*scale*3.+seed*5.));
 float a=max(body,drips*.9)*worn*flakes+halo*.16*(1.-body)*step(.3,speck);
 ALBEDO=paint.rgb*(.82+.18*grain);
 ROUGHNESS=.7;
 ALPHA=clamp(a,0.,1.)*paint.a;
}
