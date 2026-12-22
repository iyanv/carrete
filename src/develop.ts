// Revelado: receta + semilla -> JPEG. WebGL2 como camino principal, Canvas 2D de reserva.
// Determinista: todo lo aleatorio (grano, fugas, dominantes) sale de la semilla del fotograma.
import type { Film, Recipe, RGB } from './films';
import { GH, GW, cellPx, developPixel, gainOf, glowGrid, grainBoost, loadLut, sceneEv, type Frame } from './mfilm';
import { encodeBitmap } from './camera';
import { withExif } from './exif';
import { mulberry32 } from './rng';

const MAX_EDGE = 4096; // techo de lado largo en GL (iPhone entrega 4032 como mucho)
const CPU_EDGE = 2560; // el camino CPU es lento: baja resolución sólo en la reserva
const QUALITY = 0.9;

interface Leak { x: number; y: number; r: number; i: number; col: RGB }
export interface Resolved { lut: Uint8Array; wb: RGB; leaks: Leak[]; gseed: [number, number] }

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (v: number) => v * v * (3 - 2 * v);

function hsl(h: number, s: number, l: number): RGB {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => { const k = (n + h / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return [f(0), f(8), f(4)];
}

/** Interpolación monótona (Fritsch–Carlson) sobre 5 puntos equiespaciados. */
function curveAt(p: number[], x: number): number {
  const h = 0.25, n = p.length - 1;
  const d = Array.from({ length: n }, (_, i) => (p[i + 1] - p[i]) / h);
  const m = p.map((_, i) => (i === 0 ? d[0] : i === n ? d[n - 1] : d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2));
  const i = Math.min(n - 1, Math.floor(x / h)), t = (x - i * h) / h;
  const t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * p[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * p[i + 1] + (t3 - t2) * h * m[i + 1];
}

export function resolve(film: Recipe, seed: number): Resolved {
  const rng = mulberry32(seed ^ 0xa5a5a5a5);
  const chaos = film.chaos ?? 0;
  const temp = film.temp + chaos * (rng() - 0.5) * 1.6;
  const tint = film.tint + chaos * (rng() - 0.5) * 1.4;
  // Desviaciones por canal sólo para película caducada (siempre se consumen, para no desalinear la secuencia)
  const gam = [0, 0, 0].map(() => chaos * (rng() - 0.5) * 0.5);
  const cast = [0, 0, 0].map(() => chaos * (rng() - 0.3) * 0.1);

  const lut = new Uint8Array(256 * 4);
  for (let i = 0; i < 256; i++) {
    const x = i / 255;
    let y = clamp01(curveAt(film.curve, x));
    y = film.contrast >= 1 ? y + (smooth(y) - y) * (film.contrast - 1) * 1.6 : 0.5 + (y - 0.5) * film.contrast;
    y = film.blacks + clamp01(y) * (film.whites - film.blacks);
    for (let c = 0; c < 3; c++) {
      let v = y + film.splitShadow[c] * (1 - y) ** 2 + film.splitHigh[c] * y * y;
      v = Math.pow(clamp01(v), 1 + gam[c]) + cast[c] * (1 - x);
      lut[i * 4 + c] = Math.round(clamp01(v) * 255);
    }
    lut[i * 4 + 3] = 255;
  }

  const leaks: Leak[] = [];
  const mono = !!film.mono;
  const want = rng() < film.leak.prob ? (rng() < 0.3 ? 2 : 1) : (rng(), 0);
  for (let k = 0; k < 2; k++) {
    const side = Math.floor(rng() * 4), along = rng(), rad = 0.25 + rng() * 0.35, k2 = 0.6 + rng() * 0.4;
    const hue = film.leak.hues[Math.floor(rng() * film.leak.hues.length)];
    if (k >= want) continue;
    let col = hsl(hue, 1, 0.55);
    if (mono) { const l = col[0] * 0.3 + col[1] * 0.59 + col[2] * 0.11; col = [l, l, l]; }
    const [x, y] = [[-0.05, along], [1.05, along], [along, -0.05], [along, 1.05]][side];
    leaks.push({ x, y, r: rad, i: film.leak.intensity * k2, col });
  }
  while (leaks.length < 2) leaks.push({ x: 0, y: 0, r: 1, i: 0, col: [0, 0, 0] });

  return {
    lut,
    wb: [1 + temp * 0.15, 1 - tint * 0.1, 1 - temp * 0.15],
    leaks,
    gseed: [rng() * 400, rng() * 400],
  };
}

// ---------------------------------------------------------------- WebGL2
const VS = `#version 300 es
void main(){ vec2 p=vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position=vec4(p*2.-1.,0.,1.); }`;

const FS = `#version 300 es
precision highp float;
uniform sampler2D u_img, u_lut;
uniform vec2 u_res, u_seed;
uniform vec3 u_wb, u_mono, u_halCol, u_leakCol[2];
uniform vec4 u_leak[2];
uniform float u_isMono, u_sat, u_vigAmt, u_vigSize, u_halAmt, u_halThr, u_halRad, u_halLod, u_grainAmt, u_grainSize, u_grainChroma;
out vec4 o;
float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec3 lut(vec3 c){ return vec3(texture(u_lut,vec2((c.r*255.+.5)/256.,.5)).r, texture(u_lut,vec2((c.g*255.+.5)/256.,.5)).g, texture(u_lut,vec2((c.b*255.+.5)/256.,.5)).b); }
void main(){
  float L=max(u_res.x,u_res.y);
  vec2 uv=gl_FragCoord.xy/u_res, t=vec2(uv.x,1.-uv.y);
  vec3 c=textureLod(u_img,t,0.).rgb;
  float halo=0.;
  if(u_halAmt>0.){
    vec2 r=u_halRad*L/u_res;
    for(int i=0;i<12;i++){ float a=6.2831853*float(i)/12.; vec3 s=textureLod(u_img,t+vec2(cos(a),sin(a))*r,u_halLod).rgb;
      halo+=max(dot(s,vec3(.2126,.7152,.0722))-u_halThr,0.)/(1.-u_halThr); }
    halo/=12.;
  }
  c=c*u_wb+u_halCol*halo*u_halAmt;
  if(u_isMono>.5) c=vec3(dot(c,u_mono)); else { float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,u_sat); }
  c=lut(clamp(c,0.,1.));
  float r=length((uv-.5)*u_res/L)*1.4142;
  c*=1.-u_vigAmt*smoothstep(u_vigSize,1.1,r);
  for(int i=0;i<2;i++){ float d=length((uv-u_leak[i].xy)*u_res/L)/u_leak[i].z;
    c=1.-(1.-c)*(1.-u_leakCol[i]*u_leak[i].w*exp(-d*d*2.)); }
  float gs=max(1.,u_grainSize*L); vec2 cell=floor(gl_FragCoord.xy/gs);
  float n=(h(cell+u_seed)+h(cell*1.37+u_seed*1.7+11.)+h(cell*.77+u_seed*.3+29.))/3.-.5;
  vec3 nc=vec3(n)+u_grainChroma*vec3(h(cell+u_seed+3.1)-.5,h(cell+u_seed+7.7)-.5,h(cell+u_seed+13.3)-.5)*.6;
  float lum=dot(c,vec3(.299,.587,.114));
  c+=nc*u_grainAmt*(.35+.65*4.*lum*(1.-lum))*3.5;
  o=vec4(clamp(c,0.,1.),1.);
}`;

interface GL { gl: WebGL2RenderingContext; canvas: HTMLCanvasElement; prog: WebGLProgram; lutTex: WebGLTexture; imgTex: WebGLTexture; m?: { prog: WebGLProgram; lut3: WebGLTexture; glowTex: WebGLTexture } }
let glState: GL | null | undefined;

function initGL(): GL | null {
  if (glState !== undefined && !glState?.gl.isContextLost()) return glState;
  glState = null;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true });
    if (!gl) return null;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('link');
    glState = { gl, canvas, prog, lutTex: gl.createTexture()!, imgTex: gl.createTexture()! };
  } catch (e) {
    console.warn('WebGL2 no disponible, uso Canvas 2D', e);
  }
  return glState;
}

function renderGL(g: GL, bmp: ImageBitmap, film: Recipe, p: Resolved): HTMLCanvasElement {
  const { gl, canvas, prog } = g;
  canvas.width = bmp.width; canvas.height = bmp.height;
  gl.viewport(0, 0, bmp.width, bmp.height);
  gl.useProgram(prog);
  const tex = (unit: number, t: WebGLTexture, mip: boolean) => {
    gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  };
  tex(0, g.imgTex, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
  gl.generateMipmap(gl.TEXTURE_2D);
  tex(1, g.lutTex, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, p.lut);
  const u = (n: string) => gl.getUniformLocation(prog, n);
  const L = Math.max(bmp.width, bmp.height), radPx = film.halation.radius * L;
  gl.uniform1i(u('u_img'), 0); gl.uniform1i(u('u_lut'), 1);
  gl.uniform2f(u('u_res'), bmp.width, bmp.height);
  gl.uniform2f(u('u_seed'), p.gseed[0], p.gseed[1]);
  gl.uniform3fv(u('u_wb'), p.wb);
  gl.uniform3fv(u('u_mono'), film.mono ?? [0, 0, 0]);
  gl.uniform1f(u('u_isMono'), film.mono ? 1 : 0);
  gl.uniform1f(u('u_sat'), film.saturation);
  gl.uniform1f(u('u_vigAmt'), film.vignette.amount); gl.uniform1f(u('u_vigSize'), film.vignette.size);
  gl.uniform1f(u('u_halAmt'), film.halation.amount); gl.uniform1f(u('u_halThr'), film.halation.threshold);
  gl.uniform1f(u('u_halRad'), film.halation.radius); gl.uniform1f(u('u_halLod'), Math.max(0, Math.log2(radPx * 0.6)));
  gl.uniform3fv(u('u_halCol'), film.halation.color);
  gl.uniform4fv(u('u_leak'), p.leaks.flatMap((k) => [k.x, k.y, k.r, k.i]));
  gl.uniform3fv(u('u_leakCol'), p.leaks.flatMap((k) => k.col));
  gl.uniform1f(u('u_grainAmt'), film.grain.amount); gl.uniform1f(u('u_grainSize'), film.grain.size);
  gl.uniform1f(u('u_grainChroma'), film.grain.chroma);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  return canvas;
}

// ---------------------------------------------------------------- M-Film: tabla 3D + EV + halación + grano (ver mfilm.ts)
const FS_M = `#version 300 es
precision highp float;
precision highp sampler3D;
uniform sampler2D u_img, u_glow;
uniform sampler3D u_lut;
uniform vec2 u_res;
uniform vec3 u_halc;
uniform float u_gain, u_thr, u_halAmt, u_grain, u_k, u_cell, u_mono;
uniform uint u_seed;
out vec4 o;
const float GWT[9] = float[9](0., .54296875, .87109375, .96484375, .98828125, .9609375, .79296875, .453125, 0.);
uint pcg(uint v){ uint s=v*747796405u+2891336453u; uint w=((s>>((s>>28u)+4u))^s)*277803737u; return (w>>22u)^w; }
float nz(ivec2 c,uint ch){ uint h=pcg(uint(c.x)+pcg(uint(c.y)+pcg(u_seed+(ch+1u)*2654435761u))); return float(h>>8u)/8388608.-1.; }
float draw(ivec2 c,uint ch){ return (nz(c,ch)+u_k*(nz(c-ivec2(1,0),ch)+nz(c-ivec2(0,1),ch)))*inversesqrt(1.+2.*u_k*u_k); }
float cin(float v){ float x=clamp(v,0.,16.)*(1.-.0108)+.0108; return clamp((685.+300.*log2(x)*.30102999566)/1023.,0.,1.)*32.; }
void main(){
  ivec2 ip=ivec2(int(gl_FragCoord.x), int(u_res.y)-1-int(gl_FragCoord.y));
  vec3 s=texelFetch(u_img,ip,0).rgb;
  vec3 l=pow(mix(pow((s+.055)/1.055,vec3(2.4)),s/12.92,step(s,vec3(.04045))),vec3(.72));
  l=min(l,1.); vec3 c=l*(1.+2.*l*l*l*l)*u_gain;
  vec2 f=(vec2(ip)+.5)*2./u_res-1.;
  float vig=1.-.06*dot(f,f);
  float gl=0.;
  if(u_halAmt>0.){
    gl=texture(u_glow,(vec2(ip)+.5)/u_res).r;
    float own=dot(c,vec3(.2126,.7152,.0722))-u_thr;
    if(own>0.) gl=max(0.,gl-own);
    gl*=u_halAmt;
  }
  c=c*vig+gl*u_halc;
  vec3 col=texture(u_lut,(vec3(cin(c.r),cin(c.g),cin(c.b))+.5)/33.).rgb;
  ivec2 cell=ivec2(floor(vec2(ip)/u_cell));
  float lw=clamp(dot(col,vec3(.299,.587,.114)),0.,1.)*8.; int li=min(int(lw),7);
  float amp=u_grain*mix(GWT[li],GWT[li+1],lw-float(li))*1.7320508;
  float sh=draw(cell,0u);
  if(u_mono>.5) col+=sh*amp;
  else col+=vec3(.75*sh+.66*draw(cell,1u),.75*sh+.66*draw(cell,2u),.75*sh+.66*draw(cell,3u))*amp;
  o=vec4(clamp(col,0.,1.),1.);
}`;

function initM(g: GL) {
  if (g.m) return g.m;
  const { gl } = g;
  const sh = (type: number, src: string) => {
    const x = gl.createShader(type)!; gl.shaderSource(x, src); gl.compileShader(x);
    if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x) ?? 'shader');
    return x;
  };
  const prog = gl.createProgram()!;
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS_M));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('link M-Film');
  g.m = { prog, lut3: gl.createTexture()!, glowTex: gl.createTexture()! };
  return g.m;
}

/** Lo que se decide mirando la foto entera en pequeño: EV del escáner, ganancia y rejilla del resplandor. */
export function frameParams(bmp: ImageBitmap | HTMLCanvasElement, look: import('./mfilm').Look) {
  const L = Math.max(bmp.width, bmp.height), k = Math.min(1, 480 / L), w = Math.max(8, Math.round(bmp.width * k)), h = Math.max(8, Math.round(bmp.height * k));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.imageSmoothingQuality = 'high'; x.drawImage(bmp, 0, 0, w, h);
  const px = x.getImageData(0, 0, w, h).data;
  const ev = sceneEv(px, look), gain = gainOf(ev, look);
  const glow = look.hal > 0 ? glowGrid(px, w, h, gain, look) : null;
  c.width = c.height = 0;
  return { ev, gain, glow };
}

function renderMGL(g: GL, bmp: ImageBitmap, film: Film, lut: Uint8Array, seed: number): HTMLCanvasElement {
  const look = film.look!, m = initM(g), { gl, canvas } = g;
  const { ev, gain, glow } = frameParams(bmp, look);
  canvas.width = bmp.width; canvas.height = bmp.height;
  gl.viewport(0, 0, bmp.width, bmp.height);
  gl.useProgram(m.prog);
  const tex2 = (unit: number, t: WebGLTexture, linear: boolean) => {
    gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, linear ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, linear ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  };
  tex2(0, g.imgTex, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
  tex2(1, m.glowTex, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, GW, GH, 0, gl.RED, gl.FLOAT, glow ?? new Float32Array(GW * GH));
  gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_3D, m.lut3);
  for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_3D, p, v);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGB8, 33, 33, 33, 0, gl.RGB, gl.UNSIGNED_BYTE, lut);
  const u = (n: string) => gl.getUniformLocation(m.prog, n);
  gl.uniform1i(u('u_img'), 0); gl.uniform1i(u('u_glow'), 1); gl.uniform1i(u('u_lut'), 2);
  gl.uniform2f(u('u_res'), bmp.width, bmp.height);
  gl.uniform1f(u('u_gain'), gain); gl.uniform1f(u('u_thr'), look.thr); gl.uniform1f(u('u_halAmt'), look.hal);
  gl.uniform3fv(u('u_halc'), look.halc);
  gl.uniform1f(u('u_grain'), look.grain * grainBoost(ev));
  gl.uniform1f(u('u_k'), Math.max(0, Math.min(0.8, (look.gsize - 0.2) * 1.2)));
  gl.uniform1f(u('u_cell'), cellPx(Math.max(bmp.width, bmp.height)));
  gl.uniform1f(u('u_mono'), look.mono ? 1 : 0);
  gl.uniform1ui(u('u_seed'), seed >>> 0);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  return canvas;
}

/** Mismo revelado en CPU (reserva sin WebGL2, y referencia para los tests). Resolución limitada a CPU_EDGE. */
export function renderMCPU(bmp: ImageBitmap | HTMLCanvasElement, film: Film, lut: Uint8Array, seed: number): HTMLCanvasElement {
  const look = film.look!, k = Math.min(1, CPU_EDGE / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high'; ctx.drawImage(bmp, 0, 0, w, h);
  const img = ctx.getImageData(0, 0, w, h), d = img.data;
  const { ev, gain, glow } = frameParams(cv, look);
  const f: Frame = { w, h, gain, look, lut, glow, seed, ev };
  const o = [0, 0, 0];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    developPixel(d, i, x, y, f, o);
    d[i] = o[0]; d[i + 1] = o[1]; d[i + 2] = o[2];
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}

// ---------------------------------------------------------------- Canvas 2D (reserva)
function hash2(x: number, y: number, a: number, b: number): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(Math.floor(a * 1000) + Math.floor(b * 7), 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function renderCPU(bmp: ImageBitmap, film: Recipe, p: Resolved): HTMLCanvasElement {
  const k = Math.min(1, CPU_EDGE / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k), L = Math.max(w, h);
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, 0, 0, w, h);
  const img = ctx.getImageData(0, 0, w, h), d = img.data;

  // Halación: versión reducida (el reescalado hace de desenfoque) muestreada en anillo
  const radPx = film.halation.radius * L, shrink = Math.max(1, 2 ** Math.round(Math.log2(Math.max(1, radPx * 0.6))));
  const sw = Math.max(1, Math.round(w / shrink)), sh = Math.max(1, Math.round(h / shrink));
  const sc = document.createElement('canvas'); sc.width = sw; sc.height = sh;
  const sctx = sc.getContext('2d', { willReadFrequently: true })!;
  sctx.imageSmoothingQuality = 'high'; sctx.drawImage(cv, 0, 0, sw, sh);
  const sd = sctx.getImageData(0, 0, sw, sh).data;
  const ring = Array.from({ length: 12 }, (_, i) => [Math.cos((i / 12) * Math.PI * 2) * radPx, Math.sin((i / 12) * Math.PI * 2) * radPx]);
  const { threshold: thr, amount: hAmt, color: hCol } = film.halation;
  const lutv = (v: number, ch: number) => p.lut[Math.round(clamp01(v) * 255) * 4 + ch] / 255;
  const gs = Math.max(1, film.grain.size * L), mono = film.mono;

  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 4;
    let r = d[o] / 255, g = d[o + 1] / 255, b = d[o + 2] / 255;
    let halo = 0;
    if (hAmt > 0) {
      for (const [dx, dy] of ring) {
        const sx = Math.min(sw - 1, Math.max(0, Math.round((x + dx) / shrink))), sy = Math.min(sh - 1, Math.max(0, Math.round((y + dy) / shrink)));
        const so = (sy * sw + sx) * 4;
        halo += Math.max((0.2126 * sd[so] + 0.7152 * sd[so + 1] + 0.0722 * sd[so + 2]) / 255 - thr, 0) / (1 - thr);
      }
      halo /= 12;
    }
    r = r * p.wb[0] + hCol[0] * halo * hAmt; g = g * p.wb[1] + hCol[1] * halo * hAmt; b = b * p.wb[2] + hCol[2] * halo * hAmt;
    if (mono) r = g = b = r * mono[0] + g * mono[1] + b * mono[2];
    else { const l = 0.2126 * r + 0.7152 * g + 0.0722 * b; r = l + (r - l) * film.saturation; g = l + (g - l) * film.saturation; b = l + (b - l) * film.saturation; }
    r = lutv(r, 0); g = lutv(g, 1); b = lutv(b, 2);
    const rr = Math.hypot((x / w - 0.5) * w / L, (y / h - 0.5) * h / L) * 1.4142;
    const v = 1 - film.vignette.amount * smooth(clamp01((rr - film.vignette.size) / (1.1 - film.vignette.size)));
    r *= v; g *= v; b *= v;
    for (const lk of p.leaks) {
      if (!lk.i) continue;
      const dd = Math.hypot((x / w - lk.x) * w / L, ((h - y) / h - lk.y) * h / L) / lk.r, e = lk.i * Math.exp(-dd * dd * 2);
      r = 1 - (1 - r) * (1 - lk.col[0] * e); g = 1 - (1 - g) * (1 - lk.col[1] * e); b = 1 - (1 - b) * (1 - lk.col[2] * e);
    }
    const cx = Math.floor(x / gs), cy = Math.floor((h - y) / gs), [sa, sb] = p.gseed, ch = film.grain.chroma;
    const n = (hash2(cx, cy, sa, sb) + hash2(cx, cy, sa + 1, sb) + hash2(cx, cy, sa, sb + 1)) / 3 - 0.5;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b, gw = film.grain.amount * (0.35 + 0.65 * 4 * lum * (1 - lum)) * 3.5;
    r += (n + ch * (hash2(cx, cy, sa + 3, sb) - 0.5) * 0.6) * gw;
    g += (n + ch * (hash2(cx, cy, sa + 5, sb) - 0.5) * 0.6) * gw;
    b += (n + ch * (hash2(cx, cy, sa + 7, sb) - 0.5) * 0.6) * gw;
    d[o] = clamp01(r) * 255; d[o + 1] = clamp01(g) * 255; d[o + 2] = clamp01(b) * 255;
  }
  sc.width = sc.height = 0;
  ctx.putImageData(img, 0, 0);
  return cv;
}

// ---------------------------------------------------------------- API
export const canWebGL2 = () => !!initGL();

function stampDate(ctx: CanvasRenderingContext2D, w: number, h: number, date: number, color: string) {
  const d = new Date(date), L = Math.max(w, h), pad = (n: number) => String(n).padStart(2, '0');
  const text = `'${pad(d.getFullYear() % 100)}  ${pad(d.getMonth() + 1)}  ${pad(d.getDate())}`;
  ctx.font = `bold ${Math.round(L * 0.026)}px "Courier Prime", "Courier New", monospace`;
  ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
  ctx.shadowColor = color; ctx.shadowBlur = L * 0.008; ctx.fillStyle = color; ctx.globalAlpha = 0.9;
  ctx.fillText(text, w - L * 0.04, h - L * 0.04);
}

export async function develop(
  src: Blob, film: Film, seed: number, o: { stamp: boolean; date: number; forceCPU?: boolean },
): Promise<Blob> {
  if (o.stamp) await document.fonts.load('bold 40px "Courier Prime"').catch(() => {});
  let bmp = await createImageBitmap(src);
  const k = Math.min(1, MAX_EDGE / Math.max(bmp.width, bmp.height));
  if (k < 1) { const s = await createImageBitmap(bmp, { resizeWidth: Math.round(bmp.width * k), resizeHeight: Math.round(bmp.height * k), resizeQuality: 'high' }); bmp.close(); bmp = s; }
  const g = o.forceCPU ? null : initGL();
  let res: HTMLCanvasElement;
  if (film.look) {
    const lut = await loadLut(film.key!);
    try { res = g ? renderMGL(g, bmp, film, lut, seed) : renderMCPU(bmp, film, lut, seed); }
    catch (e) { console.warn('Fallo GL, uso Canvas 2D', e); res = renderMCPU(bmp, film, lut, seed); }
  } else {
    const rec = film.recipe!, p = resolve(rec, seed);
    try { res = g ? renderGL(g, bmp, rec, p) : renderCPU(bmp, rec, p); }
    catch (e) { console.warn('Fallo GL, uso Canvas 2D', e); res = renderCPU(bmp, rec, p); }
  }
  bmp.close();
  const out = document.createElement('canvas'); out.width = res.width; out.height = res.height;
  const ctx = out.getContext('2d')!;
  ctx.drawImage(res, 0, 0);
  if (res !== glState?.canvas) res.width = res.height = 0; // canvas temporal de la reserva CPU
  if (o.stamp) stampDate(ctx, out.width, out.height, o.date, film.stamp.color);
  // El JPEG se codifica en el worker (no bloquea la interfaz mientras se ve el fotograma anterior); si no hay worker, en el hilo principal
  const jpeg = await (async () => { try { return await encodeBitmap(await createImageBitmap(out), out.width, out.height, QUALITY); } catch { return null; } })()
    ?? await new Promise<Blob>((ok, no) => out.toBlob((b) => (b ? ok(b) : no(new Error('toBlob'))), 'image/jpeg', QUALITY));
  out.width = out.height = 0;
  if (glState) glState.canvas.width = glState.canvas.height = 1; // suelta el framebuffer grande entre fotogramas
  return withExif(jpeg, o.date);
}
