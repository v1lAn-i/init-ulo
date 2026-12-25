// Loads Blender-made models and draws them instanced. An instance = 3x4 matrix (camera-relative), two paint colours, light flags, damage and a variant seed.
import { gl, program, buffer, vao, bindTex } from './gl.js';
import { LIGHT } from './shaders.js';
import { loadBin } from './world.js';
import { decalTexture } from './decals.js';
import { bindLight } from './render.js';
export const MD = {}; let P, PD, PC, decals, ib, cap = 0, data = new Float32Array(20 * 512), n = 0; const batches = new Map(); const MAXI = 4096;
const A = [[0, 4, 5122, false, 20, 0], [1, 4, 5120, true, 20, 8], [2, 2, 5122, false, 20, 12], [3, 4, 5121, true, 20, 16]];
export async function loadModels(base, onp) {
  const b = await loadBin(base + 'models.bin', onp), dv = new DataView(b), hl = dv.getUint32(4, true), H = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 8, hl))), o0 = 8 + hl;
  for (const k in H) { const m = H[k]; MD[k] = { name: k, meta: m.meta, lods: m.lods.map(L => { const r = {}; for (const q in L) { const p = L[q]; r[q] = { p: p.p, clear: q === 'glass', vd: new Uint8Array(b, o0 + m.o + p.v, p.nv * 20), id: new Uint16Array(b.slice(o0 + m.o + p.i, o0 + m.o + p.i + p.n * 2)), n: p.n }; } return r; }) }; }
}
export function uploadModels() { for (const k in MD) for (const L of MD[k].lods) for (const q in L) { const m = L[q]; m.va = vao([[buffer(m.vd), A]], buffer(m.id, gl.ELEMENT_ARRAY_BUFFER)); m.id = null; m.vd = null; } ib = gl.createBuffer(); decals = decalTexture();
  const VS = `layout(location=0) in vec4 aP;layout(location=1) in vec4 aN;layout(location=2) in vec2 aT;layout(location=3) in vec4 aC;layout(location=4) in vec4 aA;layout(location=5) in vec4 aB;layout(location=6) in vec4 aD;layout(location=7) in vec4 aE;layout(location=8) in vec4 aF;uniform mat4 uVP;out vec3 vW,vN,vP,vQ;out vec2 vT;out vec4 vC;flat out vec4 vE,vF;flat out int vM;
void main(){vec3 p=aP.xyz/2000.;float dm=floor(aF.w)*.01;if(dm>0.){vec3 q=p*2.6+aF.w;vec3 k=sin(q.yzx*2.1+sin(q.zxy*1.7)*1.3);p-=aN.xyz*abs(k.x*k.y)*dm*.20;p+=k*dm*.035;}vec3 l=vec3(dot(aA.xyz,p)+aA.w,dot(aB.xyz,p)+aB.w,dot(aD.xyz,p)+aD.w);vN=vec3(dot(aA.xyz,aN.xyz),dot(aB.xyz,aN.xyz),dot(aD.xyz,aN.xyz));vW=l;vP=p;vQ=aN.xyz;vT=aT/16384.;vC=aC;vE=aE;vF=aF;vM=int(aP.w+.5);gl_Position=uVP*vec4(l,1.);}`;
  const FS = LIGHT + `in vec3 vW,vN,vP,vQ;in vec2 vT;in vec4 vC;flat in vec4 vE,vF;flat in int vM;uniform sampler2D uDc,uNz;layout(location=0) out vec4 o;
void main(){
#ifdef FADE
 if(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))<float(int(vE.w+.5)>>5)/8.)discard;
#endif
 vec3 N=normalize(vN),v=-normalize(vW);vec3 c=vC.rgb*vC.rgb;float ro=.6,me=0.,cc=0.;vec3 em=vec3(0.);int f=int(vE.w+.5);float dm=floor(vF.w)*.01,sd=fract(vF.w);vec4 z=texture(uNz,vP.zy*.35+vP.xx*.21+sd),z2=texture(uNz,vP.zx*.9+vP.y*.4+sd*3.);
 if(vM<=1){vec3 k=vM==0?vE.rgb:vF.rgb;c*=k*k;ro=.34;cc=1.;}
 else if(vM==3){ro=.13;me=1.;c*=.92;}else if(vM==4){c=vec3(.012,.016,.018);ro=.04;cc=.6;}
 else if(vM==5){c=vec3(.62,.66,.68);ro=.08;me=.55;cc=.8;if((f&1)==1)em=vec3(5.,4.7,4.);}
 else if(vM==6){ro=.12;cc=.7;em=c*.18;if((f&2)==2)em=vec3(5.5,.25,.18);else if((f&1)==1)em=vec3(1.3,.06,.05);}
 else if(vM==7||vM==8){ro=.12;cc=.7;if((f&(vM==7?4:8))!=0)em=vec3(6.,2.4,.2);}
 else if(vM==9){ro=.42;vec2 q=abs(vQ.y)>.6?vP.xz:abs(vQ.z)>.6?vP.xy:vP.zy;float s=abs(fract(q.x*5.)-.5);c*=.75+.35*smoothstep(.0,.1,s);}
 else if(vM==10){ro=.92;}
 else if(vM==11){vec2 t=vT;float rw=floor((1.-t.y)*8.);if(rw<1.){float i=floor(sd*15.99);t.x+=mod(i,8.)*.125;t.y-=floor(i/8.)*.0625;}else if(rw<4.){t.x+=floor(sd*3.99)*.25;}c=texture(uDc,t).rgb*vC.rgb;ro=.35;cc=.5;}
 else if(vM==12){vec2 q=abs(vQ.y)>.6?vP.xz:abs(vQ.z)>.6?vP.xy:vP.zy;q*=9.;vec2 u=vec2(q.x+q.y,q.x-q.y);vec2 w=fract(u)-.5;vec2 b=w*(1.-smoothstep(.0,.5,max(abs(w.x),abs(w.y)))*.0)*1.5;vec3 T=abs(vQ.y)>.6?vec3(1.,0.,0.):abs(vQ.z)>.6?vec3(1.,0.,0.):vec3(0.,0.,1.);vec3 dN=vec3(0.);float e=max(abs(w.x),abs(w.y));vec2 g=vec2(b.x+b.y,b.x-b.y);N=normalize(N+(abs(vQ.y)>.6?vec3(g.x,0.,g.y):abs(vQ.z)>.6?vec3(g.x*sign(vN.z+.001),g.y,0.)*1.:vec3(0.,g.y,g.x))*.42);c=vec3(.74,.75,.76);me=1.;ro=.24;c*=.55+.45*smoothstep(.5,.40,e);}
 else if(vM==13){ro=.95;}else if(vM==14){ro=.36;me=.75;}else if(vM==15){ro=.95;c*=.88+.24*z2.r;}else if(vM==16){ro=.52;}else if(vM==17){ro=.45;}else if(vM==18){em=c*3.;}else if(vM==20||vM==21){c=vM==20?vec3(.45,.02,.03):vec3(.02,.05,.5);ro=.1;cc=.8;if((f&16)!=0&&fract(uTime*2.2+(vM==20?0.:.5))<.5&&fract(uTime*13.)<.6)em=vM==20?vec3(9.,.3,.3):vec3(.4,1.2,11.);}
 if(vM<=1||vM==11||vM==3||vM==14||vM==12){float du=smoothstep(.75,.12,vP.y+.35*(z.r-.5))*.42+smoothstep(.62,.95,z.g)*.12;c=mix(c,vec3(.30,.245,.17),du);ro=mix(ro,.85,du);cc*=1.-du*1.4;me*=1.-du*.8;}
 if(dm>.02){float s=smoothstep(1.08-dm*.75,.98-dm*.5,z2.g*.6+z.b*.5+.12);c=mix(c,vec3(.16,.14,.13),(1.-s)*dm*.9);float bn=smoothstep(.55,1.,dm);c=mix(c,vec3(.022,.018,.016)+.05*vec3(1.,.42,.16)*z.r,bn*.94);cc*=1.-dm;me*=1.-bn;ro=mix(ro,.95,dm);em*=step(dm,.8);if(vM==4)c=mix(c,vec3(.3),smoothstep(.62,.66,z2.b)*step(.2,dm)*.5);}
 float ao=vC.a,sh=shadow(vW,N);vec3 r=shade(c,N,v,ro,me,ao,sh);if(cc>0.){float nv=max(dot(N,v),0.),F=.04+.96*pow(1.-nv,5.);vec3 R=reflect(-v,N);vec3 e=textureLod(uEnv,R,.4).rgb;vec3 h=normalize(v+uSun);float sp=pow(max(dot(N,h),0.),900.)*26.;r=r*(1.-F*cc)+e*F*cc*smoothstep(.0,.6,ao)*mix(.55,1.,sh)+uSunC*sp*F*4.*cc*sh;}

#ifdef CLEAR
 float cf=.05+.95*pow(1.-max(abs(dot(N,v)),0.),5.);vec3 cr=textureLod(uEnv,reflect(-v,N),.5).rgb;float gr=smoothstep(.35,.9,z2.g)*.10+smoothstep(.55,.95,z.r)*.10;o=vec4(fog(mix(vec3(.10,.13,.13)*uSky*.35,cr,cf/(cf+.12+gr))+uSunC*pow(max(dot(N,normalize(v+uSun)),0.),500.)*3.*sh+vec3(.55,.5,.4)*uSunC*gr*.12,vW),clamp(cf*.9+.13+gr,0.,.95));return;
#endif
 o=vec4(fog(r+em,vW),hz(vW));}`; P = program('vehicle', VS, FS); PC = program('vehicleGlass', VS, FS, '#define CLEAR\n'); PF = program('vehicleFade', VS, FS, '#define FADE\n');
  PD = program('vehDepth', `layout(location=0) in vec4 aP;layout(location=4) in vec4 aA;layout(location=5) in vec4 aB;layout(location=6) in vec4 aD;uniform mat4 uVP;void main(){vec3 p=aP.xyz/2000.;gl_Position=uVP*vec4(dot(aA.xyz,p)+aA.w,dot(aB.xyz,p)+aB.w,dot(aD.xyz,p)+aD.w,1.);}`, 'void main(){}'); }
// vehicles that block the camera go into their own batches and dissolve; everything else keeps the fast path
let PF, fade = 0; const faded = new Map(); export const setFade = k => { fade = k > .03 ? Math.max(1, Math.min(8, Math.round(k * 8))) : 0; };
export function begin() { n = 0; fade = 0; for (const b of batches.values()) b.n = 0; for (const b of faded.values()) b.n = 0; }
// queue one part: m = 12 floats (rows) camera-relative; c1/c2 = [r,g,b] 0..1; flags bitmask; dmg 0..1; seed 0..1
export function put(mesh, m, c1, c2, flags, dmg, seed) { const BB = fade ? faded : batches; let b = BB.get(mesh); if (!b) BB.set(mesh, b = { mesh, d: new Float32Array(20 * 8), n: 0, o: 0 }); if (b.n * 20 >= b.d.length) { const d = new Float32Array(b.d.length * 2); d.set(b.d); b.d = d; } const o = b.n++ * 20, d = b.d; for (let i = 0; i < 12; i++) d[o + i] = m[i]; d[o + 12] = c1[0]; d[o + 13] = c1[1]; d[o + 14] = c1[2]; d[o + 15] = flags + fade * 32; d[o + 16] = c2[0]; d[o + 17] = c2[1]; d[o + 18] = c2[2]; d[o + 19] = Math.floor(Math.min(1, dmg) * 100) + Math.min(.99, seed); n++; }
export function flush() { if (!n) return; if (data.length < n * 20) data = new Float32Array(Math.max(n * 20, data.length * 2)); let o = 0; for (const M of [batches, faded]) for (const b of M.values()) if (b.n) { data.set(b.d.subarray(0, b.n * 20), o); b.o = o * 4; o += b.n * 20; } gl.bindBuffer(gl.ARRAY_BUFFER, ib); gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, o), gl.DYNAMIC_DRAW); }
export let drawn = 0; export const setDecals = t => { decalOver = t; }; let decalOver = null;
export function drawModels(vp, depth, clear = false) { if (!n) return; if (!depth && !clear) drawn = 0; pass(batches, depth ? PD : clear ? PC : P, vp, depth, clear); if (!clear) pass(faded, depth ? PD : PF, vp, depth, false); }
function pass(M, p, vp, depth, clear) { let used = false; for (const b of M.values()) { if (!b.n || !!b.mesh.clear !== clear) continue; if (!used) { used = true; gl.useProgram(p.p); gl.uniformMatrix4fv(p.u.uVP, false, vp); if (!depth) { bindLight(p); bindTex(7, gl.TEXTURE_2D, decalOver || decals); gl.uniform1i(p.u.uDc, 7); } } gl.bindVertexArray(b.mesh.va); gl.bindBuffer(gl.ARRAY_BUFFER, ib); for (let k = 0; k < (depth ? 3 : 5); k++) { gl.enableVertexAttribArray(4 + k); gl.vertexAttribPointer(4 + k, 4, gl.FLOAT, false, 80, b.o + k * 16); gl.vertexAttribDivisor(4 + k, 1); } gl.drawElementsInstanced(gl.TRIANGLES, b.mesh.n, gl.UNSIGNED_SHORT, 0, b.n); if (!depth) drawn += b.mesh.n / 3 * b.n; } }
// matrix rows from position (camera-relative), quaternion and scale
export function rows(o, x, y, z, q, sx = 1, sy = sx, sz = sx) { const [a, b, c, d] = q; o[0] = (1 - 2 * (b * b + c * c)) * sx; o[1] = 2 * (a * b - c * d) * sy; o[2] = 2 * (a * c + b * d) * sz; o[3] = x; o[4] = 2 * (a * b + c * d) * sx; o[5] = (1 - 2 * (a * a + c * c)) * sy; o[6] = 2 * (b * c - a * d) * sz; o[7] = y; o[8] = 2 * (a * c - b * d) * sx; o[9] = 2 * (b * c + a * d) * sy; o[10] = (1 - 2 * (a * a + b * b)) * sz; o[11] = z; return o; }
export function mulRows(o, a, b) { for (let r = 0; r < 3; r++) { const x = a[r * 4], y = a[r * 4 + 1], z = a[r * 4 + 2]; for (let c = 0; c < 4; c++) T[r * 4 + c] = x * b[c] + y * b[4 + c] + z * b[8 + c] + (c === 3 ? a[r * 4 + 3] : 0); } for (let i = 0; i < 12; i++) o[i] = T[i]; return o; } const T = new Float32Array(12);
