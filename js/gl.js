// Thin WebGL2 helpers.
export let gl = null; export const caps = {};
export function initGL(canvas, opt = {}) {
  gl = canvas.getContext('webgl2', { antialias: !!opt.msaa, alpha: false, depth: true, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: !!opt.keep, desynchronized: false });
  if (!gl) return null;
  caps.hdr = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')); gl.getExtension('OES_texture_float_linear');
  caps.aniso = gl.getExtension('EXT_texture_filter_anisotropic'); caps.maxSamples = gl.getParameter(gl.MAX_SAMPLES);
  const dbg = gl.getExtension('WEBGL_debug_renderer_info'); caps.gpu = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : '';
  caps.cmp = true; caps.cmp = !/[?&]rawshadow/.test(location.search) && compares();
  return gl;
}
export function program(name, vs, fs, defs = '') {
  const mk = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, '#version 300 es\nprecision highp float;precision highp int;precision highp sampler2DArray;precision highp sampler2DShadow;precision highp samplerCube;precision highp usampler2D;\n' + (caps.cmp ? '' : '#define RAWSH\n') + defs + '\n' + s); gl.compileShader(o); return o; };
  const p = gl.createProgram(), v = mk(gl.VERTEX_SHADER, vs), f = mk(gl.FRAGMENT_SHADER, fs); gl.attachShader(p, v); gl.attachShader(p, f); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { const log = (gl.getShaderInfoLog(v) || '') + (gl.getShaderInfoLog(f) || '') + (gl.getProgramInfoLog(p) || ''); console.error('SHADER ' + name + ': ' + log); throw new Error('shader ' + name + ': ' + log.slice(0, 600)); }
  const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i), k = a.name.replace(/\[0\]$/, ''); u[k] = gl.getUniformLocation(p, a.name); }
  gl.deleteShader(v); gl.deleteShader(f); return { p, u, name };
}
export function shadowTex(S) { // a depth texture; compared by the GPU, or read raw and compared in the shader (RAWSH) where that is broken
  const t = gl.createTexture(), f = caps.cmp ? gl.LINEAR : gl.NEAREST; gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, S, S); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, f], [gl.TEXTURE_MAG_FILTER, f], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, caps.cmp ? gl.COMPARE_REF_TO_TEXTURE : gl.NONE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); gl.bindFramebuffer(gl.FRAMEBUFFER, null); return { t, fb, S };
}
// Some GPU layers (the iOS Simulator is one) answer "in shade" to every depth comparison, which turns the sun off. Ask once at startup.
function compares() {
  try {
    const m = shadowTex(8), p = program('cmp', 'void main(){gl_Position=vec4(vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.,0.,1.);}', 'uniform sampler2DShadow s;layout(location=0) out vec4 o;void main(){o=vec4(texture(s,vec3(.5,.5,.2)),texture(s,vec3(.5,.5,.8)),0.,1.);}');
    const c = tex2D(4, 4, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, null), f = gl.createFramebuffer(), b = new Uint8Array(4), v = gl.createVertexArray(); gl.bindVertexArray(v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, m.fb); gl.depthMask(true); gl.clearDepth(.5); gl.clear(gl.DEPTH_BUFFER_BIT); gl.clearDepth(1);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, c, 0); gl.viewport(0, 0, 4, 4); gl.disable(gl.DEPTH_TEST); gl.useProgram(p.p); bindTex(0, gl.TEXTURE_2D, m.t); gl.uniform1i(p.u.s, 0); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.readPixels(1, 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b);
    gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(f); gl.deleteFramebuffer(m.fb); gl.deleteTexture(m.t); gl.deleteTexture(c); gl.deleteProgram(p.p); gl.deleteVertexArray(v); return b[0] > 200 && b[1] < 50;
  } catch (e) { console.warn('shadow test', e); return true; }
}
export function buffer(data, target = gl.ARRAY_BUFFER, usage = gl.STATIC_DRAW) { const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, usage); return b; }
// attrs: [loc, size, type, normalized, stride, offset, divisor?, integer?]
export function vao(attrs, index) { const v = gl.createVertexArray(); gl.bindVertexArray(v); for (const [buf, list] of attrs) { gl.bindBuffer(gl.ARRAY_BUFFER, buf); for (const [l, s, t, n, st, of, dv, int] of list) { gl.enableVertexAttribArray(l); int ? gl.vertexAttribIPointer(l, s, t, st, of) : gl.vertexAttribPointer(l, s, t, n, st, of); if (dv) gl.vertexAttribDivisor(l, dv); } } if (index) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index); gl.bindVertexArray(null); return v; }
export function tex2D(w, h, ifmt, fmt, type, data, o = {}) {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, w, h, 0, fmt, type, data || null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, o.min || gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, o.mag || gl.LINEAR); const w_ = o.wrap || gl.CLAMP_TO_EDGE; gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, w_); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, w_);
  if (o.mips) gl.generateMipmap(gl.TEXTURE_2D); return t; }
export function texImage(img, o = {}) { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, !!o.flip); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !!o.premul); gl.texImage2D(gl.TEXTURE_2D, 0, o.srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, img); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  const w_ = o.wrap || gl.CLAMP_TO_EDGE; gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, w_); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, w_); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, o.nomip ? gl.LINEAR : gl.LINEAR_MIPMAP_LINEAR); if (!o.nomip) { gl.generateMipmap(gl.TEXTURE_2D); if (caps.aniso) gl.texParameterf(gl.TEXTURE_2D, caps.aniso.TEXTURE_MAX_ANISOTROPY_EXT, o.aniso || 4); } return t; }
export function bindTex(unit, target, tex) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(target, tex); }
let quadV = null;
export function fullscreen() { if (!quadV) quadV = vao([[buffer(new Float32Array([-1, -1, 3, -1, -1, 3])), [[0, 2, gl.FLOAT, false, 8, 0]]]]); gl.bindVertexArray(quadV); gl.drawArrays(gl.TRIANGLES, 0, 3); }
export const FSQ = 'layout(location=0) in vec2 aP;out vec2 vUV;void main(){vUV=aP*.5+.5;gl_Position=vec4(aP,0.,1.);}';
