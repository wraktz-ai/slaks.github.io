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
  if(shirt<res.x) res=vec2(shirt,5.);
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

vec2 scene(vec3 p){
  vec2 d=dragon(p), c=cory(p);
  if(c.x<d.x) d=c;
  float g=(p.y-terrain(p.xz))*.55;
  return g<d.x?vec2(g,10.):d;
}
vec3 normal(vec3 p, float e){
  vec2 k=vec2(1,-1);
  return normalize(k.xyy*scene(p+k.xyy*e).x+k.yyx*scene(p+k.yyx*e).x+k.yxy*scene(p+k.yxy*e).x+k.xxx*scene(p+k.xxx*e).x);
}
float shadow(vec3 ro, vec3 rd){
  float res=1., t=.06;
  for(int i=0;i<26;i++){ vec3 p=ro+rd*t; float h=min(min(dragon(p).x,cory(p).x),(p.y-terrain(p.xz))*.8);
    res=min(res,9.*h/t); t+=clamp(h,.06,.9); if(res<.01||t>14.) break; }
  return clamp(res,0.,1.);
}

vec3 sky(vec3 rd){
  float s=max(dot(rd,uSun),0.), y=max(rd.y,0.);
  vec3 col = uEnding<.5 ? mix(vec3(1.0,.52,.24), vec3(.09,.2,.48), pow(y,.42))
                        : mix(vec3(.36,.2,.17), vec3(.025,.035,.07), pow(y,.4));
  vec3 sunC = uEnding<.5 ? vec3(1.,.74,.42) : vec3(.75,.82,1.);
  col+=sunC*(pow(s,8.)*.28+pow(s,90.)*.55+smoothstep(.9993,.9997,s)*(uEnding<.5?6.:2.2));
  if(rd.y>.0){
    vec2 uv=rd.xz/(rd.y+.12)*1.6+vec2(uT*.015,0.);
    float c=smoothstep(.46,.82,fbm(uv)+.15*fbm(uv*4.));
    vec3 cc=uEnding<.5? mix(vec3(.5,.3,.42),vec3(1.,.72,.5),pow(s,3.)+.15) : mix(vec3(.07,.06,.08),vec3(.42,.3,.27),pow(s,3.));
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
  vec3 sunC = uEnding<.5 ? vec3(1.3,.84,.52) : vec3(.55,.66,1.0);
  if(id>0.){
    vec3 p=uRo+rd*t, n=normal(p,.002*t+.001), lp=toLocal(p);
    vec3 alb=vec3(.3); float rough=.6, spec=.1; vec3 emit=vec3(0);
    if(id<1.5){ // scales
      vec3 q=lp*7.; q.x+=step(1.,mod(q.z,2.))*.5; q.y+=step(1.,mod(q.z+1.,2.))*.5;
      float cell=length(fract(q)-.5), grain=noise(lp.xy*19.+lp.z*11.);
      n=normalize(n+(vec3(noise(q.yz),noise(q.zx+7.),noise(q.xy+13.))-.5)*.4);
      alb=mix(vec3(.45,.5,.6),vec3(.78,.76,.71),fbm(lp.xz*1.7+lp.y))*(.72+.28*smoothstep(.75,.35,cell))*(.85+.3*grain);
      if(n.y<-.35) alb=mix(alb,vec3(.62,.46,.3),.7);
      rough=.35; spec=.45;
      emit=vec3(1.,.3,.05)*uGlow*smoothstep(1.3,.2,length(lp-vec3(0,2.2,.9)))*smoothstep(.55,.75,noise(lp.zy*5.+uT*.6))*2.;
    } else if(id<2.5){ // wing membrane with veins and light through it
      float vein=smoothstep(.04,.0,abs(noise(lp.xz*2.6+lp.y)-.5));
      alb=mix(vec3(.05,.08,.22),vec3(.13,.13,.27),fbm(lp.xz*2.))*(1.-vein*.45)*(.8+.4*noise(lp.xz*17.));
      emit=sunC*vec3(.3,.11,.14)*pow(max(dot(rd,uSun),0.),2.)*(1.-vein*.7)*.45;
      rough=.5; spec=.2;
    } else if(id<3.5){ alb=mix(vec3(.55,.4,.16),vec3(.93,.76,.38),noise(vec2(lp.z*14.,lp.x*3.))); rough=.25; spec=.7; }
    else if(id<4.5){ alb=vec3(.02); emit=(uEnding<.5?vec3(1.3,.8,.2):vec3(.5,.12,.08))*(1.+.2*sin(uT*3.))*(uEnding<.5?1.:uGlow); spec=1.; rough=.05; }
    else if(id<5.5){ alb=vec3(.5,.022,.03)*(.8+.3*noise(p.xy*220.))*(.85+.3*fbm(p.xy*14.+p.z*9.)); rough=.85; spec=.04; }
    else if(id<6.5){ alb=vec3(.04,.075,.17)*(.8+.4*noise(p.xy*260.)); rough=.85; spec=.04; }
    else if(id<7.5){ alb=vec3(.19,.085,.045); if(p.y-uCory.y>1.02) alb=mix(alb,vec3(.012,.008,.006),.75*step(.3,hash(floor(p.xz*420.+p.y*200.)))); rough=.45; spec=.12; }
    else if(id<8.5){ alb=vec3(.55,.58,.62); rough=.12; spec=1.4; }
    else if(id<9.5){ alb=vec3(.7,.7,.72); rough=.4; spec=.2; }
    else { // rock, moss and snow
      float g=fbm(p.xz*1.3), crack=fbm(p.xz*6.);
      alb=mix(vec3(.07,.058,.05),vec3(.2,.17,.14),g)*(.7+.6*crack);
      float snow=smoothstep(.55,.8,n.y+fbm(p.xz*.5)*.3-.15)*smoothstep(-13.,-7.,p.y)*smoothstep(9.,16.,length(p.xz));
      alb=mix(alb,vec3(.7,.74,.82),snow);
      n=normalize(n+vec3(fbm(p.xz*9.)-.5,0.,fbm(p.zx*9.+4.)-.5)*.6*smoothstep(30.,3.,t));
      rough=.8; spec=.06;
    }
    float dif=max(dot(n,uSun),0.), sh=dif>0.?shadow(p+n*.02,uSun):0.;
    float ao=clamp(scene(p+n*.25).x/.25*.6+.4,0.,1.);
    vec3 amb=(uEnding<.5?vec3(.2,.24,.42):vec3(.09,.1,.17))*(.6+.4*n.y)+vec3(.1,.05,.03)*max(-n.y,0.);
    vec3 hal=normalize(uSun-rd);
    col=alb*(sunC*dif*sh*1.5+amb*ao*1.6);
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
      vec3 cc=uEnding<.5? mix(vec3(.42,.34,.55),vec3(1.25,.8,.55),d*d) : mix(vec3(.04,.045,.075),vec3(.26,.24,.3),d*d);
      col=mix(col,mix(cc,back,smoothstep(40.,160.,tc)),smoothstep(.05,.6,d)*.96);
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
  col=col*(2.51*col+.03)/(col*(2.43*col+.59)+.14); // filmic tone map
  col=pow(clamp(col,0.,1.),vec3(1./2.2));
  col*=1.-.22*dot(uv*.55,uv*.55);
  col+=(hash(gl_FragCoord.xy+fract(uT)*91.)-.5)*.035;
  gl_FragColor=vec4(col*uFade,1.);
}`;

  const lines = {
    spared: [[4, 'The last flame goes out. The mountain holds its breath.'], [10, '"Three hundred years," said the dragon, "and no one had asked me to stop."'],
      [17, 'So Cory asked for a ride home instead.'], [25, 'Neither of them was alone after that.'], [31, 'ENDING I  -  THE SUNRISE']],
    slain: [[4, 'The great fire gutters, and the sky goes cold.'], [10, '"Remember me," said the dragon, "as something more than a fight."'],
      [17, 'Cory won. There was no one left to tell.'], [25, 'Some victories are very quiet.'], [31, 'ENDING II  -  THE ASH']]
  };
  const LENGTH = 37, REVEAL = 2.6; // seconds of pixel art before the world turns real

  let gl = null, prog, loc = {}, view, root, sub, hint, ending, start = 0, done = null, quality = 1, lastT = 0, slow = 0, raf = 0, flashed = false;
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
    hint.textContent = 'X to skip';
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
    const vs = shader(gl.VERTEX_SHADER, VS), fs = shader(gl.FRAGMENT_SHADER, FS);
    prog = gl.createProgram();
    if (vs && fs) { gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog); }
    if (!vs || !fs || !gl.getProgramParameter(prog, gl.LINK_STATUS)) { gl = null; return false; }
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    for (const n of ['uRes', 'uT', 'uEnding', 'uWing', 'uFade', 'uGlow', 'uRide', 'uFov', 'uCoryOn', 'uRo', 'uTa', 'uDragon', 'uHead', 'uCory', 'uSun', 'uYaw']) loc[n] = gl.getUniformLocation(prog, n);
    view.addEventListener('webglcontextlost', () => { gl = null; });
    return true;
  }

  // camera and poses for time t (seconds since the reveal)
  function direct(t) {
    const S = { ride: 0, glow: 0, wing: 0, yaw: 0, dragon: [0, 0, -4], head: [0, 4.4, 2.6], cory: [0, 0.03, 2.4], fov: 1.9, sun: [0.25, 0.16, -1] };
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
        S.sun = [0.1, 0.2, -1];
      }
    } else {
      const fall = ease((t - 4) / 7);
      S.sun = [-0.5, 0.35, -1];
      S.glow = 1 - ease((t - 8) / 12);
      S.head = mix3([0, 4.7, 2.2], [0.9, 1.3, 4.3], fall);
      S.dragon = [0, lerp(0, -0.85, fall), -4];
      S.wing = lerp(0.6, -1.1, fall);
      S.cory = [-0.9, 0.03, 2.6];
      if (t < 14) { S.ro = mix3([-5.5, 1.2, 7.5], [-3.6, 1.0, 6.2], t / 14); S.ta = mix3([0, 3, -1], [0, 1.2, 0], fall); }
      else if (t < 23) { const k = ease((t - 14) / 9); S.ro = mix3([-1.9, 1.25, 5.0], [-1.55, 1.2, 4.3], k); S.ta = [-0.3, 0.75, 0]; S.fov = 2.2; }
      else { const k = ease((t - 23) / 12); S.ro = mix3([-2, 2.2, 7], [-7, 10, 17], k); S.ta = mix3([-0.4, 1, 0], [0, 0.5, -3], k); }
    }
    return S;
  }

  function size(t) {
    // the picture starts as huge pixels and sharpens over a few seconds
    const r = canvasRect(), full = Math.min(1280, Math.round(r.width * Math.min(devicePixelRatio || 1, 2))) * quality;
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
    const sl = Math.hypot(...S.sun);
    gl.uniform2f(loc.uRes, view.width, view.height);
    gl.uniform1f(loc.uT, t);
    gl.uniform1f(loc.uEnding, ending === 'slain' ? 1 : 0);
    gl.uniform1f(loc.uWing, S.wing);
    gl.uniform1f(loc.uGlow, S.glow);
    gl.uniform1f(loc.uRide, S.ride);
    gl.uniform1f(loc.uFov, S.fov);
    gl.uniform1f(loc.uCoryOn, 1);
    gl.uniform1f(loc.uFade, ease((LENGTH - REVEAL - t) / 2.5));
    gl.uniform3fv(loc.uRo, S.ro);
    gl.uniform3fv(loc.uTa, S.ta);
    gl.uniform3fv(loc.uDragon, S.dragon);
    gl.uniform3fv(loc.uHead, S.head);
    gl.uniform3fv(loc.uCory, S.cory);
    gl.uniform3fv(loc.uSun, S.sun.map(v => v / sl));
    gl.uniform2f(loc.uYaw, Math.cos(S.yaw), Math.sin(S.yaw));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const line = [...lines[ending]].reverse().find(l => t >= l[0] && t < l[0] + 5.5);
    if (line) sub.textContent = line[1];
    sub.style.opacity = line ? 1 : 0;
    const title = line && line[1].startsWith('ENDING');
    sub.style.fontSize = Math.max(11, r.width / (title ? 24 : 40)) + 'px';
    sub.style.letterSpacing = title ? '0.2em' : 'normal';
    sub.style.bottom = title ? '45%' : '2.5%';
  }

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
    }
    lastT = now;
    raf = requestAnimationFrame(loop);
  }

  function finish() {
    if (!done) return;
    const cb = done; done = null;
    cancelAnimationFrame(raf);
    root.style.display = 'none';
    cb();
  }

  return {
    // returns false when this device cannot draw it, so the caller can go straight to the results
    play(which, then) {
      if (!setup()) return false;
      ending = which; done = then; flashed = false; quality = 1; slow = 0;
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
