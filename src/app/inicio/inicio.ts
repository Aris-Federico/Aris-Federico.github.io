import { Component, DestroyRef, ElementRef, afterNextRender, computed, inject, output, signal, viewChild } from '@angular/core';
import { FormularioContacto } from '../contacto/formulario';
import { Cielo } from './cielo';
import { LogoPipe } from '../datos/logos';
import { Idioma, alternarTema, cambiarIdioma, contenido, idioma, tema } from '../datos/preferencias';
import { ENLACES } from '../datos/secciones';
import { Aparecer, Contar, Iman, Reactivo } from './movimiento';
import { PARADAS, etapaActual } from './viaje';

/**
 * Página de inicio pensada para quien quiere ver la información rápido: todo lo del cuarto
 * en una sola página, sin 3D. Desde acá se puede entrar al cuarto.
 */
@Component({
  selector: 'app-inicio',
  imports: [FormularioContacto, LogoPipe, Aparecer, Contar, Reactivo, Iman, Cielo],
  templateUrl: './inicio.html',
  styleUrl: './inicio.css',
  host: { '[class.claro]': 'tema() === "claro"', '[class.saliendo]': 'saliendo()' },
})
export class Inicio {
  readonly entrar = output<void>();

  protected readonly enlaces = ENLACES;
  protected readonly idioma = idioma;
  protected readonly tema = tema;
  protected readonly c = contenido;
  protected readonly foto = signal(0);

  protected get ui() { return contenido().ui; }

  protected readonly indice = computed(() => {
    const n = contenido().ui.inicio.nav;
    return [
      { id: 'proyectos', nombre: n.proyectos },
      { id: 'trabajo', nombre: n.trabajo },
      { id: 'stack', nombre: n.stack },
      { id: 'formacion', nombre: n.formacion },
      { id: 'contacto', nombre: n.contacto },
    ];
  });

  /** Qué parte de la frase rotativa de la portada se muestra. */
  protected readonly enfoque = signal(0);
  protected readonly enfoqueActual = computed(() => {
    const items = contenido().perfil.construyo.items;
    return items[this.enfoque() % items.length];
  });
  /** Sección que se está leyendo, para marcarla en la barra. */
  protected readonly activa = signal<string | null>(null);
  private readonly host = inject(ElementRef<HTMLElement>).nativeElement as HTMLElement;
  private readonly cielo = viewChild(Cielo);
  /** Mientras corre la animación de entrada al cuarto. */
  protected readonly saliendo = signal(false);

  /** Antes de mostrar el cuarto, el viaje termina: el contenido se va y se llega al planeta (o se cruzan las nubes). */
  protected async viajarAlCuarto(): Promise<void> {
    if (this.saliendo()) return;
    this.saliendo.set(true);
    try {
      await this.cielo()?.aterrizar();
    } finally {
      this.entrar.emit();
    }
  }

  /** Paradas de la ruta que ya quedaron atrás. */
  protected paso(id: string): boolean {
    const actual = this.activa();
    return !!actual && PARADAS.indexOf(id as (typeof PARADAS)[number]) < PARADAS.indexOf(actual as (typeof PARADAS)[number]);
  }

  /** El botón para volver arriba aparece cuando la portada ya no se ve. */
  protected readonly portadaVisible = signal(true);

  constructor() {
    let limpiar = () => {};
    afterNextRender(() => {
      const reducido = matchMedia('(prefers-reduced-motion: reduce)').matches;
      const portada = document.getElementById('arriba');
      const secciones = this.indice().map((s) => document.getElementById(s.id)).filter((e): e is HTMLElement => !!e);

      const obsPortada = new IntersectionObserver(([e]) => this.portadaVisible.set(e.isIntersecting), { threshold: 0.05 });
      if (portada) obsPortada.observe(portada);

      // Una franja fina en el medio de la pantalla decide qué sección está "activa"
      const obsSecciones = new IntersectionObserver(
        (entradas) => {
          for (const e of entradas) if (e.isIntersecting) this.activa.set(e.target.id);
        },
        { rootMargin: '-45% 0px -50% 0px' },
      );
      secciones.forEach((s) => obsSecciones.observe(s));
      const alVolverArriba = () => { if (window.scrollY < 200) this.activa.set(null); };
      window.addEventListener('scroll', alVolverArriba, { passive: true });

      // La línea de la ruta se llena según cuánto se avanzó en el viaje
      const host = this.host;
      let cuadroRuta = 0;
      const marcarRuta = () => {
        if (cuadroRuta) return;
        cuadroRuta = requestAnimationFrame(() => {
          cuadroRuta = 0;
          host.style.setProperty('--avance', String(etapaActual() / (PARADAS.length - 1)));
        });
      };
      marcarRuta();
      window.addEventListener('scroll', marcarRuta, { passive: true });
      window.addEventListener('resize', marcarRuta, { passive: true });

      // La frase rota solo si la portada se ve, la pestaña está visible y no se pidió menos movimiento
      const rotacion = reducido ? 0 : window.setInterval(() => {
        if (this.portadaVisible() && document.visibilityState === 'visible') this.enfoque.update((i) => i + 1);
      }, 2800);

      limpiar = () => {
        obsPortada.disconnect();
        obsSecciones.disconnect();
        window.removeEventListener('scroll', alVolverArriba);
        window.removeEventListener('scroll', marcarRuta);
        window.removeEventListener('resize', marcarRuta);
        cancelAnimationFrame(cuadroRuta);
        clearInterval(rotacion);
      };
    });
    inject(DestroyRef).onDestroy(() => limpiar());
  }

  protected cambiarIdioma(nuevo: Idioma): void {
    cambiarIdioma(nuevo);
  }

  protected alternarTema(): void {
    alternarTema();
  }

  /** Baja hasta la sección sin tocar el hash, que se usa para saber si mostrar el cuarto. */
  protected irA(evento: Event, id: string): void {
    evento.preventDefault();
    const reducido = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (id === 'arriba') { window.scrollTo({ top: 0, behavior: reducido ? 'auto' : 'smooth' }); return; }
    document.getElementById(id)?.scrollIntoView({ behavior: reducido ? 'auto' : 'smooth', block: 'start' });
  }
}
