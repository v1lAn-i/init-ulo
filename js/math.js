// Small allocation-light maths kit. Matrices are column-major Float32Array(16).
export const PI = Math.PI, TAU = Math.PI * 2;
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => b + (a - b) * Math.exp(-k * dt);          // frame-rate independent smoothing
export const wrapA = a => { a = (a + PI) % TAU; return a < 0 ? a + PI : a - PI; };
export const dampA = (a, b, k, dt) => a + wrapA(b - a) * (1 - Math.exp(-k * dt));
export const rand = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
export const pick = a => a[(Math.random() * a.length) | 0];
export const chance = p => Math.random() < p;
export function rng(seed) { let s = seed >>> 0; return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

export const m4 = {
  new: () => { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; },
  mul(o, a, b) {
    for (let c = 0; c < 4; c++) { const x = b[c * 4], y = b[c * 4 + 1], z = b[c * 4 + 2], w = b[c * 4 + 3];
      for (let r = 0; r < 4; r++) T[c * 4 + r] = a[r] * x + a[4 + r] * y + a[8 + r] * z + a[12 + r] * w; }
    o.set(T); return o; },
  persp(o, fovy, asp, n, f) { const t = 1 / Math.tan(fovy / 2); o.fill(0); o[0] = t / asp; o[5] = t; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = 2 * f * n / (n - f); return o; },
  ortho(o, hw, hh, n, f) { o.fill(0); o[0] = 1 / hw; o[5] = 1 / hh; o[10] = -2 / (f - n); o[14] = -(f + n) / (f - n); o[15] = 1; return o; },
  // view rotation from a forward vector (eye stays at the origin: everything is drawn camera-relative)
  look(o, fx, fy, fz, roll = 0) {
    let l = Math.hypot(fx, fy, fz) || 1; fx /= l; fy /= l; fz /= l;
    let rx = -fz, rz = fx; l = Math.hypot(rx, rz); if (l < 1e-5) { rx = 1; rz = 0; l = 1; } rx /= l; rz /= l; let ry = 0;
    let ux = ry * fz - rz * fy, uy = rz * fx - rx * fz, uz = rx * fy - ry * fx;
    if (roll) { const c = Math.cos(roll), s = Math.sin(roll), ax = rx * c + ux * s, ay = ry * c + uy * s, az = rz * c + uz * s; ux = ux * c - rx * s; uy = uy * c - ry * s; uz = uz * c - rz * s; rx = ax; ry = ay; rz = az; }
    o[0] = rx; o[4] = ry; o[8] = rz; o[12] = 0; o[1] = ux; o[5] = uy; o[9] = uz; o[13] = 0; o[2] = -fx; o[6] = -fy; o[10] = -fz; o[14] = 0; o[3] = o[7] = o[11] = 0; o[15] = 1; return o; },
  inv(o, m) {
    const a = m, b = I; const s0 = a[0] * a[5] - a[1] * a[4], s1 = a[0] * a[6] - a[2] * a[4], s2 = a[0] * a[7] - a[3] * a[4], s3 = a[1] * a[6] - a[2] * a[5], s4 = a[1] * a[7] - a[3] * a[5], s5 = a[2] * a[7] - a[3] * a[6];
    const c5 = a[10] * a[15] - a[11] * a[14], c4 = a[9] * a[15] - a[11] * a[13], c3 = a[9] * a[14] - a[10] * a[13], c2 = a[8] * a[15] - a[11] * a[12], c1 = a[8] * a[14] - a[10] * a[12], c0 = a[8] * a[13] - a[9] * a[12];
    const d = 1 / (s0 * c5 - s1 * c4 + s2 * c3 + s3 * c2 - s4 * c1 + s5 * c0);
    b[0] = (a[5] * c5 - a[6] * c4 + a[7] * c3) * d; b[1] = (-a[1] * c5 + a[2] * c4 - a[3] * c3) * d; b[2] = (a[13] * s5 - a[14] * s4 + a[15] * s3) * d; b[3] = (-a[9] * s5 + a[10] * s4 - a[11] * s3) * d;
    b[4] = (-a[4] * c5 + a[6] * c2 - a[7] * c1) * d; b[5] = (a[0] * c5 - a[2] * c2 + a[3] * c1) * d; b[6] = (-a[12] * s5 + a[14] * s2 - a[15] * s1) * d; b[7] = (a[8] * s5 - a[10] * s2 + a[11] * s1) * d;
    b[8] = (a[4] * c4 - a[5] * c2 + a[7] * c0) * d; b[9] = (-a[0] * c4 + a[1] * c2 - a[3] * c0) * d; b[10] = (a[12] * s4 - a[13] * s2 + a[15] * s0) * d; b[11] = (-a[8] * s4 + a[9] * s2 - a[11] * s0) * d;
    b[12] = (-a[4] * c3 + a[5] * c1 - a[6] * c0) * d; b[13] = (a[0] * c3 - a[1] * c1 + a[2] * c0) * d; b[14] = (-a[12] * s3 + a[13] * s1 - a[14] * s0) * d; b[15] = (a[8] * s3 - a[9] * s1 + a[10] * s0) * d;
    o.set(b); return o; },
};
const T = new Float32Array(16), I = new Float32Array(16);

// quaternions as plain [x,y,z,w]
export const quat = {
  euler(o, pitch, yaw, roll) {                                     // yaw about y, then pitch about x, then roll about z
    const cy = Math.cos(yaw / 2), sy = Math.sin(yaw / 2), cp = Math.cos(pitch / 2), sp = Math.sin(pitch / 2), cr = Math.cos(roll / 2), sr = Math.sin(roll / 2);
    const ax = cy * sp, ay = sy * cp, az = -sy * sp, aw = cy * cp;
    o[0] = ax * cr + ay * sr; o[1] = ay * cr - ax * sr; o[2] = az * cr + aw * sr; o[3] = aw * cr - az * sr; return o; },
  mul(o, a, b) { const x = a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], y = a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], z = a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], w = a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]; o[0] = x; o[1] = y; o[2] = z; o[3] = w; return o; },
  rot(o, q, x, y, z) { const tx = 2 * (q[1] * z - q[2] * y), ty = 2 * (q[2] * x - q[0] * z), tz = 2 * (q[0] * y - q[1] * x); o[0] = x + q[3] * tx + q[1] * tz - q[2] * ty; o[1] = y + q[3] * ty + q[2] * tx - q[0] * tz; o[2] = z + q[3] * tz + q[0] * ty - q[1] * tx; return o; },
  integrate(q, wx, wy, wz, dt) { const h = dt / 2, x = q[0], y = q[1], z = q[2], w = q[3]; q[0] += h * (wx * w + wy * z - wz * y); q[1] += h * (wy * w + wz * x - wx * z); q[2] += h * (wz * w + wx * y - wy * x); q[3] -= h * (wx * x + wy * y + wz * z); const l = 1 / Math.hypot(q[0], q[1], q[2], q[3]); q[0] *= l; q[1] *= l; q[2] *= l; q[3] *= l; return q; },
  slerp(o, a, b, t) { let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]; const s = d < 0 ? -1 : 1; o[0] = a[0] + (b[0] * s - a[0]) * t; o[1] = a[1] + (b[1] * s - a[1]) * t; o[2] = a[2] + (b[2] * s - a[2]) * t; o[3] = a[3] + (b[3] * s - a[3]) * t; const l = 1 / Math.hypot(o[0], o[1], o[2], o[3]); o[0] *= l; o[1] *= l; o[2] *= l; o[3] *= l; return o; },
};
export function planes(o, vp) {                                    // frustum planes from a view-projection matrix
  const m = vp; for (let i = 0; i < 6; i++) { const s = i & 1 ? -1 : 1, r = i >> 1; for (let k = 0; k < 4; k++) o[i * 4 + k] = m[k * 4 + 3] + s * m[k * 4 + r]; const l = Math.hypot(o[i * 4], o[i * 4 + 1], o[i * 4 + 2]); for (let k = 0; k < 4; k++) o[i * 4 + k] /= l; } return o; }
export function boxVisible(p, x0, y0, z0, x1, y1, z1) { for (let i = 0; i < 24; i += 4) if (p[i] * (p[i] > 0 ? x1 : x0) + p[i + 1] * (p[i + 1] > 0 ? y1 : y0) + p[i + 2] * (p[i + 2] > 0 ? z1 : z0) + p[i + 3] < 0) return false; return true; }
export function sphereVisible(p, x, y, z, r) { for (let i = 0; i < 24; i += 4) if (p[i] * x + p[i + 1] * y + p[i + 2] * z + p[i + 3] < -r) return false; return true; }
