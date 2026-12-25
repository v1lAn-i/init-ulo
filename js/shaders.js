// GLSL shared by every pass. All geometry is drawn relative to the camera, so a 26 km map keeps millimetre precision.
export const LIGHT = `
uniform vec3 uSun,uSunC,uSky,uHor,uGnd,uCam;uniform vec4 uFog;uniform float uTime;uniform mat4 uM0,uM1;
#ifdef RAWSH
uniform highp sampler2D uS0,uS1;
float SH(highp sampler2D s,vec3 p){vec2 n=vec2(textureSize(s,0)),q=p.xy*n-.5,f=fract(q);ivec2 i=ivec2(floor(q)),m=ivec2(n)-1;vec4 d=vec4(texelFetch(s,clamp(i,ivec2(0),m),0).r,texelFetch(s,clamp(i+ivec2(1,0),ivec2(0),m),0).r,texelFetch(s,clamp(i+ivec2(0,1),ivec2(0),m),0).r,texelFetch(s,clamp(i+1,ivec2(0),m),0).r),k=step(vec4(p.z),d);return mix(mix(k.x,k.y,f.x),mix(k.z,k.w,f.x),f.y);}
#else
uniform highp sampler2DShadow uS0,uS1;
#define SH texture
#endif
uniform samplerCube uEnv;uniform vec4 uShK;uniform float uShN;uniform vec4 uPl;uniform vec3 uPlC;vec3 gW;
vec3 plight(vec3 n){vec3 l=uPl.xyz-gW;float q=dot(l,l);if(q>=uPl.w*uPl.w)return vec3(0.);q=sqrt(q);float a=1.-q/uPl.w;return uPlC*a*a*(.25+.75*max(dot(n,l)/max(q,.01),0.));}
float shadow(vec3 w,vec3 n){gW=w;float nl=clamp(dot(n,uSun),0.,1.);vec3 o=w+n*(.035+.05*(1.-nl))*uShN;vec4 p=uM0*vec4(o,1.);vec2 e=abs(p.xy-.5);
 if(max(e.x,e.y)<.485&&p.z<1.){float z=p.z-uShK.y,t=uShK.x;
#ifdef PCF9
  float s=0.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++)s+=SH(uS0,vec3(p.xy+vec2(x,y)*t*1.15,z));s/=9.;
#else
  float s=(SH(uS0,vec3(p.xy+vec2(-.6,-.35)*t,z))+SH(uS0,vec3(p.xy+vec2(.6,-.35)*t,z))+SH(uS0,vec3(p.xy+vec2(0.,.7)*t,z)))/3.;
#endif
  return mix(s,1.,smoothstep(.45,.485,max(e.x,e.y))*0.);}
 vec3 o1=w+n*.45;p=uM1*vec4(o1,1.);e=abs(p.xy-.5);if(max(e.x,e.y)<.495&&p.z<1.){float t=uShK.z,z=p.z-uShK.w;float s=.25*(SH(uS1,vec3(p.xy+vec2(-.5,-.5)*t,z))+SH(uS1,vec3(p.xy+vec2(.5,-.5)*t,z))+SH(uS1,vec3(p.xy+vec2(-.5,.5)*t,z))+SH(uS1,vec3(p.xy+vec2(.5,.5)*t,z)));return mix(s,1.,smoothstep(.42,.495,max(e.x,e.y)));}
 return 1.;}
vec3 ambient(vec3 n){float u=n.y*.5+.5;return mix(mix(uGnd,uHor,smoothstep(0.,.55,u)),uSky,smoothstep(.45,1.,u));}
vec3 shade(vec3 alb,vec3 n,vec3 v,float ro,float me,float ao,float sh){float nl=max(dot(n,uSun),0.),nv=max(dot(n,v),.03);vec3 h=normalize(uSun+v);float nh=max(dot(n,h),0.),vh=max(dot(v,h),0.),a=ro*ro,a2=max(a*a,.0004),d=nh*nh*(a2-1.)+1.,D=a2/(d*d),k=(ro+1.)*(ro+1.)/8.,G=.25/((nl*(1.-k)+k)*(nv*(1.-k)+k));
 vec3 F0=mix(vec3(.04),alb,me),F=F0+(1.-F0)*pow(1.-vh,5.),kd=alb*(1.-me);vec3 R=reflect(-v,n);vec3 e=textureLod(uEnv,R,ro*6.).rgb;vec3 Fe=F0+(max(vec3(1.-ro),F0)-F0)*pow(1.-nv,5.);
 return (kd+min(D*G,24.)*F)*uSunC*nl*sh+kd*(ambient(n)*ao+plight(n))+e*Fe*ao*mix(.45,1.,sh);}
vec3 fog(vec3 c,vec3 w){float d=length(w);vec3 r=w/max(d,.001);float f=1.-exp(-pow(d*uFog.w,1.25));float s=pow(max(dot(r,uSun)*.5+.5,0.),6.);vec3 fc=mix(uFog.rgb,uSunC*.36,s*.35);return mix(c,fc,f);}
float hz(vec3 w){float d=length(w);return 1.-smoothstep(110.,420.,d)*smoothstep(9.,1.,w.y+uCam.y);}
float hash12(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
`;
export const WORLD_VS = `
layout(location=0) in vec4 aP;layout(location=1) in vec4 aN;layout(location=2) in vec2 aT;layout(location=3) in vec4 aC;uniform mat4 uVP;uniform vec3 uOff;uniform float uUV;
out vec3 vW,vN;out vec2 vT;out vec4 vC;flat out float vL;
void main(){vW=aP.xyz/128.+uOff;vN=aN.xyz;vT=aT*uUV;vC=aC;vL=aP.w;gl_Position=uVP*vec4(vW,1.);}`;
export const WORLD_FS = LIGHT + `
in vec3 vW,vN;in vec2 vT;in vec4 vC;flat in float vL;uniform sampler2DArray uA,uN;uniform sampler2D uNz;uniform vec2 uOrg;layout(location=0) out vec4 o;
void main(){float L=vL;
 if(L>39.5){float q0=L-40.,g=floor(q0/3.),k=q0-g*3.,t=fract(uTime/26.+g*.5)*26.,on=k<.5?step(13.,t):k<1.5?step(10.5,t)*step(t,13.):step(t,10.5);o=vec4(fog(vC.rgb*vC.rgb*(on>.5?5.5:.07),vW),1.);return;}   // traffic light: green, yellow, red
 vec4 a=texture(uA,vec3(vT,L)),q=texture(uN,vec3(vT,L));vec3 N=normalize(vN);float hl=length(N.xz);vec3 T=hl>.1?vec3(N.z,0.,-N.x)/hl:vec3(1.,0.,0.),B=cross(N,T);float d=length(vW);
 vec2 nm=(q.xy*2.-1.)*clamp(1.3-d/120.,0.,1.);vec3 n=normalize(N+T*nm.x+B*nm.y);vec3 v=-vW/d;vec2 wp=vW.xz+uOrg;vec4 z=texture(uNz,wp/97.),z2=texture(uNz,wp/611.);float ro=q.z,ao=q.w*vC.a,me=0.;
 vec3 tint=vC.rgb*vC.rgb;vec3 c;
 if(L<2.5){float ac=(vC.r*255.-128.)/100.,ln=max(1.,floor(vC.g*255./40.+.5));c=a.rgb;float lw=2./max(2.,ln);float tr=abs(fract((ac+1.)/lw)-.5);float tw=smoothstep(.13,.02,abs(tr-.24));float dirt=smoothstep(.80,1.02,abs(ac)+.12*(z.r-.5));
  float cr=a.a*smoothstep(.44,.62,texture(uNz,wp/37.).b);if(L<.5){c*=1.25;c=mix(c,c*.30,cr);c=mix(c,c*.78,tw*.55);c*=.78+.5*z2.g;c=mix(c,vec3(.36,.30,.22),dirt*.5);c=mix(c,c*.62,smoothstep(.60,.78,z.g)*.5);}
  else if(L<1.5){c=mix(c,c*.38,cr*.85);c=mix(c,c*.74,tw*.5);c*=.80+.42*z2.g;c=mix(c,vec3(.42,.35,.26),dirt*.45);float pt=smoothstep(.66,.70,z.b*.6+z2.r*.5);c=mix(c,c*.58+vec3(.01),pt*.55);}
  else{c*=.85+.3*z.r;c=mix(c,c*1.15,tw*.6);}}
 else if(L==5.){c=a.rgb*mix(1.,.45,a.a*smoothstep(.46,.64,z.b));c*=.86+.28*z.g;}
 else if(L==13.){float q0=(1.-a.a)/.9,k=smoothstep(.40,.64,z.g*.45+texture(uNz,wp/31.+.37).r*.55),f=clamp(log2(max(fwidth(vT.x),fwidth(vT.y))*512.+1e-4)*.3,0.,1.);float ru=mix(smoothstep(1.-k,1.55-k,q0),q0*k,f);c=mix(a.rgb*tint,vec3(.27,.110,.052)*(.55+.95*z2.b),ru*.9);c*=.86+.26*z2.b;}   // rust comes in patches, not in the rhythm of the texture
 else{c=a.rgb*mix(vec3(1.),tint,a.a);c*=.90+.2*z.g;}
 vec3 g=N;
#ifdef SIGNS
#endif
 float sh=shadow(vW,g);c=shade(c,n,v,ro,me,ao,sh);
 if(L<1.5){float gz=smoothstep(.055,.0,abs(v.y))*smoothstep(55.,190.,d);if(gz>0.){vec3 r=reflect(-v,vec3(0.,1.,0.));r.y=abs(r.y)+.02;r.x+=.03*sin(uTime*2.3+wp.x*.4+wp.y*.7);c=mix(c,textureLod(uEnv,r,1.5).rgb,gz*.55);}}
 o=vec4(fog(c,vW),hz(vW));}`;
export const SIGN_FS = LIGHT + `
in vec3 vW,vN;in vec2 vT;in vec4 vC;flat in float vL;uniform sampler2D uSg;layout(location=0) out vec4 o;
void main(){vec3 N=normalize(vN),v=-normalize(vW);vec4 q=texture(uSg,vT);
#ifdef CUT
if(q.a<.5)discard;
#endif
vec3 c=q.rgb*vC.rgb;float sh=shadow(vW,N);o=vec4(fog(shade(c,N,v,.42,0.,vC.a,sh),vW),1.);}`;
export const LAND_FS = LIGHT + `
in vec3 vW,vN;in vec2 vT;in vec4 vC;flat in float vL;uniform sampler2DArray uA,uN;uniform sampler2D uNz;uniform highp usampler2D uLand;uniform vec4 uLB;uniform vec2 uOrg;layout(location=0) out vec4 o;
void main(){vec2 rel=vW.xz;vec2 w=rel+uCam.xz;float d=length(vW);vec3 v=-vW/d;vec2 wp=rel+uOrg;vec4 z=texture(uNz,wp/53.),z2=texture(uNz,wp/211.),z3=textureLod(uNz,wp/1024.,0.);
 vec2 j=(z.rg-.5)*13.+(z2.ba-.5)*8.;ivec2 ci=ivec2((w+j-uLB.xy)/uLB.z);ci=clamp(ci,ivec2(0),textureSize(uLand,0)-1);uint k=texelFetch(uLand,ci,0).r;
 float L=9.,s=4.;vec3 t=vec3(1.);float ro=.95,wet=0.;vec2 uv=wp;
 if(k==1u){float an=floor(z3.r*3.)*.5+.35;mat2 R=mat2(cos(an),-sin(an),sin(an),cos(an));vec2 p=R*w+(textureLod(uNz,wp/390.,0.).rg-.5)*46.;vec2 cs=vec2(47.,27.);vec2 q=p/cs;q.x+=.5*mod(floor(q.y),2.);vec2 id=floor(q),f=fract(q);vec2 e=min(f,1.-f)*cs;float dk=min(e.x,e.y)+(z.b-.5)*.5;float h=hash12(id);
  if(dk<.62){L=9.;t=vec3(.95,.95,.85);}else if(h<.52){L=7.;s=5.;t=mix(vec3(.78,1.02,.72),vec3(1.05,1.08,.8),hash12(id+9.));}else if(h<.76){L=7.;s=5.;t=mix(vec3(2.05,1.42,.62),vec3(1.75,1.35,.72),hash12(id+5.));}else if(h<.90){L=2.;s=5.;t=mix(vec3(1.0,.92,.70),vec3(1.12,1.0,.72),z.g);}else{wet=smoothstep(.62,1.1,dk);L=7.;s=5.;t=vec3(.62,.72,.5);}}
 else if(k==2u){L=8.;}else if(k==3u||k==10u){L=9.;t=vec3(.78,.82,.70);}else if(k==4u||k==6u){L=6.;}else if(k==5u){L=5.;}else if(k==7u){L=4.;}else if(k==8u){L=2.;t=vec3(.72,.70,.66);}else if(k==9u){L=2.;t=vec3(1.32,1.28,1.22);}
 vec4 a=texture(uA,vec3(uv/s,L)),q=texture(uN,vec3(uv/s,L));vec3 c=a.rgb*t*(.72+.56*z2.r)*(.84+.32*z3.g);vec2 nm=(q.xy*2.-1.)*clamp(1.2-d/70.,0.,1.);vec3 n=normalize(vec3(nm.x,1.,-nm.y));float sh=shadow(vW,vec3(0.,1.,0.));
 if(L==7.||L==9.||L==6.)n=normalize(n+vec3(0.,.6,0.)+.35*v);vec3 r=shade(c,n,v,ro,0.,q.w,sh);
 if(wet>0.){vec2 rp=(texture(uNz,wp/3.1+uTime*.02).rg-.5)*.05;vec3 wn=normalize(vec3(rp.x,1.,rp.y));float fr=.04+.96*pow(1.-max(dot(wn,v),0.),5.);vec3 R=reflect(-v,wn);R.y=abs(R.y);vec3 wa=mix(vec3(.10,.085,.05)*(uSunC*.5*sh+ambient(vec3(0.,1.,0.))),textureLod(uEnv,R,.5).rgb,fr);r=mix(r,wa,wet*step(.35,hash12(floor(wp*3.5)))*.9);}
 o=vec4(fog(r,vW),hz(vW));}`;
export const WATER_FS = LIGHT + `
in vec3 vW,vN;in vec2 vT;in vec4 vC;flat in float vL;uniform sampler2D uNz;uniform vec2 uOrg;layout(location=0) out vec4 o;
void main(){float d=length(vW);vec3 v=-vW/d;vec2 wp=vW.xz+uOrg;vec2 r=(texture(uNz,wp/7.3+vec2(uTime*.013,uTime*.006)).rg+texture(uNz,wp/17.+vec2(-uTime*.008,uTime*.011)).ba-1.)*.10*clamp(1.4-d/200.,.12,1.);vec3 n=normalize(vec3(r.x,1.,r.y));float sh=shadow(vW,vec3(0.,1.,0.));
 float fr=.03+.97*pow(1.-max(dot(n,v),0.),5.);vec3 R=reflect(-v,n);R.y=abs(R.y);vec4 z=texture(uNz,wp/61.);vec3 body=mix(vec3(.105,.105,.052),vec3(.17,.135,.075),z.r)*(uSunC*.42*sh+ambient(vec3(0.,1.,0.)));vec3 c=mix(body,textureLod(uEnv,R,.8).rgb,fr*.85);vec3 h=normalize(uSun+v);c+=uSunC*pow(max(dot(n,h),0.),420.)*5.*sh;float sc=smoothstep(.72,.80,texture(uNz,wp/23.).g);c=mix(c,vec3(.13,.24,.05)*(uSunC*.6*sh+ambient(vec3(0.,1.,0.))),sc*.8);o=vec4(fog(c,vW),1.);}`;
export const DEPTH_VS = `layout(location=0) in vec4 aP;uniform mat4 uVP;uniform vec3 uOff;void main(){gl_Position=uVP*vec4(aP.xyz/128.+uOff,1.);}`;
export const DEPTH_FS = `void main(){}`;
export const WIRE_VS = `layout(location=0) in vec4 aP;layout(location=1) in vec2 aD;uniform mat4 uVP;uniform vec3 uOff;uniform float uPx;out vec3 vW;out float vA;
void main(){vec3 p=aP.xyz/100.+uOff;float an=aD.x*1e-4;vec3 t=normalize(vec3(cos(an),aD.y*1e-4,sin(an)));float d=length(p);vec3 s=cross(t,p/max(d,.01));s=normalize(s+vec3(0.,1e-4,0.));float r=abs(aP.w)*1e-4,m=max(r,d*uPx);vA=min(1.,r/m*1.25);p+=s*m*sign(aP.w);vW=p;gl_Position=uVP*vec4(p,1.);}`;
export const WIRE_FS = LIGHT + `in vec3 vW;in float vA;layout(location=0) out vec4 o;void main(){vec3 c=fog(vec3(.018,.018,.02),vW);o=vec4(c,vA*.95);}`;
export const SKY_FN = `
float h2(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float vn(vec2 p){vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;mat2 m=mat2(1.6,1.2,-1.2,1.6);for(int i=0;i<6;i++){s+=a*vn(p);p=m*p;a*=.5;}return s;}
vec3 skyBase(vec3 d,vec3 S){float y=max(d.y,0.);vec3 zen=vec3(.105,.26,.68),mid=vec3(.30,.52,.92),hor=vec3(.80,.90,1.0);vec3 c=mix(hor,mid,smoothstep(0.,.22,y));c=mix(c,zen,smoothstep(.12,.85,y));float s=max(dot(d,S),0.);c+=vec3(1.,.86,.62)*(.22*pow(s,6.)+.55*pow(s,42.));c=mix(c,vec3(.98,.95,.88),.55*exp(-y*16.));return c*1.05;}
float cloud(vec2 p){float f=fbm(p);float big=vn(p*.21+7.);return smoothstep(.50+.13*(1.-big),.80,f+.12*big);}
vec3 skyCol(vec3 d,vec3 S){vec3 c=skyBase(d,S);if(d.y>.006){vec2 p=d.xz/(d.y+.085)*.82+vec2(3.1,8.7);vec2 sd=normalize(S.xz)*.09;float a=cloud(p),b=cloud(p+sd),e=cloud(p+sd*2.4);float lit=clamp(1.15-.55*b-.45*e,0.,1.);vec3 k=mix(vec3(.60,.66,.76),vec3(1.24,1.20,1.13),lit);k+=vec3(1.,.9,.7)*.35*pow(max(dot(d,S),0.),8.);float fd=smoothstep(.006,.10,d.y);k=mix(vec3(.93,.93,.92),k,smoothstep(.0,.3,d.y));c=mix(c,k*1.05,a*fd*.94);float ci=fbm(p*vec2(.35,1.4)+20.);c=mix(c,vec3(1.05),smoothstep(.55,.95,ci)*.22*smoothstep(.15,.5,d.y));}
 return c;}
float ridge(float a,float f,float s){return vn(vec2(a*f+s,s))*.6+vn(vec2(a*f*2.7+s*3.,s))*.28+vn(vec2(a*f*7.1+s,s*2.))*.12;}
vec3 mountains(vec3 c,vec3 d){float az=atan(d.x,-d.z);float y=d.y;float ea=exp(-pow((az-1.65)/.95,2.));float h1=.052*ea*(.45+.75*ridge(az,5.,3.));float h2_=.034*ea*(.4+.9*ridge(az,8.,9.));float no=exp(-pow(az/.5,2.))*.022*(.5+.8*ridge(az,7.,21.));float x=az+2.30;float ar=.034*exp(-pow(abs(x)/.115,1.5))*(1.+.16*sin(x*70.)*exp(-abs(x)*30.));ar=max(ar,.006*exp(-pow(x/.3,2.)));
 float hz=max(max(h1,no),ar);vec3 far=vec3(.60,.70,.83),nr=vec3(.52,.63,.75);c=mix(c,far,smoothstep(.0012,-.0004,y-hz));c=mix(c,nr,smoothstep(.0012,-.0004,y-h2_)*.8);return c;}`;
export const SKYCUBE_FS = `in vec2 vUV;uniform mat3 uF;uniform vec3 uS;uniform float uMode;out vec4 o;` + SKY_FN + `
void main(){vec3 d=normalize(uF*vec3(vUV*2.-1.,1.));vec3 c;if(uMode<.5){c=mountains(skyCol(d,uS),d);if(d.y<0.)c=mix(c,vec3(.80,.82,.80),smoothstep(0.,-.03,d.y));}
 else{c=skyCol(vec3(d.x,max(d.y,.02),d.z),uS);float az=atan(d.x,-d.z);float bl=.05+.17*step(.35,h2(vec2(floor(az*7.),1.)))*h2(vec2(floor(az*7.),4.))+.05*vn(vec2(az*40.,2.));vec3 wall=mix(vec3(.42,.40,.36),vec3(.62,.58,.50),h2(vec2(floor(az*7.),9.)));c=mix(c,wall*.85,smoothstep(bl+.015,bl-.015,d.y));c=mix(c,vec3(.33,.32,.30),smoothstep(.01,-.05,d.y));c+=vec3(9.,8.2,6.8)*smoothstep(.9985,.9995,dot(d,uS));}
 o=vec4(c,1.);}`;
export const SKY_VS = `layout(location=0) in vec2 aP;out vec3 vD;uniform mat4 uIV;void main(){vec4 p=uIV*vec4(aP,1.,1.);vD=p.xyz/p.w;gl_Position=vec4(aP,1.,1.);}`;
export const SKY_FS = `in vec3 vD;uniform samplerCube uEnv;uniform vec3 uSun;uniform vec4 uTintS;out vec4 o;void main(){vec3 d=normalize(vD);vec3 c=texture(uEnv,d).rgb;float s=dot(d,uSun);c+=vec3(1.,.93,.80)*(14.*smoothstep(.99955,.99985,s)+.9*pow(max(s,0.),900.)+.25*pow(max(s,0.),90.));c=mix(c,uTintS.rgb*(.10+dot(c,vec3(.30))*.62)*(1.+.9*pow(max(1.-abs(d.y),0.),5.)),uTintS.a);o=vec4(c,1.-.8*exp(-pow(d.y/.012,2.)));}`;
// post
export const DOWN_FS = `in vec2 vUV;uniform sampler2D uT;uniform vec2 uPx;uniform float uTh;out vec4 o;void main(){vec3 c=vec3(0.);for(int i=0;i<4;i++){vec2 k=vec2(i&1,i>>1)*2.-1.;vec3 q=texture(uT,vUV+k*uPx).rgb;c+=min(q,vec3(40.));}c*=.25;float l=max(c.r,max(c.g,c.b));c*=smoothstep(uTh,uTh*2.,l);o=vec4(c,1.);}`;
export const UP_FS = `in vec2 vUV;uniform sampler2D uT;uniform vec2 uPx;uniform float uK;out vec4 o;void main(){vec3 c=texture(uT,vUV).rgb*4.;for(int i=0;i<4;i++){vec2 k=vec2(i&1,i>>1)*2.-1.;c+=texture(uT,vUV+k*uPx).rgb*2.;}c+=texture(uT,vUV+vec2(uPx.x*2.,0.)).rgb+texture(uT,vUV-vec2(uPx.x*2.,0.)).rgb+texture(uT,vUV+vec2(0.,uPx.y*2.)).rgb+texture(uT,vUV-vec2(0.,uPx.y*2.)).rgb;o=vec4(c/16.*uK,1.);}`;
export const FINAL_FS = `in vec2 vUV;uniform sampler2D uT,uB;uniform vec2 uPx;uniform float uTime,uHaze,uHz,uExp,uGray,uVig,uFx;uniform vec4 uFlash;uniform vec3 uShock;out vec4 o;
vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
void main(){vec2 uv=vUV;float b=(1.-texture(uT,uv).a)*uHaze;uv.x+=b*.0010*sin(uv.y*520.+uTime*7.)+b*.0007*sin(uv.x*120.+uv.y*330.-uTime*9.);uv.y+=b*.0009*sin(uv.x*210.+uTime*6.);
 if(uShock.z>0.){vec2 q=vUV-uShock.xy;q.x*=uPx.y/uPx.x;float r=length(q);float w=exp(-pow((r-(1.-uShock.z)*1.3)/.07,2.))*uShock.z;uv-=normalize(q+1e-4)*w*.05;}
 vec3 c=texture(uT,uv).rgb;
 if(uFx>.5){vec3 n=texture(uT,uv+vec2(0.,-uPx.y)).rgb,s=texture(uT,uv+vec2(0.,uPx.y)).rgb,e=texture(uT,uv+vec2(uPx.x,0.)).rgb,w=texture(uT,uv-vec2(uPx.x,0.)).rgb;vec3 L=vec3(.3,.59,.11);float lc=dot(c,L),ln=dot(n,L),ls=dot(s,L),le=dot(e,L),lw=dot(w,L);float mx=max(lc,max(max(ln,ls),max(le,lw))),mn=min(lc,min(min(ln,ls),min(le,lw)));if(mx-mn>max(.06,mx*.15)){vec2 g=vec2(-(ln-ls),le-lw);g=normalize(g+1e-5)*uPx*.75;c=(c+texture(uT,uv+g).rgb+texture(uT,uv-g).rgb)/3.;}}
 c+=texture(uB,uv).rgb*.85;c*=uExp;c=aces(c);c=pow(c,vec3(1./2.2));float l=dot(c,vec3(.3,.59,.11));c=mix(vec3(l),c,1.10*(1.-uGray));c=mix(c,c*c*(3.-2.*c),.22);c*=vec3(1.018,1.0,.968);vec2 q=vUV-.5;c*=1.-dot(q,q)*uVig;c=mix(c,uFlash.rgb,uFlash.a);c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/255.;o=vec4(c,1.);}`;
