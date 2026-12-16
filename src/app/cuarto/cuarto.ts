import { Component, computed, output, signal } from '@angular/core';
import { Escena } from '../escena/escena';
import { Panel } from '../panel/panel';
import { Cielo } from '../inicio/cielo';
import { Idioma, alternarTema, cambiarIdioma, contenido, idioma, tema } from '../datos/preferencias';
import { ENLACES, SeccionId } from '../datos/secciones';
import type { Modo } from '../escena/cuarto-escena';

@Component({
  selector: 'app-cuarto',
  imports: [Escena, Panel, Cielo],
  templateUrl: './cuarto.html',
  styleUrl: './cuarto.css',
  host: { '(window:resize)': 'medir()' },
})
export class Cuarto {
  /** Volver a la página de inicio, la versión liviana sin 3D. */
  readonly salir = output<void>();

  protected readonly enlaces = ENLACES;
  protected readonly tema = tema;
  protected readonly idioma = idioma;
  /** De día se llega a la casa: se ve por fuera y se abre para mostrar el cuarto. */
  protected readonly conCasa = tema() === 'claro' && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** Mientras dura la llegada, la interfaz espera para aparecer. */
  protected readonly llegando = signal(this.conCasa);

  protected cambiarIdioma(nuevo: Idioma): void { cambiarIdioma(nuevo); }
  protected alternarTema(): void { alternarTema(); }
  protected get perfil() { return contenido().perfil; }
  protected get secciones() { return contenido().secciones; }
  protected get ui() { return contenido().ui; }
  protected readonly elegido = signal<SeccionId | null>(null);
  protected readonly sinWebgl = signal(false);
  protected readonly modo = signal<Modo>('afuera');
  protected readonly fundido = signal(false);
  protected readonly tactil = matchMedia('(pointer: coarse)').matches;
  protected readonly ancho = signal(window.innerWidth);
  protected readonly alto = signal(window.innerHeight);

  /**
   * Cuánto correr el centro de la cámara. Con el modal abierto en escritorio el objeto queda centrado
   * detrás del velo; en celular el modal sube desde abajo, así que el objeto se ve arriba.
   */
  protected readonly margen = computed(() => {
    if (!this.elegido()) return { derecha: this.modo() === 'afuera' && this.ancho() > 1100 ? -260 : 0, abajo: 0 };
    return this.ancho() > 760 ? { derecha: 0, abajo: 0 } : { derecha: 0, abajo: Math.round(this.alto() * 0.62) };
  });

  /** Sección anterior y siguiente para las flechas grandes (sin nada abierto, arrancan por los extremos). */
  protected readonly anterior = computed(() => this.vecina(-1));
  protected readonly siguiente = computed(() => this.vecina(1));

  private vecina(paso: number) {
    const secciones = contenido().secciones;
    const n = secciones.length;
    const i = secciones.findIndex((s) => s.id === this.elegido());
    if (i < 0) return paso > 0 ? secciones[0] : secciones[n - 1];
    return secciones[(i + paso + n) % n];
  }

  /** Centro vertical del área que queda libre del panel, para ubicar las flechas. */
  protected readonly flechasArriba = computed(() => {
    const libre = this.alto() - this.margen().abajo;
    return Math.round(libre / 2);
  });

  protected medir(): void {
    this.ancho.set(window.innerWidth);
    this.alto.set(window.innerHeight);
  }

  protected abrir(id: SeccionId): void {
    this.elegido.set(id);
  }

  protected cerrar(): void {
    this.elegido.set(null);
  }

  /** Entra o sale del cuarto con un fundido corto, para que el cambio de cámara no sea brusco. */
  protected cambiarModo(modo: Modo): void {
    if (modo === this.modo() || this.fundido()) return;
    const reducido = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.elegido.set(null);
    if (reducido) { this.modo.set(modo); return; }
    this.fundido.set(true);
    setTimeout(() => {
      this.modo.set(modo);
      setTimeout(() => this.fundido.set(false), 80);
    }, 320);
  }
}
