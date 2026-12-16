import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SeccionId } from '../datos/secciones';

export interface Etiqueta {
  id: SeccionId;
  x: number;
  y: number;
  visible: boolean;
}

export interface OpcionesEscena {
  reducido: boolean;
  alPasar: (id: SeccionId | null) => void;
  alElegir: (id: SeccionId) => void;
  alDibujar: (etiquetas: Etiqueta[]) => void;
  /** La persona empezó a caminar (teclado, cruceta o clic en el piso). */
  alCaminar: () => void;
  /** Terminó la llegada a la casa. */
  alLlegar?: () => void;
  /** Mostrar primero la casa por fuera y abrirla (de día). */
  casa?: boolean;
}

interface Foco {
  objetivo: THREE.Vector3;
  zoom: number;
  azimut: number;
}

interface Vista {
  objetivo: THREE.Vector3;
  zoom: number;
  azimut: number;
}

const PALETA = {
  pared: '#5A5F98',
  zocalo: '#3E4272',
  base: '#2B2F4D',
  madera: '#8C5A3C',
  maderaClara: '#B07A50',
  oscuro: '#23262F',
  metal: '#9AA3AE',
  acento: '#E4572E',
  amarillo: '#F2B620',
  verde: '#3FA34D',
};

const VISTA_INICIAL: Vista = { objetivo: new THREE.Vector3(-0.2, 2.5, -0.2), zoom: 1, azimut: Math.PI / 4 };
const ELEVACION = Math.atan(1 / Math.SQRT2);

export type Modo = 'afuera' | 'adentro';

/** Altura de los ojos en primera persona (el escritorio está a 2 unidades). */
const OJOS = 4.1;
/** Velocidad de los recorridos automáticos (clic en el piso o en un objeto). */
const VELOCIDAD = 4.2;
/** Caminando y corriendo con el teclado, en unidades por segundo. */
const PASO = 3.1;
const CARRERA = 5.2;
/** Giro con las flechas o Q/E, en radianes por segundo. */
const GIRO = 2.1;
const LIMITE = 4.55;
/** Muebles con los que no se puede chocar: [xMin, xMax, zMin, zMax]. */
const OBSTACULOS: [number, number, number, number][] = [
  [-2.1, 2.6, -5, -2.9],   // escritorio y cajonera
  [3.3, 5, -5, -2.7],      // PC
  [-5, -3.9, -3, -0.2],    // biblioteca
  [-5, -3.5, 3.3, 5],      // planta
  [2.3, 4.1, 1.8, 3.4],    // puff
  [-0.5, 1.3, -3, -1.3],   // silla
  [-5, -4.3, -0.6, 0.6],   // guitarra
  [-4.3, -3.4, 0.6, 1.5],  // libros apilados
  [4.05, 4.85, 2.8, 3.6],  // lámpara de pie
  [3.85, 5, 3.9, 5],       // mesita
  [-0.5, 1.3, 4.25, 5],    // banco de la entrada
];
/** Desde dónde mirar cada objeto en primera persona: [posición, punto al que mira]. */
const VISTAS_ADENTRO: Record<SeccionId, [THREE.Vector3, THREE.Vector3]> = {
  pinatech: [new THREE.Vector3(0.25, OJOS - 0.2, -0.9), new THREE.Vector3(0.25, 3.15, -4.45)],
  contacto: [new THREE.Vector3(1.75, OJOS - 0.3, -1.1), new THREE.Vector3(1.75, 2.1, -3.45)],
  stack: [new THREE.Vector3(2.4, OJOS - 0.4, -0.6), new THREE.Vector3(3.95, 1.4, -3.3)],
  aulaquest: [new THREE.Vector3(-2.6, OJOS, -1.3), new THREE.Vector3(-2.75, 4.0, -5)],
  formacion: [new THREE.Vector3(-1.4, OJOS - 0.3, -1.6), new THREE.Vector3(-4.5, 2.5, -1.6)],
  sobre: [new THREE.Vector3(-1.6, OJOS, 1.5), new THREE.Vector3(-5, 3.9, 1.5)],
};
const ENTRADA: [THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(1.2, OJOS, 3.7), new THREE.Vector3(-0.6, 3.0, -4.5)];

interface PoseAdentro { pos: THREE.Vector3; yaw: number; pitch: number; }

function poseMirando(pos: THREE.Vector3, objetivo: THREE.Vector3): PoseAdentro {
  const d = objetivo.clone().sub(pos).normalize();
  return { pos: pos.clone(), yaw: Math.atan2(d.x, -d.z), pitch: Math.asin(THREE.MathUtils.clamp(d.y, -1, 1)) };
}

function libre(x: number, z: number): boolean {
  if (Math.abs(x) > LIMITE || Math.abs(z) > LIMITE) return false;
  const r = 0.35;
  return !OBSTACULOS.some(([x0, x1, z0, z1]) => x > x0 - r && x < x1 + r && z > z0 - r && z < z1 + r);
}
const AZIMUT_MIN = 0.28;
const AZIMUT_MAX = 1.3;

/**
 * Escena 3D del cuarto. No depende de Angular: el componente la crea,
 * le pasa el canvas y escucha los eventos que emite.
 */
export class CuartoEscena {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  private readonly raycaster = new THREE.Raycaster();
  private readonly puntero = new THREE.Vector2();
  private readonly interactivos = new Map<SeccionId, THREE.Object3D>();
  private readonly anclas = new Map<SeccionId, THREE.Vector3>();
  private readonly focos = new Map<SeccionId, Foco>();
  private readonly animables: ((t: number, dt: number) => void)[] = [];
  private readonly vista: Vista = { objetivo: VISTA_INICIAL.objetivo.clone(), zoom: 1, azimut: VISTA_INICIAL.azimut };
  private transicion: { desde: Vista; hasta: Vista; inicio: number; duracion: number } | null = null;
  private margen = { derecha: 0, abajo: 0 };
  private margenActual = { derecha: 0, abajo: 0 };
  private hover: SeccionId | null = null;
  private elegido: SeccionId | null = null;
  private arrastre = { activo: false, movido: false, x: 0, azimut: 0 };
  private frame = 0;
  private destruido = false;
  /** Falta un último cuadro exacto (resolución completa y etiquetas tapadas) después de moverse. */
  private pendienteFinal = false;
  private hoverAgendado = false;
  private readonly observador: ResizeObserver;
  private readonly observadorVisible: IntersectionObserver;
  private readonly materiales = new Map<string, THREE.Material>();
  private readonly movil = window.matchMedia('(max-width: 760px), (pointer: coarse)').matches;
  /** Hay que volver a dibujar en el próximo cuadro. */
  /** Hay que volver a dibujar: al marcarlo se agenda un cuadro si el bucle estaba dormido. */
  private _sucio = true;
  private get sucio(): boolean { return this._sucio; }
  private set sucio(v: boolean) {
    this._sucio = v;
    if (v) this.agendar();
  }
  private ultimoRender = 0;
  private enPantalla = true;
  private ultimaActividad = performance.now();
  private calidadBaja = false;
  private dprAlto = 1;
  private dprActual = 1;
  private muestras: number[] = [];
  private haloTextura: THREE.Texture | null = null;
  private modo: Modo = 'afuera';
  private readonly persp = new THREE.PerspectiveCamera(68, 1, 0.05, 100);
  private readonly interior = new THREE.Group();
  private base: THREE.Object3D | null = null;
  private readonly yo: PoseAdentro = poseMirando(ENTRADA[0], ENTRADA[1]);
  private caminata: { desde: PoseAdentro; hasta: PoseAdentro; inicio: number; duracion: number } | null = null;
  private readonly teclas = new Set<string>();
  private correr = false;
  private mirar = { activo: false, movido: false, x: 0, y: 0, yaw: 0, pitch: 0 };
  /** Hacia dónde quiere mirar la persona: la cámara la sigue con suavidad. */
  private readonly mira = { yaw: 0, pitch: 0 };
  /** Velocidad en el piso (x, z), con aceleración y frenado. */
  private readonly vel = new THREE.Vector2();
  private pasos = 0;
  private balanceo = 0;
  private marca: THREE.Mesh | null = null;
  private readonly piso = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private hemi!: THREE.HemisphereLight;
  private sol!: THREE.DirectionalLight;
  private relleno!: THREE.DirectionalLight;
  private vidrioVentana: THREE.MeshBasicMaterial | null = null;
  private cieloNoche: THREE.Texture | null = null;
  private cieloDia: THREE.Texture | null = null;
  private dia = false;
  /** Brillos que solo tienen sentido de noche: de día, sobre paredes claras, quedan como manchas. */
  private soloNoche: THREE.Object3D[] = [];
  private atenuables: { m: THREE.Material; prop: 'emissiveIntensity' | 'opacity'; noche: number; dia: number }[] = [];
  /** La casa por fuera, solo durante la llegada de día. */
  private casa: { grupo: THREE.Group; techo: THREE.Group; paredes: THREE.Group; jardin: THREE.Group; materiales: THREE.Material[] } | null = null;
  private llegada: { inicio: number; duracion: number; desde: Vista } | null = null;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly op: OpcionesEscena) {
    // Fondo transparente: detrás se ve el mismo cielo de la página de inicio
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !this.movil, powerPreference: 'default', alpha: true });
    this.renderer.setClearColor(0x000000, 0);
    this.dprAlto = Math.min(window.devicePixelRatio, this.movil ? 1 : 1.25);
    this.dprActual = this.dprAlto;
    this.renderer.setPixelRatio(this.dprAlto);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // La escena no se mueve: las sombras se calculan una sola vez.
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;


    this.camera.layers.enable(1);
    this.persp.layers.enable(1);
    this.armarLuces();
    this.armarCuarto();
    this.unirEstaticos();
    this.armarMarca();
    if (op.casa && !op.reducido) this.armarCasa();

    this.observador = new ResizeObserver(() => this.redimensionar());
    this.observador.observe(canvas.parentElement ?? canvas);
    this.observadorVisible = new IntersectionObserver(([e]) => { this.enPantalla = e.isIntersecting; this.sucio = true; });
    this.observadorVisible.observe(canvas);
    document.addEventListener('visibilitychange', this.alCambiarVisibilidad);
    this.redimensionar();
    this.escucharPuntero();
    window.addEventListener('keydown', this.alTeclaAbajo);
    window.addEventListener('keyup', this.alTeclaArriba);
    window.addEventListener('blur', this.alPerderFoco);
    this.agendar();
    if (location.search.includes('debug')) (window as unknown as Record<string, unknown>)['__cuarto'] = { info: () => this.renderer.info, render: () => this.ultimoRender, escena: this };
  }

  /** Acerca la cámara al objeto de la sección, o vuelve a la vista general con null. */
  /** Cambia entre la maqueta vista desde afuera y la visita en primera persona. */
  fijarModo(modo: Modo): void {
    if (modo === this.modo) return;
    this.modo = modo;
    this.interior.visible = modo === 'adentro';
    if (this.base) this.base.visible = modo === 'afuera';
    this.transicion = null;
    this.caminata = null;
    this.teclas.clear();
    this.vel.set(0, 0);
    this.balanceo = 0;
    if (this.marca) this.marca.visible = false;
    if (modo === 'adentro') {
      Object.assign(this.yo, poseMirando(ENTRADA[0], ENTRADA[1]));
      this.seguirMirada();
    }
    this.canvas.style.cursor = modo === 'adentro' ? 'grab' : 'grab';
    this.redimensionar();
    this.despertar();
  }

  /** Luz de día (sol cálido y ventana celeste) o de noche (luna y estrellas por la ventana). */
  fijarDia(dia: boolean): void {
    if (dia === this.dia && this.hemi) return;
    this.dia = dia;
    if (dia) {
      this.hemi.color.set('#FFF1DC'); this.hemi.groundColor.set('#7C6A55'); this.hemi.intensity = 2.15;
      this.sol.color.set('#FFE7C2'); this.sol.intensity = 2.7;
      this.relleno.color.set('#BBD4FF'); this.relleno.intensity = 0.8;
    } else {
      this.hemi.color.set('#C9CFFF'); this.hemi.groundColor.set('#6A5442'); this.hemi.intensity = 1.9;
      this.sol.color.set('#DCE2FF'); this.sol.intensity = 2.2;
      this.relleno.color.set('#AFA6FF'); this.relleno.intensity = 0.9;
    }
    // De día las lucecitas quedan apagadas (solo se ve la bombita) y los resplandores se esconden
    for (const o of this.soloNoche) o.visible = !dia;
    for (const a of this.atenuables) (a.m as unknown as Record<string, number>)[a.prop] = dia ? a.dia : a.noche;
    if (this.vidrioVentana) {
      if (dia && !this.cieloDia) this.cieloDia = this.texturaCieloDia();
      this.vidrioVentana.map = dia ? this.cieloDia : this.cieloNoche;
      this.vidrioVentana.needsUpdate = true;
    }
    this.despertar();
  }

  enfocar(id: SeccionId | null): void {
    this.elegido = id;
    if (id) { this.teclas.clear(); this.vel.set(0, 0); if (this.marca) this.marca.visible = false; }
    if (this.modo === 'adentro') {
      if (id) {
        const [pos, mira] = VISTAS_ADENTRO[id];
        // En pantallas angostas nos alejamos un poco para que el objeto entre entero
        const angosta = this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight) < 0.8;
        const p = angosta ? mira.clone().add(pos.clone().sub(mira).multiplyScalar(1.7)) : pos.clone();
        p.x = THREE.MathUtils.clamp(p.x, -LIMITE, LIMITE);
        p.z = THREE.MathUtils.clamp(p.z, -LIMITE, LIMITE);
        p.y = Math.min(p.y, OJOS + 0.4);
        this.caminarHacia(poseMirando(p, mira));
      }
      this.resaltar(this.hover);
      this.despertar();
      return;
    }
    // Durante la llegada a la casa la cámara ya va hacia la vista general
    if (!id && this.llegada) { this.resaltar(this.hover); this.despertar(); return; }
    if (id && this.llegada) this.terminarLlegada();
    const f = id ? this.focos.get(id)! : VISTA_INICIAL;
    this.transicion = {
      desde: { objetivo: this.vista.objetivo.clone(), zoom: this.vista.zoom, azimut: this.vista.azimut },
      hasta: { objetivo: f.objetivo.clone(), zoom: f.zoom, azimut: f.azimut },
      inicio: performance.now(),
      duracion: this.op.reducido ? 1 : 1100,
    };
    this.resaltar(this.hover);
    this.despertar();
  }

  /** Espacio que ocupa el panel de contenido, para dejar el objeto visible al costado. */
  fijarMargen(derecha: number, abajo: number): void {
    this.margen = { derecha, abajo };
    if (this.op.reducido) this.margenActual = { ...this.margen };
    this.despertar();
  }

  destruir(): void {
    this.destruido = true;
    cancelAnimationFrame(this.frame);
    this.observador.disconnect();
    this.observadorVisible.disconnect();
    document.removeEventListener('visibilitychange', this.alCambiarVisibilidad);
    window.removeEventListener('keydown', this.alTeclaAbajo);
    window.removeEventListener('keyup', this.alTeclaArriba);
    window.removeEventListener('blur', this.alPerderFoco);
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
      mats.forEach((x) => { (x as THREE.MeshLambertMaterial).map?.dispose(); x.dispose(); });
    });
    this.renderer.dispose();
  }

  private readonly alCambiarVisibilidad = (): void => { this.sucio = true; this.ultimaActividad = performance.now(); };

  /** Marca actividad del usuario: reactiva las animaciones de ambiente y pide un cuadro nuevo. */
  private despertar(): void {
    this.ultimaActividad = performance.now();
    this.sucio = true;
  }

  /** Pide un cuadro solo si no hay uno pedido: con todo quieto el bucle duerme y no despierta al procesador. */
  private agendar(): void {
    if (!this.frame && !this.destruido) this.frame = requestAnimationFrame(this.bucle);
  }

  /* ---------------- Luces ---------------- */

  private armarLuces(): void {
    this.hemi = new THREE.HemisphereLight('#C9CFFF', '#6A5442', 1.9);
    this.scene.add(this.hemi);

    const luna = new THREE.DirectionalLight('#DCE2FF', 2.2);
    this.sol = luna;
    luna.position.set(7, 14, 9);
    luna.castShadow = true;
    luna.shadow.mapSize.set(1024, 1024);
    const sc = luna.shadow.camera;
    sc.left = -10; sc.right = 10; sc.top = 10; sc.bottom = -10; sc.near = 1; sc.far = 40;
    luna.shadow.bias = -0.0004;
    luna.shadow.normalBias = 0.03;
    luna.shadow.radius = 4;
    this.scene.add(luna);
    // Relleno suave desde el lado opuesto, sin sombras, para que las paredes de adentro no queden negras
    const relleno = new THREE.DirectionalLight('#AFA6FF', 0.9);
    relleno.position.set(-8, 6, -10);
    this.scene.add(relleno);
    this.relleno = relleno;
  }

  /* ---------------- Utilidades de construcción ---------------- */

  private caja(w: number, h: number, d: number, color: string, opts: { r?: number; rough?: number; metal?: number; emisivo?: string; ie?: number; map?: THREE.Texture } = {}): THREE.Mesh {
    const r = opts.r ?? 0.04;
    const chico = Math.min(w, h, d) < 0.12;
    const geo = r > 0 && !chico ? new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2, h / 2, d / 2)) : new THREE.BoxGeometry(w, h, d);
    const mat = this.material(color, opts.rough ?? 0.75, opts.metal ?? 0, opts.emisivo, opts.ie, opts.map);
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  private cilindro(rt: number, rb: number, h: number, color: string, seg = 32, opts: { rough?: number; metal?: number; emisivo?: string; ie?: number } = {}): THREE.Mesh {
    const m = new THREE.Mesh(
      new THREE.CylinderGeometry(rt, rb, h, Math.min(seg, 20)),
      this.material(color, opts.rough ?? 0.7, opts.metal ?? 0, opts.emisivo, opts.ie),
    );
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  /** Material Lambert: mucho más barato que el PBR y, para este estilo, se ve casi igual. */
  private mat(p: { color?: string; map?: THREE.Texture | null; emissive?: string; emissiveIntensity?: number; side?: THREE.Side; transparent?: boolean; opacity?: number; roughness?: number; metalness?: number }): THREE.MeshLambertMaterial {
    const { roughness, metalness, ...resto } = p;
    void roughness; void metalness;
    return new THREE.MeshLambertMaterial(resto);
  }

  /** Reutiliza materiales iguales: menos cambios de estado en la GPU y geometrías que se pueden unir. */
  private material(color: string, rough: number, metal: number, emisivo?: string, ie?: number, map?: THREE.Texture | null): THREE.MeshLambertMaterial {
    // Lambert no usa rugosidad ni metal: no entran en la clave, así más piezas comparten material y se unen
    const clave = [color, emisivo ?? '', ie ?? 0, map?.uuid ?? ''].join('|');
    let m = this.materiales.get(clave) as THREE.MeshLambertMaterial | undefined;
    if (!m) {
      m = this.mat({ color, emissive: emisivo ?? '#000000', emissiveIntensity: ie ?? 0, map: map ?? null });
      void rough; void metal;
      this.materiales.set(clave, m);
    }
    return m;
  }

  /** Un brillo suave que reemplaza al bloom: un sprite aditivo, casi gratis de dibujar. */
  private halo(color: string, tam: number, x: number, y: number, z: number, padre: THREE.Object3D = this.scene, opacidad = 0.55): THREE.Sprite {
    if (!this.haloTextura) {
      this.haloTextura = this.lienzo(64, 64, (ctx) => {
        const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
        g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
      });
    }
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.haloTextura, color, transparent: true, opacity: opacidad, blending: THREE.AdditiveBlending, depthWrite: false }));
    sp.scale.set(tam, tam, 1);
    sp.userData['dinamico'] = true;
    // Capa 1: se dibuja, pero el Raycaster (capa 0) la ignora
    sp.layers.set(1);
    return this.en(sp, x, y, z, padre);
  }

  private deNoche<T extends THREE.Object3D>(o: T): T {
    this.soloNoche.push(o);
    return o;
  }

  private atenuar(m: THREE.Material, dia: number, prop: 'emissiveIntensity' | 'opacity' = 'emissiveIntensity'): void {
    this.atenuables.push({ m, prop, noche: (m as unknown as Record<string, number>)[prop], dia });
  }

  private en<T extends THREE.Object3D>(o: T, x: number, y: number, z: number, padre: THREE.Object3D = this.scene): T {
    o.position.set(x, y, z);
    padre.add(o);
    return o;
  }

  private lienzo(w: number, h: number, dibujar: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d')!;
    dibujar(ctx);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }

  private interactivo(id: SeccionId, grupo: THREE.Object3D, ancla: THREE.Vector3, foco: Foco): void {
    const propios = new Map<THREE.Material, THREE.Material>();
    grupo.traverse((o) => {
      o.userData['seccion'] = id;
      // Materiales propios, para poder resaltar el objeto sin tocar el resto del cuarto
      const m = o as THREE.Mesh;
      if (m.isMesh && m.material instanceof THREE.MeshLambertMaterial) {
        if (!propios.has(m.material)) propios.set(m.material, m.material.clone());
        m.material = propios.get(m.material)!;
      }
    });
    this.interactivos.set(id, grupo);
    this.anclas.set(id, ancla);
    this.focos.set(id, foco);
  }

  /* ---------------- El cuarto ---------------- */

  private armarCuarto(): void {
    // Base tipo maqueta y piso de madera
    const base = this.caja(10.6, 0.7, 10.6, PALETA.base, { r: 0.12 });
    base.userData['dinamico'] = true;
    this.base = this.en(base, -0.3, -0.36, -0.3);
    const piso = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), this.mat({ map: this.texturaTablas(), roughness: 0.62 }));
    piso.rotation.x = -Math.PI / 2;
    piso.receiveShadow = true;
    this.en(piso, 0, 0.001, 0);

    // Paredes
    const paredFondo = this.caja(10.3, 6.2, 0.3, PALETA.pared, { r: 0.03, rough: 0.95 });
    this.en(paredFondo, -0.15, 3.1, -5.15);
    const paredIzq = this.caja(0.3, 6.2, 10, PALETA.pared, { r: 0.03, rough: 0.95 });
    this.en(paredIzq, -5.15, 3.1, 0);
    this.en(this.caja(10, 0.3, 0.06, PALETA.zocalo, { r: 0.02 }), 0, 0.15, -4.98);
    this.en(this.caja(0.06, 0.3, 10, PALETA.zocalo, { r: 0.02 }), -4.98, 0.15, 0);
    this.armarRevestimiento(this.scene, 'fondo');
    this.armarRevestimiento(this.scene, 'izquierda');

    this.armarEscritorio();
    this.armarMonitor();
    this.armarCelular();
    this.armarPC();
    this.armarVentana();
    this.armarPoster();
    this.armarBiblioteca();
    this.armarCuadro();
    this.armarDecoracion();
    this.armarExtras();
    this.armarInterior();
  }

  /** Las dos paredes, el techo y la puerta que solo se ven al entrar (desde afuera estorban). */
  private armarInterior(): void {
    const g = this.interior;
    const pared = (w: number, h: number, d: number, x: number, y: number, z: number) => {
      const m = this.caja(w, h, d, '#565B93', { r: 0.03 });
      m.castShadow = false;
      return this.en(m, x, y, z, g);
    };
    pared(0.3, 6.2, 10.3, 5.15, 3.1, -0.15);
    pared(10.6, 6.2, 0.3, 0, 3.1, 5.15);
    this.en(this.caja(0.06, 0.3, 10, PALETA.zocalo, { r: 0 }), 4.98, 0.15, 0, g).castShadow = false;
    this.en(this.caja(10, 0.3, 0.06, PALETA.zocalo, { r: 0 }), 0, 0.15, 4.98, g).castShadow = false;
    this.armarRevestimiento(g, 'derecha');
    this.armarRevestimiento(g, 'frente');
    const techo = this.caja(10.6, 0.2, 10.6, '#7D82C2', { r: 0, emisivo: '#3B3F75', ie: 0.6 });
    techo.castShadow = false;
    this.en(techo, 0, 6.3, 0, g);
    // Lámpara de techo
    this.en(this.cilindro(0.8, 0.8, 0.08, '#FFF1D6', 32, { emisivo: '#FFE2A8', ie: 0.9 }), 0, 6.16, 0, g).castShadow = false;
    this.halo('#FFD9A0', 3.2, 0, 6.0, 0, g, 0.35);
    this.armarEntrada(g);
    // Reloj y cuadro en la pared derecha
    const reloj = new THREE.Mesh(new THREE.CircleGeometry(0.6, 40), this.mat({ map: this.texturaReloj() }));
    reloj.rotation.y = -Math.PI / 2;
    this.en(reloj, 4.93, 4.6, -1.2, g);
    this.en(this.cilindro(0.66, 0.66, 0.08, '#2B2E38', 32), 4.99, 4.6, -1.2, g).rotation.z = Math.PI / 2;
    this.en(this.caja(0.08, 1.62, 2.22, PALETA.madera, { r: 0.03 }), 4.98, 3.8, 1.8, g).castShadow = false;
    this.en(this.caja(0.04, 1.44, 2.04, '#F4F1E8', { r: 0 }), 4.955, 3.8, 1.8, g).castShadow = false;
    const cuadro = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.3), this.mat({ map: this.texturaHola() }));
    cuadro.rotation.y = -Math.PI / 2;
    cuadro.scale.set(0.95, 0.95, 1);
    this.en(cuadro, 4.93, 3.8, 1.8, g);
    // Estante debajo del reloj con un parlante y una planta
    this.en(this.caja(0.55, 0.08, 1.7, PALETA.maderaClara, { r: 0.02 }), 4.72, 3.35, -1.2, g).castShadow = false;
    this.en(this.caja(0.4, 0.62, 0.42, '#2B2E38', { r: 0.06 }), 4.72, 3.7, -1.7, g).castShadow = false;
    for (const [y, r] of [[3.82, 0.12], [3.56, 0.07]] as const) {
      const cono = this.cilindro(r, r, 0.02, '#454A57', 20);
      cono.rotation.z = Math.PI / 2;
      this.en(cono, 4.51, y, -1.7, g).castShadow = false;
    }
    this.en(this.cilindro(0.15, 0.12, 0.26, '#C9705A'), 4.72, 3.52, -0.7, g).castShadow = false;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const h = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 5), this.material('#6FBF5E', 0.8, 0));
      h.scale.set(0.7, 1.4, 0.7);
      h.rotation.set(Math.sin(a) * 0.5, 0, Math.cos(a) * 0.5);
      this.en(h, 4.72 + Math.cos(a) * 0.07, 3.78, -0.7 + Math.sin(a) * 0.07, g);
    }
    g.visible = false;
    g.userData['dinamico'] = true;
    this.scene.add(g);
  }

  /**
   * La pared de la puerta, vista desde adentro: puerta con marco y tableros, perchero con mochila,
   * banco con zapatillas, llave de luz, alfombra de entrada y una galería de cuadritos.
   * Todo mira hacia el cuarto (-z) y vive en el grupo del interior.
   */
  private armarEntrada(g: THREE.Group): void {
    const z = 4.97;
    const crema = '#E9E4DA';
    const poner = (m: THREE.Mesh, x: number, y: number, zz: number) => { m.castShadow = false; return this.en(m, x, y, zz, g); };
    // Puerta con tableros hundidos y marco crema, como la ventana
    poner(this.caja(2.1, 4.7, 0.12, PALETA.madera, { r: 0.03 }), -2.4, 2.35, z);
    for (const [y, h] of [[3.45, 1.75], [1.3, 1.85]]) for (const dx of [-0.46, 0.46]) {
      poner(this.caja(0.74, h, 0.03, '#7A4B31', { r: 0.02 }), -2.4 + dx, y, z - 0.07);
    }
    for (const x of [-3.56, -1.24]) poner(this.caja(0.2, 4.92, 0.1, crema, { r: 0.02 }), x, 2.46, z - 0.03);
    poner(this.caja(2.52, 0.2, 0.1, crema, { r: 0.02 }), -2.4, 4.9, z - 0.03);
    // Picaporte de palanca
    const roseta = poner(this.cilindro(0.1, 0.1, 0.05, '#C9963A', 16, { metal: 0.8 }), -1.62, 2.35, z - 0.09);
    roseta.rotation.x = Math.PI / 2;
    poner(this.caja(0.34, 0.07, 0.07, '#C9963A', { r: 0.03 }), -1.76, 2.35, z - 0.15);
    // Cartelito colgado en la puerta
    const cartel = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.42), this.mat({ map: this.texturaCartelPuerta() }));
    cartel.rotation.y = Math.PI;
    poner(cartel, -2.4, 4.05, z - 0.1);
    const hilo = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.012, 4, 16, Math.PI), this.material('#2B2E38', 0.8, 0));
    poner(hilo, -2.4, 4.24, z - 0.095);
    // Alfombra de entrada
    poner(this.caja(2.0, 0.03, 0.95, '#B0844F', { r: 0.015 }), -2.4, 0.015, 4.3);
    poner(this.caja(1.7, 0.032, 0.65, '#C9A36C', { r: 0.01 }), -2.4, 0.017, 4.3);
    // Llave de luz
    poner(this.caja(0.22, 0.34, 0.03, crema, { r: 0.02 }), -0.85, 2.75, z);
    poner(this.caja(0.07, 0.13, 0.04, '#D6CFC2', { r: 0.015 }), -0.85, 2.75, z - 0.03);
    // Perchero de pared con mochila, bufanda y bolsa de tela
    poner(this.caja(1.8, 0.2, 0.07, PALETA.maderaClara, { r: 0.03 }), 0.4, 4.2, z - 0.01);
    for (const x of [-0.25, 0.4, 1.05]) {
      const gancho = poner(this.cilindro(0.025, 0.025, 0.2, '#C9963A', 10, { metal: 0.8 }), x, 4.17, z - 0.12);
      gancho.rotation.x = Math.PI / 2;
      poner(new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), this.material('#C9963A', 0.4, 0.8)), x, 4.19, z - 0.22);
    }
    const mochila = new THREE.Group();
    this.en(this.caja(0.82, 1.08, 0.42, '#2D7DD2', { r: 0.18 }), 0, 0, 0, mochila);
    this.en(this.caja(0.6, 0.46, 0.14, '#2566AD', { r: 0.08 }), 0, -0.24, -0.24, mochila);
    this.en(this.caja(0.5, 0.03, 0.02, PALETA.amarillo, { r: 0 }), 0, -0.04, -0.31, mochila);
    this.en(this.caja(0.7, 0.03, 0.02, PALETA.amarillo, { r: 0 }), 0, 0.42, -0.21, mochila);
    const asa = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.03, 6, 14, Math.PI), this.material('#1F2230', 0.6, 0));
    this.en(asa, 0, 0.56, 0, mochila);
    mochila.rotation.z = 0.04;
    this.en(mochila, -0.25, 3.43, z - 0.28, g);
    mochila.traverse((o) => { o.castShadow = false; });
    poner(this.caja(0.2, 1.45, 0.05, PALETA.amarillo, { r: 0.02 }), 0.33, 3.45, z - 0.2);
    poner(this.caja(0.2, 1.15, 0.05, '#E4572E', { r: 0.02 }), 0.5, 3.6, z - 0.17).rotation.z = -0.05;
    poner(this.caja(0.68, 0.82, 0.06, '#F1E2C6', { r: 0.02 }), 1.05, 3.2, z - 0.13);
    poner(this.caja(0.26, 0.26, 0.01, '#E4572E', { r: 0 }), 1.05, 3.15, z - 0.17);
    const manijas = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.02, 4, 14, Math.PI), this.material('#F1E2C6', 0.95, 0));
    poner(manijas, 1.05, 3.6, z - 0.13);
    // Banco bajo con zapatillas
    poner(this.caja(1.8, 0.1, 0.62, PALETA.maderaClara, { r: 0.03 }), 0.4, 0.78, 4.6);
    poner(this.caja(1.7, 0.06, 0.5, PALETA.maderaClara, { r: 0.02 }), 0.4, 0.3, 4.6);
    for (const x of [-0.42, 1.22]) for (const zz of [4.36, 4.84]) poner(this.caja(0.07, 0.78, 0.07, PALETA.oscuro, { r: 0.02 }), x, 0.39, zz);
    const zapatilla = (x: number, y: number, zz: number, rot: number, color: string) => {
      const s = new THREE.Group();
      this.en(this.caja(0.27, 0.05, 0.56, '#F4F1E8', { r: 0.02 }), 0, 0.025, 0, s);
      this.en(this.caja(0.25, 0.17, 0.48, color, { r: 0.08 }), 0, 0.13, 0.04, s);
      s.rotation.y = rot;
      s.traverse((o) => { o.castShadow = false; });
      this.en(s, x, y, zz, g);
    };
    zapatilla(-0.05, 0.83, 4.55, 0.1, '#E4572E');
    zapatilla(0.28, 0.83, 4.57, -0.06, '#E4572E');
    zapatilla(0.7, 0.33, 4.58, 0.2, '#2B2E38');
    zapatilla(1.0, 0.33, 4.6, 0.05, '#2B2E38');
    // Galería de cuadritos: tres marcos que comparten una sola textura
    const arte = this.mat({ map: this.texturaGaleria() });
    const marco = '#2B2E38';
    [[2.35, 3.95, 0.95, 1.2, 0], [3.4, 4.35, 0.7, 0.7, 1], [3.4, 3.45, 0.7, 0.7, 2]].forEach(([x, y, w, h, i]) => {
      poner(this.caja(w + 0.12, h + 0.12, 0.05, marco, { r: 0.02 }), x, y, z - 0.005);
      const geo = new THREE.PlaneGeometry(w - 0.04, h - 0.04);
      const u0 = i / 3, u1 = (i + 1) / 3;
      geo.setAttribute('uv', new THREE.Float32BufferAttribute([u0, 1, u1, 1, u0, 0, u1, 0], 2));
      const lamina = new THREE.Mesh(geo, arte);
      lamina.rotation.y = Math.PI;
      poner(lamina, x, y, z - 0.035);
    });
  }

  /** Cartelito de la puerta: "</>" y "codeando" en ámbar sobre madera oscura. */
  private texturaCartelPuerta(): THREE.CanvasTexture {
    return this.lienzo(256, 120, (ctx) => {
      ctx.fillStyle = '#2B2E38';
      ctx.beginPath(); ctx.roundRect(0, 0, 256, 120, 22); ctx.fill();
      ctx.strokeStyle = '#F2B620'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.roundRect(8, 8, 240, 104, 16); ctx.stroke();
      ctx.fillStyle = '#F2B620'; ctx.textAlign = 'center';
      ctx.font = '700 44px "Geist", sans-serif'; ctx.fillText('</>', 128, 58);
      ctx.font = '600 24px "Geist", sans-serif'; ctx.fillText('codeando', 128, 94);
    });
  }

  /** Tres láminas en una textura: montañas al atardecer, círculos de colores y una plantita. */
  private texturaGaleria(): THREE.CanvasTexture {
    return this.lienzo(768, 256, (ctx) => {
      // 1: montañas
      const g = ctx.createLinearGradient(0, 0, 0, 256);
      g.addColorStop(0, '#F7C873'); g.addColorStop(1, '#F29B6B');
      ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256);
      ctx.fillStyle = '#FFF1D6'; ctx.beginPath(); ctx.arc(170, 95, 34, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#5A5F98'; ctx.beginPath(); ctx.moveTo(0, 256); ctx.lineTo(0, 170); ctx.lineTo(80, 110); ctx.lineTo(150, 180); ctx.lineTo(210, 140); ctx.lineTo(256, 175); ctx.lineTo(256, 256); ctx.fill();
      ctx.fillStyle = '#3E4272'; ctx.beginPath(); ctx.moveTo(0, 256); ctx.lineTo(0, 215); ctx.lineTo(90, 175); ctx.lineTo(180, 225); ctx.lineTo(256, 205); ctx.lineTo(256, 256); ctx.fill();
      // 2: círculos
      ctx.fillStyle = '#F4F1E8'; ctx.fillRect(256, 0, 256, 256);
      [['#E4572E', 340, 110, 52], ['#2D7DD2', 420, 150, 44], ['#F2B620', 375, 185, 30]].forEach(([c, x, y, r]) => {
        ctx.fillStyle = c as string; ctx.beginPath(); ctx.arc(x as number, y as number, r as number, 0, Math.PI * 2); ctx.fill();
      });
      // 3: plantita
      ctx.fillStyle = '#E8EEF4'; ctx.fillRect(512, 0, 256, 256);
      ctx.fillStyle = '#C9705A'; ctx.beginPath(); ctx.moveTo(600, 180); ctx.lineTo(680, 180); ctx.lineTo(670, 230); ctx.lineTo(610, 230); ctx.fill();
      ctx.strokeStyle = '#3FA34D'; ctx.lineWidth = 7; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(640, 180); ctx.lineTo(640, 70); ctx.stroke();
      ctx.fillStyle = '#4FA35B';
      for (const [x, y, a] of [[612, 120, -0.6], [668, 100, 0.6], [615, 80, -0.5], [664, 145, 0.5]]) {
        ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.beginPath(); ctx.ellipse(0, 0, 28, 12, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      }
    });
  }

  private texturaReloj(): THREE.CanvasTexture {
    return this.lienzo(256, 256, (ctx) => {
      ctx.fillStyle = '#F4F1E8'; ctx.beginPath(); ctx.arc(128, 128, 128, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#2B2E38'; ctx.lineCap = 'round';
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        ctx.lineWidth = i % 3 === 0 ? 8 : 4;
        ctx.beginPath(); ctx.moveTo(128 + Math.sin(a) * 96, 128 - Math.cos(a) * 96); ctx.lineTo(128 + Math.sin(a) * 112, 128 - Math.cos(a) * 112); ctx.stroke();
      }
      const ahora = new Date();
      const h = ((ahora.getHours() % 12) + ahora.getMinutes() / 60) / 12 * Math.PI * 2, m = ahora.getMinutes() / 60 * Math.PI * 2;
      ctx.lineWidth = 10; ctx.beginPath(); ctx.moveTo(128, 128); ctx.lineTo(128 + Math.sin(h) * 56, 128 - Math.cos(h) * 56); ctx.stroke();
      ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(128, 128); ctx.lineTo(128 + Math.sin(m) * 84, 128 - Math.cos(m) * 84); ctx.stroke();
      ctx.fillStyle = '#E4572E'; ctx.beginPath(); ctx.arc(128, 128, 9, 0, Math.PI * 2); ctx.fill();
    });
  }

  private texturaHola(): THREE.CanvasTexture {
    return this.lienzo(570, 390, (ctx) => {
      ctx.fillStyle = '#1B1D24'; ctx.fillRect(0, 0, 570, 390);
      ctx.font = '500 34px "Geist", monospace';
      ctx.fillStyle = '#C586C0'; ctx.fillText('public class', 40, 90);
      ctx.fillStyle = '#4EC9B0'; ctx.fillText('Federico', 250, 90);
      ctx.fillStyle = '#DCDCAA'; ctx.fillText('  main()', 40, 160);
      ctx.fillStyle = '#9CDCFE'; ctx.fillText('    System.out', 40, 230);
      ctx.fillStyle = '#CE9178'; ctx.fillText('  "¡Hola, mundo!"', 40, 290);
      ctx.fillStyle = '#C586C0'; ctx.fillText('}', 40, 350);
    });
  }

  private armarEscritorio(): void {
    const tapa = this.caja(4.6, 0.16, 1.9, PALETA.maderaClara, { r: 0.05, rough: 0.55 });
    this.en(tapa, 0.3, 2.0, -3.95);
    for (const [x, z] of [[-1.85, -4.75], [-1.85, -3.15]]) this.en(this.caja(0.12, 1.92, 0.12, PALETA.oscuro, { r: 0.03, metal: 0.4 }), x, 0.96, z);
    const cajonera = this.caja(1.1, 1.8, 1.7, PALETA.madera, { r: 0.05 });
    this.en(cajonera, 1.95, 0.92, -3.95);
    for (const y of [0.45, 1.05, 1.6]) {
      this.en(this.caja(0.9, 0.04, 0.02, PALETA.maderaClara, { r: 0 }), 1.95, y + 0.2, -3.09);
      this.en(this.caja(0.3, 0.05, 0.05, PALETA.metal, { r: 0.02, metal: 0.8, rough: 0.3 }), 1.95, y, -3.08);
    }

    // Teclado, mouse, taza y lámpara
    const teclado = this.caja(1.6, 0.07, 0.5, '#2B2E38', { r: 0.03 });
    this.en(teclado, 0.15, 2.12, -3.5);
    for (let f = 0; f < 4; f++) for (let c = 0; c < 13; c++) this.en(this.caja(0.09, 0.03, 0.08, '#454A57', { r: 0.01 }), -0.42 + c * 0.095, 2.17, -3.66 + f * 0.105);
    this.en(this.caja(0.2, 0.08, 0.32, '#2B2E38', { r: 0.08 }), 1.2, 2.12, -3.45);
    const taza = this.cilindro(0.15, 0.13, 0.28, '#F4F1E8');
    this.en(taza, -1.2, 2.22, -3.35);
    const asa = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.025, 8, 16), (taza.material as THREE.Material));
    asa.rotation.y = Math.PI / 2;
    this.en(asa, -1.2 + 0.17, 2.22, -3.35);

    const lampara = new THREE.Group();
    this.en(this.cilindro(0.24, 0.26, 0.06, PALETA.oscuro), 0, 0.03, 0, lampara);
    const brazo = this.cilindro(0.035, 0.035, 1.1, PALETA.oscuro);
    brazo.rotation.z = -0.35;
    this.en(brazo, 0.18, 0.55, 0, lampara);
    const pantalla = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.42, 32, 1, true), this.mat({ color: PALETA.amarillo, side: THREE.DoubleSide, roughness: 0.5 }));
    pantalla.rotation.z = 0.5;
    pantalla.castShadow = true;
    this.en(pantalla, 0.42, 1.12, 0, lampara);
    const foco = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 16), this.mat({ color: '#FFE2A8', emissive: '#FFC870', emissiveIntensity: 1.5 }));
    this.en(foco, 0.5, 0.98, 0, lampara);
    this.halo('#FFC870', 1.5, 0.5, 0.98, 0, lampara, 0.7);
    const luz = new THREE.PointLight('#FFB566', 8, 9, 1.6);
    this.en(luz, 0.55, 0.9, 0.1, lampara);
    this.en(lampara, -1.75, 2.08, -4.45);
  }

  private armarMonitor(): void {
    const g = new THREE.Group();
    this.en(this.caja(2.9, 1.36, 0.12, '#15171D', { r: 0.05, rough: 0.4 }), 0, 0, 0, g);
    const textura = new THREE.TextureLoader().load('assets/pinatech.webp', () => { this.sucio = true; });
    textura.colorSpace = THREE.SRGBColorSpace;
    textura.anisotropy = 8;
    const pantalla = new THREE.Mesh(new THREE.PlaneGeometry(2.72, 1.15), new THREE.MeshBasicMaterial({ map: textura, toneMapped: false }));
    this.en(pantalla, 0, 0, 0.065, g);
    this.en(this.caja(0.16, 0.62, 0.1, '#2B2E38', { r: 0.03 }), 0, -0.86, -0.08, g);
    this.en(this.caja(0.9, 0.05, 0.5, '#2B2E38', { r: 0.03 }), 0, -1.15, 0.02, g);
    this.en(g, 0.25, 3.25, -4.45);
    // Resplandor de la pantalla sobre el escritorio
    this.interactivo('pinatech', g, new THREE.Vector3(0.25, 4.15, -4.45), { objetivo: new THREE.Vector3(0.25, 2.95, -4.1), zoom: 2.5, azimut: 0.5 });
  }

  private armarCelular(): void {
    const g = new THREE.Group();
    this.en(this.caja(0.4, 0.05, 0.78, '#111318', { r: 0.03, rough: 0.3 }), 0, 0, 0, g);
    const pantalla = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.7), new THREE.MeshBasicMaterial({ map: this.texturaCelular(), toneMapped: false }));
    pantalla.rotation.x = -Math.PI / 2;
    this.en(pantalla, 0, 0.027, 0, g);
    g.rotation.y = 0.35;
    this.en(g, 1.75, 2.1, -3.45);
    // Un aro que late para invitar a tocarlo
    const aro = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.56, 48), new THREE.MeshBasicMaterial({ color: '#3DDC97', transparent: true, opacity: 0.6, toneMapped: false }));
    aro.rotation.x = -Math.PI / 2;
    aro.userData['dinamico'] = true;
    this.en(aro, 1.75, 2.09, -3.45);
    (aro.material as THREE.MeshBasicMaterial).opacity = 0.45;
    this.interactivo('contacto', g, new THREE.Vector3(1.75, 2.6, -3.45), { objetivo: new THREE.Vector3(1.6, 2.1, -3.5), zoom: 2.8, azimut: 0.7 });
  }

  private armarPC(): void {
    const g = new THREE.Group();
    this.en(this.caja(1.1, 2.5, 2.1, '#1B1D24', { r: 0.06, rough: 0.35, metal: 0.3 }), 0, 0, 0, g);
    // Frente con tres ventiladores RGB
    const anillos: THREE.MeshLambertMaterial[] = [];
    const aspas: THREE.Object3D[] = [];
    const halos: THREE.Sprite[] = [];
    [-0.7, 0, 0.7].forEach((y, i) => {
      const tono = ['#FF5FA2', '#B57BFF', '#5FB8FF'][i];
      const mat = this.mat({ color: '#111', emissive: tono, emissiveIntensity: 1.6 });
      anillos.push(mat);
      const anillo = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.035, 12, 48), mat);
      this.en(anillo, 0, y, 1.06, g);
      const rotor = new THREE.Group();
      for (let a = 0; a < 7; a++) {
        const aspa = this.caja(0.24, 0.07, 0.015, '#2D313B', { r: 0 });
        aspa.position.x = 0.13;
        const brazo = new THREE.Group();
        brazo.rotation.z = (a / 7) * Math.PI * 2;
        brazo.add(aspa);
        rotor.add(brazo);
      }
      this.en(this.cilindro(0.07, 0.07, 0.03, '#2D313B', 24), 0, 0, 0, rotor).rotation.x = Math.PI / 2;
      this.en(rotor, 0, y, 1.055, g);
      rotor.userData['dinamico'] = true;
      aspas.push(rotor);
      halos.push(this.halo(['#FF5FA2', '#B57BFF', '#5FB8FF'][i], 1.15, 0, y, 1.15, g, 0.5));
      void i;
    });
    // Lateral de vidrio con interior iluminado
    const vidrio = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 2.2), this.mat({ color: '#3A3F5C', transparent: true, opacity: 0.35, roughness: 0.05, metalness: 0.2 }));
    vidrio.rotation.y = Math.PI / 2;
    this.en(vidrio, 0.556, 0, 0, g);
    this.en(this.caja(0.04, 0.9, 1.2, '#2E7D4F', { r: 0.01 }), 0.2, 0.3, -0.2, g);
    this.en(this.caja(0.25, 0.35, 0.35, '#B8C0CC', { r: 0.03, metal: 0.7, rough: 0.3 }), 0.32, 0.45, -0.25, g);
    const tira = this.mat({ color: '#111', emissive: '#8E5BFF', emissiveIntensity: 1.6 });
    this.en(new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.04, 1.8), tira), 0.53, 1.1, 0, g);
    this.en(new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.04, 1.8), tira), 0.53, -1.1, 0, g);
    this.en(this.cilindro(0.04, 0.04, 0.02, '#3DFF8E', 16, { emisivo: '#3DFF8E', ie: 1.2 }), 0.35, 1.26, 0.8, g);
    this.halo('#3DFF8E', 0.45, 0.35, 1.3, 0.8, g, 0.6);
    this.en(g, 3.95, 1.25, -3.85);

    this.animables.push((t, dt) => {
      void t;
      if (!this.op.reducido) aspas.forEach((r) => { r.rotation.z -= dt * 7; });
    });
    this.interactivo('stack', g, new THREE.Vector3(3.95, 2.9, -3.85), { objetivo: new THREE.Vector3(3.9, 1.4, -3.4), zoom: 2.1, azimut: 0.85 });
  }

  private armarVentana(): void {
    const g = new THREE.Group();
    this.en(this.caja(2.5, 2.2, 0.14, '#E9E4DA', { r: 0.04 }), 0, 0, 0, g);
    this.cieloNoche = this.texturaCielo();
    this.vidrioVentana = new THREE.MeshBasicMaterial({ map: this.cieloNoche });
    const vidrio = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.9), this.vidrioVentana);
    vidrio.userData['dinamico'] = true;
    this.en(vidrio, 0, 0, 0.075, g);
    this.en(this.caja(0.06, 1.9, 0.04, '#E9E4DA', { r: 0 }), 0, 0, 0.09, g);
    this.en(this.caja(2.2, 0.06, 0.04, '#E9E4DA', { r: 0 }), 0, 0, 0.09, g);
    this.en(this.caja(2.8, 0.1, 0.4, '#E9E4DA', { r: 0.03 }), 0, -1.12, 0.15, g);
    this.en(g, 3.4, 4.25, -4.98);
    // Plantita en el marco de la ventana
    const maceta = this.cilindro(0.16, 0.12, 0.26, '#C9705A');
    this.en(maceta, 2.6, 3.2, -4.8);
    const cactus = this.cilindro(0.09, 0.1, 0.36, '#4FA35B', 12);
    this.en(cactus, 2.6, 3.48, -4.8);
  }

  private armarPoster(): void {
    const g = new THREE.Group();
    const poster = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 2.3), this.mat({ map: this.texturaPoster(), roughness: 0.85 }));
    poster.receiveShadow = true;
    this.en(poster, 0, 0, 0, g);
    for (const [x, y] of [[-0.78, 1.08], [0.78, 1.08], [-0.78, -1.08], [0.78, -1.08]]) {
      const cinta = this.caja(0.24, 0.08, 0.01, '#F4E7C3', { r: 0 });
      cinta.rotation.z = x * y > 0 ? 0.6 : -0.6;
      this.en(cinta, x, y, 0.01, g);
    }
    this.en(g, -2.75, 4.05, -4.98);
    // Nota adhesiva al lado del monitor
    const nota = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.6), this.mat({ map: this.texturaNota(), roughness: 0.9 }));
    nota.rotation.z = 0.06;
    this.en(nota, 1.95, 4.15, -4.98);
    this.interactivo('aulaquest', g, new THREE.Vector3(-2.75, 5.45, -4.98), { objetivo: new THREE.Vector3(-2.6, 3.9, -4.6), zoom: 2.4, azimut: 0.45 });
  }

  private armarBiblioteca(): void {
    const g = new THREE.Group();
    const ancho = 2.4, alto = 4.3, prof = 0.9;
    this.en(this.caja(prof, alto, 0.1, PALETA.madera, { r: 0.02 }), 0, alto / 2, -ancho / 2, g);
    this.en(this.caja(prof, alto, 0.1, PALETA.madera, { r: 0.02 }), 0, alto / 2, ancho / 2, g);
    const estantes = [0.08, 1.15, 2.2, 3.25, alto];
    for (const y of estantes) this.en(this.caja(prof, 0.08, ancho, PALETA.madera, { r: 0.02 }), 0, y, 0, g);
    const colores = ['#E4572E', '#F2B620', '#2D7DD2', '#17A35B', '#F4F1E8', '#8E5BFF', '#E0457B', '#3E4272'];
    let semilla = 7;
    const azar = () => { semilla = (semilla * 9301 + 49297) % 233280; return semilla / 233280; };
    [0.12, 1.19, 2.24].forEach((y, fila) => {
      let z = -ancho / 2 + 0.12;
      let n = 0;
      while (z < ancho / 2 - 0.35) {
        const w = 0.11 + azar() * 0.1, h = 0.62 + azar() * 0.28;
        const libro = this.caja(0.62, h, w, colores[(n + fila * 3) % colores.length], { r: 0.015, rough: 0.8 });
        const inclinado = fila === 1 && n === 6;
        if (inclinado) libro.rotation.x = 0.35;
        this.en(libro, 0.05, y + h / 2 + (inclinado ? -0.04 : 0), z + w / 2 + (inclinado ? 0.12 : 0), g);
        z += w + 0.015 + (inclinado ? 0.22 : 0);
        n++;
        if (fila === 2 && n === 5) break;
      }
    });
    // Diploma enrollado y birrete
    const diploma = this.cilindro(0.08, 0.08, 0.7, '#F4F1E8', 16);
    diploma.rotation.x = Math.PI / 2;
    this.en(diploma, 0.05, 2.36, 0.62, g);
    this.en(this.cilindro(0.085, 0.085, 0.08, '#C0392B', 16), 0.05, 2.36, 0.62, g).rotation.x = Math.PI / 2;
    this.en(this.cilindro(0.26, 0.26, 0.22, '#1E2030', 24), 0.02, alto + 0.15, -0.1, g);
    const tablero = this.caja(0.85, 0.05, 0.85, '#1E2030', { r: 0.01 });
    tablero.rotation.y = Math.PI / 4;
    this.en(tablero, 0.02, alto + 0.28, -0.1, g);
    this.en(this.cilindro(0.015, 0.015, 0.45, PALETA.amarillo, 8), 0.32, alto + 0.08, 0.2, g);
    // Trofeo pequeño en el estante de arriba
    this.en(this.cilindro(0.14, 0.18, 0.08, '#C9963A', 16, { metal: 0.9, rough: 0.25 }), 0.05, 3.33, 0.55, g);
    this.en(this.cilindro(0.16, 0.06, 0.28, '#E0B55A', 16, { metal: 0.9, rough: 0.25 }), 0.05, 3.52, 0.55, g);
    this.en(g, -4.5, 0, -1.6);
    this.interactivo('formacion', g, new THREE.Vector3(-4.5, 4.95, -1.6), { objetivo: new THREE.Vector3(-4.3, 2.3, -1.6), zoom: 1.9, azimut: 1.1 });
  }

  private armarCuadro(): void {
    const g = new THREE.Group();
    this.en(this.caja(0.08, 1.9, 1.6, '#2B2E38', { r: 0.03 }), 0, 0, 0, g);
    const mat = this.mat({ map: this.texturaRetrato(null), roughness: 0.6 });
    const foto = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.7), mat);
    foto.rotation.y = Math.PI / 2;
    this.en(foto, 0.045, 0, 0, g);
    const img = new Image();
    img.onload = () => { mat.map = this.texturaRetrato(img); mat.needsUpdate = true; this.sucio = true; };
    img.src = 'assets/foto.jpg';
    this.en(g, -4.96, 4.05, 1.5);
    // Plaquita con el nombre
    const placa = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.3), this.mat({ map: this.texturaPlaca(), roughness: 0.4, metalness: 0.4 }));
    placa.rotation.y = Math.PI / 2;
    this.en(placa, -4.97, 2.85, 1.5);
    this.interactivo('sobre', g, new THREE.Vector3(-4.96, 5.3, 1.5), { objetivo: new THREE.Vector3(-4.6, 3.7, 1.5), zoom: 2.5, azimut: 1.18 });
  }

  private armarDecoracion(): void {
    // Silla
    const silla = new THREE.Group();
    for (let i = 0; i < 5; i++) {
      const pata = this.caja(0.6, 0.06, 0.1, PALETA.oscuro, { r: 0.02 });
      pata.position.x = 0.3;
      const p = new THREE.Group();
      p.rotation.y = (i / 5) * Math.PI * 2;
      p.add(pata);
      this.en(p, 0, 0.12, 0, silla);
      this.en(this.cilindro(0.06, 0.06, 0.1, '#111', 12), Math.cos((i / 5) * Math.PI * 2) * 0.58, 0.06, -Math.sin((i / 5) * Math.PI * 2) * 0.58, silla);
    }
    this.en(this.cilindro(0.07, 0.07, 0.9, PALETA.metal, 16, { metal: 0.8, rough: 0.3 }), 0, 0.6, 0, silla);
    this.en(this.caja(1.3, 0.2, 1.2, PALETA.acento, { r: 0.08 }), 0, 1.12, 0, silla);
    const respaldo = this.caja(1.25, 1.5, 0.18, PALETA.acento, { r: 0.08 });
    respaldo.rotation.x = -0.12;
    this.en(respaldo, 0, 1.95, 0.58, silla);
    silla.rotation.y = 0.25;
    this.en(silla, 0.4, 0, -2.15);

    // Alfombra
    const alfombra = new THREE.Mesh(new THREE.CircleGeometry(2.5, 64), this.mat({ map: this.texturaAlfombra(), roughness: 1 }));
    alfombra.rotation.x = -Math.PI / 2;
    alfombra.receiveShadow = true;
    this.en(alfombra, 0.3, 0.012, -0.6);

    // Puff
    const puff = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), this.mat({ color: '#3E6FD8', roughness: 0.9 }));
    puff.scale.set(0.85, 0.5, 0.82);
    puff.castShadow = true; puff.receiveShadow = true;
    this.en(puff, 3.2, 0.42, 2.6);

    // Planta grande
    this.en(this.cilindro(0.45, 0.36, 0.85, '#E9E4DA'), -4.1, 0.43, 3.9);
    const hojas = this.mat({ color: PALETA.verde, roughness: 0.8 });
    const planta = new THREE.Group();
    for (let i = 0; i < 7; i++) {
      const hoja = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 8), hojas);
      hoja.scale.set(0.45, 1.2, 0.18);
      hoja.position.set(0, 0.5, 0);
      hoja.castShadow = true;
      const brazo = new THREE.Group();
      brazo.rotation.y = (i / 7) * Math.PI * 2;
      brazo.rotation.z = 0.5 + (i % 2) * 0.2;
      brazo.add(hoja);
      planta.add(brazo);
    }
    planta.userData['dinamico'] = true;
    this.en(planta, -4.1, 0.85, 3.9);

    // Guitarra contra la pared
    const guitarra = new THREE.Group();
    const cuerpo = new THREE.Mesh(new THREE.SphereGeometry(0.5, 24, 16), this.mat({ color: '#C56B2E', roughness: 0.45 }));
    cuerpo.scale.set(1, 1.25, 0.28);
    cuerpo.castShadow = true;
    this.en(cuerpo, 0, 0.62, 0, guitarra);
    this.en(this.caja(0.14, 1.5, 0.08, '#4A2E1E', { r: 0.02 }), 0, 1.75, 0, guitarra);
    this.en(new THREE.Mesh(new THREE.CircleGeometry(0.14, 24), this.mat({ color: '#1B1D24' })), 0, 0.7, 0.15, guitarra);
    guitarra.rotation.set(0, Math.PI / 2, -0.18);
    this.en(guitarra, -4.75, 0, 0.0);
  }

  /* ---------------- Detalles y decoración ---------------- */

  /**
   * Medio muro de madera pintada con molduras y una varilla arriba, sobre una pared.
   * Son piezas quietas con pocos colores: al unir los estáticos quedan en un par de mallas.
   */
  private armarRevestimiento(padre: THREE.Object3D, pared: 'fondo' | 'izquierda' | 'derecha' | 'frente'): void {
    const alto = 2.1;
    const g = new THREE.Group();
    this.en(this.caja(10, alto, 0.04, '#666BA6', { r: 0 }), 0, alto / 2, 0, g);
    for (let i = 0; i < 9; i++) this.en(this.caja(0.07, alto - 0.55, 0.03, '#7479B4', { r: 0 }), -4 + i, alto / 2 + 0.12, 0.03, g);
    this.en(this.caja(10, 0.1, 0.09, '#E9E4DA', { r: 0.02 }), 0, alto + 0.03, 0.03, g);
    g.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = false; } });
    if (pared === 'fondo') this.en(g, 0, 0, -4.98, padre);
    else if (pared === 'frente') { g.rotation.y = Math.PI; this.en(g, 0, 0, 4.98, padre); }
    else if (pared === 'izquierda') { g.rotation.y = Math.PI / 2; this.en(g, -4.98, 0, 0, padre); }
    else { g.rotation.y = -Math.PI / 2; this.en(g, 4.98, 0, 0, padre); }
  }

  /**
   * Decoración que suma calidez sin sumar costo: nada de luces nuevas (todo brilla con materiales
   * emisivos y halos), y casi todo es estático, así que se une con el resto en pocas mallas.
   */
  private armarExtras(): void {
    // Guirnalda de luces colgando arriba de las dos paredes
    const bombita = new THREE.SphereGeometry(0.065, 8, 6);
    const calida = this.material('#FFE6B0', 0.5, 0, '#FFD27A', 1.6);
    const ambar = this.material('#FFC870', 0.5, 0, '#FFB347', 1.6);
    const cable = this.material('#2B2E38', 0.8, 0);
    const guirnalda = (desde: THREE.Vector3, hasta: THREE.Vector3, tramos: number) => {
      const puntos: THREE.Vector3[] = [];
      const n = tramos * 9;
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const local = (t * tramos) % 1;
        const p = desde.clone().lerp(hasta, t);
        p.y -= Math.sin(local * Math.PI) * 0.32;
        puntos.push(p);
      }
      const curva = new THREE.CatmullRomCurve3(puntos);
      this.en(new THREE.Mesh(new THREE.TubeGeometry(curva, n * 2, 0.014, 4, false), cable), 0, 0, 0);
      const cantidad = tramos * 7;
      const enPared: [number, number][] = [];
      const alongX = Math.abs(hasta.x - desde.x) > Math.abs(hasta.z - desde.z);
      for (let i = 1; i < cantidad; i++) {
        const p = curva.getPointAt(i / cantidad);
        const b = new THREE.Mesh(bombita, i % 3 === 0 ? ambar : calida);
        this.en(b, p.x, p.y - 0.06, p.z);
        enPared.push([alongX ? p.x : p.z, p.y - 0.06]);
      }
      // El resplandor de todas las bombitas sobre la pared, en una sola pieza (un solo dibujo en vez de uno por luz)
      const resplandor = new THREE.Mesh(
        new THREE.PlaneGeometry(10, 1.6),
        new THREE.MeshBasicMaterial({ map: this.texturaResplandor(enPared), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
      );
      resplandor.userData['dinamico'] = true;
      this.deNoche(resplandor);
      if (alongX) this.en(resplandor, 0, 5.35, desde.z - 0.08);
      else { resplandor.rotation.y = Math.PI / 2; this.en(resplandor, desde.x - 0.08, 5.35, 0); }
    };
    this.atenuar(calida, 0.12);
    this.atenuar(ambar, 0.12);
    guirnalda(new THREE.Vector3(-4.85, 5.85, -4.86), new THREE.Vector3(4.9, 5.85, -4.86), 4);
    guirnalda(new THREE.Vector3(-4.86, 5.85, -4.85), new THREE.Vector3(-4.86, 5.85, 4.9), 4);

    // Estante flotante arriba del monitor, con libros, un cubo mágico y una planta que cuelga
    this.en(this.caja(2.7, 0.1, 0.55, PALETA.maderaClara, { r: 0.03 }), 0.25, 4.85, -4.7);
    for (const x of [-0.85, 1.35]) this.en(this.caja(0.08, 0.3, 0.42, PALETA.oscuro, { r: 0.02 }), x, 4.68, -4.76);
    [['#E4572E', 0.5], ['#2D7DD2', 0.44], ['#F2B620', 0.56], ['#3FA34D', 0.4], ['#B57BFF', 0.48]].forEach(([c, h], i) => {
      const alto = h as number;
      this.en(this.caja(0.12, alto, 0.4, c as string, { r: 0.015 }), -0.85 + i * 0.14, 4.9 + alto / 2, -4.72);
    });
    const cubo = new THREE.Mesh(new RoundedBoxGeometry(0.26, 0.26, 0.26, 2, 0.03), this.mat({ map: this.texturaCubo() }));
    cubo.rotation.y = 0.5;
    cubo.castShadow = true;
    this.en(cubo, 0.3, 5.03, -4.65);
    this.en(this.cilindro(0.17, 0.13, 0.26, '#E9E4DA'), 0.95, 5.03, -4.68);
    const hoja = new THREE.SphereGeometry(0.085, 6, 5);
    const verde = this.material('#4FA35B', 0.8, 0);
    const verdeClaro = this.material('#6FBF5E', 0.8, 0);
    for (let r = 0; r < 4; r++) {
      const x0 = 0.8 + r * 0.1, z0 = -4.5 + (r % 2) * 0.05;
      const largo = 6 + r * 2;
      for (let i = 0; i < largo; i++) {
        const h = new THREE.Mesh(hoja, (i + r) % 2 ? verde : verdeClaro);
        h.scale.set(1, 0.7, 1);
        this.en(h, x0 + Math.sin(i * 0.9 + r) * 0.06, 5.12 - i * 0.12, z0 + Math.cos(i * 0.7) * 0.04);
      }
    }

    // Luz detrás del monitor y una tira de luz debajo del escritorio
    this.deNoche(this.halo('#8C7BFF', 4.6, 0.25, 3.3, -4.9, this.scene, 0.34));
    const led = this.en(this.caja(4.2, 0.03, 0.03, '#C9A8FF', { r: 0, emisivo: '#B57BFF', ie: 2 }), 0.3, 1.9, -3.08);
    this.atenuar(led.material as THREE.Material, 0.3);
    this.deNoche(this.halo('#B57BFF', 3.2, 0.3, 1.2, -3.5, this.scene, 0.22));

    // Escritorio: alfombrita, auriculares en su soporte y una suculenta
    this.en(this.caja(2.4, 0.016, 0.9, '#262938', { r: 0.008 }), 0.2, 2.088, -3.55);
    const auris = new THREE.Group();
    this.en(this.cilindro(0.17, 0.19, 0.03, PALETA.oscuro), 0, 0.015, 0, auris);
    this.en(this.cilindro(0.025, 0.025, 0.62, PALETA.metal, 12, { metal: 0.7 }), 0, 0.33, 0, auris);
    const vincha = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.035, 8, 20, Math.PI), this.material('#1F2230', 0.6, 0));
    vincha.castShadow = true;
    this.en(vincha, 0, 0.62, 0, auris);
    for (const x of [-0.2, 0.2]) {
      const almohadilla = this.cilindro(0.1, 0.1, 0.08, PALETA.amarillo, 16);
      almohadilla.rotation.z = Math.PI / 2;
      this.en(almohadilla, x, 0.52, 0, auris);
      const copa = this.cilindro(0.11, 0.11, 0.07, '#1F2230', 16);
      copa.rotation.z = Math.PI / 2;
      this.en(copa, x * 1.25, 0.52, 0, auris);
    }
    auris.rotation.y = -0.5;
    this.en(auris, 2.3, 2.08, -4.5);
    this.en(this.cilindro(0.13, 0.11, 0.18, '#C9705A'), -1.0, 2.17, -4.65);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const h = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 5), verdeClaro);
      h.scale.set(0.6, 1.3, 0.6);
      h.rotation.z = Math.cos(a) * 0.5;
      h.rotation.x = Math.sin(a) * 0.5;
      this.en(h, -1.0 + Math.cos(a) * 0.05, 2.33, -4.65 + Math.sin(a) * 0.05);
    }

    // Cortina recogida al costado de la ventana, con su barral
    const barral = this.cilindro(0.035, 0.035, 3.3, '#2B2E38', 12, { metal: 0.6 });
    barral.rotation.z = Math.PI / 2;
    this.en(barral, 3.45, 5.55, -4.82);
    const tela = this.material('#F1E2C6', 0.95, 0);
    for (let i = 0; i < 5; i++) {
      const pliegue = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 2.9, 8), tela);
      pliegue.castShadow = true;
      this.en(pliegue, 4.62 + i * 0.07, 4.05, -4.78 + (i % 2) * 0.05);
    }
    this.en(this.caja(0.5, 0.08, 0.2, '#C9963A', { r: 0.03 }), 4.76, 3.6, -4.7);

    // Cartel de neón en la pared izquierda
    const neon = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.05), new THREE.MeshBasicMaterial({ map: this.texturaNeon(), transparent: true, toneMapped: false, depthWrite: false }));
    neon.rotation.y = Math.PI / 2;
    neon.userData['dinamico'] = true;
    this.en(neon, -4.95, 5.0, 3.35);
    this.atenuar(neon.material as THREE.Material, 0.55, 'opacity');
    this.deNoche(this.halo('#F2B620', 2.6, -4.7, 5.0, 3.35, this.scene, 0.3));

    // Rincón de lectura: lámpara de pie en arco sobre el puff, con su círculo de luz en el piso
    const lampara = new THREE.Group();
    this.en(this.cilindro(0.32, 0.36, 0.07, PALETA.oscuro, 24), 0, 0.035, 0, lampara);
    const arco = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0.05, 0), new THREE.Vector3(0.15, 4.9, 0.1), new THREE.Vector3(-0.95, 3.75, -0.45));
    this.en(new THREE.Mesh(new THREE.TubeGeometry(arco, 24, 0.04, 6, false), this.material(PALETA.metal, 0.3, 0.8)), 0, 0, 0, lampara);
    const pantalla = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.42, 0.48, 20, 1, true), this.mat({ color: '#F2B620', side: THREE.DoubleSide, emissive: '#FFB347', emissiveIntensity: 0.45 }));
    pantalla.castShadow = true;
    this.atenuar(pantalla.material as THREE.Material, 0);
    this.en(pantalla, -0.95, 3.55, -0.45, lampara);
    const focoArco = this.material('#FFF1D6', 0.5, 0, '#FFE2A8', 2);
    this.atenuar(focoArco, 0.15);
    this.en(new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), focoArco), -0.95, 3.4, -0.45, lampara);
    this.en(lampara, 4.45, 0, 3.2);
    this.deNoche(this.halo('#FFC870', 2.2, 3.5, 3.35, 2.75, this.scene, 0.5));
    const charco = new THREE.Mesh(new THREE.CircleGeometry(1.5, 40), new THREE.MeshBasicMaterial({ map: this.texturaCharco(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    charco.rotation.x = -Math.PI / 2;
    charco.userData['dinamico'] = true;
    this.deNoche(charco);
    this.en(charco, 3.4, 0.02, 2.7);

    // Mesita en la esquina con libros, una vela y una planta chiquita
    this.en(this.cilindro(0.5, 0.5, 0.07, PALETA.maderaClara, 28), 4.4, 1.1, 4.4);
    this.en(this.cilindro(0.05, 0.05, 1.06, PALETA.oscuro, 10), 4.4, 0.55, 4.4);
    this.en(this.cilindro(0.28, 0.3, 0.04, PALETA.oscuro, 20), 4.4, 0.02, 4.4);
    this.en(this.caja(0.5, 0.09, 0.36, '#2D7DD2', { r: 0.02 }), 4.3, 1.18, 4.5);
    this.en(this.caja(0.44, 0.08, 0.32, '#E4572E', { r: 0.02 }), 4.32, 1.265, 4.48).rotation.y = 0.3;
    this.en(this.cilindro(0.07, 0.07, 0.16, '#F4EEE2', 12), 4.6, 1.22, 4.2);
    this.en(new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), this.material('#FFE2A8', 0.5, 0, '#FFB347', 2.5)), 4.6, 1.33, 4.2).scale.set(1, 1.6, 1);
    this.deNoche(this.halo('#FFB347', 0.6, 4.6, 1.36, 4.2, this.scene, 0.55));

    // Gato negro de ojos amarillos, echado en el puff y mirando hacia la cámara
    const gato = new THREE.Group();
    const pelo = this.material('#202128', 0.9, 0);
    const hocico = this.material('#34353F', 0.9, 0);
    const cuerpo = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 12), pelo);
    cuerpo.scale.set(1, 0.55, 0.72);
    cuerpo.castShadow = true;
    this.en(cuerpo, 0, 0, 0, gato);
    const cabeza = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), pelo);
    cabeza.scale.set(0.9, 0.85, 1);
    cabeza.castShadow = true;
    this.en(cabeza, 0.4, 0.12, 0, gato);
    this.en(new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), hocico), 0.55, 0.06, 0, gato).scale.set(0.7, 0.6, 1);
    this.en(new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 5), this.material('#E58FA0', 0.8, 0)), 0.6, 0.09, 0, gato);
    const ojo = new THREE.SphereGeometry(0.042, 10, 8);
    const amarillo = this.material('#F7D23E', 0.4, 0, '#F2B620', 0.9);
    for (const dz of [-0.075, 0.075]) {
      this.en(new THREE.Mesh(ojo, amarillo), 0.555, 0.17, dz, gato).scale.set(0.5, 1, 1);
      this.en(this.caja(0.012, 0.055, 0.014, '#0C0C10', { r: 0 }), 0.578, 0.17, dz, gato);
      const oreja = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.15, 4), pelo);
      oreja.rotation.x = dz > 0 ? 0.25 : -0.25;
      this.en(oreja, 0.38, 0.3, dz * 1.4, gato);
    }
    // Patitas delanteras asomando
    for (const dz of [-0.1, 0.1]) this.en(new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), pelo), 0.42, -0.14, dz, gato).scale.set(1.5, 0.6, 0.9);
    const cola = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.06, 8, 20, Math.PI * 1.1), pelo);
    cola.rotation.x = Math.PI / 2;
    cola.rotation.z = 1.6;
    this.en(cola, -0.05, -0.12, 0.05, gato);
    gato.rotation.y = -0.75;
    this.en(gato, 3.1, 1.12, 2.55);

    // Pila de libros en el piso, junto a la biblioteca
    [['#3FA34D', 0.7, 0.5], ['#2D7DD2', 0.62, 0.46], ['#F2B620', 0.66, 0.44], ['#B57BFF', 0.56, 0.4]].forEach(([c, w, d], i) => {
      const libro = this.caja(w as number, 0.14, d as number, c as string, { r: 0.02 });
      libro.rotation.y = (i % 2 ? 0.25 : -0.15) + i * 0.1;
      this.en(libro, -3.85, 0.07 + i * 0.14, 1.05);
    });
  }

  /** Manchitas de luz cálida donde está cada bombita de la guirnalda (pared de 10 × 1,6, centrada en y = 5,35). */
  private texturaResplandor(bombitas: [number, number][]): THREE.CanvasTexture {
    return this.lienzo(1024, 164, (ctx) => {
      for (const [a, y] of bombitas) {
        const px = ((a + 5) / 10) * 1024, py = ((6.15 - y) / 1.6) * 164;
        const g = ctx.createRadialGradient(px, py, 0, px, py, 46);
        g.addColorStop(0, 'rgba(255,200,120,.38)'); g.addColorStop(0.4, 'rgba(255,190,110,.13)'); g.addColorStop(1, 'rgba(255,190,110,0)');
        ctx.fillStyle = g; ctx.fillRect(px - 46, py - 46, 92, 92);
      }
    });
  }

  /** Alfombra redonda tejida: anillos de colores cálidos con un dibujo geométrico. */
  private texturaAlfombra(): THREE.CanvasTexture {
    return this.lienzo(512, 512, (ctx) => {
      const c = 256;
      const anillos: [number, string][] = [[256, '#B5653F'], [236, '#E3A867'], [214, '#F2D3A2'], [204, '#D98A4E'], [150, '#F2D3A2'], [140, '#C9704A'], [92, '#E8B676'], [58, '#B5653F'], [36, '#F2D3A2']];
      for (const [r, col] of anillos) { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(c, c, r, 0, Math.PI * 2); ctx.fill(); }
      // Rombos alrededor del anillo del medio
      ctx.fillStyle = '#B5653F';
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        const x = c + Math.cos(a) * 177, y = c + Math.sin(a) * 177;
        ctx.save(); ctx.translate(x, y); ctx.rotate(a + Math.PI / 4); ctx.fillRect(-9, -9, 18, 18); ctx.restore();
      }
      ctx.fillStyle = '#F2D3A2';
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 + 0.26;
        ctx.beginPath(); ctx.arc(c + Math.cos(a) * 116, c + Math.sin(a) * 116, 7, 0, Math.PI * 2); ctx.fill();
      }
      // Textura de tejido
      let s = 5;
      const azar = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
      for (let i = 0; i < 2600; i++) {
        ctx.fillStyle = azar() > 0.5 ? 'rgba(255,255,255,.06)' : 'rgba(60,30,10,.07)';
        ctx.fillRect(azar() * 512, azar() * 512, 2, 2);
      }
    });
  }

  private texturaCubo(): THREE.CanvasTexture {
    return this.lienzo(96, 96, (ctx) => {
      const colores = ['#E4572E', '#2D7DD2', '#F2B620', '#3FA34D', '#FFFFFF', '#F08A24'];
      ctx.fillStyle = '#15171D'; ctx.fillRect(0, 0, 96, 96);
      for (let i = 0; i < 9; i++) {
        ctx.fillStyle = colores[(i * 7 + 3) % colores.length];
        ctx.fillRect(4 + (i % 3) * 30, 4 + Math.floor(i / 3) * 30, 26, 26);
      }
    });
  }

  /** "</>" en neón ámbar, con su resplandor dibujado. */
  private texturaNeon(): THREE.CanvasTexture {
    return this.lienzo(512, 284, (ctx) => {
      ctx.font = '800 190px "Bricolage Grotesque", system-ui';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      for (const [blur, alfa, ancho] of [[38, 0.55, 18], [18, 0.8, 12], [0, 1, 7]] as const) {
        ctx.shadowColor = `rgba(255,184,40,${alfa})`;
        ctx.shadowBlur = blur;
        ctx.strokeStyle = blur ? `rgba(255,196,70,${alfa})` : '#FFF3D0';
        ctx.lineWidth = ancho;
        ctx.strokeText('</>', 256, 150);
      }
    });
  }

  /** Círculo de luz cálida para el piso debajo de la lámpara. */
  private texturaCharco(): THREE.CanvasTexture {
    return this.lienzo(128, 128, (ctx) => {
      const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, 'rgba(255,196,110,.42)'); g.addColorStop(0.55, 'rgba(255,180,90,.16)'); g.addColorStop(1, 'rgba(255,180,90,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
    });
  }

  /* ---------------- Texturas dibujadas ---------------- */

  private texturaTablas(): THREE.CanvasTexture {
    return this.lienzo(1024, 1024, (ctx) => {
      let s = 3;
      const azar = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
      const alto = 128;
      for (let y = 0; y < 1024; y += alto) {
        let x = -azar() * 300;
        while (x < 1024) {
          const largo = 260 + azar() * 260;
          const l = 46 + azar() * 8;
          ctx.fillStyle = `hsl(26 42% ${l}%)`;
          ctx.fillRect(x, y, largo, alto);
          ctx.strokeStyle = 'rgba(70,40,20,.35)';
          ctx.lineWidth = 3;
          ctx.strokeRect(x, y, largo, alto);
          for (let v = 0; v < 5; v++) {
            ctx.strokeStyle = 'rgba(90,55,30,.12)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            const yy = y + 12 + azar() * (alto - 24);
            ctx.moveTo(x, yy);
            ctx.bezierCurveTo(x + largo * 0.3, yy + 6, x + largo * 0.6, yy - 6, x + largo, yy);
            ctx.stroke();
          }
          x += largo;
        }
      }
    });
  }

  /** Lo que se ve por la ventana de día: cielo celeste, nubes y las sierras de Córdoba. */
  private texturaCieloDia(): THREE.CanvasTexture {
    return this.lienzo(512, 448, (ctx) => {
      const grad = ctx.createLinearGradient(0, 0, 0, 448);
      grad.addColorStop(0, '#5E9EE8');
      grad.addColorStop(0.65, '#A9D2F5');
      grad.addColorStop(1, '#FCE6C8');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 512, 448);
      const sol = ctx.createRadialGradient(390, 100, 8, 390, 100, 110);
      sol.addColorStop(0, 'rgba(255,248,225,.95)'); sol.addColorStop(0.25, 'rgba(255,240,200,.45)'); sol.addColorStop(1, 'rgba(255,240,200,0)');
      ctx.fillStyle = sol; ctx.fillRect(260, 0, 260, 240);
      ctx.fillStyle = 'rgba(255,255,255,.92)';
      for (const [x, y, r] of [[90, 120, 34], [130, 110, 42], [175, 124, 30], [300, 190, 26], [335, 182, 34], [370, 194, 24]]) {
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = '#7E9BC8';
      ctx.beginPath(); ctx.moveTo(0, 360);
      [[60, 320], [130, 345], [210, 300], [290, 338], [360, 310], [440, 342], [512, 318]].forEach(([x, y]) => ctx.lineTo(x, y));
      ctx.lineTo(512, 448); ctx.lineTo(0, 448); ctx.fill();
      ctx.fillStyle = '#7DB36A';
      ctx.fillRect(0, 384, 512, 64);
    });
  }

  /* ---------------- La casa (llegada de día) ---------------- */

  /**
   * La casa por fuera, en el mismo estilo de maqueta del cuarto: paredes claras, techo a dos aguas,
   * puerta, ventanas y un jardín. Envuelve al cuarto; durante la llegada se levanta el techo, bajan
   * las paredes de adelante y queda el cuarto a la vista. Usa sus propios materiales para poder desvanecerse.
   */
  private armarCasa(): void {
    const materiales: THREE.Material[] = [];
    const m = (color: string, opts: { emissive?: string; ie?: number } = {}) => {
      // Opacos hasta que empiezan a desvanecerse: así nada se transparenta antes de tiempo
      const x = new THREE.MeshLambertMaterial({ color, transparent: false, opacity: 1, emissive: opts.emissive ?? '#000000', emissiveIntensity: opts.ie ?? 0 });
      materiales.push(x);
      return x;
    };
    const caja = (w: number, h: number, d: number, mat: THREE.Material, r = 0.05) => {
      const geo = r > 0 && Math.min(w, h, d) > 0.12 ? new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2, h / 2, d / 2)) : new THREE.BoxGeometry(w, h, d);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = false;
      mesh.castShadow = false;
      return mesh;
    };
    const poner = (o: THREE.Object3D, x: number, y: number, z: number, padre: THREE.Object3D) => { o.position.set(x, y, z); padre.add(o); return o; };

    const revoque = m('#F2EBDF');
    const zocalo = m('#C9B79C');
    const marco = m('#FFFFFF');
    const vidrio = m('#BFE0F5', { emissive: '#9FD0F2', ie: 0.25 });
    const madera = m('#8C5A3C');
    const tejas = m('#C2583A');
    const cumbrera = m('#97412A');
    const ladrillo = m('#A9533B');
    const pasto = m('#8CC46F');
    const tierra = m('#B9A17F');
    const hojas = m('#5FA352');
    const hojas2 = m('#79B85F');
    const tronco = m('#7A5236');
    const piedra = m('#DCD3C4');
    const flor = m('#F2B620');
    const flor2 = m('#E4572E');

    const grupo = new THREE.Group();
    const paredes = new THREE.Group();
    const techo = new THREE.Group();
    const jardin = new THREE.Group();
    grupo.add(jardin, paredes, techo);

    // Jardín: una isla de pasto debajo de la maqueta, con camino, árbol y arbustos
    poner(caja(18, 0.6, 18, pasto, 0.3), -0.3, -0.98, -0.3, jardin);
    poner(caja(10.9, 0.05, 10.9, tierra, 0), -0.3, -0.66, -0.3, jardin);
    for (let i = 0; i < 4; i++) {
      const losa = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.08, 16), piedra);
      poner(losa, 1.8 + (i % 2 ? 0.25 : -0.2), -0.64, 6.1 + i * 1.0, jardin);
    }
    const arbol = new THREE.Group();
    poner(new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 2.6, 10), tronco), 0, 1.3, 0, arbol);
    poner(new THREE.Mesh(new THREE.IcosahedronGeometry(1.6, 1), hojas), 0, 3.3, 0, arbol);
    poner(new THREE.Mesh(new THREE.IcosahedronGeometry(1.15, 1), hojas2), 0.7, 4.3, 0.3, arbol);
    poner(arbol, -4.2, -0.68, 7.1, jardin);
    for (const [x, z, r] of [[-1.6, 6.0, 0.7], [-0.6, 6.2, 0.55], [4.2, 6.0, 0.6], [6.4, 2.2, 0.75], [6.3, -1.2, 0.6], [6.5, -3.6, 0.7]]) {
      poner(new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), hojas2), x, -0.5 + r * 0.6, z, jardin);
    }
    for (let i = 0; i < 14; i++) {
      const f = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), i % 3 ? flor : flor2);
      poner(f, -3 + Math.sin(i * 2.3) * 2.2, -0.58, 6.4 + Math.cos(i * 1.7) * 0.9, jardin);
    }

    // Paredes de adelante (las que tapan el cuarto desde la cámara), con zócalo, ventanas y la puerta
    const alto = 6.5;
    const frente = new THREE.Group();
    poner(caja(11.2, alto, 0.3, revoque), -0.15, alto / 2, 5.15, frente);
    poner(caja(11.3, 0.7, 0.36, zocalo), -0.15, 0.35, 5.17, frente);
    const derecha = new THREE.Group();
    poner(caja(0.3, alto, 11.2, revoque), 5.15, alto / 2, -0.15, derecha);
    poner(caja(0.36, 0.7, 11.3, zocalo), 5.17, 0.35, -0.15, derecha);
    const ventana = (padre: THREE.Group, enX: boolean, a: number, y: number) => {
      const g = new THREE.Group();
      poner(caja(2.0, 1.8, 0.14, marco), 0, 0, 0, g);
      poner(caja(1.7, 1.5, 0.06, vidrio, 0), 0, 0, 0.06, g);
      poner(caja(0.08, 1.5, 0.08, marco, 0), 0, 0, 0.1, g);
      poner(caja(1.7, 0.08, 0.08, marco, 0), 0, 0, 0.1, g);
      poner(caja(2.3, 0.14, 0.4, marco), 0, -0.98, 0.14, g);
      // Macetero con flores debajo de la ventana
      poner(caja(1.8, 0.32, 0.36, madera), 0, -1.26, 0.28, g);
      for (let i = 0; i < 5; i++) poner(new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), i % 2 ? flor : flor2), -0.7 + i * 0.35, -1.02, 0.3, g);
      if (enX) { g.rotation.y = Math.PI / 2; poner(g, 5.32, y, a, padre); } else poner(g, a, y, 5.32, padre);
    };
    ventana(frente, false, -2.6, 3.7);
    ventana(derecha, true, -2.4, 3.7);
    ventana(derecha, true, 1.8, 3.7);
    // Puerta con marco, picaporte, alero, escalón y farol
    const puerta = new THREE.Group();
    poner(caja(1.8, 3.4, 0.16, marco), 0, 1.7, 0, puerta);
    poner(caja(1.45, 3.1, 0.1, madera), 0, 1.6, 0.06, puerta);
    poner(new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), m('#F2B620', { emissive: '#F2B620', ie: 0.3 })), 0.5, 1.55, 0.16, puerta);
    poner(caja(2.4, 0.16, 1.0, cumbrera), 0, 3.55, 0.45, puerta);
    poner(caja(2.2, 0.24, 1.0, piedra), 0, -0.55, 0.55, puerta);
    poner(caja(0.26, 0.4, 0.26, m('#3E4272')), 1.25, 2.6, 0.2, puerta);
    poner(caja(0.18, 0.24, 0.18, m('#FFE2A8', { emissive: '#FFC870', ie: 0.8 }), 0.02), 1.25, 2.6, 0.24, puerta);
    poner(puerta, 1.8, 0, 5.3, frente);
    paredes.add(frente, derecha);

    // Techo a dos aguas con la cumbrera de izquierda a derecha, el triángulo de la punta y la chimenea
    const aleroZ = 6.0, cima = 3.3;
    const largo = Math.hypot(aleroZ, cima);
    const angulo = Math.atan2(cima, aleroZ);
    for (const lado of [1, -1]) {
      const faldon = caja(12.2, 0.32, largo + 0.2, tejas, 0.06);
      faldon.rotation.x = lado * angulo;
      poner(faldon, -0.15, alto + cima / 2 + 0.1, (lado * aleroZ) / 2 - lado * 0.0, techo);
    }
    poner(caja(12.4, 0.3, 0.5, cumbrera, 0.08), -0.15, alto + cima + 0.18, 0, techo);
    const triangulo = new THREE.Shape([new THREE.Vector2(-5.6, 0), new THREE.Vector2(5.6, 0), new THREE.Vector2(0, cima)]);
    const punta = new THREE.Mesh(new THREE.ExtrudeGeometry(triangulo, { depth: 0.3, bevelEnabled: false }), revoque);
    punta.rotation.y = Math.PI / 2;
    poner(punta, 5.0, alto, -0.15, techo);
    const ojo = new THREE.Mesh(new THREE.CircleGeometry(0.55, 24), vidrio);
    ojo.rotation.y = Math.PI / 2;
    poner(ojo, 5.32, alto + 1.2, -0.15, techo);
    poner(caja(1.0, 2.4, 1.0, ladrillo), -3.2, alto + cima - 0.2, -2.0, techo);
    poner(caja(1.2, 0.24, 1.2, cumbrera), -3.2, alto + cima + 1.05, -2.0, techo);

    this.scene.add(grupo);
    this.casa = { grupo, techo, paredes, jardin, materiales };

    // La cámara arranca más lejos y algo girada, para ver la casa entera con su jardín
    this.vista.objetivo.set(3.2, 3.3, -0.9);
    this.vista.zoom = 0.6;
    this.vista.azimut = VISTA_INICIAL.azimut - 0.3;
    this.llegada = {
      inicio: performance.now() + 1200,
      duracion: 3000,
      desde: { objetivo: this.vista.objetivo.clone(), zoom: this.vista.zoom, azimut: this.vista.azimut },
    };
    this.despertar();
  }

  /** Si se elige algo antes de que termine la llegada, la casa desaparece enseguida. */
  private terminarLlegada(): void {
    if (!this.llegada) return;
    this.llegada.inicio = performance.now() - this.llegada.duracion;
    this.animarLlegada(performance.now());
  }

  /** Techo que se levanta, paredes que bajan, jardín que se desvanece y cámara que llega a la vista del cuarto. */
  private animarLlegada(ahora: number): void {
    const l = this.llegada!;
    const casa = this.casa;
    const k = (ahora - l.inicio) / l.duracion;
    const tramo = (a: number, b: number) => { const x = THREE.MathUtils.clamp((k - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
    if (k < 0) {
      // Un instante para ver la casa: la cámara gira apenas
      this.vista.azimut = l.desde.azimut + Math.sin(Math.max(0, k + 1) * Math.PI * 0.5) * 0.04;
      return;
    }
    if (casa) {
      const techo = tramo(0, 0.45);
      const paredes = tramo(0.18, 0.62);
      const jardin = tramo(0.45, 0.85);
      casa.techo.position.y = techo * 7;
      casa.paredes.position.y = -paredes * 7.2;
      const opacidad = (g: THREE.Object3D, o: number) => g.traverse((x) => {
        const mat = (x as THREE.Mesh).material as THREE.Material | undefined;
        if (!mat) return;
        if (o < 1 && !mat.transparent) { mat.transparent = true; mat.needsUpdate = true; }
        mat.opacity = o;
      });
      opacidad(casa.techo, 1 - techo);
      opacidad(casa.paredes, 1 - tramo(0.3, 0.62));
      opacidad(casa.jardin, 1 - jardin);
      casa.techo.visible = techo < 1;
      casa.paredes.visible = paredes < 1;
    }
    const e = tramo(0.15, 1);
    this.vista.objetivo.lerpVectors(l.desde.objetivo, VISTA_INICIAL.objetivo, e);
    this.vista.zoom = THREE.MathUtils.lerp(l.desde.zoom, VISTA_INICIAL.zoom, e);
    this.vista.azimut = THREE.MathUtils.lerp(l.desde.azimut + 0.04, VISTA_INICIAL.azimut, e);
    if (k >= 1) {
      this.llegada = null;
      if (casa) {
        this.scene.remove(casa.grupo);
        casa.grupo.traverse((x) => (x as THREE.Mesh).geometry?.dispose());
        casa.materiales.forEach((x) => x.dispose());
        this.casa = null;
      }
      this.op.alLlegar?.();
    }
  }

  private texturaCielo(): THREE.CanvasTexture {
    return this.lienzo(512, 448, (ctx) => {
      const grad = ctx.createLinearGradient(0, 0, 0, 448);
      grad.addColorStop(0, '#141A42');
      grad.addColorStop(0.7, '#3C3478');
      grad.addColorStop(1, '#7A4C86');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 512, 448);
      let s = 11;
      const azar = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
      for (let i = 0; i < 90; i++) {
        ctx.fillStyle = `rgba(255,255,255,${0.4 + azar() * 0.6})`;
        const r = azar() * 1.8 + 0.4;
        ctx.beginPath(); ctx.arc(azar() * 512, azar() * 280, r, 0, Math.PI * 2); ctx.fill();
      }
      const luna = ctx.createRadialGradient(380, 110, 10, 380, 110, 90);
      luna.addColorStop(0, 'rgba(255,244,214,.55)'); luna.addColorStop(1, 'rgba(255,244,214,0)');
      ctx.fillStyle = luna; ctx.fillRect(280, 10, 200, 200);
      ctx.fillStyle = '#FFF4D6'; ctx.beginPath(); ctx.arc(380, 110, 34, 0, Math.PI * 2); ctx.fill();
      // Sierras de Córdoba
      ctx.fillStyle = '#2A2350';
      ctx.beginPath(); ctx.moveTo(0, 360);
      [[60, 320], [130, 345], [210, 300], [290, 338], [360, 310], [440, 342], [512, 318]].forEach(([x, y]) => ctx.lineTo(x, y));
      ctx.lineTo(512, 448); ctx.lineTo(0, 448); ctx.fill();
      ctx.fillStyle = '#1C1838';
      ctx.fillRect(0, 380, 512, 68);
      for (let i = 0; i < 60; i++) {
        ctx.fillStyle = azar() > 0.5 ? '#FFC870' : '#FFE2A8';
        ctx.fillRect(azar() * 512, 384 + azar() * 56, 2.5, 2.5);
      }
    });
  }

  private texturaPoster(): THREE.CanvasTexture {
    return this.lienzo(612, 828, (ctx) => {
      const grad = ctx.createLinearGradient(0, 0, 612, 828);
      grad.addColorStop(0, '#4B33C9');
      grad.addColorStop(1, '#8E5BFF');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 612, 828);
      ctx.fillStyle = 'rgba(255,255,255,.08)';
      for (let x = 0; x < 612; x += 34) for (let y = 0; y < 828; y += 34) ctx.fillRect(x, y, 3, 3);
      const amarillo = '#FFC93C', tinta = '#1B1340';
      ctx.fillStyle = amarillo;
      ctx.font = '600 28px "Geist", sans-serif';
      ctx.fillText('UTN FRC · Trabajo Práctico Integrador', 48, 78);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 100px "Bricolage Grotesque", sans-serif';
      ctx.fillText('Aula', 44, 205);
      ctx.fillText('Quest', 44, 300);

      // Sello de proyecto terminado, como el cartel de nivel superado
      ctx.save();
      ctx.translate(462, 200);
      ctx.rotate(-0.2);
      ctx.strokeStyle = amarillo;
      ctx.font = '800 28px "Bricolage Grotesque", sans-serif';
      const medio = Math.max(150, ctx.measureText('Completado').width + 44) / 2;
      ctx.lineWidth = 6;
      ctx.beginPath(); ctx.roundRect(-medio, -46, medio * 2, 92, 14); ctx.stroke();
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect(-medio + 10, -36, medio * 2 - 20, 72, 9); ctx.stroke();
      ctx.fillStyle = amarillo;
      ctx.textAlign = 'center';
      ctx.fillText('Completado', 0, 2);
      ctx.font = '600 17px "Geist", sans-serif';
      ctx.fillText('nov. 2026', 0, 26);
      ctx.restore();

      // Barra de experiencia llena
      ctx.fillStyle = amarillo;
      ctx.beginPath(); ctx.roundRect(48, 340, 516, 40, 20); ctx.fill();
      ctx.fillStyle = tinta;
      ctx.font = '700 20px "Geist", sans-serif';
      ctx.fillText('XP · Nivel final superado', 68, 367);
      ctx.textAlign = 'right';
      ctx.fillText('100%', 544, 367);
      ctx.textAlign = 'left';

      // Trofeo con tilde
      const cx = 306;
      ctx.fillStyle = amarillo;
      ctx.beginPath();
      ctx.moveTo(cx - 74, 418); ctx.lineTo(cx + 74, 418); ctx.lineTo(cx + 62, 500);
      ctx.quadraticCurveTo(cx, 556, cx - 62, 500); ctx.closePath(); ctx.fill();
      ctx.fillRect(cx - 13, 540, 26, 40);
      ctx.beginPath(); ctx.roundRect(cx - 52, 576, 104, 20, 4); ctx.fill();
      ctx.lineWidth = 13; ctx.strokeStyle = amarillo;
      ctx.beginPath(); ctx.arc(cx - 74, 456, 32, Math.PI * 0.5, Math.PI * 1.5); ctx.stroke();
      ctx.beginPath(); ctx.arc(cx + 74, 456, 32, Math.PI * 1.5, Math.PI * 0.5); ctx.stroke();
      ctx.strokeStyle = tinta; ctx.lineWidth = 11; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(cx - 28, 466); ctx.lineTo(cx - 6, 488); ctx.lineTo(cx + 32, 448); ctx.stroke();

      // Lo que se logró, en tres cifras
      ctx.fillStyle = 'rgba(255,255,255,.22)';
      ctx.fillRect(48, 612, 516, 2);
      const cifras: [string, string][] = [['100+', 'estudiantes'], ['10+', 'microservicios'], ['181', 'PRs míos']];
      cifras.forEach(([valor, texto], i) => {
        const x = 48 + i * 180;
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '800 46px "Bricolage Grotesque", sans-serif';
        ctx.fillText(valor, x, 664);
        ctx.fillStyle = 'rgba(255,255,255,.78)';
        ctx.font = '500 21px "Geist", sans-serif';
        ctx.fillText(texto, x, 692);
      });

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '600 28px "Geist", sans-serif';
      ctx.fillText('Desafíos Prácticos', 48, 748);
      ctx.fillStyle = 'rgba(255,255,255,.78)';
      ctx.font = '400 22px "Geist", sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText('sep. – nov. 2026', 564, 748);
      ctx.textAlign = 'left';
    });
  }

  private texturaNota(): THREE.CanvasTexture {
    return this.lienzo(256, 256, (ctx) => {
      ctx.fillStyle = '#FFE066'; ctx.fillRect(0, 0, 256, 256);
      ctx.fillStyle = 'rgba(0,0,0,.06)'; ctx.fillRect(0, 0, 256, 30);
      ctx.fillStyle = '#3A3320';
      ctx.font = '600 30px "Geist", sans-serif';
      ctx.fillText('Próximo', 26, 92);
      ctx.fillText('commit:', 26, 132);
      ctx.font = '700 34px "Bricolage Grotesque", sans-serif';
      ctx.fillText('tu equipo', 26, 186);
    });
  }

  private texturaCelular(): THREE.CanvasTexture {
    return this.lienzo(256, 520, (ctx) => {
      const grad = ctx.createLinearGradient(0, 0, 0, 520);
      grad.addColorStop(0, '#1E2A52'); grad.addColorStop(1, '#3B2C6B');
      ctx.fillStyle = grad; ctx.fillRect(0, 0, 256, 520);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '600 64px "Geist", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('09:41', 128, 120);
      ctx.fillStyle = 'rgba(255,255,255,.9)';
      ctx.beginPath(); ctx.roundRect(18, 200, 220, 110, 22); ctx.fill();
      ctx.fillStyle = '#17A35B';
      ctx.beginPath(); ctx.arc(52, 236, 16, 0, Math.PI * 2); ctx.fill();
      ctx.textAlign = 'left';
      ctx.fillStyle = '#14161B';
      ctx.font = '700 22px "Geist", sans-serif';
      ctx.fillText('Nuevo mensaje', 78, 244);
      ctx.fillStyle = '#4B5160';
      ctx.font = '400 20px "Geist", sans-serif';
      ctx.fillText('¿Hablamos?', 40, 286);
    });
  }

  private texturaRetrato(img: HTMLImageElement | null): THREE.CanvasTexture {
    return this.lienzo(560, 680, (ctx) => {
      if (img) {
        const r = Math.max(560 / img.width, 680 / img.height);
        const w = img.width * r, h = img.height * r;
        ctx.drawImage(img, (560 - w) / 2, (680 - h) / 2, w, h);
        return;
      }
      const grad = ctx.createLinearGradient(0, 0, 560, 680);
      grad.addColorStop(0, '#F2B620'); grad.addColorStop(1, '#E4572E');
      ctx.fillStyle = grad; ctx.fillRect(0, 0, 560, 680);
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.font = '800 220px "Bricolage Grotesque", sans-serif';
      ctx.fillText('FA', 280, 400);
      ctx.font = '600 40px "Geist", sans-serif';
      ctx.fillText('Hola, soy Fede', 280, 500);
    });
  }

  private texturaPlaca(): THREE.CanvasTexture {
    return this.lienzo(512, 128, (ctx) => {
      ctx.fillStyle = '#C9A24B'; ctx.fillRect(0, 0, 512, 128);
      ctx.fillStyle = '#3A2C10';
      ctx.textAlign = 'center';
      ctx.font = '700 44px "Bricolage Grotesque", sans-serif';
      ctx.fillText('Federico Aris', 256, 62);
      ctx.font = '500 24px "Geist", sans-serif';
      ctx.fillText('Desarrollador Full Stack', 256, 100);
    });
  }

  /* ---------------- Interacción ---------------- */

  private escucharPuntero(): void {
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => {
      this.despertar();
      this.arrastre = { activo: true, movido: false, x: e.clientX, azimut: this.vista.azimut };
      this.mirar = { activo: true, movido: false, x: e.clientX, y: e.clientY, yaw: this.mira.yaw, pitch: this.mira.pitch };
      c.setPointerCapture(e.pointerId);
    });
    c.addEventListener('pointermove', (e) => {
      this.ultimaActividad = performance.now();
      this.actualizarPuntero(e);
      if (this.modo === 'adentro' && this.mirar.activo) {
        const dx = e.clientX - this.mirar.x, dy = e.clientY - this.mirar.y;
        if (Math.hypot(dx, dy) > 4) this.mirar.movido = true;
        if (this.mirar.movido) {
          this.caminata = null;
          this.mira.yaw = this.mirar.yaw - dx * 0.0042;
          this.mira.pitch = THREE.MathUtils.clamp(this.mirar.pitch + dy * 0.0042, -0.8, 0.55);
          if (this.marca) this.marca.visible = false;
          this.sucio = true;
          c.style.cursor = 'grabbing';
        }
        return;
      }
      if (this.modo === 'afuera' && this.arrastre.activo) {
        const dx = e.clientX - this.arrastre.x;
        if (Math.abs(dx) > 4) this.arrastre.movido = true;
        if (this.arrastre.movido) {
          this.transicion = null;
          this.vista.azimut = THREE.MathUtils.clamp(this.arrastre.azimut - dx * 0.005, AZIMUT_MIN, AZIMUT_MAX);
          this.sucio = true;
        }
        return;
      }
      // El rayo para saber qué hay bajo el mouse se tira como mucho una vez por cuadro
      if (this.hoverAgendado) return;
      this.hoverAgendado = true;
      requestAnimationFrame(() => {
        this.hoverAgendado = false;
        if (this.mirar.activo && this.mirar.movido) return;
        const toque = this.tocado();
        const id = toque.id;
        this.mostrarMarca(this.modo === 'adentro' && !id ? toque.punto : null);
        if (id !== this.hover) {
          this.hover = id;
          c.style.cursor = id ? 'pointer' : 'grab';
          this.resaltar(id);
          this.op.alPasar(id);
        }
      });
    });
    c.addEventListener('pointerup', (e) => {
      const fueClick = this.modo === 'adentro' ? this.mirar.activo && !this.mirar.movido : this.arrastre.activo && !this.arrastre.movido;
      this.arrastre.activo = false;
      this.mirar.activo = false;
      c.style.cursor = this.hover ? 'pointer' : 'grab';
      if (!fueClick) return;
      this.actualizarPuntero(e);
      const { id, punto } = this.tocado();
      if (id) { this.op.alElegir(id); return; }
      // En primera persona, tocar el piso te lleva hasta ahí
      if (this.modo === 'adentro' && punto) { this.op.alCaminar(); this.caminarA(punto.x, punto.z); }
    });
    c.addEventListener('pointerleave', () => {
      this.mostrarMarca(null);
      if (this.hover) { this.hover = null; this.resaltar(null); this.op.alPasar(null); }
    });
    // La ruedita avanza o retrocede, como dar unos pasos
    c.addEventListener('wheel', (e) => {
      if (this.modo !== 'adentro' || this.elegido) return;
      e.preventDefault();
      this.caminata = null;
      const impulso = THREE.MathUtils.clamp(-e.deltaY * 0.012, -2.4, 2.4);
      this.vel.x += Math.sin(this.yo.yaw) * impulso;
      this.vel.y += -Math.cos(this.yo.yaw) * impulso;
      this.despertar();
    }, { passive: false });
  }

  private readonly alTeclaAbajo = (e: KeyboardEvent): void => {
    this.correr = e.shiftKey;
    // Con una sección abierta, las flechas son para leer el contenido, no para caminar
    if (this.modo !== 'adentro' || this.elegido || e.altKey || e.ctrlKey || e.metaKey) return;
    const destino = e.target as HTMLElement | null;
    // Solo ignoramos el teclado dentro del panel o de un campo de texto: un botón con foco no lo bloquea
    if (destino?.closest('input, textarea, select, [contenteditable]')) return;
    const k = this.tecla(e);
    if (!k) return;
    e.preventDefault();
    (document.activeElement as HTMLElement | null)?.blur?.();
    if (!this.teclas.has(k) && this.caminata) this.seguirMirada();
    this.teclas.add(k);
    this.caminata = null;
    this.mostrarMarca(null);
    if (k !== 'girarIzq' && k !== 'girarDer') this.op.alCaminar();
    this.despertar();
  };

  private readonly alTeclaArriba = (e: KeyboardEvent): void => {
    this.correr = e.shiftKey;
    const k = this.tecla(e);
    if (k) this.teclas.delete(k);
  };

  private readonly alPerderFoco = (): void => { this.teclas.clear(); this.correr = false; };

  /** WASD camina y se mueve de costado; las flechas laterales y Q/E giran la vista. */
  private tecla(e: KeyboardEvent): string | null {
    const mapa: Record<string, string> = {
      KeyW: 'adelante', ArrowUp: 'adelante', KeyS: 'atras', ArrowDown: 'atras',
      KeyA: 'izquierda', KeyD: 'derecha',
      ArrowLeft: 'girarIzq', KeyQ: 'girarIzq', ArrowRight: 'girarDer', KeyE: 'girarDer',
    };
    return mapa[e.code] ?? null;
  }

  /** La mirada deseada pasa a ser la actual (después de un recorrido automático). */
  private seguirMirada(): void {
    this.mira.yaw = this.yo.yaw;
    this.mira.pitch = this.yo.pitch;
  }

  /** Anillo en el piso que muestra a dónde vas a caminar si hacés clic. */
  private armarMarca(): void {
    const anillo = new THREE.Mesh(
      new THREE.RingGeometry(0.2, 0.3, 40),
      new THREE.MeshBasicMaterial({ color: PALETA.amarillo, transparent: true, opacity: 0.85, depthWrite: false }),
    );
    anillo.rotation.x = -Math.PI / 2;
    anillo.renderOrder = 2;
    anillo.layers.set(1);
    anillo.visible = false;
    this.scene.add(anillo);
    this.marca = anillo;
  }

  private mostrarMarca(punto: THREE.Vector3 | null): void {
    if (!this.marca) return;
    const ok = !!punto && !this.elegido && libre(punto.x, punto.z);
    if (ok) this.marca.position.set(punto!.x, 0.03, punto!.z);
    if (ok !== this.marca.visible || ok) { this.marca.visible = ok; this.sucio = true; }
  }

  private caminarA(x: number, z: number): void {
    let tx = THREE.MathUtils.clamp(x, -LIMITE, LIMITE), tz = THREE.MathUtils.clamp(z, -LIMITE, LIMITE);
    // Si el punto cae sobre un mueble, nos quedamos en el último lugar libre del camino
    const desde = this.yo.pos;
    if (!libre(tx, tz)) {
      let ok: [number, number] | null = null;
      for (let k = 1; k <= 40; k++) {
        const f = k / 40, px = desde.x + (tx - desde.x) * f, pz = desde.z + (tz - desde.z) * f;
        if (libre(px, pz)) ok = [px, pz]; else if (ok) break;
      }
      if (!ok) return;
      [tx, tz] = ok;
    }
    // Giramos hacia donde vamos y volvemos a mirar al frente
    const dx = tx - desde.x, dz = tz - desde.z;
    const yaw = Math.hypot(dx, dz) > 0.3 ? Math.atan2(dx, -dz) : this.yo.yaw;
    this.mostrarMarca(new THREE.Vector3(tx, 0, tz));
    this.caminarHacia({ pos: new THREE.Vector3(tx, OJOS, tz), yaw, pitch: -0.12 });
  }

  private caminarHacia(destino: PoseAdentro): void {
    const desde: PoseAdentro = { pos: this.yo.pos.clone(), yaw: this.yo.yaw, pitch: this.yo.pitch };
    // Girar por el camino más corto
    let dy = destino.yaw - desde.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    const hasta = { ...destino, yaw: desde.yaw + dy };
    this.vel.set(0, 0);
    const dist = desde.pos.distanceTo(hasta.pos);
    const duracion = this.op.reducido ? 1 : THREE.MathUtils.clamp(dist / VELOCIDAD * 1000, 500, 1600);
    this.caminata = { desde, hasta, inicio: performance.now(), duracion };
    this.despertar();
  }

  /**
   * Primera persona: acelera y frena en vez de arrancar y parar en seco, desliza contra los
   * muebles, gira con el teclado y la cámara sigue a la mirada con un poco de inercia.
   */
  private moverPersona(dt: number): void {
    if (this.caminata) { this.seguirMirada(); this.balanceo *= 0.8; return; }
    const t = this.teclas;
    const giro = (t.has('girarDer') ? 1 : 0) - (t.has('girarIzq') ? 1 : 0);
    if (giro) this.mira.yaw += giro * GIRO * dt;

    const adelante = (t.has('adelante') ? 1 : 0) - (t.has('atras') ? 1 : 0);
    const costado = (t.has('derecha') ? 1 : 0) - (t.has('izquierda') ? 1 : 0);
    const fx = Math.sin(this.mira.yaw), fz = -Math.cos(this.mira.yaw);
    let dx = fx * adelante - fz * costado, dz = fz * adelante + fx * costado;
    const largo = Math.hypot(dx, dz);
    if (largo) { dx /= largo; dz /= largo; }
    const maxima = this.correr ? CARRERA : PASO;
    const k = 1 - Math.exp(-dt * (largo ? 9 : 7));
    this.vel.x += (dx * maxima - this.vel.x) * k;
    this.vel.y += (dz * maxima - this.vel.y) * k;
    if (!largo && this.vel.lengthSq() < 0.0004) this.vel.set(0, 0);

    const p = this.yo.pos;
    const mx = this.vel.x * dt, mz = this.vel.y * dt;
    if (libre(p.x + mx, p.z)) p.x += mx; else this.vel.x = 0;
    if (libre(p.x, p.z + mz)) p.z += mz; else this.vel.y = 0;
    // Al caminar, la mirada vuelve de a poco a la altura de los ojos y la altura al nivel normal
    if (largo) {
      this.mira.pitch += (-0.08 - this.mira.pitch) * Math.min(1, dt * 1.6);
      p.y += (OJOS - p.y) * Math.min(1, dt * 3);
    }

    const rapidez = this.vel.length();
    this.pasos += dt * rapidez * 2.4;
    const objetivo = this.op.reducido ? 0 : Math.sin(this.pasos * 2) * 0.028 * Math.min(1, rapidez / PASO);
    this.balanceo += (objetivo - this.balanceo) * Math.min(1, dt * 12);

    const s = this.op.reducido ? 1 : 1 - Math.exp(-dt * 16);
    this.yo.yaw += (this.mira.yaw - this.yo.yaw) * s;
    this.yo.pitch += (this.mira.pitch - this.yo.pitch) * s;
  }

  /** Todavía hay movimiento de la persona por terminar (inercia, giro o balanceo). */
  private get personaMoviendose(): boolean {
    if (this.modo !== 'adentro') return false;
    return this.vel.lengthSq() > 0.0004 || Math.abs(this.mira.yaw - this.yo.yaw) > 0.0005
      || Math.abs(this.mira.pitch - this.yo.pitch) > 0.0005 || Math.abs(this.balanceo) > 0.001;
  }

  private actualizarPuntero(e: PointerEvent): void {
    const r = this.canvas.getBoundingClientRect();
    this.puntero.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }

  private get camara(): THREE.Camera {
    return this.modo === 'adentro' ? this.persp : this.camera;
  }

  /** Qué objeto hay bajo el puntero y, en primera persona, en qué punto del piso. */
  private tocado(): { id: SeccionId | null; punto: THREE.Vector3 | null } {
    this.raycaster.setFromCamera(this.puntero, this.camara);
    if (this.modo === 'afuera') {
      const hit = this.raycaster.intersectObjects([...this.interactivos.values()], true)[0];
      return { id: (hit?.object.userData['seccion'] as SeccionId) ?? null, punto: null };
    }
    const hit = this.raycaster.intersectObjects(this.scene.children, true).find((h) => !(h.object as THREE.Sprite).isSprite && h.object.visible);
    const id = (hit?.object.userData['seccion'] as SeccionId) ?? null;
    if (id) return { id, punto: null };
    const punto = new THREE.Vector3();
    const enPiso = this.raycaster.ray.intersectPlane(this.piso, punto);
    // Solo vale si lo primero que toca el rayo es el piso (no un mueble ni una pared)
    const valido = enPiso && (!hit || hit.point.y < 0.05 || hit.distance >= this.raycaster.ray.origin.distanceTo(punto) - 0.05);
    return { id: null, punto: valido ? punto : null };
  }

  private resaltar(id: SeccionId | null): void {
    this.sucio = true;
    this.interactivos.forEach((grupo, clave) => {
      grupo.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.MeshLambertMaterial | undefined;
        if (!m || !(m instanceof THREE.MeshLambertMaterial)) return;
        if (m.userData['base'] === undefined) m.userData['base'] = { e: m.emissive.getHex(), i: m.emissiveIntensity };
        const base = m.userData['base'];
        if (clave === id && base.i < 1) { m.emissive.set('#FFCF7A'); m.emissiveIntensity = 0.1; }
        else if (base.i < 1) { m.emissive.setHex(base.e); m.emissiveIntensity = base.i; }
      });
    });
  }

  /* ---------------- Cámara y bucle ---------------- */

  private redimensionar(): void {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.aplicarCamara();
    this.sucio = true;
  }

  private aplicarCamara(): void {
    const w = this.canvas.clientWidth || 1, h = this.canvas.clientHeight || 1;
    if (this.modo === 'adentro') {
      const c = this.persp;
      c.aspect = w / h;
      c.fov = w / h < 0.8 ? 80 : 68;
      const { derecha, abajo } = this.margenActual;
      if (derecha > 1 || abajo > 1) c.setViewOffset(w, h, derecha / 2, abajo / 2, w, h);
      else c.clearViewOffset();
      const { pos, yaw, pitch } = this.yo;
      c.position.copy(pos);
      c.position.y += this.balanceo;
      c.lookAt(c.position.x + Math.sin(yaw) * Math.cos(pitch), c.position.y + Math.sin(pitch), c.position.z - Math.cos(yaw) * Math.cos(pitch));
      c.updateProjectionMatrix();
      return;
    }
    const aspecto = w / h;
    const base = aspecto < 0.8 ? 15.2 / aspecto : aspecto < 1.25 ? 18.5 : 17;
    const alto = base / this.vista.zoom, ancho = alto * aspecto;
    const ox = (this.margenActual.derecha / 2 / w) * ancho;
    const oy = (this.margenActual.abajo / 2 / h) * alto;
    this.camera.left = -ancho / 2 + ox;
    this.camera.right = ancho / 2 + ox;
    this.camera.top = alto / 2 - oy;
    this.camera.bottom = -alto / 2 - oy;
    const d = 30, o = this.vista.objetivo;
    this.camera.position.set(
      o.x + d * Math.cos(ELEVACION) * Math.sin(this.vista.azimut),
      o.y + d * Math.sin(ELEVACION),
      o.z + d * Math.cos(ELEVACION) * Math.cos(this.vista.azimut),
    );
    this.camera.lookAt(o);
    this.camera.updateProjectionMatrix();
  }

  /**
   * Bucle a demanda: solo dibuja cuando algo cambió (girar, pasar el mouse, abrir o cerrar una
   * sección). Con el cuarto quieto no dibuja nada, así que no usa la placa de video.
   * Mientras la cámara se mueve dibuja a menor resolución y, al frenar, hace un último cuadro nítido.
   */
  private bucle = (ahora: number): void => {
    this.frame = 0;
    // Fuera de pantalla no dibujamos; al volver, los observadores marcan sucio y el bucle se reanuda
    if (!this.enPantalla || document.hidden) return;

    const margenMoviendose = Math.abs(this.margen.derecha - this.margenActual.derecha) > 0.5 || Math.abs(this.margen.abajo - this.margenActual.abajo) > 0.5;
    const moviendo = !!this.llegada || !!this.transicion || !!this.caminata || this.teclas.size > 0 || this.personaMoviendose || (this.arrastre.activo && this.arrastre.movido) || (this.mirar.activo && this.mirar.movido) || margenMoviendose;
    if (!this.sucio && !moviendo) {
      // Terminó el movimiento: un cuadro final a resolución completa y con las etiquetas exactas
      if (!this.pendienteFinal && this.dprActual === this.dprAlto) { this.ultimoRender = 0; return; }
      this.cambiarResolucion(this.dprAlto);
    }
    // Adentro la imagen borrosa al caminar se nota mucho: solo bajamos la resolución si la máquina no da abasto
    if (moviendo) this.cambiarResolucion(this.calidadBaja ? 0.6 : this.modo === 'adentro' ? this.dprAlto : Math.min(this.dprAlto, 0.85));

    const dt = this.ultimoRender ? Math.min((ahora - this.ultimoRender) / 1000, 0.1) : 0.016;
    if (moviendo && this.ultimoRender) this.medir(ahora - this.ultimoRender);
    this.ultimoRender = ahora;
    this.sucio = false;

    if (this.transicion) {
      const { desde, hasta, inicio, duracion } = this.transicion;
      const k = Math.min(1, (ahora - inicio) / duracion);
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      this.vista.objetivo.lerpVectors(desde.objetivo, hasta.objetivo, e);
      this.vista.zoom = THREE.MathUtils.lerp(desde.zoom, hasta.zoom, e);
      this.vista.azimut = THREE.MathUtils.lerp(desde.azimut, hasta.azimut, e);
      if (k >= 1) this.transicion = null;
    }
    if (this.caminata) {
      const { desde, hasta, inicio, duracion } = this.caminata;
      const k = Math.min(1, (ahora - inicio) / duracion);
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      this.yo.pos.lerpVectors(desde.pos, hasta.pos, e);
      this.yo.yaw = THREE.MathUtils.lerp(desde.yaw, hasta.yaw, e);
      this.yo.pitch = THREE.MathUtils.lerp(desde.pitch, hasta.pitch, e);
      if (k >= 1) { this.caminata = null; this.seguirMirada(); }
    }
    if (this.modo === 'adentro') this.moverPersona(dt);
    const suave = this.op.reducido ? 1 : 1 - Math.pow(0.002, dt);
    this.margenActual.derecha += (this.margen.derecha - this.margenActual.derecha) * suave;
    this.margenActual.abajo += (this.margen.abajo - this.margenActual.abajo) * suave;

    if (this.llegada) this.animarLlegada(ahora);
    const t = ahora / 1000;
    this.animables.forEach((f) => f(t, dt));
    this.aplicarCamara();
    this.renderer.render(this.scene, this.camara);
    this.emitirEtiquetas(!moviendo);
    this.pendienteFinal = moviendo;
    // Seguimos solo mientras haya movimiento; si no, el próximo arranque cuenta el tiempo desde cero
    if (moviendo) this.agendar(); else this.ultimoRender = 0;
  };

  private cambiarResolucion(dpr: number): void {
    if (dpr === this.dprActual) return;
    this.dprActual = dpr;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.canvas.clientWidth, this.canvas.clientHeight, false);
  }

  /** Si la máquina no llega a 30 cuadros por segundo mientras se mueve, baja todavía más la resolución. */
  private medir(ms: number): void {
    if (this.calidadBaja) return;
    this.muestras.push(ms);
    if (this.muestras.length < 30) return;
    const promedio = this.muestras.reduce((a, b) => a + b, 0) / this.muestras.length;
    this.muestras = [];
    if (promedio > 34) this.calidadBaja = true;
  }

  /**
   * Une todas las piezas que no se mueven ni se pueden tocar en una sola malla por material.
   * Pasa de cientos de llamadas de dibujo a unas pocas decenas.
   */
  private unirEstaticos(): void {
    this.scene.updateMatrixWorld(true);
    this.unirEn(this.scene, true);
    this.interactivos.forEach((g) => this.unirEn(g, false));
    // Nada de esto se mueve: no recalculamos matrices en cada cuadro.
    const congelar = (o: THREE.Object3D) => {
      if (o.userData['dinamico']) return;
      o.updateMatrix();
      o.matrixAutoUpdate = false;
      o.children.forEach(congelar);
    };
    this.scene.children.forEach(congelar);
  }

  /** Junta las mallas quietas que cuelgan de `raiz` en una malla por material, en el espacio de `raiz`. */
  private unirEn(raiz: THREE.Object3D, saltarSecciones: boolean): void {
    raiz.updateMatrixWorld(true);
    const inversa = raiz.matrixWorld.clone().invert();
    const grupos = new Map<string, { material: THREE.Material; geos: THREE.BufferGeometry[]; sombra: boolean; recibe: boolean }>();
    const quitar: THREE.Mesh[] = [];
    const recorrer = (o: THREE.Object3D) => {
      if (saltarSecciones && o.userData['seccion']) return;
      if (o.userData['dinamico']) {
        if (!(o as THREE.Mesh).isMesh && !(o as THREE.Sprite).isSprite && !(o as THREE.Points).isPoints) this.unirEn(o, saltarSecciones);
        return;
      }
      const m = o as THREE.Mesh;
      if (m.isMesh && !Array.isArray(m.material)) {
        const clave = m.material.uuid + '|' + m.castShadow + '|' + m.receiveShadow;
        let g = grupos.get(clave);
        if (!g) { g = { material: m.material, geos: [], sombra: m.castShadow, recibe: m.receiveShadow }; grupos.set(clave, g); }
        let geo = m.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inversa, m.matrixWorld));
        if (geo.index) geo = geo.toNonIndexed();
        for (const nombre of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(nombre)) geo.deleteAttribute(nombre);
        geo.clearGroups();
        g.geos.push(geo);
        quitar.push(m);
      }
      o.children.forEach(recorrer);
    };
    raiz.children.slice().forEach(recorrer);
    // Solo vale la pena unir cuando hay más de una pieza con el mismo material
    grupos.forEach((g, clave) => { if (g.geos.length < 2) { g.geos.forEach((x) => x.dispose()); grupos.delete(clave); } });
    const materialesUnidos = new Set([...grupos.keys()]);
    quitar.forEach((m) => {
      const clave = (m.material as THREE.Material).uuid + '|' + m.castShadow + '|' + m.receiveShadow;
      if (materialesUnidos.has(clave)) { m.removeFromParent(); m.geometry.dispose(); }
    });
    grupos.forEach((g) => {
      const unida = mergeGeometries(g.geos, false);
      g.geos.forEach((x) => x.dispose());
      if (!unida) return;
      const malla = new THREE.Mesh(unida, g.material);
      malla.castShadow = g.sombra;
      malla.receiveShadow = g.recibe;
      if (raiz.userData['seccion']) malla.userData['seccion'] = raiz.userData['seccion'];
      raiz.add(malla);
    });
  }

  /** Etiquetas tapadas por una pared o un mueble (se recalcula solo cuando la cámara se detiene). */
  private readonly tapadas = new Set<SeccionId>();

  private emitirEtiquetas(exacto: boolean): void {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    const cam = this.camara;
    const v = new THREE.Vector3();
    const etiquetas: Etiqueta[] = [];
    this.anclas.forEach((p, id) => {
      v.copy(p).project(cam);
      const x = (v.x + 1) / 2 * w, y = (1 - v.y) / 2 * h;
      let visible = v.z < 1 && x > 10 && x < w - 10 && y > 10 && y < h - 10;
      if (visible && this.modo === 'adentro' && !exacto) visible = !this.tapadas.has(id);
      else if (visible && this.modo === 'adentro') {
        // Ocultamos la etiqueta si hay una pared o un mueble entre la persona y el objeto
        const origen = this.persp.position, dir = p.clone().sub(origen), dist = dir.length();
        this.raycaster.set(origen, dir.normalize());
        this.raycaster.far = dist;
        const hit = this.raycaster.intersectObjects(this.scene.children, true).find((i) => !(i.object as THREE.Sprite).isSprite && i.object.visible);
        this.raycaster.far = Infinity;
        const tapada = !!hit && hit.object.userData['seccion'] !== id && hit.distance < dist - 0.6;
        if (tapada) this.tapadas.add(id); else this.tapadas.delete(id);
        visible = !tapada;
      }
      etiquetas.push({ id, x, y, visible });
    });
    this.op.alDibujar(etiquetas);
  }

}
