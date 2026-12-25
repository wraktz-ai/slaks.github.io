'use strict';
/* Ending cinematics. The last pixel-art frame "becomes real": a raymarched 3D scene is drawn on an
   overlay canvas, starting at a few dozen pixels wide and sharpening to full resolution.
   Cory is always filmed from behind. */
const Cinema = (() => {
  const VS = 'attribute vec2 p; void main(){ gl_Position=vec4(p,0.,1.); }';
  const FS = `
precision highp float;
uniform vec2 uRes; uniform float uT, uEnding, uWing, uFade, uGlow, uRide, uFov, uCoryOn;
uniform vec3 uRo, uTa, uDragon, uHead, uCory, uSun;
uniform vec2 uYaw; // cos, sin of the dragon's heading
uniform sampler2D uTex; // baked: r scales, g rock, b cloth weave, a veins
uniform vec3 uFireO, uFireD; uniform float uFire, uDust, uSoul, uWet;
vec4 tex3(vec3 p, vec3 n, float k){ vec3 w=pow(abs(n),vec3(4.)); w/=w.x+w.y+w.z;
  return texture2D(uTex,p.yz*k)*w.x+texture2D(uTex,p.zx*k)*w.y+texture2D(uTex,p.xy*k)*w.z; }
// tilt the normal by the slope of one texture channel
vec3 bump(vec3 p, vec3 n, float k, vec4 ch, float amt){
  vec2 e=vec2(.6/(k*512.),0.); float c=dot(tex3(p,n,k),ch);
  vec3 g=vec3(dot(tex3(p+e.xyy,n,k),ch)-c, dot(tex3(p+e.yxy,n,k),ch)-c, dot(tex3(p+e.yyx,n,k),ch)-c);
  return normalize(n-(g-n*dot(g,n))*amt); }

float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float v=0., a=.5; for(int i=0;i<5;i++){ v+=a*noise(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return v; }

float terrain(vec2 p){
  float r=length(p);
  float summit=-.05+.12*noise(p*.9)+.05*noise(p*3.1);
  float ridge=1.-abs(fbm(p*.045+3.7)*2.-1.);
  float far=-22.+ridge*ridge*22.*smoothstep(12.,45.,r)+fbm(p*.2)*3.;
  return mix(summit, far, smoothstep(7.,15.,r+fbm(p*.3)*4.));
}

float smin(float a,float b,float k){ float h=clamp(.5+.5*(b-a)/k,0.,1.); return mix(b,a,h)-k*h*(1.-h); }
float capsule(vec3 p,vec3 a,vec3 b,float ra,float rb){ vec3 pa=p-a, ba=b-a; float h=clamp(dot(pa,ba)/dot(ba,ba),0.,1.); return length(pa-ba*h)-mix(ra,rb,h); }
float dot2(vec3 v){ return dot(v,v); }
float tri(vec3 p,vec3 a,vec3 b,vec3 c){
  vec3 ba=b-a,pa=p-a,cb=c-b,pb=p-b,ac=a-c,pc=p-c,n=cross(ba,ac);
  return sqrt((sign(dot(cross(ba,n),pa))+sign(dot(cross(cb,n),pb))+sign(dot(cross(ac,n),pc))<2.)
    ? min(min(dot2(ba*clamp(dot(ba,pa)/dot2(ba),0.,1.)-pa), dot2(cb*clamp(dot(cb,pb)/dot2(cb),0.,1.)-pb)), dot2(ac*clamp(dot(ac,pc)/dot2(ac),0.,1.)-pc))
    : dot(n,pa)*dot(n,pa)/dot2(n));
}
vec3 toLocal(vec3 p){ p-=uDragon; p.xz=vec2(uYaw.x*p.x-uYaw.y*p.z, uYaw.y*p.x+uYaw.x*p.z); return p; }

// dragon faces +z, feet at y=0. returns (distance, material)
vec2 dragon(vec3 w){
  vec3 p=toLocal(w);
  float bound=length(p-vec3(0,2.5,0))-8.;
  if(bound>.5) return vec2(bound,0.);
  vec3 m=vec3(abs(p.x),p.y,p.z);
  float body=capsule(p,vec3(0,2.0,-.9),vec3(0,2.5,.7),1.05,.95);
  vec3 h=uHead, neck=mix(vec3(0,2.8,1.1),h,.5)+vec3(0,.55,-.2);
  body=smin(body,capsule(p,vec3(0,2.6,.9),neck,.7,.4),.35);
  body=smin(body,capsule(p,neck,h+vec3(0,0,-.2),.4,.33),.2);
  body=smin(body,capsule(p,h+vec3(0,.05,-.2),h+vec3(0,-.02,.45),.46,.3),.15);
  body=smin(body,capsule(p,h+vec3(0,-.03,.4),h+vec3(0,-.1,1.15),.28,.19),.12);
  body=min(body,capsule(p,h+vec3(0,-.32,-.05),h+vec3(0,-.42,.95),.18,.1));
  vec3 mh=vec3(h.x+abs(p.x-h.x),p.y,p.z); // mirror about the head, which can loll to one side
  body=smin(body,capsule(mh,h+vec3(.3,.25,.5),h+vec3(.36,.24,-.05),.09,.07),.05);
  body=max(body,-(length(mh-(h+vec3(.11,0.,1.28)))-.07)); // nostrils
  float sw=sin(uT*.9)*.6;
  body=smin(body,capsule(p,vec3(0,1.9,-1.5),vec3(sw*.5,1.0,-3.2),.75,.4),.3);
  body=smin(body,capsule(p,vec3(sw*.5,1.0,-3.2),vec3(sw*1.4,.45,-4.8),.4,.2),.15);
  body=min(body,capsule(p,vec3(sw*1.4,.45,-4.8),vec3(sw*1.1,.5,-6.1),.2,.03));
  float tuck=uRide;
  body=smin(body,capsule(m,vec3(.75,2.0,-.8),vec3(1.25,mix(1.1,1.7,tuck),-.3-tuck*.8),.55,.28),.25);
  body=smin(body,capsule(m,vec3(1.25,mix(1.1,1.7,tuck),-.3-tuck*.8),vec3(1.2,mix(.2,1.2,tuck),mix(-.8,-1.8,tuck)),.26,.18),.1);
  body=smin(body,capsule(m,vec3(.7,2.3,.8),vec3(1.0,mix(1.1,1.8,tuck),1.2),.36,.2),.2);
  body=smin(body,capsule(m,vec3(1.0,mix(1.1,1.8,tuck),1.2),vec3(.9,mix(.18,1.5,tuck),mix(1.6,.7,tuck)),.2,.14),.1);
  vec2 res=vec2(body,1.);
  float horn=capsule(mh,h+vec3(.26,.28,-.1),h+vec3(.55,.75,-.7),.11,.05);
  horn=min(horn,capsule(mh,h+vec3(.55,.75,-.7),h+vec3(.5,1.0,-1.35),.05,.008));
  horn=min(horn,capsule(mh,h+vec3(.38,0,-.05),h+vec3(.75,.05,-.55),.07,.008));
  for(int i=0;i<5;i++){ float k=float(i)/4.; vec3 s=mix(vec3(0,3.45,.9),vec3(0,2.9,-1.3),k);
    horn=min(horn,capsule(p,s,s+vec3(0,.45,-.3),.12,.008)); }
  for(int i=0;i<3;i++){ vec3 f=vec3(.9+float(i-1)*.17,mix(.14,1.4,tuck),mix(1.65,.75,tuck));
    horn=min(horn,capsule(m,f,f+vec3(0,-.12,.3),.06,.008)); }
  for(int i=0;i<4;i++){ float z=.55+float(i)*.17;
    horn=min(horn,capsule(mh,h+vec3(.18-float(i)*.015,-.2,z),h+vec3(.19-float(i)*.015,-.36,z+.02),.035,.004)); }
  if(horn<res.x) res=vec2(horn,3.);
  float eye=length(mh-(h+vec3(.34,.12,.33)))-.085;
  if(eye<res.x) res=vec2(eye,4.);
  // wings: uWing = tip height; ground pose folds them behind
  vec3 S=vec3(.7,3.1,.2), E=vec3(2.8,3.9+uWing*1.1,-.3), T=vec3(6.2,3.6+uWing*3.2,-1.3);
  vec3 A=vec3(4.9,2.0+uWing*2.1,-2.3), B=vec3(3.0,1.9+uWing*1.0,-2.3), C=vec3(.8,2.0,-1.2);
  float bone=min(capsule(m,S,E,.2,.13), capsule(m,E,T,.13,.02));
  bone=min(bone,min(capsule(m,E,A,.07,.015), capsule(m,E,B,.07,.015)));
  if(bone<res.x) res=vec2(bone,1.);
  float mem=min(min(tri(m,E,T,A),tri(m,E,A,B)),min(tri(m,S,E,B),tri(m,S,B,C)))-.018;
  mem=max(mem, .95-length((m-(T+A)*.5-vec3(.15,-.35,-.55))));
  mem=max(mem, .85-length((m-(A+B)*.5-vec3(0,-.2,-.6))));
  mem=max(mem, .95-length((m-(B+C)*.5-vec3(0,-.2,-.72))));
  if(mem<res.x) res=vec2(mem,2.);
  return res;
}

// Cory from behind, one unit tall, sword only in the slay ending
vec2 cory(vec3 w){
  vec3 p=w-uCory;
  float bound=length(p-vec3(0,.55,0))-1.1;
  if(uCoryOn<.5 || bound>.3) return vec2(uCoryOn<.5?1e5:bound,0.);
  vec3 m=vec3(abs(p.x),p.y,p.z);
  float sit=uRide;
  float pants=smin(capsule(m,vec3(.09,.5,0),vec3(mix(.11,.3,sit),mix(.27,.38,sit),mix(.01,.22,sit)),.085,.065),
                   capsule(m,vec3(mix(.11,.3,sit),mix(.27,.38,sit),mix(.01,.22,sit)),vec3(mix(.12,.34,sit),mix(.05,.12,sit),mix(0.,.12,sit)),.065,.052),.04);
  vec2 res=vec2(pants,6.);
  float shoe=capsule(m,vec3(mix(.12,.34,sit),mix(.045,.12,sit),mix(-.02,.1,sit)),vec3(mix(.12,.34,sit),mix(.035,.11,sit),mix(.11,.22,sit)),.055,.048);
  if(shoe<res.x) res=vec2(shoe,9.);
  float shirt=smin(capsule(p,vec3(0,.53,0),vec3(0,.76,.01),.13,.165),capsule(m,vec3(0,.77,0),vec3(.17,.74,0),.085,.08),.06);
  shirt=smin(shirt,capsule(m,vec3(.19,.74,0),vec3(.245,.58,0),.068,.055),.03);
  shirt+=.006*sin(p.y*70.+p.x*25.)*smoothstep(.75,.55,p.y);
  if(shirt<res.x) res=vec2(shirt,5.);
  float collar=capsule(m,vec3(0,.855,-.055),vec3(.085,.83,.02),.028,.02);
  if(collar<res.x) res=vec2(collar,5.);
  float belt=capsule(m,vec3(0,.52,0),vec3(.075,.52,0),.135,.125); belt=max(belt,abs(p.y-.52)-.025);
  if(belt<res.x) res=vec2(belt,11.);
  float hand=length((m-vec3(.275,.365,.035))*vec3(1.2,.85,1.2))-.045;
  if(hand<res.x) res=vec2(hand,7.);
  float skin=min(capsule(m,vec3(.245,.57,0),vec3(.27,.4,.03),.045,.036), capsule(p,vec3(0,.84,0),vec3(0,.9,0),.055,.055));
  skin=smin(skin,length((p-vec3(0,.99,.005))*vec3(1.,.92,1.))-.122,.03);
  skin=min(skin,length(m-vec3(.122,.985,0))-.028);
  if(skin<res.x) res=vec2(skin,7.);
  if(uEnding>.5){
    float blade=capsule(p,vec3(.28,.38,.05),vec3(.62,.02,.12),.018,.006);
    if(blade<res.x) res=vec2(blade,8.);
  }
  return res;
}

float rock1(vec3 p, vec3 c, float r){ vec3 q=p-c; float d=length(q*vec3(1.,1.45,1.1))-r;
  if(d>.3) return d; return (d+(tex3(p,normalize(q),.35).g-.5)*r*.7)*.6; }
float rocks(vec3 p){
  float d=rock1(p,vec3(-3.6,.15,1.2),.85);
  d=min(d,rock1(p,vec3(3.9,.1,2.6),.55)); d=min(d,rock1(p,vec3(-2.2,0.,4.4),.3));
  d=min(d,rock1(p,vec3(4.8,.3,-2.4),1.15)); d=min(d,rock1(p,vec3(1.5,-.03,3.7),.17));
  d=min(d,rock1(p,vec3(-5.2,.35,-3.4),1.3)); return d; }
vec2 scene(vec3 p){
  vec2 d=dragon(p), c=cory(p);
  if(c.x<d.x) d=c;
  float g=min((p.y-terrain(p.xz))*.55,rocks(p));
  return g<d.x?vec2(g,10.):d;
}
vec3 normal(vec3 p, float e){
  vec2 k=vec2(1,-1);
  return normalize(k.xyy*scene(p+k.xyy*e).x+k.yyx*scene(p+k.yyx*e).x+k.yxy*scene(p+k.yxy*e).x+k.xxx*scene(p+k.xxx*e).x);
}
float shadow(vec3 ro, vec3 rd){
  float res=1., t=.06;
  for(int i=0;i<26;i++){ vec3 p=ro+rd*t; float h=min(min(dragon(p).x,cory(p).x),min((p.y-terrain(p.xz))*.8,rocks(p)));
    res=min(res,9.*h/t); t+=clamp(h,.06,.9); if(res<.01||t>14.) break; }
  return clamp(res,0.,1.);
}

vec3 sky(vec3 rd){
  float s=max(dot(rd,uSun),0.), y=max(rd.y,0.);
  vec3 col = uEnding<.5 ? mix(vec3(.8,.34,.13), vec3(.035,.09,.3), pow(y,.4))
                        : mix(vec3(.36,.2,.17), vec3(.025,.035,.07), pow(y,.4));
  vec3 sunC = uEnding<.5 ? vec3(1.,.74,.42) : vec3(.75,.82,1.);
  col+=sunC*(pow(s,8.)*.28+pow(s,90.)*.55+smoothstep(.9993,.9997,s)*(uEnding<.5?6.:2.2));
  if(rd.y>.0){
    vec2 uv=rd.xz/(rd.y+.12)*1.6+vec2(uT*.015,0.);
    float c=smoothstep(.46,.82,fbm(uv)+.15*fbm(uv*4.));
    vec3 cc=uEnding<.5? mix(vec3(.24,.13,.24),vec3(.95,.52,.28),pow(s,3.)+.1) : mix(vec3(.07,.06,.08),vec3(.42,.3,.27),pow(s,3.));
    col=mix(col,cc,c*smoothstep(0.,.12,rd.y)*.9);
  }
  if(uEnding>.5) col+=vec3(.55,.65,.9)*step(.9975,hash(floor(rd.xy*420.)))*smoothstep(.25,.6,rd.y)*.5;
  return col;
}

void main(){
  vec2 uv=(gl_FragCoord.xy*2.-uRes)/uRes.y;
  vec3 f=normalize(uTa-uRo), r=normalize(cross(f,vec3(0,1,0))), u=cross(r,f);
  vec3 rd=normalize(f*uFov+r*uv.x+u*uv.y);
  float t=.05, id=0.;
  for(int i=0;i<170;i++){
    vec2 h=scene(uRo+rd*t);
    if(h.x<.0012*t){ id=h.y; break; }
    t+=h.x;
    if(t>110.) break;
  }
  vec3 back=sky(rd), col=back;
  vec3 sunC = uEnding<.5 ? vec3(1.2,.72,.4) : vec3(.55,.66,1.0);
  if(id>0.){
    vec3 p=uRo+rd*t, n=normal(p,.002*t+.001), lp=toLocal(p);
    vec3 alb=vec3(.3); float rough=.6, spec=.1; vec3 emit=vec3(0);
    float near=smoothstep(45.,4.,t);
    if(id<1.5){ // overlapping scales
      vec4 tx=tex3(lp,n,.62);
      n=bump(lp,n,.62,vec4(1,0,0,0),2.2*near);
      n=bump(lp,n,2.3,vec4(1,0,0,0),.5*near);
      alb=mix(vec3(.3,.36,.48),vec3(.82,.78,.7),fbm(lp.xz*1.3+lp.y))*(.35+.75*tx.r)*(.8+.4*tx.g);
      if(n.y<-.3) alb=vec3(.6,.42,.24)*(.5+.6*smoothstep(.0,.25,abs(fract(lp.z*3.)-.5)));
      rough=.32-.1*uWet; spec=.55;
      emit=vec3(1.,.28,.03)*uGlow*smoothstep(1.7,.2,length(lp-vec3(0,2.2,.9)))*smoothstep(.45,.1,tx.r)*3.5;
    } else if(id<2.5){ // leathery membrane, branching veins, light through it
      vec4 tx=tex3(lp,n,.3);
      n=bump(lp,n,1.1,vec4(0,1,0,0),.7*near);
      alb=mix(vec3(.035,.05,.14),vec3(.14,.12,.22),tx.g)*(1.-tx.a*.6)*(.7+.6*tex3(lp,n,2.).b);
      emit=sunC*vec3(.22,.07,.08)*pow(max(dot(rd,uSun),0.),2.)*(1.-tx.a)*(.4+tx.g);
      rough=.45; spec=.25;
    } else if(id<3.5){ // ridged horn
      alb=mix(vec3(.3,.19,.07),vec3(.9,.74,.4),tex3(lp,n,.8).g)*(.7+.3*sin(length(lp.yz)*55.)); rough=.22; spec=.8; }
    else if(id<4.5){ alb=vec3(.01); float slit=smoothstep(.028,.012,abs(lp.x-sign(lp.x)*(uHead.x*sign(lp.x)+.34)));
      emit=(uEnding<.5?vec3(1.6,.95,.15):vec3(.6,.14,.08)*uGlow)*(1.-.0*slit); spec=1.5; rough=.03; }
    else if(id<5.5){ vec4 tx=tex3(p-uCory,n,3.2); n=bump(p-uCory,n,3.2,vec4(0,0,1,0),.6);
      alb=vec3(.46,.018,.026)*(.6+.8*tx.b)*(.8+.4*tex3(p-uCory,n,.9).g); rough=.8; spec=.05; }
    else if(id<6.5){ vec4 tx=tex3(p-uCory,n,4.5); n=bump(p-uCory,n,4.5,vec4(0,0,1,0),.8);
      alb=vec3(.035,.07,.17)*(.45+1.1*tx.b)*(.8+.5*tex3(p-uCory,n,1.3).g); rough=.75; spec=.07; }
    else if(id<7.5){ alb=vec3(.2,.09,.047)*(.9+.2*tex3(p-uCory,n,5.).g);
      if(p.y-uCory.y>1.02){ float hr=tex3(p-uCory,n,7.).b; alb=mix(alb,vec3(.01,.007,.005),smoothstep(.3,.6,hr)); n=bump(p-uCory,n,7.,vec4(0,0,1,0),1.2); }
      rough=.42; spec=.14; emit=vec3(.04,.006,.002)*pow(1.-max(dot(n,-rd),0.),2.); }
    else if(id<8.5){ alb=vec3(.5,.54,.6)*(.8+.4*tex3(p,n,6.).g); rough=.1; spec=2.; }
    else if(id<9.5){ alb=vec3(.7,.7,.72)*(.7+.5*tex3(p-uCory,n,6.).b); rough=.4; spec=.2; }
    else if(id>10.5){ alb=vec3(.06,.03,.015); rough=.35; spec=.35; }
    else { // cracked rock, gravel and snow
      vec4 tx=tex3(p,n,.16), fine=tex3(p,n,.9);
      alb=mix(vec3(.045,.036,.03),vec3(.27,.21,.16),tx.g)*(.55+.9*fine.g)*(1.-.55*tx.a);
      n=bump(p,n,.16,vec4(0,1,0,-.5),2.5*smoothstep(60.,6.,t));
      n=bump(p,n,.9,vec4(0,1,0,-.4),1.3*near);
      float snow=smoothstep(.55,.85,n.y+fine.g*.45-.28)*max(smoothstep(-13.,-7.,p.y)*smoothstep(9.,16.,length(p.xz)), smoothstep(.55,.75,tex3(p,n,.07).g)*.85);
      alb=mix(alb,vec3(.68,.73,.85),snow);
      rough=mix(.75,.3,snow*uWet); spec=.07+.3*snow*step(.82,hash(floor(p.xz*90.)));
    }
    float dif=max(dot(n,uSun),0.), sh=dif>0.?shadow(p+n*.02,uSun):0.;
    float ao=clamp(scene(p+n*.25).x/.25*.6+.4,0.,1.);
    vec3 amb=(uEnding<.5?vec3(.2,.24,.42):vec3(.09,.1,.17))*(.6+.4*n.y)+vec3(.1,.05,.03)*max(-n.y,0.);
    vec3 hal=normalize(uSun-rd);
    col=alb*(sunC*dif*sh*2.1+amb*ao*1.25);
    col+=alb*vec3(3.,1.,.25)*uFire*max(dot(n,normalize(uFireO-p)),0.)/(1.+.12*dot(uFireO-p,uFireO-p));
    col+=sunC*pow(max(dot(n,hal),0.),2./(rough*rough*rough+.002))*spec*sh;
    col+=sunC*pow(1.-max(dot(n,-rd),0.),3.)*max(dot(rd,uSun)+.35,0.)*.45*ao; // rim light
    col+=emit;
    float fog=1.-exp(-pow(t*.016,1.6));
    col=mix(col,sky(normalize(vec3(rd.x,.03,rd.z))),fog);
  }
  // sea of clouds far below the summit
  if(rd.y<0.){
    float tc=(-11.-uRo.y)/rd.y;
    if(tc>0. && (id==0. || tc<t)){
      vec2 q=(uRo+rd*tc).xz*.09+vec2(uT*.05,0.);
      float d=smoothstep(.3,.75,fbm(q)+.25*fbm(q*3.7));
      vec3 cc=uEnding<.5? mix(vec3(.2,.15,.32),vec3(.92,.52,.33),d*d) : mix(vec3(.04,.045,.075),vec3(.26,.24,.3),d*d);
      col=mix(col,mix(cc,back,smoothstep(40.,160.,tc)),smoothstep(.05,.6,d)*.96);
    }
  }
  float reach=id>0.?t:110.;
  if(uFire>.01){ // breath: a noisy cone of glowing gas
    vec3 mid=uFireO+uFireD*3.5, oc=uRo-mid; float bq=dot(oc,rd), disc=bq*bq-dot(oc,oc)+20.;
    if(disc>0.){
      float t0=max(-bq-sqrt(disc),0.), t1=min(-bq+sqrt(disc),reach), st=(t1-t0)/36., tr=1.; vec3 acc=vec3(0);
      float jit=hash(gl_FragCoord.xy);
      for(int i=0;i<36;i++){ if(t1<=t0) break;
        vec3 q=uRo+rd*(t0+st*(float(i)+jit))-uFireO; float h=dot(q,uFireD)/7.;
        if(h<0.||h>1.) continue;
        float rad=length(q-uFireD*h*7.), R=.12+h*1.7;
        vec3 w=q-uFireD*uT*9.;
        float nz=texture2D(uTex,w.xy*.11+w.z*.07).g*.65+texture2D(uTex,w.zy*.29-w.x*.13).g*.35;
        float d=smoothstep(R,R*.25,rad+(nz-.5)*R*2.6)*(1.-h*h)*uFire;
        if(d<=0.) continue;
        vec3 fc=mix(mix(vec3(4.,3.2,1.6),vec3(3.,1.05,.1),smoothstep(0.,.35,h)),vec3(.55,.05,.01),smoothstep(.45,1.,h));
        acc+=tr*fc*d*st*1.6; tr*=exp(-d*st*1.4);
      }
      col=col*tr+acc;
    }
  }
  if(uDust>0. && uDust<1. && rd.y<0.){ // billows of dust thrown out by the fall
    for(int i=4;i>=0;i--){ float fi=float(i), tp=(.08+fi*(.18+uDust*.25)-uRo.y)/rd.y;
      if(tp<=0. || tp>reach+.4) continue;
      vec2 q=(uRo+rd*tp).xz-vec2(uHead.x*.5,-1.); float ring=1.5+uDust*9.-fi*.35, d=length(q)-ring;
      float puff=texture2D(uTex,q*.13+fi*.21-normalize(q)*uDust*.35).g*.7+texture2D(uTex,q*.37-fi*.13).g*.3;
      float a=exp(-d*d*.7)*smoothstep(.42,.72,puff)*(1.-uDust)*(1.-fi*.13);
      col=mix(col,(uEnding<.5?vec3(.8,.55,.36):vec3(.3,.25,.26))*(.6+.7*puff),clamp(a,0.,.8)); }
  }
  if(uSoul>0.){ // the fire leaving the dragon, spiralling upward
    for(int i=0;i<38;i++){ float fi=float(i), k=fract(fi*.137+uT*(.045+.03*hash(vec2(fi,1.))));
      vec3 c=uDragon+vec3(sin(fi*2.4+uT*.6+k*5.)*(.5+k*2.2), 1.6+k*11., .6+cos(fi*1.7+uT*.5+k*4.)*(.5+k*2.));
      float along=dot(c-uRo,rd); if(along<0.||along>reach) continue;
      float d=length(uRo+rd*along-c);
      col+=vec3(1.6,.75,.25)*uSoul*(1.-k)*(.0009/(d*d+.0008)+.012/(d*d+.12)*.12);
    }
  }
  // embers, then ash or dust motes
  for(int i=0;i<3;i++){
    float fi=float(i);
    vec2 g=uv*(7.+fi*6.)+vec2(sin(uT*.5+fi)*.6, uEnding<.5? -uT*(.25+fi*.1) : uT*(.3+fi*.15));
    vec2 id2=floor(g); float h=hash(id2+fi*17.);
    float d=length(fract(g)-.5-vec2(sin(uT+h*9.),cos(uT*.7+h*7.))*.3);
    col+=(uEnding<.5?vec3(1.,.7,.35):vec3(.6,.5,.48))*step(.86,h)*smoothstep(.06+fi*.015,0.,d)*.5;
  }
  col*=uEnding<.5?.62:.85; // exposure
  col=col*(2.51*col+.03)/(col*(2.43*col+.59)+.14); // filmic tone map
  col=pow(clamp(col,0.,1.),vec3(1./2.2));
  gl_FragColor=vec4(col, id==0.?pow(max(dot(rd,uSun),0.),60.):0.); // alpha feeds the god rays
}`;

  const POST = `
precision mediump float;
uniform sampler2D uSrc; uniform vec2 uRes, uSunPos, uShake; uniform float uT, uFade, uFlash, uSunVis, uEnding;
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
void main(){
  vec2 uv=gl_FragCoord.xy/uRes*.97+.015+uShake, c=uv-.5;
  float ab=.0022+.01*uFlash;
  vec3 col=vec3(texture2D(uSrc,uv+c*ab).r, texture2D(uSrc,uv).g, texture2D(uSrc,uv-c*ab).b);
  vec2 px=vec2(uRes.y/uRes.x,1.);
  vec3 bloom=vec3(0);
  for(int i=0;i<32;i++){ float fi=float(i), a=fi*2.39996, r=sqrt(fi+.5)*.0075;
    vec3 s=texture2D(uSrc,uv+vec2(cos(a),sin(a))*px*r).rgb; bloom+=max(s-.66,0.)*(1.-fi/36.); }
  col+=bloom*.1;
  // shafts of light: march toward the sun, gathering unblocked sky
  vec2 d=(uSunPos-uv)/40.; vec2 q=uv+d*hash(gl_FragCoord.xy); float rays=0., w=1.;
  for(int i=0;i<40;i++){ q+=d; rays+=texture2D(uSrc,clamp(q,0.,1.)).a*w; w*=.955; }
  vec3 tint=uEnding<.5?vec3(1.,.66,.32):vec3(.55,.65,1.);
  col+=tint*rays*(uEnding<.5?.015:.035)*uSunVis;
  for(int i=1;i<5;i++){ float fi=float(i); vec2 g=.5+(.5-uSunPos)*(fi*.42-.35);
    float l=length((uv-g)/px);
    col+=tint.zxy*smoothstep(.02+.018*fi,0.,l)*.07*uSunVis*texture2D(uSrc,clamp(uSunPos,0.,1.)).a; }
  col+=tint*exp(-abs(uv.y-uSunPos.y)*90.)*exp(-abs(uv.x-uSunPos.x)*3.)*.1*uSunVis;
  col=mix(col,.78+.22*(1.-exp(-max(col-.78,0.)/.22)),step(.78,col)); // soft shoulder: highlights roll off
  col=clamp(col,0.,1.);
  col=mix(col,col*col*(3.-2.*col),.65); // contrast
  float lum=dot(col,vec3(.299,.587,.114));
  col*=mix(uEnding<.5?vec3(.9,.96,1.12):vec3(.86,.97,1.14), uEnding<.5?vec3(1.1,1.,.88):vec3(1.08,.98,.92), smoothstep(.15,.8,lum));
  col*=1.-.75*dot(c,c);
  col+=(hash(gl_FragCoord.xy+fract(uT)*91.)-.5)*.04;
  gl_FragColor=vec4(mix(col,vec3(1.),uFlash)*uFade,1.);
}`;

  // one tileable 512px texture: r overlapping scales, g rock/leather grain, b cloth weave, a cracks and veins
  function bakeTexture() {
    const N = 512, data = new Uint8Array(N * N * 4);
    const rnd = (x, y, k) => { const n = Math.sin(x * 127.1 + y * 311.7 + k * 74.7) * 43758.5453; return n - Math.floor(n); };
    const vnoise = (x, y, per, k) => {
      const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
      const at = (i, j) => rnd(((i % per) + per) % per, ((j % per) + per) % per, k);
      return lerp(lerp(at(xi, yi), at(xi + 1, yi), u), lerp(at(xi, yi + 1), at(xi + 1, yi + 1), u), v);
    };
    const fbmT = (x, y, base, k) => { let v = 0, a = 0.5; for (let o = 0; o < 6; o++) { const f = base << o; v += a * vnoise(x * f / N, y * f / N, f, k + o); a *= 0.55; } return v; };
    const cells = (x, y, n, k) => { // nearest and second nearest jittered point
      const gx = x * n / N, gy = y * n / N, cx = Math.floor(gx), cy = Math.floor(gy);
      let a = 9, b = 9, dy1 = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const px = ((cx + i) % n + n) % n, py = ((cy + j) % n + n) % n;
        const dx = cx + i + 0.15 + 0.7 * rnd(px, py, k) - gx, dy = cy + j + 0.15 + 0.7 * rnd(px, py, k + 1) - gy, d = Math.hypot(dx, dy);
        if (d < a) { b = a; a = d; dy1 = dy; } else if (d < b) b = d;
      }
      return [a, b, dy1];
    };
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = (y * N + x) * 4, sc = cells(x, y, 13, 3), edge = clamp((sc[1] - sc[0]) * 3.2, 0, 1);
      const scale = edge * clamp(0.75 - sc[2] * 0.6 - sc[0] * 0.25, 0.1, 1); // each scale rises toward its lower lip
      const wx = x + (fbmT(x, y, 8, 20) - 0.5) * 70, wy = y + (fbmT(x, y, 8, 40) - 0.5) * 70, cr = cells(wx, wy, 6, 9);
      const crack = clamp(1 - (cr[1] - cr[0]) * 9, 0, 1) + clamp(1 - Math.abs(fbmT(wx, wy, 6, 60) - 0.5) * 30, 0, 1) * 0.6;
      const weave = 0.5 + 0.22 * Math.sin(x * TAU / 8) * Math.sin(y * TAU / 8) + (vnoise(x / 2, y / 2, 256, 80) - 0.5) * 0.55;
      data[i] = scale * 255;
      data[i + 1] = clamp((fbmT(x, y, 6, 5) - 0.5) * 1.7 + 0.5, 0, 1) * 255;
      data[i + 2] = clamp(weave, 0, 1) * 255;
      data[i + 3] = clamp(crack, 0, 1) * 255;
    }
    return data;
  }

  const lines = {
    spared: [[4, 'The last flame goes out. The mountain holds its breath.'], [10, '"Three hundred years," said the dragon, "and no one had asked me to stop."'],
      [17, 'So Cory asked for a ride home instead.'], [25, 'Neither of them was alone after that.'], [31, 'ENDING I  -  THE SUNRISE']],
    slain: [[4, 'The great fire gutters, and the sky goes cold.'], [10, '"Remember me," said the dragon, "as something more than a fight."'],
      [17, 'Cory won. There was no one left to tell.'], [25, 'Some victories are very quiet.'], [31, 'ENDING II  -  THE ASH']]
  };
  const LENGTH = 37, REVEAL = 2.6; // seconds of pixel art before the world turns real

  let gl = null, prog, post, fbo, frameTex, fbw = 0, fbh = 0, loc = {}, ploc = {}, cue = 0, view, root, sub, hint, ending, start = 0, done = null, quality = 1, lastT = 0, slow = 0, raf = 0, flashed = false;
  const mix3 = (a, b, k) => a.map((v, i) => lerp(v, b[i], k));
  const ease = k => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };

  function setup() {
    if (root) return !!gl;
    root = document.createElement('div');
    root.style.cssText = 'position:fixed;display:none;pointer-events:none;overflow:hidden;z-index:5';
    view = document.createElement('canvas');
    view.style.cssText = 'width:100%;height:100%;display:block';
    sub = document.createElement('div');
    sub.style.cssText = 'position:absolute;left:6%;right:6%;bottom:3%;text-align:center;color:#f3ede2;font-family:Georgia,"Times New Roman",serif;text-shadow:0 2px 8px #000;transition:opacity 1s;opacity:0';
    hint = document.createElement('div');
    hint.textContent = 'X or right click to skip';
    hint.style.cssText = 'position:absolute;right:2%;top:3%;color:#fff9;font:12px Georgia,serif';
    const bars = [0, 1].map(i => { const d = document.createElement('div'); d.style.cssText = `position:absolute;left:0;right:0;height:11%;background:#000;${i ? 'bottom' : 'top'}:0`; return d; });
    root.append(view, ...bars, sub, hint);
    document.body.append(root);
    gl = view.getContext('webgl', { antialias: false, preserveDrawingBuffer: true });
    if (!gl) return false;
    const shader = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(s)); return null; }
      return s;
    };
    const vs = shader(gl.VERTEX_SHADER, VS);
    const link = src => {
      const fs = shader(gl.FRAGMENT_SHADER, src), pr = gl.createProgram();
      if (!vs || !fs) return null;
      gl.attachShader(pr, vs); gl.attachShader(pr, fs); gl.bindAttribLocation(pr, 0, 'p'); gl.linkProgram(pr);
      return gl.getProgramParameter(pr, gl.LINK_STATUS) ? pr : null;
    };
    prog = link(FS); post = link(POST);
    if (!prog || !post) { gl = null; return false; }
    const texture = (unit, wrap) => {
      const t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
      for (const [k, v] of [[gl.TEXTURE_WRAP_S, wrap], [gl.TEXTURE_WRAP_T, wrap], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      return t;
    };
    texture(0, gl.REPEAT);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 512, 512, 0, gl.RGBA, gl.UNSIGNED_BYTE, bakeTexture());
    frameTex = texture(1, gl.CLAMP_TO_EDGE);
    fbo = gl.createFramebuffer(); fbw = fbh = 0;
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    for (const n of ['uRes', 'uT', 'uEnding', 'uWing', 'uFade', 'uGlow', 'uRide', 'uFov', 'uCoryOn', 'uRo', 'uTa', 'uDragon', 'uHead', 'uCory', 'uSun', 'uYaw', 'uTex', 'uFireO', 'uFireD', 'uFire', 'uDust', 'uSoul', 'uWet']) loc[n] = gl.getUniformLocation(prog, n);
    for (const n of ['uSrc', 'uRes', 'uSunPos', 'uShake', 'uT', 'uFade', 'uFlash', 'uSunVis', 'uEnding']) ploc[n] = gl.getUniformLocation(post, n);
    view.addEventListener('webglcontextlost', () => { gl = null; });
    return true;
  }

  // camera and poses for time t (seconds since the reveal)
  function direct(t) {
    const S = { ride: 0, glow: 0, wing: 0, yaw: 0, dragon: [0, 0, -4], head: [0, 4.4, 2.6], cory: [0, 0.03, 2.4], fov: 1.9, sun: [0.25, 0.16, -1], fire: 0, aim: [0, 0.75, 0.66], dust: 0, soul: 0, shake: 0, flash: 0 };
    const pulse = (a, b, fade = 0.6) => Math.min(ease((t - a) / fade), ease((b - t) / fade));
    if (ending === 'spared') {
      if (t < 14) { // the dragon bows its head
        const k = ease((t - 5) / 6);
        S.head = mix3([0, 4.6, 2.5], [0, 1.45, 4.6], k);
        S.wing = lerp(0.35, -0.5, k) + Math.sin(t * 1.2) * 0.05;
        S.cory = [0.15, 0.03, 2.2];
        S.ro = mix3([4.6, 1.5, 8.6], [1.9, 1.35, 5.2], ease(t / 14));
        S.ta = mix3([0, 2.8, -1], [0, 1.7, 0], k);
      } else { // flight into the sunrise
        const u = t - 14, up = ease(u / 5);
        S.ride = 1;
        S.yaw = Math.PI; // heading toward the sun (-z)
        S.dragon = [Math.sin(u * 0.25) * 1.5, lerp(0, 4.5, up) + Math.sin(u * 2.4) * 0.25, -4 - u * 0.75];
        S.wing = Math.sin(u * 2.4) * 0.8;
        S.head = [0, 3.9, 3.0];
        S.cory = [S.dragon[0], S.dragon[1] + 3.05, S.dragon[2] - 0.15];
        const d = S.dragon, pull = ease((u - 6) / 10);
        S.ro = [d[0] + lerp(5.5, 2.5, pull), d[1] + lerp(3.6, 5.5, pull), d[2] + lerp(8.5, 17, pull)];
        S.ta = [d[0], d[1] + 3, d[2] - 2];
        S.sun = [0.1, 0.17, -1];
        S.fire = pulse(22.2, 25.4); // one joyful blast into the morning sky
        S.aim = [0.15, 0.55, 0.82];
        if (S.fire) { S.head = [0, 4.4, 2.8]; S.shake = S.fire * 0.004; }
      }
      S.dust = t > 14.2 && t < 17 ? (t - 14.2) / 2.8 : 0; // take-off
      S.flash = Math.max(0, 1 - Math.abs(t - 14) / 0.5) * 0.9;
    } else {
      const fall = ease((t - 4) / 7);
      S.sun = [-0.5, 0.35, -1];
      S.glow = 1 - ease((t - 8) / 12);
      S.head = mix3([0, 4.7, 2.2], [0.9, 1.3, 4.3], fall);
      S.dragon = [0, lerp(0, -0.85, fall), -4];
      S.wing = lerp(0.6, -1.1, fall);
      S.cory = [-0.9, 0.03, 2.6];
      S.fire = pulse(1.2, 4.6); // its last breath
      S.aim = [-0.1, 0.8, 0.6];
      S.dust = t > 10.2 && t < 14 ? (t - 10.2) / 3.8 : 0;
      S.soul = ease((t - 16) / 6);
      S.shake = S.fire * 0.004 + (t > 10.2 ? Math.max(0, 1 - (t - 10.2) / 1.6) * 0.022 : 0);
      S.flash = t > 10.2 ? Math.max(0, 1 - (t - 10.2) / 0.5) * 0.5 : 0;
      if (t < 14) { S.ro = mix3([-5.5, 1.2, 7.5], [-3.6, 1.0, 6.2], t / 14); S.ta = mix3([0, 3, -1], [0, 1.2, 0], fall); }
      else if (t < 23) { const k = ease((t - 14) / 9); S.ro = mix3([-1.9, 1.25, 5.0], [-1.55, 1.2, 4.3], k); S.ta = [-0.3, 0.75, 0]; S.fov = 2.2; }
      else { const k = ease((t - 23) / 12); S.ro = mix3([-2, 2.2, 7], [-7, 10, 17], k); S.ta = mix3([-0.4, 1, 0], [0, 0.5, -3], k); }
    }
    S.shake += t < 1.5 ? (1.5 - t) * 0.008 : 0;
    S.flash = Math.max(S.flash, 1 - t / 1.2);
    return S;
  }

  function size(t) {
    // the picture starts as huge pixels and sharpens over a few seconds
    const r = canvasRect(), full = Math.min(1600, Math.round(r.width * Math.min(devicePixelRatio || 1, 2))) * quality;
    const k = ease(t / 4.5);
    const w = Math.round(k >= 1 ? full : 40 * Math.pow(full / 40, k));
    const h = Math.round(w * r.height / r.width);
    if (view.width !== w || view.height !== h) { view.width = w; view.height = h; gl.viewport(0, 0, w, h); }
    view.style.imageRendering = k < 0.85 ? 'pixelated' : 'auto';
  }
  const canvasRect = () => cv.getBoundingClientRect();

  function render(t) {
    const S = direct(t), r = canvasRect();
    Object.assign(root.style, { display: 'block', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    size(t);
    const sl = Math.hypot(...S.sun), sun = S.sun.map(v => v / sl);
    const c = Math.cos(S.yaw), sn = Math.sin(S.yaw), turn = v => [c * v[0] + sn * v[2], v[1], -sn * v[0] + c * v[2]];
    const mouth = turn([S.head[0], S.head[1] - 0.2, S.head[2] + 1.25]).map((v, i) => v + S.dragon[i]);
    const al = Math.hypot(...S.aim), aim = turn(S.aim.map(v => v / al));
    if (fbw !== view.width || fbh !== view.height) {
      fbw = view.width; fbh = view.height;
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, frameTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, fbw, fbh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, frameTex, 0);
    }
    gl.useProgram(prog);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.uniform1i(loc.uTex, 0);
    gl.uniform3fv(loc.uFireO, mouth);
    gl.uniform3fv(loc.uFireD, aim);
    gl.uniform1f(loc.uFire, S.fire);
    gl.uniform1f(loc.uDust, S.dust);
    gl.uniform1f(loc.uSoul, S.soul);
    gl.uniform1f(loc.uWet, ending === 'slain' ? 1 : 0.3);
    gl.uniform2f(loc.uRes, view.width, view.height);
    gl.uniform1f(loc.uT, t);
    gl.uniform1f(loc.uEnding, ending === 'slain' ? 1 : 0);
    gl.uniform1f(loc.uWing, S.wing);
    gl.uniform1f(loc.uGlow, S.glow);
    gl.uniform1f(loc.uRide, S.ride);
    gl.uniform1f(loc.uFov, S.fov);
    gl.uniform1f(loc.uCoryOn, 1);
    gl.uniform3fv(loc.uRo, S.ro);
    gl.uniform3fv(loc.uTa, S.ta);
    gl.uniform3fv(loc.uDragon, S.dragon);
    gl.uniform3fv(loc.uHead, S.head);
    gl.uniform3fv(loc.uCory, S.cory);
    gl.uniform3fv(loc.uSun, sun);
    gl.uniform2f(loc.uYaw, Math.cos(S.yaw), Math.sin(S.yaw));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    // second pass: bloom, god rays, flare, grade
    const sub3 = (a, b) => a.map((v, i) => v - b[i]), dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = a => a.map(v => v / Math.hypot(...a));
    const fw = unit(sub3(S.ta, S.ro)), rt = unit([-fw[2], 0, fw[0]]), up = [rt[1] * fw[2] - rt[2] * fw[1], rt[2] * fw[0] - rt[0] * fw[2], rt[0] * fw[1] - rt[1] * fw[0]];
    const front = dot3(sun, fw), asp = view.width / view.height;
    const sx = front > 0.1 ? 0.5 + dot3(sun, rt) / front * S.fov / (2 * asp) : 0.5, sy = front > 0.1 ? 0.5 + dot3(sun, up) / front * S.fov / 2 : 2;
    gl.useProgram(post);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.uniform1i(ploc.uSrc, 1);
    gl.uniform2f(ploc.uRes, view.width, view.height);
    gl.uniform2f(ploc.uSunPos, sx, sy);
    gl.uniform2f(ploc.uShake, rand(-S.shake, S.shake), rand(-S.shake, S.shake));
    gl.uniform1f(ploc.uT, t);
    gl.uniform1f(ploc.uFade, ease((LENGTH - REVEAL - t) / 2.5));
    gl.uniform1f(ploc.uFlash, S.flash);
    gl.uniform1f(ploc.uSunVis, clamp((front - 0.3) * 2, 0, 1) * (sy < 1.25 ? 1 : 0));
    gl.uniform1f(ploc.uEnding, ending === 'slain' ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const line = [...lines[ending]].reverse().find(l => t >= l[0] && t < l[0] + 5.5);
    if (line) sub.textContent = line[1];
    sub.style.opacity = line ? 1 : 0;
    const title = line && line[1].startsWith('ENDING');
    sub.style.fontSize = Math.max(11, r.width / (title ? 24 : 40)) + 'px';
    sub.style.letterSpacing = title ? '0.2em' : 'normal';
    sub.style.bottom = title ? '45%' : '2.5%';
  }

  // [seconds after the reveal, effect]; wing beats are generated to match the flap animation
  const CUES = {
    spared: [[0, 'reveal'], [0.3, 'windOn'], [5, 'purr'], [8.5, 'purr'], [10.8, 'breathe'], [13.6, 'riser'], [14.1, 'wing'], [14.3, 'thud'],
      ...Array.from({ length: 8 }, (_, k) => [14 + 1.31 + k * 2.618, 'wing']), [18, 'shimmer'], [22, 'roar'], [22.3, 'blast'], [27, 'shimmer'], [31, 'title']],
    slain: [[0, 'reveal'], [0.3, 'windOn'], [1, 'roar'], [1.3, 'blast'], [4.6, 'groan'], [8, 'groan'], [10.2, 'crash'], [12.5, 'heart'], [14.2, 'heart'],
      [16.4, 'heart'], [19.4, 'heart'], [20, 'shimmer'], [23.5, 'sword'], [27, 'shimmer'], [31, 'title']]
  };
  for (const k in CUES) CUES[k].sort((a, b) => a[0] - b[0]);

  function loop(now) {
    if (!done) return;
    const t = (now - start) / 1000 - REVEAL;
    if (t >= LENGTH - REVEAL) return finish();
    if (t >= 0) {
      if (!flashed) { flashed = true; UI.flash = 1; Sound.play('phase'); Sound.music(ending === 'spared' ? 'sunrise' : 'ash'); }
      if (!gl) return finish(); // graphics context lost
      // drop resolution on slow devices so the camera keeps moving
      if (t > 5 && now - lastT > 55) slow++; else slow = 0;
      if (slow > 8 && quality > 0.45) { quality *= 0.75; slow = 0; }
      render(t);
      for (const list = CUES[ending]; cue < list.length && list[cue][0] <= t; cue++) if (t - list[cue][0] < 1) Sound.cine(list[cue][1]);
    }
    lastT = now;
    raf = requestAnimationFrame(loop);
  }

  function finish() {
    if (!done) return;
    const cb = done; done = null;
    cancelAnimationFrame(raf);
    Sound.cine('stop');
    root.style.display = 'none';
    cb();
  }

  return {
    // returns false when this device cannot draw it, so the caller can go straight to the results
    play(which, then) {
      if (!setup()) return false;
      ending = which; done = then; flashed = false; quality = 1; slow = 0; cue = 0;
      Sound.cine('riser');
      start = performance.now();
      Sound.music(null);
      raf = requestAnimationFrame(loop);
      return true;
    },
    skip: finish,
    // jump to a moment (used for testing)
    seek(t) { start = performance.now() - (t + REVEAL) * 1000; },
    get playing() { return !!done; }
  };
})();
