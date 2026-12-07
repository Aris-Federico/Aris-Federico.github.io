import { Component, DestroyRef, ElementRef, afterNextRender, effect, inject, viewChild } from '@angular/core';
import { tema } from '../datos/preferencias';

interface Chispa { x: number; y: number; vx: number; vy: number; vida: number; total: number; r: number }
interface Fugaz { x: number; y: number; vx: number; vy: number; vida: number; total: number; largo: number }

/** Lo que no dispara el efecto: todo lo que ya hace algo al tocarlo o tiene contenido propio. */
const INTERACTIVO = 'a, button, input, textarea, select, label, img, .tarjeta, .puerta, .ficha, .barra, app-formulario-contacto';

/**
 * Cielo estrellado de fondo para la página de inicio, como la ventana del cuarto.
 *
 * Para gastar lo mínimo tiene tres capas:
 * - las estrellas quietas se dibujan una sola vez en un canvas (y de nuevo solo si cambia el tamaño o el tema);
 * - unas pocas estrellas titilan con animación CSS, que resuelve la placa de video;
 * - las estrellas fugaces y las chispas del clic van en otro canvas, que solo dibuja mientras hay algo moviéndose.
 */
@Component({
  selector: 'app-cielo',
  template: `
    <canvas #fijo class="fijo"></canvas>
    @for (e of titilantes; track $index) {
      <i class="titila" [style.left.%]="e.x" [style.top.%]="e.y" [style.--t.s]="e.t" [style.--d.s]="e.d" [style.--r.px]="e.r"></i>
    }
    <canvas #efectos class="efectos"></canvas>
  `,
  styles: `
    :host { position: fixed; inset: 0; z-index: -1; pointer-events: none; overflow: hidden; --estrella: #F3F1FF; --brillo-estrella: 242, 182, 32; }
    :host-context(.claro) { --estrella: #C9962A; }
    canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
    .titila {
      position: absolute; width: var(--r); height: var(--r); border-radius: 50%; background: var(--estrella);
      box-shadow: 0 0 6px 1px rgba(var(--brillo-estrella), 0.45);
      animation: titilar var(--t) ease-in-out var(--d) infinite;
    }
    @keyframes titilar { 0%, 100% { opacity: 0.15; scale: 0.6; } 50% { opacity: 1; scale: 1; } }
    @media (prefers-reduced-motion: reduce) { .titila { animation: none; opacity: 0.7; } }
  `,
})
export class Cielo {
  private readonly fijo = viewChild.required<ElementRef<HTMLCanvasElement>>('fijo');
  private readonly efectos = viewChild.required<ElementRef<HTMLCanvasElement>>('efectos');

  /** Estrellas que titilan, en porcentaje de la pantalla para que sigan bien ubicadas al cambiar el tamaño. */
  protected readonly titilantes = Array.from({ length: 22 }, () => ({
    x: Math.random() * 100,
    y: Math.random() * 100,
    t: 2.5 + Math.random() * 4,
    d: -Math.random() * 6,
    r: 1.5 + Math.random() * 1.8,
  }));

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
    });

    afterNextRender(() => {
      const reducido = matchMedia('(prefers-reduced-motion: reduce)').matches;
      this.ajustar();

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

      // De vez en cuando, una estrella fugaz sola (nunca con "reducir movimiento" ni con la pestaña oculta)
      let temporizador = 0;
      const programar = () => {
        temporizador = window.setTimeout(() => {
          if (!document.hidden) this.lanzarFugaz(Math.random() * this.ancho * 0.8 + this.ancho * 0.1, Math.random() * this.alto * 0.35);
          programar();
        }, 7000 + Math.random() * 9000);
      };
      if (!reducido) programar();

      limpiar = () => {
        window.removeEventListener('resize', alCambiarTamano);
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
  }

  private dibujarFijas(): void {
    const c = this.fijo().nativeElement;
    const g = c.getContext('2d');
    if (!g) return;
    const claro = tema() === 'claro';
    g.setTransform(this.escala, 0, 0, this.escala, 0, 0);
    g.clearRect(0, 0, this.ancho, this.alto);
    // Una estrella cada ~9000 px², con un mínimo y un máximo para pantallas chicas y grandes
    const cantidad = Math.max(60, Math.min(260, Math.round((this.ancho * this.alto) / 9000)));
    g.fillStyle = claro ? '#B8892A' : '#E9E6FF';
    for (let i = 0; i < cantidad; i++) {
      const r = Math.random() < 0.08 ? 1.3 + Math.random() * 0.6 : 0.4 + Math.random() * 0.8;
      g.globalAlpha = claro ? 0.18 + Math.random() * 0.3 : 0.25 + Math.random() * 0.6;
      g.beginPath();
      g.arc(Math.random() * this.ancho, Math.random() * this.alto, r, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
  }

  private estallar(x: number, y: number, reducido: boolean): void {
    const n = reducido ? 6 : 14;
    for (let i = 0; i < n; i++) {
      const angulo = (Math.PI * 2 * i) / n + Math.random() * 0.4;
      const v = reducido ? 0 : 1.2 + Math.random() * 2.2;
      const total = 40 + Math.random() * 25;
      this.chispas.push({ x, y, vx: Math.cos(angulo) * v, vy: Math.sin(angulo) * v, vida: total, total, r: 1 + Math.random() * 1.6 });
    }
    if (!reducido) this.lanzarFugaz(x, y);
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
        g.arc(s.x, s.y, s.r * (0.5 + a * 0.5), 0, Math.PI * 2);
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
