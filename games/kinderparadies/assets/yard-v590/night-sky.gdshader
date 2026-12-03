shader_type spatial;
render_mode unshaded,cull_front,depth_draw_never,fog_disabled,shadows_disabled;
// Night sky dome over the brutal-mode yard (After Play 5.9.0): torn rain
// clouds drifting over a few stars and the faint glow of a town.
uniform float clock=0.;
uniform float flash=0.;
varying vec3 dir;
void vertex(){dir=VERTEX;}
float hash(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float noise(vec3 x){
 vec3 i=floor(x);vec3 f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
  mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);
}
float fbm(vec3 p){float v=0.;float a=.5;for(int i=0;i<5;i++){v+=a*noise(p);p*=2.03;a*=.5;}return v;}
void fragment(){
 vec3 d=normalize(dir);
 float h=clamp(d.y,0.,1.);
 vec3 sky=mix(vec3(.028,.036,.048),vec3(.006,.009,.015),pow(h,.5));
 sky+=vec3(.10,.065,.035)*exp(-h*12.)*.9;
 vec3 g=d*260.;vec3 cell=floor(g);vec3 f=fract(g)-.5;
 float r=hash(cell);
 float star=step(.988,r)*smoothstep(.16,0.,length(f))*(.55+.45*sin(clock*1.7+r*90.));
 star*=smoothstep(.03,.3,h);
 vec2 flow=d.xz/(d.y+.25);
 float cloud=smoothstep(.42,.78,fbm(vec3(flow*1.6+vec2(clock*.006,clock*.002),clock*.004)));
 vec3 lit=vec3(.05,.052,.058)+vec3(.06,.04,.02)*exp(-h*5.);
 vec3 col=mix(sky+vec3(star)*1.4,lit,cloud*smoothstep(-.02,.15,d.y));
 // Lightning lights the cloud deck from inside.
 col+=vec3(.55,.6,.8)*flash*(.25+cloud*1.4)*smoothstep(-.05,.4,d.y);
 ALBEDO=col;
}
