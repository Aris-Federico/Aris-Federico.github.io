/**
 * Fondo de espacio profundo para el tema oscuro, hecho con WebGL y sin librerías.
 *
 * Son dos canvas:
 * - la nebulosa (polvo y gas, con la banda de la Vía Láctea), que se dibuja a baja resolución
 *   porque es todo difuso, y solo unas pocas veces por segundo porque cambia muy despacio;
 * - las estrellas, que son puntos en 3D: las lejanas casi no se mueven y las cercanas pasan
 *   despacio hacia la cámara, como si uno viajara. El scroll acelera ese viaje y el mouse
 *   corre un poco la cámara, así las estrellas cercanas se desplazan más que las lejanas.
 *
 * Si el navegador no tiene WebGL, `crear()` devuelve null y el componente usa el cielo estático.
 */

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

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
  vec2 p = uv * 1.35 + uDesp;
  float t = uT * 0.008;

  // Gas deformado sobre sí mismo: da las formas de humo de una nebulosa
  vec2 q = vec2(fbm(p + vec2(0.0, t)), fbm(p + vec2(5.2, 1.3) - t));
  vec2 r = vec2(fbm(p + 3.0 * q + vec2(1.7, 9.2) + t * 0.7), fbm(p + 3.0 * q + vec2(8.3, 2.8) - t * 0.5));
  float f = fbm(p + 2.4 * r);

  // Banda diagonal de la Vía Láctea, con franjas de polvo oscuro y un núcleo más cálido
  vec2 b = uv + uDesp * 0.5;
  float d = dot(b, normalize(vec2(0.62, 1.0))) - 0.06 + 0.16 * (fbm(p * 0.6) - 0.5);
  float banda = exp(-pow(d / 0.46, 2.0));
  float lineaBanda = exp(-pow(d / 0.16, 2.0));
  float a = dot(b, normalize(vec2(1.0, -0.62)));
  float nucleo = exp(-pow((a - 0.35) / 0.55, 2.0)) * lineaBanda;
  float polvo = smoothstep(0.46, 0.76, fbm(p * 2.6 + r * 1.3));

  vec3 col = vec3(0.040, 0.043, 0.098);
  vec3 violeta = vec3(0.30, 0.20, 0.66);
  vec3 azul = vec3(0.06, 0.26, 0.50);
  vec3 magenta = vec3(0.56, 0.15, 0.42);
  vec3 ambar = vec3(0.90, 0.58, 0.26);

  float densidad = f * f * 1.6;
  col += mix(azul, violeta, clamp(q.x * 1.3 - 0.1, 0.0, 1.0)) * densidad * (0.3 + 0.9 * banda) * 0.85;
  // Regiones de gas encendido (rosadas) salpicadas sobre la banda
  col += magenta * smoothstep(0.55, 0.85, f) * smoothstep(0.4, 0.8, r.y) * banda * 0.55;
  // Brillo lechoso de millones de estrellas que no se distinguen, más fuerte en el centro de la banda
  float leche = banda * 0.10 + lineaBanda * 0.12 + nucleo * 0.22;
  col += vec3(0.66, 0.63, 0.82) * leche * (0.55 + 0.9 * fbm(p * 7.0));
  col += ambar * (pow(f, 3.0) * banda * 0.45 + nucleo * 0.16);
  col *= 1.0 - polvo * (banda * 0.72 + nucleo * 0.2);
  // Bordes más oscuros, para que el centro respire
  col *= 1.0 - 0.30 * dot(uv, uv);
  // En pantallas angostas el texto pasa por encima de la banda: un poco más tenue
  col = mix(vec3(0.040, 0.043, 0.098), col, uBrillo);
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
  // De azuladas (calientes) a anaranjadas (frías), con la mayoría blancas y amarillentas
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

  // Distancia a la cámara: las que viajan se acercan y vuelven a aparecer al fondo
  float lejos = 3.0 + aPos.z * 6.0;
  float cerca = mix(0.18, 3.2, fract(aPos.z - uViaje));
  float dist = mix(lejos, cerca, viaja);

  vec2 xy = (aPos.xy - uCam) / dist;
  gl_Position = vec4(xy * uAspecto, 0.0, 1.0);

  // Aparecen suave a lo lejos y se desvanecen antes de pasar por al lado
  float entrada = viaja > 0.5 ? smoothstep(3.2, 2.4, dist) * smoothstep(0.18, 0.45, dist) : 1.0;
  float cercania = viaja > 0.5 ? clamp(1.6 / dist, 0.6, 3.2) : 1.0;

  // Centelleo lento, distinto para cada estrella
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
uniform float uPx;

void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(c, c);
  if (r2 > 1.0) discard;
  float escala = 1.0 + vPuntas * 4.0;
  float nucleo = exp(-r2 * 26.0 * escala);
  float halo = exp(-r2 * 5.0 * escala) * 0.32;
  // Destello en cruz de las estrellas más brillantes, como se ve en las fotos de telescopio
  float puntas = (exp(-abs(c.x) * 34.0) * exp(-abs(c.y) * 3.2) + exp(-abs(c.y) * 34.0) * exp(-abs(c.x) * 3.2)) * vPuntas * 0.75;
  float a = (nucleo + halo + puntas) * vAlfa;
  gl_FragColor = vec4(vColor * a, a);
}
`;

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
  const n = Math.hypot(0.62, 1);
  const d = (x * 0.62 + y) / n - 0.06;
  return Math.exp(-((d / 0.4) ** 2));
}

export class Espacio {
  private readonly glN: WebGLRenderingContext;
  private readonly glE: WebGLRenderingContext;
  private readonly progN: WebGLProgram;
  private readonly progE: WebGLProgram;
  private cantidad = 0;
  private cuadro = 0;
  private inicio = performance.now();
  private ultimaNebulosa = -1;
  private ancho = 0;
  private alto = 0;
  private escala = 1;
  private escalaNebulosa = 0.4;

  // Cámara: el mouse la corre un poco y el scroll la hace viajar
  private camX = 0;
  private camY = 0;
  private objX = 0;
  private objY = 0;
  private viaje = 0;
  private viajeScroll = 0;

  // Si la máquina no llega a 60 cuadros, se baja la resolución una vez
  private tiempos: number[] = [];
  private aliviado = false;

  static crear(nebulosa: HTMLCanvasElement, estrellas: HTMLCanvasElement): Espacio | null {
    const glN = contexto(nebulosa, false);
    const glE = contexto(estrellas, true);
    if (!glN || !glE) return null;
    const progN = compilar(glN, VERT_PANTALLA, FRAG_NEBULOSA);
    const progE = compilar(glE, VERT_ESTRELLAS, FRAG_ESTRELLAS);
    if (!progN || !progE) return null;
    return new Espacio(nebulosa, estrellas, glN, glE, progN, progE);
  }

  private constructor(
    private readonly lienzoN: HTMLCanvasElement,
    private readonly lienzoE: HTMLCanvasElement,
    glN: WebGLRenderingContext,
    glE: WebGLRenderingContext,
    progN: WebGLProgram,
    progE: WebGLProgram,
  ) {
    this.glN = glN;
    this.glE = glE;
    this.progN = progN;
    this.progE = progE;
    this.prepararNebulosa();
    this.ajustar();
  }

  private prepararNebulosa(): void {
    const gl = this.glN;
    gl.useProgram(this.progN);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(this.progN, 'aPos');
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
  }

  /** Reparte las estrellas según el tamaño de la pantalla: más densas sobre la banda de la Vía Láctea. */
  private sembrar(): void {
    const area = this.ancho * this.alto;
    const lejanas = Math.round(Math.max(1800, Math.min(7000, area / 280)));
    const viajeras = Math.round(Math.max(260, Math.min(900, area / 2600)));
    this.cantidad = lejanas + viajeras;
    const pos = new Float32Array(this.cantidad * 3);
    const datos = new Float32Array(this.cantidad * 4);
    const aspecto = this.ancho / this.alto;

    let i = 0;
    while (i < lejanas) {
      // Posición en pantalla (y de -1 a 1, x según el ancho) con margen para el paralaje
      const sx = (Math.random() * 2 - 1) * (aspecto * 1.15);
      const sy = (Math.random() * 2 - 1) * 1.15;
      if (Math.random() > 0.16 + 0.84 * enBanda(sx, sy)) continue;
      const z = Math.random();
      const dist = 3 + z * 6;
      pos.set([sx * dist, sy * dist, z], i * 3);
      datos.set([Math.pow(Math.random(), 7), this.temperatura(), Math.random(), 0], i * 4);
      i++;
    }
    for (let k = 0; k < viajeras; k++, i++) {
      const sx = (Math.random() * 2 - 1) * 3.2 * aspecto;
      const sy = (Math.random() * 2 - 1) * 3.2;
      pos.set([sx, sy, Math.random()], i * 3);
      datos.set([Math.pow(Math.random(), 4), this.temperatura(), Math.random(), 1], i * 4);
    }

    const gl = this.glE;
    gl.useProgram(this.progE);
    const subir = (nombre: string, arr: Float32Array, n: number) => {
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
      const a = gl.getAttribLocation(this.progE, nombre);
      gl.enableVertexAttribArray(a);
      gl.vertexAttribPointer(a, n, gl.FLOAT, false, 0, 0);
    };
    subir('aPos', pos, 3);
    subir('aDatos', datos, 4);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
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

  /** Cuánto se bajó en la página, en píxeles. */
  desplazar(scrollY: number): void {
    this.viajeScroll = scrollY;
  }

  /** Dibuja un solo cuadro quieto (para "reducir movimiento"). */
  quieto(): void {
    this.detener();
    this.dibujar(performance.now(), true);
  }

  iniciar(): void {
    if (this.cuadro) return;
    let anterior = performance.now();
    const paso = (ahora: number) => {
      const dt = Math.min(0.1, (ahora - anterior) / 1000);
      anterior = ahora;
      this.medir(dt);
      // Viaje constante y lento; al entrar a la página arranca un poco más rápido y frena, como llegando
      const desdeInicio = (ahora - this.inicio) / 1000;
      this.viaje += dt * (0.006 + 0.09 * Math.exp(-desdeInicio * 1.1));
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
    // Más de ~26 ms por cuadro de forma sostenida: menos píxeles
    if (promedio > 0.026) {
      this.aliviado = true;
      this.escalaNebulosa = 0.28;
      this.ajustar();
    }
  }

  private dibujar(ahora: number, forzar: boolean): void {
    const t = (ahora - this.inicio) / 1000;
    const scroll = this.viajeScroll / Math.max(this.alto, 1);
    // Cámara: el mouse la corre apenas y la página, al bajar, la lleva hacia abajo
    const cx = this.camX * 0.09 + Math.sin(t * 0.021) * 0.05;
    const cy = -this.camY * 0.06 - scroll * 0.18;

    // Nebulosa: cambia muy despacio, alcanza con ~12 cuadros por segundo
    if (forzar || ahora - this.ultimaNebulosa > 80) {
      this.ultimaNebulosa = ahora;
      const gl = this.glN;
      gl.viewport(0, 0, this.lienzoN.width, this.lienzoN.height);
      gl.useProgram(this.progN);
      gl.uniform2f(gl.getUniformLocation(this.progN, 'uRes'), this.lienzoN.width, this.lienzoN.height);
      gl.uniform1f(gl.getUniformLocation(this.progN, 'uT'), t);
      gl.uniform2f(gl.getUniformLocation(this.progN, 'uDesp'), cx * 0.12, cy * 0.12);
      gl.uniform1f(gl.getUniformLocation(this.progN, 'uBrillo'), this.ancho < 760 ? 0.62 : 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    const gl = this.glE;
    gl.viewport(0, 0, this.lienzoE.width, this.lienzoE.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.progE);
    const u = (n: string) => gl.getUniformLocation(this.progE, n);
    gl.uniform1f(u('uT'), t);
    gl.uniform1f(u('uViaje'), this.viaje + scroll * 0.09);
    gl.uniform2f(u('uCam'), cx, cy);
    gl.uniform2f(u('uAspecto'), this.alto / this.ancho, 1);
    gl.uniform1f(u('uPx'), this.escala);
    gl.drawArrays(gl.POINTS, 0, this.cantidad);
  }
}
