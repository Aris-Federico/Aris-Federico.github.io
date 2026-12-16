import { AfterViewInit, Component, ElementRef, OnDestroy, effect, input, output, signal, viewChild, viewChildren } from '@angular/core';
import { contenido, tema } from '../datos/preferencias';
import { SeccionId } from '../datos/secciones';
import type { CuartoEscena, Etiqueta, Modo } from './cuarto-escena';

@Component({
  selector: 'app-escena',
  templateUrl: './escena.html',
  styleUrl: './escena.css',
})
export class Escena implements AfterViewInit, OnDestroy {
  readonly seleccionado = input<SeccionId | null>(null);
  readonly modo = input<Modo>('afuera');
  readonly margen = input<{ derecha: number; abajo: number }>({ derecha: 0, abajo: 0 });
  /** Llegar de día: la casa se ve por fuera y se abre para mostrar el cuarto. */
  readonly casa = input(false);
  /** Terminó la llegada (o no había). */
  readonly llego = output<void>();
  readonly elegir = output<SeccionId>();
  readonly sinWebgl = output<void>();
  readonly caminar = output<void>();

  protected get secciones() { return contenido().secciones; }
  protected get ui() { return contenido().ui; }
  protected readonly cargando = signal(true);
  protected readonly hover = signal<SeccionId | null>(null);

  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('lienzo');
  private readonly etiquetas = viewChildren<ElementRef<HTMLButtonElement>>('etiqueta');
  private escena: CuartoEscena | null = null;

  constructor() {
    effect(() => {
      const id = this.seleccionado();
      this.escena?.enfocar(id);
    });
    effect(() => {
      const modo = this.modo();
      this.escena?.fijarModo(modo);
    });
    effect(() => {
      const m = this.margen();
      this.escena?.fijarMargen(m.derecha, m.abajo);
    });
    // De día el cuarto tiene luz de sol y la ventana muestra el cielo celeste
    effect(() => {
      const dia = tema() === 'claro';
      this.escena?.fijarDia(dia);
    });
  }

  async ngAfterViewInit(): Promise<void> {
    if (!this.hayWebgl()) {
      this.cargando.set(false);
      this.sinWebgl.emit();
      this.llego.emit();
      return;
    }
    // Las texturas del póster y la plaquita usan las fuentes del sitio: las esperamos un momento.
    await Promise.race([
      Promise.all([
        document.fonts.load('800 100px "Bricolage Grotesque"'),
        document.fonts.load('600 30px "Geist"'),
      ]),
      new Promise((r) => setTimeout(r, 1500)),
    ]);
    const { CuartoEscena } = await import('./cuarto-escena');
    const reducido = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.escena = new CuartoEscena(this.canvas().nativeElement, {
      reducido,
      alPasar: (id) => this.hover.set(id),
      alElegir: (id) => this.elegir.emit(id),
      alDibujar: (e) => this.moverEtiquetas(e),
      alCaminar: () => this.caminar.emit(),
      alLlegar: () => this.llego.emit(),
      casa: this.casa() && !reducido,
    });
    this.escena.fijarDia(tema() === 'claro');
    const m = this.margen();
    this.escena.fijarMargen(m.derecha, m.abajo);
    this.escena.fijarModo(this.modo());
    this.escena.enfocar(this.seleccionado());
    requestAnimationFrame(() => this.cargando.set(false));
  }

  ngOnDestroy(): void {
    this.escena?.destruir();
  }

  private moverEtiquetas(lista: Etiqueta[]): void {
    const refs = this.etiquetas();
    lista.forEach((e) => {
      const i = this.secciones.findIndex((s) => s.id === e.id);
      const el = refs[i]?.nativeElement;
      if (!el) return;
      el.style.transform = `translate(${Math.round(e.x)}px, ${Math.round(e.y)}px) translate(-50%, -100%)`;
      el.style.opacity = e.visible ? '' : '0';
      // Una etiqueta oculta (fuera de cuadro o tapada) tampoco se puede tocar ni enfocar con Tab
      el.style.visibility = e.visible ? '' : 'hidden';
    });
  }

  private hayWebgl(): boolean {
    try {
      const c = document.createElement('canvas');
      return !!(c.getContext('webgl2') || c.getContext('webgl'));
    } catch {
      return false;
    }
  }
}
