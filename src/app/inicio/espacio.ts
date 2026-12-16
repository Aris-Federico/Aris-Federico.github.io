/**
 * Fondo de espacio profundo para el tema oscuro, hecho con WebGL y sin librerías.
 *
 * Bajar por la página es viajar: cada sección es una parada con su propio cielo (ver `DESTINOS`).
 * Entre una y otra cambian los colores del gas, gira la banda de la Vía Láctea y aparece o se va
 * el astro de esa parada (un planeta con anillos, una galaxia, el planeta "hogar" del contacto…).
 *
 * Son dos canvas:
 * - la nebulosa, a baja resolución porque es todo difuso y solo unas pocas veces por segundo;
 * - las estrellas y los astros, a resolución completa. Las estrellas son puntos en 3D: las lejanas
 *   casi no se mueven y las cercanas se acercan a la cámara; si el viaje va rápido dejan estela.
 *
 * Si el navegador no tiene WebGL, `crear()` devuelve null y el componente usa el cielo estático.
 */

// ---------- Destinos: una parada por sección, en el mismo orden que la página ----------

type Color = [number, number, number];
interface Astro {
  /** 1 planeta con anillos, 2 planeta helado, 3 galaxia espiral, 4 planeta hogar (horizonte abajo) */
  tipo: number;
  /** Centro en "alturas de pantalla": y va de -1 (abajo) a 1 (arriba); x se mide desde el borde según `lado`. */
  x: number;
  y: number;
  lado: -1 | 0 | 1;
  radio: number;
  color: Color;
  color2: Color;
}
interface Destino {
  gasA: Color;
  gasB: Color;
  rosa: number;
  ambar: number;
  giro: number;
  astro: Astro | null;
}

export const DESTINOS: Destino[] = [
  // Portada: la Vía Láctea
  { gasA: [0.3, 0.2, 0.66], gasB: [0.06, 0.26, 0.5], rosa: 0.55, ambar: 0.45, giro: 0, astro: null },
  // Proyectos: un gigante gaseoso con anillos, cálido como Pinatech
  {
    gasA: [0.5, 0.22, 0.16], gasB: [0.24, 0.14, 0.42], rosa: 0.45, ambar: 0.95, giro: 0.45,
    astro: { tipo: 1, x: 0.18, y: 0.3, lado: 1, radio: 0.36, color: [0.86, 0.55, 0.3], color2: [0.55, 0.28, 0.2] },
  },
  // Cómo trabajo: un planeta helado, frío y ordenado
  {
    gasA: [0.05, 0.34, 0.46], gasB: [0.12, 0.2, 0.52], rosa: 0.12, ambar: 0.2, giro: -0.35,
    astro: { tipo: 2, x: 0.3, y: -0.42, lado: 1, radio: 0.2, color: [0.82, 0.92, 0.98], color2: [0.45, 0.62, 0.8] },
  },
  // Stack: una galaxia espiral, muchas piezas girando juntas
  {
    gasA: [0.1, 0.16, 0.55], gasB: [0.05, 0.1, 0.32], rosa: 0.2, ambar: 0.3, giro: 0.9,
    astro: { tipo: 3, x: 0.55, y: 0.52, lado: 1, radio: 0.42, color: [0.62, 0.72, 1.0], color2: [1.0, 0.85, 0.6] },
  },
  // Formación: una nube rosada donde nacen estrellas
  { gasA: [0.62, 0.16, 0.42], gasB: [0.32, 0.16, 0.62], rosa: 1.25, ambar: 0.5, giro: 0.2, astro: null },
  // Contacto: llegar a casa, un planeta azul con el amanecer en el borde
  {
    gasA: [0.3, 0.2, 0.66], gasB: [0.4, 0.22, 0.42], rosa: 0.5, ambar: 0.8, giro: -0.6,
    astro: { tipo: 4, x: 0.25, y: -2.72, lado: 0, radio: 2.35, color: [0.16, 0.42, 0.78], color2: [0.95, 0.62, 0.3] },
  },
];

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
  // Regiones de gas encendido (rosadas)
  col += vec3(0.56, 0.15, 0.42) * smoothstep(0.55, 0.85, f) * smoothstep(0.4, 0.8, r.y) * (banda * 0.6 + 0.25) * uRosa;
  // Brillo lechoso de millones de estrellas que no se distinguen
  float leche = banda * 0.10 + lineaBanda * 0.12 + nucleo * 0.22;
  col += vec3(0.66, 0.63, 0.82) * leche * (0.55 + 0.9 * fbm(p * 7.0));
  col += vec3(0.90, 0.58, 0.26) * (pow(f, 3.0) * banda * 0.45 + nucleo * 0.16) * uAmbar;
  col *= 1.0 - polvo * (banda * 0.72 + nucleo * 0.2);
  col *= 1.0 - 0.30 * dot(uv, uv);
  col = mix(fondo, col, uBrillo);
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

const VERT_ASTRO = `
attribute vec2 aPos;
uniform vec2 uCentro;
uniform float uRadio;
uniform float uExt;
uniform vec2 uAspecto;
varying vec2 vP;
void main() {
  vP = aPos * uExt;
  gl_Position = vec4((uCentro + vP * uRadio) * uAspecto, 0.0, 1.0);
}
`;

const FRAG_ASTRO = `
precision highp float;
varying vec2 vP;
uniform float uTipo;
uniform vec3 uColor;
uniform vec3 uColor2;
uniform float uVis;
uniform float uT;
uniform float uExt;
${RUIDO}

// Esfera iluminada desde arriba a la izquierda, con oscurecimiento del borde y atmósfera
vec4 planeta(vec2 p, vec3 superficie, vec3 aire, float grosorAire) {
  float r = length(p);
  vec3 luz = normalize(vec3(-0.55, 0.6, 0.6));
  vec4 res = vec4(0.0);
  if (r < 1.0) {
    vec3 n = vec3(p, sqrt(1.0 - r * r));
    float difusa = clamp(dot(n, luz), 0.0, 1.0);
    float borde = pow(n.z, 0.35);
    vec3 col = superficie * (0.035 + difusa * 1.05) * borde;
    // Atmósfera iluminada sobre el lado del sol
    col += aire * pow(1.0 - n.z, 2.5) * (0.25 + difusa) * 0.9;
    res = vec4(col, 1.0);
  }
  // Halo de la atmósfera por fuera del disco
  float halo = exp(-max(r - 1.0, 0.0) * grosorAire) * smoothstep(0.98, 1.0, r);
  float lado = clamp(dot(normalize(p + 1e-4), normalize(vec2(-0.55, 0.6))) * 0.5 + 0.6, 0.0, 1.0);
  vec3 ch = aire * halo * lado * 0.8;
  res.rgb += ch * (1.0 - res.a);
  res.a = max(res.a, halo * lado * 0.8);
  return res;
}

void main() {
  vec2 p = vP;
  vec4 res = vec4(0.0);

  if (uTipo < 1.5) {
    // Gigante gaseoso con anillos
    float ang = -0.32;
    mat2 rot = mat2(cos(ang), -sin(ang), sin(ang), cos(ang));
    vec2 pr = rot * p;
    float bandas = 0.5 + 0.5 * sin(pr.y * 13.0 + fbm(pr * vec2(1.5, 6.0) + uT * 0.01) * 4.0);
    vec3 sup = mix(uColor2, uColor, bandas);
    vec4 cuerpo = planeta(p, sup, vec3(1.0, 0.75, 0.5), 14.0);
    vec2 q = vec2(pr.x, pr.y / 0.24);
    float rr = length(q);
    float anillo = smoothstep(1.32, 1.38, rr) * (1.0 - smoothstep(2.2, 2.28, rr));
    anillo *= 0.35 + 0.65 * (0.5 + 0.5 * sin(rr * 46.0)) * (0.6 + 0.4 * ruido(vec2(rr * 30.0, 0.0)));
    anillo *= 1.0 - smoothstep(1.86, 1.9, rr) * (1.0 - smoothstep(1.93, 1.97, rr)) * 0.85;
    vec3 colAnillo = mix(uColor, vec3(0.95, 0.86, 0.72), 0.5) * (0.55 + 0.45 * smoothstep(-1.0, 1.0, -pr.x));
    vec4 an = vec4(colAnillo * anillo * 0.85, anillo * 0.85);
    if (pr.y < 0.0) { res = an + cuerpo * (1.0 - an.a); }
    else { res = cuerpo + an * (1.0 - cuerpo.a); }
  } else if (uTipo < 2.5) {
    // Planeta helado: casquetes y grietas claras
    float n = fbm(p * 3.2 + 4.0);
    vec3 sup = mix(uColor2, uColor, smoothstep(0.35, 0.7, n));
    sup = mix(sup, vec3(0.95, 0.98, 1.0), smoothstep(0.62, 0.9, abs(p.y)));
    res = planeta(p, sup, vec3(0.55, 0.75, 1.0), 10.0);
  } else if (uTipo < 3.5) {
    // Galaxia espiral inclinada
    float ang = 0.55;
    mat2 rot = mat2(cos(ang), -sin(ang), sin(ang), cos(ang));
    vec2 q = rot * p;
    q.y /= 0.42;
    float rr = length(q);
    float th = atan(q.y, q.x);
    float brazos = 0.5 + 0.5 * cos(2.0 * (th - log(rr + 0.04) * 2.8 + uT * 0.004));
    float polvo = fbm(q * 4.0 + 7.0);
    float dens = exp(-rr * 2.4) * (0.25 + 0.95 * pow(brazos, 3.0) * (0.6 + 0.6 * polvo));
    float nucleo = exp(-rr * rr * 30.0);
    vec3 col = uColor * dens * 1.3 + uColor2 * nucleo * 1.6;
    float a = clamp(dens * 1.1 + nucleo, 0.0, 1.0);
    res = vec4(col, a);
  } else {
    // Planeta hogar: océanos, continentes y nubes, con el amanecer en el borde
    float tierra = smoothstep(0.52, 0.58, fbm(p * 2.2 + 11.0));
    vec3 sup = mix(uColor, vec3(0.22, 0.36, 0.2), tierra);
    float nubes = smoothstep(0.5, 0.8, fbm(p * 3.5 + vec2(uT * 0.004, 0.0)));
    sup = mix(sup, vec3(0.92, 0.94, 1.0), nubes * 0.85);
    res = planeta(p, sup, vec3(0.38, 0.62, 1.0), 9.0);
    // Sol asomando por el borde
    float r = length(p);
    vec2 sol = normalize(vec2(-0.55, 0.6));
    float cerca = exp(-length(p - sol) * 7.0) * smoothstep(0.9, 1.02, r) * (1.0 - smoothstep(1.0, 1.2, r));
    res.rgb += uColor2 * cerca * 1.4;
    res.a = max(res.a, clamp(cerca * 1.2, 0.0, 1.0));
  }

  // Se apaga antes de llegar al borde del rectángulo, para que nunca se note el recorte
  float bordeQuad = 1.0 - smoothstep(0.82, 1.0, max(abs(vP.x), abs(vP.y)) / uExt);
  gl_FragColor = res * uVis * bordeQuad;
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

export class Espacio {
  private cuadro = 0;
  private readonly inicio = performance.now();
  private ultimaNebulosa = -1;
  private ancho = 0;
  private alto = 0;
  private escala = 1;
  private escalaNebulosa = 0.4;
  private lejanas = 0;
  private viajeras = 0;
  private buffers: Record<'pos' | 'datos' | 'posL' | 'datL', WebGLBuffer> | null = null;
  private readonly quad: WebGLBuffer;
  private readonly triangulo: WebGLBuffer;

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

  private tiempos: number[] = [];
  private aliviado = false;

  static crear(nebulosa: HTMLCanvasElement, estrellas: HTMLCanvasElement): Espacio | null {
    const glN = contexto(nebulosa, false);
    const glE = contexto(estrellas, true);
    if (!glN || !glE) return null;
    const progN = compilar(glN, VERT_PANTALLA, FRAG_NEBULOSA);
    const progE = compilar(glE, VERT_ESTRELLAS, FRAG_ESTRELLAS);
    const progL = compilar(glE, VERT_ESTELA, FRAG_ESTELA);
    const progA = compilar(glE, VERT_ASTRO, FRAG_ASTRO);
    if (!progN || !progE || !progL || !progA) return null;
    return new Espacio(nebulosa, estrellas, glN, glE, progN, progE, progL, progA);
  }

  private constructor(
    private readonly lienzoN: HTMLCanvasElement,
    private readonly lienzoE: HTMLCanvasElement,
    private readonly glN: WebGLRenderingContext,
    private readonly glE: WebGLRenderingContext,
    private readonly progN: WebGLProgram,
    private readonly progE: WebGLProgram,
    private readonly progL: WebGLProgram,
    private readonly progA: WebGLProgram,
  ) {
    this.triangulo = this.crearBuffer(glN, new Float32Array([-1, -1, 3, -1, -1, 3]));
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
    this.lienzoN.width = Math.max(2, Math.round(this.ancho * this.escalaNebulosa));
    this.lienzoN.height = Math.max(2, Math.round(this.alto * this.escalaNebulosa));
    this.sembrar();
    this.ultimaNebulosa = -1;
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
      this.velocidad += (avance / Math.max(dt, 0.001) - this.velocidad) * Math.min(1, dt * 8);
      // Viaje constante y lento; al entrar arranca un poco más rápido y frena, como llegando
      this.viaje += dt * (0.006 + 0.09 * Math.exp(-desdeInicio * 1.1)) + avance;
      this.camX += (this.objX - this.camX) * Math.min(1, dt * 1.8);
      this.camY += (this.objY - this.camY) * Math.min(1, dt * 1.8);
      this.dibujar(ahora, false);
      this.cuadro = requestAnimationFrame(paso);
    };
    this.cuadro = requestAnimationFrame(paso);
  }

  detener(): void {
    cancelAnimationFrame(this.cuadro);
    this.cuadro = 0;
  }

  destruir(): void {
    this.detener();
    this.glN.getExtension('WEBGL_lose_context')?.loseContext();
    this.glE.getExtension('WEBGL_lose_context')?.loseContext();
  }

  private medir(dt: number): void {
    if (this.aliviado) return;
    this.tiempos.push(dt);
    if (this.tiempos.length < 90) return;
    const promedio = this.tiempos.reduce((a, b) => a + b, 0) / this.tiempos.length;
    this.tiempos = [];
    if (promedio > 0.026) {
      this.aliviado = true;
      this.escalaNebulosa = 0.28;
      this.ajustar();
    }
  }

  /** Mezcla de los dos destinos entre los que se está viajando. */
  private destinoActual(etapa: number) {
    const i = Math.max(0, Math.min(DESTINOS.length - 1, Math.floor(etapa)));
    const j = Math.min(DESTINOS.length - 1, i + 1);
    const t = suave(Math.max(0, Math.min(1, etapa - i)));
    const a = DESTINOS[i];
    const b = DESTINOS[j];
    return {
      gasA: mezclarColor(a.gasA, b.gasA, t),
      gasB: mezclarColor(a.gasB, b.gasB, t),
      rosa: mezclar(a.rosa, b.rosa, t),
      ambar: mezclar(a.ambar, b.ambar, t),
      giro: mezclar(a.giro, b.giro, t),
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

    // Nebulosa: cambia muy despacio; alcanza con ~12 cuadros por segundo, salvo mientras se viaja
    const viajando = Math.abs(this.velocidad) > 0.02 || Math.abs(this.etapaObjetivo - this.etapaSuave) > 0.01;
    if (forzar || ahora - this.ultimaNebulosa > (viajando ? 33 : 80)) {
      this.ultimaNebulosa = ahora;
      const d = this.destinoActual(etapa);
      const gl = this.glN;
      gl.viewport(0, 0, this.lienzoN.width, this.lienzoN.height);
      gl.useProgram(this.progN);
      this.atributo(gl, this.progN, 'aPos', this.triangulo, 2);
      const u = (n: string) => gl.getUniformLocation(this.progN, n);
      gl.uniform2f(u('uRes'), this.lienzoN.width, this.lienzoN.height);
      gl.uniform1f(u('uT'), t);
      // Cada parada es otra región del cielo: el gas de fondo se corre con el viaje
      gl.uniform2f(u('uDesp'), cx * 0.12 + etapa * 0.55, cy * 0.12 - scroll * 0.05 + etapa * 0.3);
      gl.uniform1f(u('uBrillo'), angosta ? 0.62 : 1);
      gl.uniform3f(u('uGasA'), ...d.gasA);
      gl.uniform3f(u('uGasB'), ...d.gasB);
      gl.uniform1f(u('uRosa'), d.rosa);
      gl.uniform1f(u('uAmbar'), d.ambar);
      gl.uniform1f(u('uGiro'), d.giro);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    const gl = this.glE;
    const b = this.buffers;
    gl.viewport(0, 0, this.lienzoE.width, this.lienzoE.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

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

    // 2. El astro de la parada más cercana: aparece al llegar y sigue de largo hacia arriba al irse
    let mejor = -1;
    let distMejor = 9;
    DESTINOS.forEach((d, i) => {
      const lejania = Math.abs(etapa - (i + 0.3));
      if (d.astro && lejania < distMejor) { distMejor = lejania; mejor = i; }
    });
    const astro = mejor >= 0 ? DESTINOS[mejor].astro : null;
    const vis = astro ? 1 - suave(Math.max(0, Math.min(1, (distMejor - 0.3) / 0.45))) : 0;
    if (astro && vis > 0.01) {
      const rel = etapa - (mejor + 0.3);
      const x = (astro.lado === 0 ? astro.x : astro.lado * (aspecto - astro.x * (angosta ? 0.4 : 1))) - cx * 0.6;
      const y = astro.y + rel * (astro.tipo === 4 ? 0.9 : 0.55) - cy * 0.6;
      const radio = astro.radio * (0.9 + 0.1 * vis) * (angosta && astro.tipo !== 4 ? 0.8 : 1);
      gl.useProgram(this.progA);
      this.atributo(gl, this.progA, 'aPos', this.quad, 2);
      const ua = (n: string) => gl.getUniformLocation(this.progA, n);
      gl.uniform2f(ua('uCentro'), x, y);
      gl.uniform1f(ua('uRadio'), radio);
      gl.uniform1f(ua('uExt'), astro.tipo === 1 ? 2.4 : astro.tipo === 3 ? 1.15 : 1.35);
      gl.uniform2f(ua('uAspecto'), this.alto / this.ancho, 1);
      gl.uniform1f(ua('uTipo'), astro.tipo);
      gl.uniform3f(ua('uColor'), ...astro.color);
      gl.uniform3f(ua('uColor2'), ...astro.color2);
      gl.uniform1f(ua('uVis'), vis * (angosta ? 0.7 : 1));
      gl.uniform1f(ua('uT'), t);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    // 3. Estrellas que viajan (pasan por delante de los astros)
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
