// Features are drawn on the deformed head using the original surface coordinates
// (millimetres). The fitted _paint mask keeps the ink behind the fringe.
export const faceInk = `
uniform vec4 expression; // smile, open, intent, surprise
uniform vec4 eyes;       // gaze, left and right lid
float edge(float d, float aa) { return 1. - smoothstep(-aa,aa,d); }
float spot(vec2 p, float r, float aa) { return edge(length(p)-r,aa); }
float stroke(vec2 p, vec2 a, vec2 b, float w, float aa){
  vec2 q=b-a;
  float u=clamp(dot(p-a,q)/dot(q,q),0.,1.);
  return edge(length(p-a-u*q)-w*(1.-u),aa);
}
vec3 portraitInk(vec3 base,vec3 p,float aa) {
  float joy=expression.x, openM=expression.y, focus=expression.z, awe=expression.w;
  #if SWALLOWTAIL
    vec2 lip=vec2(-5.6,1405.5);
    float side=p.x<lip.x?-1.:1.;
    vec2 e=side<0.?vec2(-47.,1468.):vec2(35.2,1468.6);
    float span=21.7, iris=12.5, height=15.8, brow=28.;
    vec3 skin=vec3(1.,.586,.413);
  #else
    vec2 lip=vec2(-3.,1484.);
    float side=p.x<lip.x?-1.:1.;
    vec2 e=side<0.?vec2(-43.,1535.5):vec2(37.,1541.6);
    float span=20.2, iris=10.2, height=10.9, brow=21.5;
    vec3 skin=vec3(.987,.531,.363);
  #endif
  vec2 v=p.xy-e;
  v.x*=side;
  vec2 m=p.xy-lip;
  // Warm the cheek on a smile, keep the small nose and the natural jaw shadow.
  float blush=exp(-dot((v-vec2(6.,-23.))/vec2(21.,10.),(v-vec2(6.,-23.))/vec2(21.,10.)));
  float eyePatch=edge(length((v-vec2(0.,9.))/vec2(35.,41.))-.96,.15);
  float lipPatch=edge(length(m/vec2(32.,20.))-.96,.21);
  float nose=edge(length((m-vec2(0.,28.))/vec2(10.,12.))-.9,.31);
  skin*=1.-vec3(.035,.13,.14)*smoothstep(15.,37.,v.y);
  vec3 b=mix(base,skin,max(eyePatch,lipPatch)*(1.-.87*nose));
  b=mix(b,vec3(1.,.258,.198),blush*(.28+.53*joy+.18*awe));
  vec3 ink=vec3(.043,.012,.024);
  float lid=side<0.?eyes.z:eyes.w;
  float u=v.x/span;
  float k=clamp(1.-u*u,0.,1.);
  float arc=pow(k,.67);
  float bias=1.55*u;
  #if !SWALLOWTAIL
    bias=(side>0.?4.:2.2)*u;
  #endif
  float opening=height*(1.-.32*focus-.12*joy+.17*awe);
  float upper=(opening*(1.+.05*u)+focus*6.*u)*arc;
  float lower=-height*(.86-.27*joy-.16*focus+.08*awe)*arc;
  float closed=mix(-5.,5.8,smoothstep(.36,.85,joy))*k;
  float top=mix(upper,closed,lid);
  float low=mix(lower,closed,lid);
  float y=v.y-bias;
  float mask=edge(max(max(y-top,low-y),abs(v.x)-span),aa)*(1.-smoothstep(.89,1.,lid));
  vec3 white=mix(vec3(.59,.50,.64),vec3(1.,.968,.923),smoothstep(1.,8.,top-y));
  // Deep violet limbal ring and an amber falling star at the bottom of each iris.
  vec2 pupil=vec2((v.x+3.5)*side,y+1.)-eyes.xy;
  pupil.y*=.83;
  float radius=iris*(1.-.09*awe);
  float r=length(pupil)/radius;
  float down=(1.-smoothstep(-.91,.46,pupil.y/radius));
  vec3 tint=dot(dyes[1],dyes[1])>.0001 ? dyes[1] : vec3(.91,.409,.063);
  vec3 colour=mix(vec3(.03,.035,.099),tint*1.29,down*down);
  colour+=vec3(.31,.265,.123)*down*edge(abs(r-.735)-.095,aa/radius);
  colour=mix(ink,colour,edge(r-.87,aa/radius));
  colour=mix(colour,vec3(.027,.012,.042),spot((pupil-vec2(0.,1.6))*vec2(1.21,.88),radius*.515,aa));
  colour+=vec3(.21,.35,.47)*spot(pupil-vec2(-4.1,3.9),4.5,2.8);
  colour=mix(colour,vec3(1.74,1.69,1.51),max(spot(pupil-vec2(-4.3,4.6),2.75,aa),spot(pupil+vec2(-5.,3.3),1.36,aa)));
  colour+=vec3(.94,.77,.34)*spot(pupil-vec2(.05,-.68*radius),1.41,aa);
  b=mix(b,mix(white,colour,edge((r-1.)*radius,aa)),mask);
  float lash=edge(abs(y-top-.65)-(1.05+1.16*arc+.44*focus),aa)*edge(abs(v.x)-span-.37,aa);
  float corner=(1.-lid)*1.7;
  #if SWALLOWTAIL
  lash=max(lash,stroke(vec2(v.x,y),vec2(span-1.,corner),vec2(span+6.7,corner+5.2),2.06,aa));
    lash=max(lash,stroke(vec2(v.x,y),vec2(span-3.,top*.6+2.5),vec2(span+1.8,top*.6+8.),1.39,aa));
  #endif
  float waterline=edge(abs(y-low)-.57,aa)*edge(abs(u)-.944,aa/span);
  b=mix(b,vec3(.26,.079,.064),waterline*(1.-lid)*.53);
  b=mix(b,ink,lash);
  // The inner brow drops as the scout concentrates.
  float browLine=brow+6.9*awe-5.9*focus+1.4*joy+2.*awe*side-(5.2+focus)*u*u+(2.+6.*focus-5.*awe)*u;
  float arch=edge(abs(v.y-browLine)-(1.6-.76*u),aa)*edge(abs(u+.03)-.94,aa/span);
  b=mix(b,mix(ink,vec3(.3,.092,.041),.48),arch);
  // Arc width, corners and lower lip can vary independently of the jaw key.
  float width=15.7+7.8*joy-6.9*awe-2.5*focus;
  float x=m.x/width;
  float q=clamp(1.-x*x,0.,1.);
  float line=(3.+4.7*joy-4.7*focus-3.*awe)*x*x+1.35*x*(1.-awe)+1.3*joy;
  float roof=line+openM*(5.+4.*joy)*q;
  float floorY=line-openM*(9.+5.*joy)*pow(q,.74);
  float mouth=edge(max(max(m.y-roof,floorY-m.y)-.92,abs(m.x)-width),aa);
  vec3 interior=mix(vec3(.13,.023,.029),vec3(.39,.055,.074),openM);
  interior=mix(interior,vec3(.98,.255,.24),edge(length((m+vec2(0.,12.))*vec2(.60,1.))-9.,aa)*openM);
  interior=mix(interior,vec3(1.,.92,.81),edge(roof-m.y-2.55,aa)*joy*openM);
  b=mix(b,interior,mouth);
  b=mix(b,vec3(.91,.215,.133),.26*edge(abs(m.y-floorY+2.8)-.94,aa)*edge(abs(x)-.47,.21));
  return b;
}
`;
