/**
 * El viaje por la página: cada sección es una parada. La etapa es un número continuo
 * (0 portada, 1 proyectos, … 5 contacto) que avanza a medida que se baja, y lo usan
 * tanto el fondo (para cambiar de cielo) como la ruta de la izquierda (para marcar el avance).
 */
export const PARADAS = ['arriba', 'proyectos', 'trabajo', 'stack', 'formacion', 'contacto'] as const;

export function etapaActual(): number {
  // Se toma como referencia un punto un poco arriba del medio de la pantalla
  const referencia = window.innerHeight * 0.45;
  const tops: number[] = [];
  for (const id of PARADAS) {
    const el = document.getElementById(id);
    if (el) tops.push(el.getBoundingClientRect().top);
  }
  if (tops.length < 2) return 0;
  // Al final de la página puede que el contacto nunca llegue a la referencia: se completa igual
  const restante = document.documentElement.scrollHeight - window.scrollY - window.innerHeight;
  if (restante < 4) return tops.length - 1;
  for (let i = tops.length - 1; i >= 0; i--) {
    if (tops[i] <= referencia) {
      const siguiente = tops[i + 1];
      if (siguiente === undefined) return i;
      return i + Math.min(1, (referencia - tops[i]) / Math.max(1, siguiente - tops[i]));
    }
  }
  return 0;
}
