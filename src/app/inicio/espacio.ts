/**
 * Fondo de la página de inicio hecho con WebGL y sin librerías. Bajar por la página es viajar:
 * cada sección es una parada (ver `DESTINOS`) y entre una y otra cambia el cielo.
 *
 * - De noche (tema oscuro) es el espacio: una nebulosa con la Vía Láctea que cambia de color y gira,
 *   y estrellas en 3D; las cercanas se acercan a la cámara y, si el viaje va rápido, dejan estela.
 *   En la última parada asoma abajo el planeta hogar.
 * - De día (tema claro) es un viaje por el día: el cielo va del amanecer al atardecer y se atraviesan
 *   capas de nubes con profundidad.
 *
 * Entrar al cuarto (`aterrizar`) es zambullirse en el planeta de noche, o atravesar las nubes de día.
 *
 * Son dos canvas: el cielo (nebulosa o día), a baja resolución porque es todo difuso, y las estrellas
 * y el planeta a resolución completa. Si no hay WebGL, `crear()` devuelve null y queda el fondo estático.
 */

// ---------- Destinos: una parada por sección, en el mismo orden que la página ----------

type Color = [number, number, number];
interface Destino {
  // Noche
  gasA: Color;
  gasB: Color;
  rosa: number;
  ambar: number;
  giro: number;
  // Día: color del cielo arriba y en el horizonte, y dónde está el sol (y de -0.5 a 0.5)
  arriba: Color;
  horizonte: Color;
  sol: [number, number];
}

export const DESTINOS: Destino[] = [
  // Portada: la Vía Láctea / el amanecer
  { gasA: [0.3, 0.2, 0.66], gasB: [0.06, 0.26, 0.5], rosa: 0.55, ambar: 0.45, giro: 0, arriba: [0.56, 0.7, 0.95], horizonte: [1.0, 0.82, 0.68], sol: [-0.7, -0.32] },
  // Proyectos: gas cálido / la mañana
  { gasA: [0.5, 0.22, 0.16], gasB: [0.24, 0.14, 0.42], rosa: 0.45, ambar: 0.95, giro: 0.45, arriba: [0.42, 0.66, 0.98], horizonte: [0.96, 0.92, 0.86], sol: [-0.45, 0.08] },
  // Cómo trabajo: azul frío / el mediodía
  { gasA: [0.05, 0.34, 0.46], gasB: [0.12, 0.2, 0.52], rosa: 0.12, ambar: 0.2, giro: -0.35, arriba: [0.32, 0.6, 0.98], horizonte: [0.82, 0.91, 1.0], sol: [0.0, 0.36] },
  // Stack: azul profundo / la tarde
  { gasA: [0.1, 0.16, 0.55], gasB: [0.05, 0.1, 0.32], rosa: 0.2, ambar: 0.3, giro: 0.9, arriba: [0.4, 0.62, 0.95], horizonte: [1.0, 0.9, 0.74], sol: [0.4, 0.18] },
  // Formación: una nube rosada donde nacen estrellas / la hora dorada
  { gasA: [0.62, 0.16, 0.42], gasB: [0.32, 0.16, 0.62], rosa: 1.25, ambar: 0.5, giro: 0.2, arriba: [0.52, 0.56, 0.86], horizonte: [1.0, 0.74, 0.5], sol: [0.68, -0.08] },
  // Contacto: llegar a casa / el atardecer
  { gasA: [0.3, 0.2, 0.66], gasB: [0.4, 0.22, 0.42], rosa: 0.5, ambar: 0.8, giro: -0.6, arriba: [0.38, 0.38, 0.72], horizonte: [1.0, 0.58, 0.42], sol: [0.8, -0.36] },
];

/** El planeta hogar, en "alturas de pantalla" (y de -1 abajo a 1 arriba). */
const HOGAR = { x: 0.25, y: -2.72, radio: 2.35, color: [0.16, 0.42, 0.78] as Color, amanecer: [0.95, 0.62, 0.3] as Color };

// ---------- Shaders ----------

const RUIDO = `
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float ruido(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 5; i++) { v += a * ruido(p); p = m * p; a *= 0.5; }
  return v;
}
`;

const VERT_PANTALLA = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

const FRAG_NEBULOSA = `
precision highp float;
uniform vec2 uRes;
uniform float uT;
uniform vec2 uDesp;
uniform float uBrillo;
uniform vec3 uGasA;
uniform vec3 uGasB;
uniform float uRosa;
uniform float uAmbar;
uniform float uGiro;
${RUIDO}
void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
  vec2 p = uv * 1.35 + uDesp;
  float t = uT * 0.008;

  // Gas deformado sobre sí mismo: da las formas de humo de una nebulosa
  vec2 q = vec2(fbm(p + vec2(0.0, t)), fbm(p + vec2(5.2, 1.3) - t));
  vec2 r = vec2(fbm(p + 3.0 * q + vec2(1.7, 9.2) + t * 0.7), fbm(p + 3.0 * q + vec2(8.3, 2.8) - t * 0.5));
  float f = fbm(p + 2.4 * r);

  // Banda de la Vía Láctea, que gira de una parada a otra, con polvo oscuro y un núcleo más cálido
  float cg = cos(uGiro), sg = sin(uGiro);
  vec2 b = mat2(cg, -sg, sg, cg) * uv;
  float d = dot(b, normalize(vec2(0.62, 1.0))) - 0.06 + 0.16 * (fbm(p * 0.6) - 0.5);
  float banda = exp(-pow(d / 0.46, 2.0));
  float lineaBanda = exp(-pow(d / 0.16, 2.0));
  float a = dot(b, normalize(vec2(1.0, -0.62)));
  float nucleo = exp(-pow((a - 0.35) / 0.55, 2.0)) * lineaBanda;
  float polvo = smoothstep(0.46, 0.76, fbm(p * 2.6 + r * 1.3));

  vec3 fondo = vec3(0.040, 0.043, 0.098);
  vec3 col = fondo;
  float densidad = f * f * 1.6;
  col += mix(uGasB, uGasA, clamp(q.x * 1.3 - 0.1, 0.0, 1.0)) * densidad * (0.3 + 0.9 * banda) * 0.85;
  col += vec3(0.56, 0.15, 0.42) * smoothstep(0.55, 0.85, f) * smoothstep(0.4, 0.8, r.y) * (banda * 0.6 + 0.25) * uRosa;
  float leche = banda * 0.10 + lineaBanda * 0.12 + nucleo * 0.22;
  col += vec3(0.66, 0.63, 0.82) * leche * (0.55 + 0.9 * fbm(p * 7.0));
  col += vec3(0.90, 0.58, 0.26) * (pow(f, 3.0) * banda * 0.45 + nucleo * 0.16) * uAmbar;
  col *= 1.0 - polvo * (banda * 0.72 + nucleo * 0.2);
  col *= 1.0 - 0.30 * dot(uv, uv);
  col = mix(fondo, col, uBrillo);
  gl_FragColor = vec4(col, 1.0);
}
`;

/** Cielo de día: degradé con sol y tres capas de nubes a distinta distancia. */
const FRAG_DIA = `
precision highp float;
uniform vec2 uRes;
uniform float uT;
uniform float uViaje;
uniform vec3 uArriba;
uniform vec3 uHorizonte;
uniform vec2 uSol;
uniform float uZoom;
uniform float uSuave;
${RUIDO}
void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
  float h = clamp(uv.y + 0.5, 0.0, 1.0);
  vec3 col = mix(uHorizonte, uArriba, smoothstep(0.0, 1.0, h));

  // Sol: un disco suave y un resplandor grande alrededor
  float ds = length(uv - uSol);
  vec3 luzSol = vec3(1.0, 0.88, 0.66);
  col += luzSol * (exp(-ds * 4.5) * 0.32 + smoothstep(0.075, 0.05, ds) * 0.55);

  // Tres capas de nubes: las cercanas se mueven más con el viaje y, al entrar al cuarto, se agrandan más rápido
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    float cerca = 1.0 + fk;
    float acercar = 1.0 + uZoom * uZoom * (3.0 + fk * 5.0);
    vec2 p = uv / acercar;
    p = p * vec2(1.1, 2.6) * (1.0 + fk * 0.45) + vec2(uT * 0.006 * cerca + fk * 17.3, uViaje * (0.5 + fk * 0.6));
    float n = fbm(p);
    float nube = smoothstep(0.5 - fk * 0.02, 0.78, n);
    // Más arriba hay menos nubes; la capa cercana ocupa más pantalla
    nube *= smoothstep(-0.8, 0.15 + fk * 0.2, 0.3 - uv.y * (0.8 - fk * 0.3)) * (0.78 + fk * 0.11);
    // Iluminadas desde el lado del sol
    float relieve = fbm(p + normalize(uSol - uv + 1e-4) * 0.08) - n;
    vec3 colNube = mix(mix(uHorizonte, vec3(1.0), 0.6), vec3(1.0, 0.99, 0.97), clamp(0.6 + relieve * 6.0, 0.0, 1.0));
    col = mix(col, colNube, nube);
  }

  // Al atravesar las nubes todo se vuelve blanco
  col = mix(col, vec3(1.0), smoothstep(0.45, 0.95, uZoom) * 0.85);
  // Suavizado hacia el crema de la página para que el contenido se lea bien
  col = mix(vec3(0.984, 0.98, 0.969), col, uSuave);
  gl_FragColor = vec4(col, 1.0);
}
`;

const VERT_ESTRELLAS = `
attribute vec3 aPos;
attribute vec4 aDatos; // brillo (0-1), temperatura (0-1), semilla (0-1), tipo (0 lejana, 1 viaja)
uniform float uT;
uniform float uViaje;
uniform vec2 uCam;
uniform vec2 uAspecto;
uniform float uPx;
varying vec3 vColor;
varying float vAlfa;
varying float vPuntas;

vec3 colorDe(float t) {
  vec3 azul = vec3(0.70, 0.80, 1.00);
  vec3 blanca = vec3(1.00, 0.98, 0.96);
  vec3 amarilla = vec3(1.00, 0.91, 0.76);
  vec3 naranja = vec3(1.00, 0.74, 0.52);
  if (t < 0.33) return mix(azul, blanca, t / 0.33);
  if (t < 0.70) return mix(blanca, amarilla, (t - 0.33) / 0.37);
  return mix(amarilla, naranja, (t - 0.70) / 0.30);
}

void main() {
  float brillo = aDatos.x;
  float semilla = aDatos.z;
  float viaja = aDatos.w;

  float lejos = 3.0 + aPos.z * 6.0;
  float cerca = mix(0.18, 3.2, fract(aPos.z - uViaje));
  float dist = mix(lejos, cerca, viaja);

  vec2 xy = (aPos.xy - uCam) / dist;
  gl_Position = vec4(xy * uAspecto, 0.0, 1.0);

  float entrada = viaja > 0.5 ? smoothstep(3.2, 2.4, dist) * smoothstep(0.18, 0.45, dist) : 1.0;
  float cercania = viaja > 0.5 ? clamp(1.6 / dist, 0.6, 3.2) : 1.0;
  float centelleo = 0.78 + 0.22 * sin(uT * (0.6 + semilla * 1.8) + semilla * 60.0);

  vAlfa = (0.28 + brillo * 0.95) * entrada * centelleo;
  vColor = colorDe(aDatos.y);
  vPuntas = smoothstep(0.86, 0.98, brillo);
  gl_PointSize = (2.2 + brillo * 5.5 + vPuntas * 16.0) * cercania * uPx;
}
`;

const FRAG_ESTRELLAS = `
precision mediump float;
varying vec3 vColor;
varying float vAlfa;
varying float vPuntas;

void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(c, c);
  if (r2 > 1.0) discard;
  float escala = 1.0 + vPuntas * 4.0;
  float nucleo = exp(-r2 * 26.0 * escala);
  float halo = exp(-r2 * 5.0 * escala) * 0.32;
  // Destello en cruz de las estrellas más brillantes, como en las fotos de telescopio
  float puntas = (exp(-abs(c.x) * 34.0) * exp(-abs(c.y) * 3.2) + exp(-abs(c.y) * 34.0) * exp(-abs(c.x) * 3.2)) * vPuntas * 0.75;
  float a = (nucleo + halo + puntas) * vAlfa;
  gl_FragColor = vec4(vColor * a, a);
}
`;

/** Estelas: cada estrella viajera es una línea entre donde está y donde estaba hace un instante. */
const VERT_ESTELA = `
attribute vec3 aPos;
attribute vec2 aDatos; // brillo, cola (0 cabeza, 1 cola)
uniform float uViaje;
uniform float uEstela;
uniform vec2 uCam;
uniform vec2 uAspecto;
varying float vA;
void main() {
  float zc = fract(aPos.z - uViaje);
  float z = clamp(zc + uEstela * aDatos.y, 0.0, 1.0);
  float dist = mix(0.18, 3.2, z);
  vec2 xy = (aPos.xy - uCam) / dist;
  gl_Position = vec4(xy * uAspecto, 0.0, 1.0);
  float distC = mix(0.18, 3.2, zc);
  float entrada = smoothstep(3.2, 2.2, distC) * smoothstep(0.18, 0.5, distC);
  vA = entrada * (1.0 - aDatos.y) * (0.3 + aDatos.x * 0.7);
}
`;

const FRAG_ESTELA = `
precision mediump float;
varying float vA;
uniform float uFuerza;
void main() {
  float a = vA * uFuerza;
  gl_FragColor = vec4(vec3(0.82, 0.86, 1.0) * a, a);
}
`;

const VERT_PLANETA = `
attribute vec2 aPos;
uniform vec2 uCentro;
uniform float uRadio;
uniform vec2 uAspecto;
varying vec2 vP;
void main() {
  vP = aPos * 1.35;
  gl_Position = vec4((uCentro + vP * uRadio) * uAspecto, 0.0, 1.0);
}
`;

/** El planeta hogar: océanos, continentes y nubes, con atmósfera y el amanecer asomando por el borde. */
const FRAG_PLANETA = `
precision highp float;
varying vec2 vP;
uniform vec3 uColor;
uniform vec3 uAmanecer;
uniform float uVis;
uniform float uT;
uniform float uDetalle;
${RUIDO}
void main() {
  vec2 p = vP;
  float r = length(p);
  vec3 luz = normalize(vec3(-0.55, 0.6, 0.6));
  vec3 aire = vec3(0.38, 0.62, 1.0);
  // Al acercarse se ven detalles más chicos del terreno y las nubes
  vec2 pt = p * sqrt(uDetalle);
  vec4 res = vec4(0.0);
  if (r < 1.0) {
    vec3 n = vec3(p, sqrt(1.0 - r * r));
    float tierra = smoothstep(0.52, 0.58, fbm(pt * 2.2 + 11.0));
    vec3 sup = mix(uColor, vec3(0.22, 0.36, 0.2), tierra);
    float nubes = smoothstep(0.5, 0.8, fbm(pt * 3.5 + vec2(uT * 0.004, 0.0)));
    sup = mix(sup, vec3(0.92, 0.94, 1.0), nubes * 0.85);
    float difusa = clamp(dot(n, luz), 0.0, 1.0);
    vec3 col = sup * (0.035 + difusa * 1.05) * pow(n.z, 0.35);
    col += aire * pow(1.0 - n.z, 2.5) * (0.25 + difusa) * 0.9;
    res = vec4(col, 1.0);
  }
  // Halo de la atmósfera por fuera del disco, más fuerte del lado del sol
  float halo = exp(-max(r - 1.0, 0.0) * 9.0) * smoothstep(0.98, 1.0, r);
  float lado = clamp(dot(normalize(p + 1e-4), normalize(vec2(-0.55, 0.6))) * 0.5 + 0.6, 0.0, 1.0);
  res.rgb += aire * halo * lado * 0.8 * (1.0 - res.a);
  res.a = max(res.a, halo * lado * 0.8);
  // El sol asomando por el borde
  vec2 sol = normalize(vec2(-0.55, 0.6));
  float brillo = exp(-length(p - sol) * 7.0) * smoothstep(0.9, 1.02, r) * (1.0 - smoothstep(1.0, 1.2, r));
  res.rgb += uAmanecer * brillo * 1.4;
  res.a = max(res.a, clamp(brillo * 1.2, 0.0, 1.0));
  // Se apaga antes del borde del rectángulo, para que nunca se note el recorte
  res *= 1.0 - smoothstep(0.82, 1.0, max(abs(vP.x), abs(vP.y)) / 1.35);
  gl_FragColor = res * uVis;
}
`;

// ---------- WebGL ----------

function compilar(gl: WebGLRenderingContext, vert: string, frag: string): WebGLProgram | null {
  const programa = gl.createProgram();
  if (!programa) return null;
  for (const [tipo, fuente] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]] as const) {
    const s = gl.createShader(tipo);
    if (!s) return null;
    gl.shaderSource(s, fuente);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      console.warn('[espacio] shader:', gl.getShaderInfoLog(s));
      return null;
    }
    gl.attachShader(programa, s);
  }
  gl.linkProgram(programa);
  if (!gl.getProgramParameter(programa, gl.LINK_STATUS)) {
    console.warn('[espacio] programa:', gl.getProgramInfoLog(programa));
    return null;
  }
  return programa;
}

function contexto(c: HTMLCanvasElement, transparente: boolean): WebGLRenderingContext | null {
  return c.getContext('webgl', { alpha: transparente, antialias: false, depth: false, premultipliedAlpha: true, powerPreference: 'low-power' });
}

/** Intensidad de la banda de la Vía Láctea en un punto de la pantalla (misma cuenta que el shader, sin el ruido). */
function enBanda(x: number, y: number): number {
  const d = (x * 0.62 + y) / Math.hypot(0.62, 1) - 0.06;
  return Math.exp(-((d / 0.4) ** 2));
}

const mezclar = (a: number, b: number, t: number) => a + (b - a) * t;
const mezclarColor = (a: Color, b: Color, t: number): Color => [mezclar(a[0], b[0], t), mezclar(a[1], b[1], t), mezclar(a[2], b[2], t)];
const suave = (t: number) => t * t * (3 - 2 * t);
const entre = (t: number, a: number, b: number) => Math.max(0, Math.min(1, (t - a) / (b - a)));

export type Modo = 'noche' | 'dia';

export class Espacio {
  private cuadro = 0;
  private readonly inicio = performance.now();
  private ultimoCielo = -1;
  private ancho = 0;
  private alto = 0;
  private escala = 1;
  private escalaCielo = 0.4;
  private lejanas = 0;
  private viajeras = 0;
  private buffers: Record<'pos' | 'datos' | 'posL' | 'datL', WebGLBuffer> | null = null;
  private readonly quad: WebGLBuffer;
  private readonly triangulo: WebGLBuffer;
  private modo: Modo = 'noche';

  // Cámara: el mouse la corre un poco y el scroll la hace viajar
  private camX = 0;
  private camY = 0;
  private objX = 0;
  private objY = 0;
  private viaje = 0;
  private scrollObjetivo = 0;
  private scrollSuave = 0;
  private etapaObjetivo = 0;
  private etapaSuave = 0;
  private velocidad = 0;

  // Entrada al cuarto
  private aterrizaje: { desde: number; dura: number; listo: () => void } | null = null;
  private progresoAterrizaje = 0;

  private tiempos: number[] = [];
  private aliviado = false;

  static crear(cielo: HTMLCanvasElement, estrellas: HTMLCanvasElement): Espacio | null {
    const glC = contexto(cielo, false);
    const glE = contexto(estrellas, true);
    if (!glC || !glE) return null;
    const progN = compilar(glC, VERT_PANTALLA, FRAG_NEBULOSA);
    const progD = compilar(glC, VERT_PANTALLA, FRAG_DIA);
    const progE = compilar(glE, VERT_ESTRELLAS, FRAG_ESTRELLAS);
    const progL = compilar(glE, VERT_ESTELA, FRAG_ESTELA);
    const progP = compilar(glE, VERT_PLANETA, FRAG_PLANETA);
    if (!progN || !progD || !progE || !progL || !progP) return null;
    return new Espacio(cielo, estrellas, glC, glE, progN, progD, progE, progL, progP);
  }

  private constructor(
    private readonly lienzoC: HTMLCanvasElement,
    private readonly lienzoE: HTMLCanvasElement,
    private readonly glC: WebGLRenderingContext,
    private readonly glE: WebGLRenderingContext,
    private readonly progN: WebGLProgram,
    private readonly progD: WebGLProgram,
    private readonly progE: WebGLProgram,
    private readonly progL: WebGLProgram,
    private readonly progP: WebGLProgram,
  ) {
    this.triangulo = this.crearBuffer(glC, new Float32Array([-1, -1, 3, -1, -1, 3]));
    this.quad = this.crearBuffer(glE, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]));
    glE.enable(glE.BLEND);
    this.ajustar();
  }

  private crearBuffer(gl: WebGLRenderingContext, datos: Float32Array): WebGLBuffer {
    const buf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, datos, gl.STATIC_DRAW);
    return buf;
  }

  private atributo(gl: WebGLRenderingContext, prog: WebGLProgram, nombre: string, buf: WebGLBuffer, n: number): void {
    const a = gl.getAttribLocation(prog, nombre);
    if (a < 0) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, n, gl.FLOAT, false, 0, 0);
  }

  /** Reparte las estrellas según el tamaño de la pantalla: más densas sobre la banda de la Vía Láctea. */
  private sembrar(): void {
    const area = this.ancho * this.alto;
    this.lejanas = Math.round(Math.max(1800, Math.min(7000, area / 280)));
    this.viajeras = Math.round(Math.max(320, Math.min(1100, area / 2000)));
    const total = this.lejanas + this.viajeras;
    const pos = new Float32Array(total * 3);
    const datos = new Float32Array(total * 4);
    const aspecto = this.ancho / this.alto;

    let i = 0;
    while (i < this.lejanas) {
      const sx = (Math.random() * 2 - 1) * (aspecto * 1.15);
      const sy = (Math.random() * 2 - 1) * 1.15;
      if (Math.random() > 0.16 + 0.84 * enBanda(sx, sy)) continue;
      const z = Math.random();
      const dist = 3 + z * 6;
      pos.set([sx * dist, sy * dist, z], i * 3);
      datos.set([Math.pow(Math.random(), 7), this.temperatura(), Math.random(), 0], i * 4);
      i++;
    }
    // Las viajeras, y una copia de cada una (cabeza y cola) para dibujar las estelas
    const posL = new Float32Array(this.viajeras * 6);
    const datL = new Float32Array(this.viajeras * 4);
    for (let k = 0; k < this.viajeras; k++, i++) {
      const sx = (Math.random() * 2 - 1) * 3.2 * aspecto;
      const sy = (Math.random() * 2 - 1) * 3.2;
      const z = Math.random();
      const brillo = Math.pow(Math.random(), 4);
      pos.set([sx, sy, z], i * 3);
      datos.set([brillo, this.temperatura(), Math.random(), 1], i * 4);
      posL.set([sx, sy, z, sx, sy, z], k * 6);
      datL.set([brillo, 0, brillo, 1], k * 4);
    }

    const gl = this.glE;
    if (this.buffers) for (const b of Object.values(this.buffers)) gl.deleteBuffer(b);
    this.buffers = {
      pos: this.crearBuffer(gl, pos),
      datos: this.crearBuffer(gl, datos),
      posL: this.crearBuffer(gl, posL),
      datL: this.crearBuffer(gl, datL),
    };
  }

  /** La mayoría de las estrellas visibles son blancas o amarillentas; pocas azules y pocas naranjas. */
  private temperatura(): number {
    const r = Math.random();
    if (r < 0.14) return Math.random() * 0.3;
    if (r < 0.86) return 0.3 + Math.random() * 0.45;
    return 0.75 + Math.random() * 0.25;
  }

  ajustar(): void {
    this.ancho = window.innerWidth;
    this.alto = window.innerHeight;
    this.escala = Math.min(devicePixelRatio || 1, this.aliviado ? 1 : 1.75);
    this.lienzoE.width = Math.round(this.ancho * this.escala);
    this.lienzoE.height = Math.round(this.alto * this.escala);
    this.lienzoC.width = Math.max(2, Math.round(this.ancho * this.escalaCielo));
    this.lienzoC.height = Math.max(2, Math.round(this.alto * this.escalaCielo));
    this.sembrar();
    this.ultimoCielo = -1;
  }

  /** Noche (espacio) o día (cielo con nubes). */
  cambiarModo(modo: Modo): void {
    this.modo = modo;
    this.ultimoCielo = -1;
  }

  /** Posición del mouse en la pantalla, de -1 a 1. */
  mirar(x: number, y: number): void {
    this.objX = x;
    this.objY = y;
  }

  /** Cuánto se bajó (en píxeles) y en qué parada del viaje está (0 portada … 5 contacto, con decimales). */
  desplazar(scrollY: number, etapa: number): void {
    this.scrollObjetivo = scrollY;
    this.etapaObjetivo = etapa;
  }

  /** Dibuja un solo cuadro quieto (para "reducir movimiento"). */
  quieto(): void {
    this.detener();
    this.scrollSuave = this.scrollObjetivo;
    this.etapaSuave = this.etapaObjetivo;
    this.velocidad = 0;
    this.dibujar(performance.now(), true);
  }

  /**
   * Entrada al cuarto: de noche, la cámara se zambulle en el planeta hogar; de día, atraviesa las nubes.
   * Se resuelve cuando termina (o enseguida si no se está animando).
   */
  aterrizar(dura: number): Promise<void> {
    if (!this.cuadro) return Promise.resolve();
    return new Promise((listo) => {
      this.aterrizaje = { desde: performance.now(), dura, listo };
    });
  }

  iniciar(): void {
    if (this.cuadro) return;
    let anterior = performance.now();
    const paso = (ahora: number) => {
      const dt = Math.min(0.1, (ahora - anterior) / 1000);
      anterior = ahora;
      this.medir(dt);
      const desdeInicio = (ahora - this.inicio) / 1000;
      // La nave no frena en seco: el scroll y la parada se alcanzan con un poco de inercia
      const antes = this.scrollSuave;
      this.scrollSuave += (this.scrollObjetivo - this.scrollSuave) * Math.min(1, dt * 3.2);
      this.etapaSuave += (this.etapaObjetivo - this.etapaSuave) * Math.min(1, dt * 2.4);
      const avance = ((this.scrollSuave - antes) / Math.max(this.alto, 1)) * 0.32;
      let empuje = 0;
      if (this.aterrizaje) {
        const t = Math.min(1, (ahora - this.aterrizaje.desde) / this.aterrizaje.dura);
        this.progresoAterrizaje = t;
        // Acelera hacia el planeta: las estrellas pasan cada vez más rápido
        empuje = dt * (0.05 + 1.6 * t * t);
      }
      this.velocidad += ((avance + empuje) / Math.max(dt, 0.001) - this.velocidad) * Math.min(1, dt * 8);
      this.viaje += dt * (0.006 + 0.09 * Math.exp(-desdeInicio * 1.1)) + avance + empuje;
      this.camX += (this.objX - this.camX) * Math.min(1, dt * 1.8);
      this.camY += (this.objY - this.camY) * Math.min(1, dt * 1.8);
      this.dibujar(ahora, false);
      if (this.aterrizaje && this.progresoAterrizaje >= 1) {
        const listo = this.aterrizaje.listo;
        this.aterrizaje = null;
        listo();
      }
      this.cuadro = requestAnimationFrame(paso);
    };
    this.cuadro = requestAnimationFrame(paso);
  }

  detener(): void {
    cancelAnimationFrame(this.cuadro);
    this.cuadro = 0;
    // Si se corta a mitad de la entrada al cuarto, igual se termina
    if (this.aterrizaje) {
      const listo = this.aterrizaje.listo;
      this.aterrizaje = null;
      listo();
    }
  }

  destruir(): void {
    this.detener();
    this.glC.getExtension('WEBGL_lose_context')?.loseContext();
    this.glE.getExtension('WEBGL_lose_context')?.loseContext();
  }

  private medir(dt: number): void {
    if (this.aliviado || this.aterrizaje) return;
    this.tiempos.push(dt);
    if (this.tiempos.length < 90) return;
    const promedio = this.tiempos.reduce((a, b) => a + b, 0) / this.tiempos.length;
    this.tiempos = [];
    if (promedio > 0.026) {
      this.aliviado = true;
      this.escalaCielo = 0.28;
      this.ajustar();
    }
  }

  /** Mezcla de los dos destinos entre los que se está viajando. */
  private destinoActual(etapa: number) {
    const i = Math.max(0, Math.min(DESTINOS.length - 1, Math.floor(etapa)));
    const j = Math.min(DESTINOS.length - 1, i + 1);
    const t = suave(entre(etapa - i, 0, 1));
    const a = DESTINOS[i];
    const b = DESTINOS[j];
    return {
      gasA: mezclarColor(a.gasA, b.gasA, t),
      gasB: mezclarColor(a.gasB, b.gasB, t),
      rosa: mezclar(a.rosa, b.rosa, t),
      ambar: mezclar(a.ambar, b.ambar, t),
      giro: mezclar(a.giro, b.giro, t),
      arriba: mezclarColor(a.arriba, b.arriba, t),
      horizonte: mezclarColor(a.horizonte, b.horizonte, t),
      sol: [mezclar(a.sol[0], b.sol[0], t), mezclar(a.sol[1], b.sol[1], t)] as [number, number],
    };
  }

  private dibujar(ahora: number, forzar: boolean): void {
    if (!this.buffers) return;
    const t = (ahora - this.inicio) / 1000;
    const scroll = this.scrollSuave / Math.max(this.alto, 1);
    const etapa = this.etapaSuave;
    const cx = this.camX * 0.09 + Math.sin(t * 0.021) * 0.05;
    const cy = -this.camY * 0.06;
    const angosta = this.ancho < 760;
    const aspecto = this.ancho / this.alto;
    const aterrizando = this.aterrizaje ? this.progresoAterrizaje : 0;

    // Cielo: cambia despacio; alcanza con ~12 cuadros por segundo, salvo mientras se viaja
    const viajando = aterrizando > 0 || Math.abs(this.velocidad) > 0.02 || Math.abs(this.etapaObjetivo - this.etapaSuave) > 0.01;
    if (forzar || ahora - this.ultimoCielo > (viajando ? 33 : 80)) {
      this.ultimoCielo = ahora;
      const d = this.destinoActual(etapa);
      const gl = this.glC;
      gl.viewport(0, 0, this.lienzoC.width, this.lienzoC.height);
      if (this.modo === 'noche') {
        gl.useProgram(this.progN);
        this.atributo(gl, this.progN, 'aPos', this.triangulo, 2);
        const u = (n: string) => gl.getUniformLocation(this.progN, n);
        gl.uniform2f(u('uRes'), this.lienzoC.width, this.lienzoC.height);
        gl.uniform1f(u('uT'), t);
        // Cada parada es otra región del cielo: el gas de fondo se corre con el viaje
        gl.uniform2f(u('uDesp'), cx * 0.12 + etapa * 0.55, cy * 0.12 - scroll * 0.05 + etapa * 0.3);
        gl.uniform1f(u('uBrillo'), angosta ? 0.62 : 1);
        gl.uniform3f(u('uGasA'), ...d.gasA);
        gl.uniform3f(u('uGasB'), ...d.gasB);
        gl.uniform1f(u('uRosa'), d.rosa);
        gl.uniform1f(u('uAmbar'), d.ambar);
        gl.uniform1f(u('uGiro'), d.giro);
      } else {
        gl.useProgram(this.progD);
        this.atributo(gl, this.progD, 'aPos', this.triangulo, 2);
        const u = (n: string) => gl.getUniformLocation(this.progD, n);
        gl.uniform2f(u('uRes'), this.lienzoC.width, this.lienzoC.height);
        gl.uniform1f(u('uT'), t);
        gl.uniform1f(u('uViaje'), scroll * 0.35 + aterrizando * aterrizando * 0.6);
        gl.uniform3f(u('uArriba'), ...d.arriba);
        gl.uniform3f(u('uHorizonte'), ...d.horizonte);
        gl.uniform2f(u('uSol'), d.sol[0] * Math.min(1, aspecto / 1.6), d.sol[1]);
        gl.uniform1f(u('uZoom'), suave(aterrizando));
        gl.uniform1f(u('uSuave'), angosta ? 0.72 : 0.92);
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    const gl = this.glE;
    gl.viewport(0, 0, this.lienzoE.width, this.lienzoE.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (this.modo === 'dia') return;
    const b = this.buffers;

    // 1. Estrellas lejanas
    gl.useProgram(this.progE);
    this.atributo(gl, this.progE, 'aPos', b.pos, 3);
    this.atributo(gl, this.progE, 'aDatos', b.datos, 4);
    const ue = (n: string) => gl.getUniformLocation(this.progE, n);
    gl.uniform1f(ue('uT'), t);
    gl.uniform1f(ue('uViaje'), this.viaje);
    gl.uniform2f(ue('uCam'), cx, cy);
    gl.uniform2f(ue('uAspecto'), this.alto / this.ancho, 1);
    gl.uniform1f(ue('uPx'), this.escala);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.drawArrays(gl.POINTS, 0, this.lejanas);

    // 2. El planeta hogar: asoma abajo al llegar al contacto, y al entrar al cuarto sube y llena la pantalla
    const rel = etapa - 5.3;
    const visLlegada = 1 - suave(entre(Math.abs(rel), 0.3, 0.75));
    const vis = Math.max(visLlegada, entre(aterrizando, 0, 0.12));
    if (vis > 0.01) {
      // Llegada normal: abajo, se desplaza con el scroll
      let x = HOGAR.x - cx * 0.6;
      let y = HOGAR.y + rel * 0.9 - cy * 0.6;
      let radio = HOGAR.radio;
      if (aterrizando > 0) {
        // Primero sube hasta ocupar media pantalla y después la cámara se zambulle
        const subir = suave(entre(aterrizando, 0, 0.35));
        const zambullir = Math.pow(entre(aterrizando, 0.3, 1), 2.2);
        radio = HOGAR.radio * (1 + zambullir * 9);
        const borde = mezclar(Math.min(y + HOGAR.radio, -0.75), 0.1, subir) + zambullir * 2.2;
        x = mezclar(x, 0, Math.max(subir * 0.5, zambullir));
        y = borde - radio;
      }
      gl.useProgram(this.progP);
      this.atributo(gl, this.progP, 'aPos', this.quad, 2);
      const up = (n: string) => gl.getUniformLocation(this.progP, n);
      gl.uniform2f(up('uCentro'), x, y);
      gl.uniform1f(up('uRadio'), radio);
      gl.uniform2f(up('uAspecto'), this.alto / this.ancho, 1);
      gl.uniform3f(up('uColor'), ...HOGAR.color);
      gl.uniform3f(up('uAmanecer'), ...HOGAR.amanecer);
      gl.uniform1f(up('uVis'), vis * (angosta && !aterrizando ? 0.7 : 1));
      gl.uniform1f(up('uT'), t);
      gl.uniform1f(up('uDetalle'), radio / HOGAR.radio);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    // 3. Estrellas que viajan (pasan por delante del planeta)
    gl.useProgram(this.progE);
    this.atributo(gl, this.progE, 'aPos', b.pos, 3);
    this.atributo(gl, this.progE, 'aDatos', b.datos, 4);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.drawArrays(gl.POINTS, this.lejanas, this.viajeras);

    // 4. Estelas, solo mientras se viaja rápido
    const fuerza = Math.min(1, Math.max(0, (Math.abs(this.velocidad) - 0.04) / 0.5));
    if (fuerza > 0.01) {
      gl.useProgram(this.progL);
      this.atributo(gl, this.progL, 'aPos', b.posL, 3);
      this.atributo(gl, this.progL, 'aDatos', b.datL, 2);
      const ul = (n: string) => gl.getUniformLocation(this.progL, n);
      gl.uniform1f(ul('uViaje'), this.viaje);
      gl.uniform1f(ul('uEstela'), Math.max(-0.22, Math.min(0.22, this.velocidad * 0.09)));
      gl.uniform2f(ul('uCam'), cx, cy);
      gl.uniform2f(ul('uAspecto'), this.alto / this.ancho, 1);
      gl.uniform1f(ul('uFuerza'), fuerza * 0.8);
      gl.drawArrays(gl.LINES, 0, this.viajeras * 2);
    }
  }
}
