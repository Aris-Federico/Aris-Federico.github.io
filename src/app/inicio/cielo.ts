import { Component, DestroyRef, ElementRef, afterNextRender, effect, inject, viewChild } from '@angular/core';
import { tema } from '../datos/preferencias';
import { Espacio } from './espacio';
import { etapaActual } from './viaje';

interface Chispa { x: number; y: number; vx: number; vy: number; vida: number; total: number; r: number; destello: boolean }
interface Fugaz { x: number; y: number; vx: number; vy: number; vida: number; total: number; largo: number }

/** Lo que no dispara el efecto: todo lo que ya hace algo al tocarlo o tiene contenido propio. */
const INTERACTIVO = 'a, button, input, textarea, select, label, img, canvas, .tarjeta, .puerta, .ficha, .barra, app-formulario-contacto, app-escena, app-panel';

/**
 * Fondo de la página de inicio. En el tema oscuro es el espacio: una nebulosa con la Vía Láctea y
 * estrellas con profundidad que se acercan despacio (ver `espacio.ts`); en el claro, luz de día:
 * círculos de luz suaves que flotan, como sol entrando por la ventana.
 *
 * Capas:
 * - el espacio en WebGL (solo tema oscuro); si el navegador no tiene WebGL, queda el cielo de antes:
 *   estrellas quietas dibujadas una vez en un canvas y unas pocas que titilan con CSS;
 * - las estrellas fugaces y las chispas del clic van en otro canvas, que solo dibuja mientras hay algo moviéndose.
 */
@Component({
  selector: 'app-cielo',
  template: `
    <canvas #nebulosa class="nebulosa"></canvas>
    <canvas #estrellas class="estrellas"></canvas>
    <canvas #fijo class="fijo"></canvas>
    <div #foco class="foco"></div>
    @for (b of luces; track $index) {
      <i class="luz" [class.calida]="b.calida" [style.left.%]="b.x" [style.top.%]="b.y" [style.--tam.px]="b.tam"
        [style.--dur.s]="b.dur" [style.--del.s]="b.del" [style.--dx.px]="b.dx" [style.--dy.px]="b.dy"></i>
    }
    @for (e of titilantes; track $index) {
      <i class="titila" [style.left.%]="e.x" [style.top.%]="e.y" [style.--t.s]="e.t" [style.--d.s]="e.d" [style.--r.px]="e.r"></i>
    }
    <canvas #efectos class="efectos"></canvas>
    <div #velo class="velo"></div>
  `,
  styles: `
    :host { position: fixed; inset: 0; z-index: -1; pointer-events: none; overflow: hidden; --estrella: #F3F1FF; --brillo-estrella: 242, 182, 32; }
    :host-context(.claro) { --estrella: #C9962A; }
    canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
    /* El espacio (WebGL) solo existe en el tema oscuro; mientras está, no hacen falta las estrellas de respaldo */
    .nebulosa, .estrellas { display: none; }
    :host(.con-espacio) .nebulosa, :host(.con-espacio) .estrellas { display: block; animation: amanecer 2.4s ease-out both; }
    :host(.con-espacio) .estrellas { animation-duration: 1.6s; }
    @keyframes amanecer { from { opacity: 0; } }
    :host(.con-espacio) .fijo, :host(.con-espacio) .titila { display: none; }
    :host(.con-espacio) .foco { --foco: rgba(150, 140, 255, 0.13); }
    :host-context(.claro) .foco { --foco: rgba(255, 226, 160, 0.34); }
    :host(.con-espacio) .luz { display: none !important; }
    /* Al entrar al cuarto, la pantalla se funde con el color del cuarto */
    .velo { position: absolute; inset: 0; background: #17182E; opacity: 0; }
    .velo.cubre { opacity: 1; }
    :host-context(.claro) .velo { background: #EEF3FA; }
    /* Círculo de luz que sigue al cursor por toda la página; se mueve con translate, que no obliga a repintar */
    .foco {
      position: absolute; left: 0; top: 0; width: 760px; height: 760px; border-radius: 50%;
      background: radial-gradient(closest-side, var(--foco, rgba(108, 112, 230, 0.32)), transparent);
      translate: -9999px 0; opacity: 0;
      transition: translate 0.35s cubic-bezier(0.2, 0.8, 0.2, 1), opacity 0.4s;
      will-change: translate;
    }
    .foco.activo { opacity: 1; }
    .titila {
      position: absolute; width: var(--r); height: var(--r); border-radius: 50%; background: var(--estrella);
      box-shadow: 0 0 6px 1px rgba(255, 255, 255, 0.55), 0 0 14px 3px rgba(var(--brillo-estrella), 0.45);
      animation: titilar var(--t) ease-in-out var(--d) infinite;
    }
    @keyframes titilar { 0%, 100% { opacity: 0.3; scale: 0.65; } 50% { opacity: 1; scale: 1.15; } }
    /* Luz de día (solo tema claro): círculos grandes y suaves que flotan, animados solo con translate */
    .luz {
      display: none; position: absolute; width: var(--tam); height: var(--tam);
      margin: calc(var(--tam) / -2) 0 0 calc(var(--tam) / -2); border-radius: 50%;
      background: radial-gradient(closest-side, rgba(242, 182, 32, 0.15), rgba(242, 182, 32, 0.07) 65%, rgba(242, 182, 32, 0));
      animation: flotar var(--dur) ease-in-out var(--del) infinite alternate;
    }
    .luz.calida { background: radial-gradient(closest-side, rgba(232, 116, 44, 0.12), rgba(232, 116, 44, 0.05) 65%, rgba(232, 116, 44, 0)); }
    @keyframes flotar { from { translate: 0 0; } to { translate: var(--dx) var(--dy); } }
    :host-context(.claro) .luz { display: block; }
    :host-context(.claro) .titila { display: none; }
    @media (prefers-reduced-motion: reduce) { .titila, .luz { animation: none; } .titila { opacity: 0.7; } .foco { display: none; } }
  `,
})
export class Cielo {
  private readonly fijo = viewChild.required<ElementRef<HTMLCanvasElement>>('fijo');
  private readonly nebulosa = viewChild.required<ElementRef<HTMLCanvasElement>>('nebulosa');
  private readonly velo = viewChild.required<ElementRef<HTMLDivElement>>('velo');
  private readonly estrellas = viewChild.required<ElementRef<HTMLCanvasElement>>('estrellas');
  private espacio: Espacio | null = null;
  private conEspacio = false;
  private reducido = false;
  private readonly efectos = viewChild.required<ElementRef<HTMLCanvasElement>>('efectos');
  private readonly foco = viewChild.required<ElementRef<HTMLDivElement>>('foco');

  /** Estrellas que titilan, en porcentaje de la pantalla para que sigan bien ubicadas al cambiar el tamaño. */
  protected readonly titilantes = Array.from({ length: 48 }, () => ({
    x: Math.random() * 100,
    y: Math.random() * 100,
    t: 2.5 + Math.random() * 4,
    d: -Math.random() * 6,
    r: 2 + Math.random() * 2.2,
  }));

  /** Círculos de luz del tema claro, en porcentaje de la pantalla. */
  protected readonly luces = Array.from({ length: 9 }, () => ({
    x: Math.random() * 100,
    y: Math.random() * 100,
    tam: 180 + Math.random() * 260,
    dur: 18 + Math.random() * 22,
    del: -Math.random() * 30,
    dx: (Math.random() - 0.5) * 220,
    dy: (Math.random() - 0.5) * 160,
    calida: Math.random() < 0.35,
  }));

  private readonly host = inject(ElementRef<HTMLElement>).nativeElement as HTMLElement;
  private chispas: Chispa[] = [];
  private fugaces: Fugaz[] = [];
  private cuadro = 0;
  private ancho = 0;
  private alto = 0;
  private escala = 1;

  constructor() {
    let limpiar = () => {};

    // El tema cambia el color de las estrellas quietas: se vuelven a dibujar
    effect(() => {
      tema();
      if (this.ancho) this.dibujarFijas();
      this.encenderEspacio();
    });

    afterNextRender(() => {
      const reducido = matchMedia('(prefers-reduced-motion: reduce)').matches;
      this.reducido = reducido;
      this.espacio = Espacio.crear(this.nebulosa().nativeElement, this.estrellas().nativeElement);
      this.ajustar();
      this.encenderEspacio();

      // El scroll hace avanzar el viaje por el espacio; el mouse mueve apenas la cámara
      // Con "reducir movimiento" no hay animación: se redibuja quieto, una vez por cuadro como mucho
      let cuadroQuieto = 0;
      const alBajar = () => {
        this.espacio?.desplazar(window.scrollY, etapaActual());
        if (reducido && this.conEspacio && !cuadroQuieto) {
          cuadroQuieto = requestAnimationFrame(() => { cuadroQuieto = 0; this.espacio?.quieto(); });
        }
      };
      alBajar();
      window.addEventListener('scroll', alBajar, { passive: true });
      const alMirar = (e: PointerEvent) => this.espacio?.mirar((e.clientX / this.ancho) * 2 - 1, (e.clientY / this.alto) * 2 - 1);
      if (!reducido) window.addEventListener('pointermove', alMirar, { passive: true });

      let espera = 0;
      const alCambiarTamano = () => {
        clearTimeout(espera);
        espera = window.setTimeout(() => this.ajustar(), 150);
      };
      window.addEventListener('resize', alCambiarTamano, { passive: true });

      // Un clic en el fondo (no en un botón, link o tarjeta) suelta una estrella fugaz y chispas
      const alHacerClic = (e: MouseEvent) => {
        if (e.button !== 0 || (e.target as Element | null)?.closest(INTERACTIVO)) return;
        if (window.getSelection()?.toString()) return; // estaba seleccionando texto
        this.estallar(e.clientX, e.clientY, reducido);
      };
      document.addEventListener('click', alHacerClic);

      // El círculo de luz sigue al mouse (solo con mouse: en pantallas táctiles no hay cursor que seguir)
      const foco = this.foco().nativeElement;
      const fino = matchMedia('(hover: hover) and (pointer: fine)').matches;
      let cuadroFoco = 0;
      let fx = 0;
      let fy = 0;
      const moverFoco = (e: PointerEvent) => {
        fx = e.clientX;
        fy = e.clientY;
        if (cuadroFoco) return;
        cuadroFoco = requestAnimationFrame(() => {
          cuadroFoco = 0;
          foco.style.translate = `${fx - 380}px ${fy - 380}px`;
          foco.classList.add('activo');
        });
      };
      const ocultarFoco = (e: PointerEvent) => {
        if (!e.relatedTarget) foco.classList.remove('activo');
      };
      if (fino && !reducido) {
        window.addEventListener('pointermove', moverFoco, { passive: true });
        document.addEventListener('pointerout', ocultarFoco, { passive: true });
      }

      // De vez en cuando, una estrella fugaz sola (nunca con "reducir movimiento" ni con la pestaña oculta)
      let temporizador = 0;
      const programar = () => {
        temporizador = window.setTimeout(() => {
          if (!document.hidden && tema() === 'oscuro') this.lanzarFugaz(Math.random() * this.ancho * 0.8 + this.ancho * 0.1, Math.random() * this.alto * 0.35);
          programar();
        }, 5000 + Math.random() * 7000);
      };
      if (!reducido) programar();

      limpiar = () => {
        window.removeEventListener('scroll', alBajar);
        cancelAnimationFrame(cuadroQuieto);
        window.removeEventListener('pointermove', alMirar);
        this.espacio?.destruir();
        window.removeEventListener('resize', alCambiarTamano);
        window.removeEventListener('pointermove', moverFoco);
        document.removeEventListener('pointerout', ocultarFoco);
        cancelAnimationFrame(cuadroFoco);
        document.removeEventListener('click', alHacerClic);
        clearTimeout(temporizador);
        clearTimeout(espera);
        cancelAnimationFrame(this.cuadro);
      };
    });
    inject(DestroyRef).onDestroy(() => limpiar());
  }

  private ajustar(): void {
    this.ancho = window.innerWidth;
    this.alto = window.innerHeight;
    this.escala = Math.min(devicePixelRatio || 1, 2);
    for (const c of [this.fijo().nativeElement, this.efectos().nativeElement]) {
      c.width = Math.round(this.ancho * this.escala);
      c.height = Math.round(this.alto * this.escala);
    }
    this.dibujarFijas();
    if (this.espacio) {
      this.espacio.ajustar();
      if (this.reducido && this.conEspacio) this.espacio.quieto();
    }
  }

  /** Prende el viaje: el espacio en el tema oscuro y el cielo de día en el claro. */
  private encenderEspacio(): void {
    const e = this.espacio;
    if (!e) return;
    e.cambiarModo(tema() === 'claro' ? 'dia' : 'noche');
    this.conEspacio = true;
    this.host.classList.add('con-espacio');
    if (this.reducido) e.quieto();
    else e.iniciar();
  }

  /**
   * Animación para entrar al cuarto: de noche, zambullirse en el planeta de abajo; de día, atravesar
   * las nubes. Al final la pantalla queda del color del cuarto. Con "reducir movimiento" no hay animación.
   */
  async aterrizar(): Promise<void> {
    if (this.reducido || !this.espacio || !this.conEspacio) return;
    const dura = tema() === 'claro' ? 1700 : 2300;
    const velo = this.velo().nativeElement;
    velo.style.transition = `opacity ${Math.round(dura * 0.3)}ms ease-in ${Math.round(dura * 0.7)}ms`;
    requestAnimationFrame(() => velo.classList.add('cubre'));
    await this.espacio.aterrizar(dura);
  }

  private dibujarFijas(): void {
    const c = this.fijo().nativeElement;
    const g = c.getContext('2d');
    if (!g) return;
    const claro = tema() === 'claro';
    g.setTransform(this.escala, 0, 0, this.escala, 0, 0);
    g.clearRect(0, 0, this.ancho, this.alto);
    if (claro || this.espacio) return; // de día no hay estrellas, y con el espacio no hacen falta
    // Una estrella cada ~4500 px², con un mínimo y un máximo para pantallas chicas y grandes
    const cantidad = Math.max(120, Math.min(520, Math.round((this.ancho * this.alto) / 4500)));
    const color = claro ? '184, 137, 42' : '238, 236, 255';
    for (let i = 0; i < cantidad; i++) {
      const x = Math.random() * this.ancho;
      const y = Math.random() * this.alto;
      const grande = Math.random() < 0.12;
      const r = grande ? 1.5 + Math.random() * 0.9 : 0.5 + Math.random() * 0.9;
      const alfa = claro ? 0.3 + Math.random() * 0.35 : 0.45 + Math.random() * 0.55;
      // Las más grandes llevan un halo suave, como si brillaran
      if (grande) {
        const halo = g.createRadialGradient(x, y, 0, x, y, r * 5);
        halo.addColorStop(0, `rgba(${claro ? '201, 150, 42' : '242, 210, 140'}, ${alfa * 0.45})`);
        halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
        g.fillStyle = halo;
        g.beginPath();
        g.arc(x, y, r * 5, 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = `rgba(${color}, ${alfa})`;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
  }

  private estallar(x: number, y: number, reducido: boolean): void {
    const claro = tema() === 'claro';
    const n = reducido ? 6 : claro ? 16 : 14;
    for (let i = 0; i < n; i++) {
      const angulo = (Math.PI * 2 * i) / n + Math.random() * 0.4;
      const v = reducido ? 0 : 1.2 + Math.random() * 2.2;
      const total = 40 + Math.random() * 25;
      // De día, algunas chispas son destellos de cuatro puntas
      const destello = claro && Math.random() < 0.4;
      this.chispas.push({ x, y, vx: Math.cos(angulo) * v, vy: Math.sin(angulo) * v, vida: total, total, r: destello ? 4 + Math.random() * 3 : 1 + Math.random() * 1.6, destello });
    }
    if (!reducido && !claro) this.lanzarFugaz(x, y);
    this.animar();
  }

  private lanzarFugaz(x: number, y: number): void {
    // Sale hacia abajo, a la izquierda o a la derecha según de qué lado de la pantalla esté
    const direccion = x > this.ancho / 2 ? -1 : 1;
    const v = 7 + Math.random() * 3;
    const total = 55;
    this.fugaces.push({ x, y, vx: direccion * v, vy: v * 0.45, vida: total, total, largo: 90 + Math.random() * 50 });
    this.animar();
  }

  /** Solo pide cuadros mientras queda alguna chispa o estrella fugaz viva. */
  private animar(): void {
    if (this.cuadro) return;
    const c = this.efectos().nativeElement;
    const g = c.getContext('2d');
    if (!g) return;
    const paso = () => {
      g.setTransform(this.escala, 0, 0, this.escala, 0, 0);
      g.clearRect(0, 0, this.ancho, this.alto);
      const claro = tema() === 'claro';
      const nucleo = claro ? '201, 150, 42' : '255, 236, 180';

      for (const f of this.fugaces) {
        f.x += f.vx;
        f.y += f.vy;
        f.vida--;
        const a = Math.min(1, f.vida / 18);
        const largo = Math.hypot(f.vx, f.vy);
        const cola = g.createLinearGradient(f.x, f.y, f.x - (f.vx / largo) * f.largo, f.y - (f.vy / largo) * f.largo);
        cola.addColorStop(0, `rgba(${nucleo}, ${0.95 * a})`);
        cola.addColorStop(1, `rgba(242, 182, 32, 0)`);
        g.strokeStyle = cola;
        g.lineWidth = 2;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(f.x, f.y);
        g.lineTo(f.x - (f.vx / largo) * f.largo, f.y - (f.vy / largo) * f.largo);
        g.stroke();
        g.fillStyle = `rgba(${nucleo}, ${a})`;
        g.beginPath();
        g.arc(f.x, f.y, 2.2, 0, Math.PI * 2);
        g.fill();
      }

      for (const s of this.chispas) {
        s.x += s.vx;
        s.y += s.vy;
        s.vx *= 0.95;
        s.vy = s.vy * 0.95 + 0.03;
        s.vida--;
        const a = s.vida / s.total;
        g.fillStyle = `rgba(${nucleo}, ${a})`;
        g.beginPath();
        if (s.destello) {
          // Destello de cuatro puntas
          const r = s.r * (0.4 + a * 0.6);
          g.moveTo(s.x, s.y - r);
          g.quadraticCurveTo(s.x, s.y, s.x + r, s.y);
          g.quadraticCurveTo(s.x, s.y, s.x, s.y + r);
          g.quadraticCurveTo(s.x, s.y, s.x - r, s.y);
          g.quadraticCurveTo(s.x, s.y, s.x, s.y - r);
        } else {
          g.arc(s.x, s.y, s.r * (0.5 + a * 0.5), 0, Math.PI * 2);
        }
        g.fill();
      }

      this.fugaces = this.fugaces.filter((f) => f.vida > 0);
      this.chispas = this.chispas.filter((s) => s.vida > 0);
      if (this.fugaces.length || this.chispas.length) {
        this.cuadro = requestAnimationFrame(paso);
      } else {
        g.clearRect(0, 0, this.ancho, this.alto);
        this.cuadro = 0;
      }
    };
    this.cuadro = requestAnimationFrame(paso);
  }
}
