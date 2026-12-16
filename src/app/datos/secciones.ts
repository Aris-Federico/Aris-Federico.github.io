/**
 * Todo el contenido del portfolio en español. La versión en inglés está en secciones.en.ts con la misma
 * forma, y datos/preferencias.ts elige cuál mostrar.
 */
export type SeccionId = 'sobre' | 'pinatech' | 'aulaquest' | 'stack' | 'formacion' | 'contacto';

export interface Seccion {
  id: SeccionId;
  /** Nombre corto que se muestra en la etiqueta flotante y en la navegación. */
  nombre: string;
  /** Objeto del cuarto que representa la sección. */
  objeto: string;
}

/** Enlaces que no cambian con el idioma. */
export const ENLACES = {
  github: 'https://github.com/Aris-Federico',
  linkedin: 'https://www.linkedin.com/in/federico-nicolas-aris-1001b6199/',
  cv: 'cv/Federico_Aris_CV.pdf',
  pinatech: 'https://pinatech.com.ar',
  pinatechCodigo: 'https://github.com/Aris-Federico/Pinatech',
  aulaquest: 'https://aulaquest.marketplace-utn.tech/o/tup',
};

/**
 * El formulario de contacto manda los mensajes con Web3Forms, así el email no aparece en la página.
 * La clave de acceso es pública por diseño: solo sirve para enviar mensajes a la casilla con la que se creó.
 */
export const CONTACTO = {
  servicio: 'https://api.web3forms.com/submit',
  clave: '4d43ab08-b055-4f4a-942c-6fefe9aff76d',
};

export const ES = {
  secciones: <Seccion[]>[
    { id: 'sobre', nombre: 'Sobre mí', objeto: 'El cuadro' },
    { id: 'pinatech', nombre: 'Pinatech', objeto: 'El monitor' },
    { id: 'aulaquest', nombre: 'AulaQuest', objeto: 'El póster' },
    { id: 'stack', nombre: 'Stack', objeto: 'La PC' },
    { id: 'formacion', nombre: 'Formación', objeto: 'La biblioteca' },
    { id: 'contacto', nombre: 'Contacto', objeto: 'El celular' },
  ],

  perfil: {
    nombre: 'Federico Aris',
    rol: 'Desarrollador Full Stack',
    disponible: 'Córdoba (híbrido) o remoto',
    /** Frase de la portada que va rotando: «Construyo backends con Java y Spring Boot», etc. */
    construyo: { prefijo: 'Construyo', items: ['backends con Java y Spring Boot', 'interfaces con Angular', 'APIs seguras', 'integraciones de pagos y envíos'] },
    resumen:
      'Desarrollo aplicaciones web completas, con Java y Spring Boot en el backend y Angular en el frontend. Mi proyecto principal es Pinatech, un e-commerce que diseñé, programé y mantengo en producción.',
    bio: 'Estudio la Tecnicatura Universitaria en Programación en la UTN FRC, después de cursar tres años de Ingeniería en Sistemas. Me enfoco en el backend: modelos de datos consistentes, APIs seguras e integraciones confiables con servicios externos.',
    datos: <{ titulo: string; valor: string; tecnologias?: string[] }[]>[
      { titulo: 'Ubicación', valor: 'Córdoba, Argentina' },
      { titulo: 'Modalidad', valor: 'Híbrido o remoto' },
      { titulo: 'Stack principal', valor: 'Java, Spring, Angular', tecnologias: ['Java', 'Spring Boot', 'Angular'] },
      { titulo: 'Idiomas', valor: 'Español, inglés B2' },
    ],
  },

  pinatech: {
    bajada: 'Tienda online de hardware con servicio técnico, hecha solo de punta a punta',
    estado: 'En producción',
    intro: [
      'Pinatech es una tienda online de hardware y servicio técnico de Córdoba. Vende componentes y periféricos con envío a todo el país, y recibe equipos para reparar.',
      'La diseñé y programé solo, de punta a punta: el modelo de datos, la API, el frontend, las integraciones de pago y envío y el despliegue. Ya está en producción en pinatech.com.ar.',
    ],
    funciones: [
      { titulo: 'Catálogo', detalle: 'Productos con especificaciones, imágenes y variantes de color. Búsqueda, filtros por categoría, marca y precio, y distintos criterios de orden.' },
      { titulo: 'Compra y pago', detalle: 'Carrito y checkout con Mercado Pago o transferencia bancaria, que tiene 15% de descuento. El comprobante de la transferencia lo revisa un administrador.' },
      { titulo: 'Envíos', detalle: 'Cotización de envío a domicilio en el checkout con la API de Zipnova, y seguimiento del paquete por webhooks.' },
      { titulo: 'Stock con reservas', detalle: 'Al crear un pedido se reservan las unidades. Si no se paga a tiempo, un proceso programado cancela el pedido y libera el stock.' },
      { titulo: 'Servicio técnico', detalle: 'El cliente abre un ticket con adjuntos. Un administrador le asigna un técnico, que carga diagnóstico, presupuesto y estado; cada cambio queda en el historial.' },
      { titulo: 'Panel de administración', detalle: 'Resumen del negocio, ventas, alta y edición de productos, e inventario con ajustes manuales de stock que piden un motivo.' },
    ],
    decisiones: [
      'Monolito modular en Spring Boot: catálogo, inventario, pedidos, pagos y servicio técnico viven en módulos separados, cada uno con sus controladores, servicios y DTOs.',
      'Sesiones con JWT de corta duración y refresh tokens rotativos en cookies HttpOnly. Los permisos de cliente, técnico y administrador se validan en la API, no solo en Angular.',
      'El backend recalcula todos los precios y cada pedido guarda una copia del precio al momento de la compra, así un cambio en el catálogo no altera pedidos viejos.',
      'Los webhooks de Mercado Pago y Zipnova se verifican contra el proveedor antes de cambiar un pedido, y pagos, reservas y reembolsos son idempotentes.',
      'Esquema de base versionado con Flyway, entornos con Docker Compose y CI en GitHub Actions que corre los tests y arma las imágenes.',
    ],
    stack: ['Java 21', 'Spring Boot 3', 'Angular 21', 'PostgreSQL 17', 'Spring Security', 'Flyway', 'Docker', 'GitHub Actions', 'Mercado Pago', 'Zipnova'],
    galeria: [
      { src: 'assets/pinatech.webp', alt: 'Portada de Pinatech con su mascota, un perro con un destornillador', proporcion: '2.36 / 1' },
      // Capturas del sitio real en pinatech.com.ar
      { src: 'assets/pinatech-inicio.webp', alt: 'Página de inicio de pinatech.com.ar con el banner de envíos a todo el país', proporcion: '791 / 500' },
      { src: 'assets/pinatech-login.webp', alt: 'Pantalla de inicio de sesión de pinatech.com.ar', proporcion: '791 / 500' },
      { src: 'assets/pinatech-catalogo.webp', alt: 'Catálogo de pinatech.com.ar con filtros por categoría, marca y precio, y tarjetas de productos', proporcion: '791 / 500' },
      { src: 'assets/pinatech-admin.webp', alt: 'Panel de administración de Pinatech en la sección de inventario, con stock disponible y reservado por producto', proporcion: '791 / 500' },
    ],
  },

  aulaquest: {
    bajada: 'Plataforma gamificada para aprender programación, Trabajo Práctico Integrador de la UTN FRC',
    periodo: 'Sep. – nov. 2026',
    estado: 'Completado, sep. – nov. 2026',
    intro: [
      'AulaQuest es una plataforma web gamificada para aprender programación, hecha como Trabajo Práctico Integrador en la UTN FRC. Cada curso es un mapa de desafíos con experiencia, monedas, vidas y ranking.',
      'Buscaba resolver dos problemas: sostener la motivación del alumno y, con la IA al alcance de todos, que el docente pueda ver cómo se llegó a una solución y no solo el resultado.',
    ],
    equipo:
      'Mi equipo, de 10 personas, hizo los desafíos prácticos: un microservicio en Spring Boot y una app de escritorio en Electron con un IDE en contenedores. El alumno programa en un entorno controlado, versiona con Git y recibe corrección automática; el docente revisa la evidencia del proceso. Ninguna señal sanciona por sí sola: la revisión siempre es humana.',
    datos: [
      { valor: '100+', texto: 'estudiantes en equipos' },
      { valor: '10+', texto: 'microservicios' },
      { valor: '181', texto: 'PRs míos integrados' },
      { valor: '250+', texto: 'PRs de otros revisados' },
    ],
    aportes: [
      { titulo: 'Evidencia del proceso', detalle: 'Fui el autor con más commits del módulo, en backend y frontend: ingesta de telemetría firmada, línea de tiempo de cada intento, similitud entre entregas y panel docente.' },
      { titulo: 'App de escritorio', detalle: 'Desarrollé la primera versión del agente que captura, firma y envía la telemetría, y trabajé en el asistente de IA del IDE.' },
      { titulo: 'Corrección automática', detalle: 'Rúbricas evaluadas con LLM, aprobación docente de los prompts, mínimos obligatorios y reevaluación de las entregas cuando se edita un desafío.' },
      { titulo: 'IA responsable', detalle: 'Trabajé en los cuatro niveles de asistencia (sin IA, tutor socrático, asistido y agente), integrando varios servicios, la app de escritorio y el front.' },
      { titulo: 'Colaboración', detalle: 'Integré PRs en 10 repositorios distintos y fui quien más commits aportó al backend de mi equipo.' },
    ],
    stack: ['Java 21', 'Spring Boot 4', 'Angular 22', 'PostgreSQL', 'Kafka', 'Electron', 'TypeScript', 'Flyway', 'Docker', 'JUnit', 'Testcontainers', 'Vitest', 'GitHub Actions'],
  },

  /** Los logos salen de datos/logos.ts según el nombre de cada tecnología. */
  stack: [
    { area: 'Backend', items: ['Java', 'Spring Boot', 'Spring Security', 'JPA / Hibernate', 'C#', '.NET'], fuertes: 2 },
    { area: 'Frontend', items: ['Angular', 'TypeScript', 'JavaScript', 'HTML', 'CSS'], fuertes: 2 },
    { area: 'Datos', items: ['PostgreSQL', 'SQL Server', 'MySQL', 'MongoDB'], fuertes: 1 },
    { area: 'Herramientas', items: ['Docker', 'Git', 'GitHub Actions', 'Postman', 'Linux'], fuertes: 2 },
  ],

  trabajo: {
    titulo: 'Cómo trabajo',
    bajada: 'Lo que aplico en Pinatech y lo que aprendí trabajando con más de 100 personas en AulaQuest',
    items: [
      {
        icono: 'pr',
        titulo: 'Cambios chicos y revisados',
        detalle: 'Prefiero PRs acotados, con una descripción de qué cambia y cómo probarlo. En AulaQuest integré 181 PRs propios y revisé más de 250 de otros equipos.',
        tecnologias: ['Git', 'GitHub'],
      },
      {
        icono: 'tests',
        titulo: 'Tests donde más importa',
        detalle: 'Pagos, stock y webhooks primero. Uso JUnit y Testcontainers para la lógica y la base de datos, y Vitest en el frontend.',
        tecnologias: ['JUnit', 'Testcontainers', 'Vitest'],
      },
      {
        icono: 'ia',
        titulo: 'IA con criterio',
        detalle: 'Trabajo con agentes como Claude Code y Codex para avanzar más rápido, pero leo cada diff, lo pruebo a mano y nada entra sin tests ni revisión.',
        tecnologias: ['Claude Code', 'Codex'],
      },
      {
        icono: 'entorno',
        titulo: 'Todo reproducible',
        detalle: 'Esquema versionado con Flyway, entornos con Docker Compose y CI en GitHub Actions, para que el proyecto se levante igual en cualquier máquina y cada cambio pase por los tests.',
        tecnologias: ['Flyway', 'Docker', 'GitHub Actions'],
      },
    ],
  },

  formacion: {
    datos: [
      { valor: '2', texto: 'carreras en la UTN FRC' },
      { valor: '3', texto: 'años de Ingeniería cursados' },
      { valor: '2027', texto: 'egreso previsto' },
      { valor: 'B2', texto: 'nivel de inglés' },
    ],
    carreras: [
      {
        titulo: 'Tecnicatura Universitaria en Programación',
        periodo: 'Mar. 2025 – jul. 2027 (previsto)',
        actual: true,
        estado: 'En curso',
        detalle: 'Una carrera enfocada en desarrollar software: programación, diseño de bases de datos, estadística y trabajo en equipo con metodologías de desarrollo.',
        temas: ['Programación orientada a objetos', 'Programación en capas', 'Bases de datos y SQL', 'Modelos estadísticos'],
        hito: <{ periodo: string; titulo: string; detalle: string } | null>{
          periodo: 'Sep. – nov. 2026',
          titulo: 'Trabajo Práctico Integrador: AulaQuest',
          detalle: 'Plataforma gamificada hecha por más de 100 estudiantes con microservicios. Trabajé como full stack en el equipo de desafíos prácticos.',
        },
      },
      {
        titulo: 'Ingeniería en Sistemas de Información',
        periodo: '2022 – 2024',
        actual: false,
        estado: '3 años cursados',
        detalle: 'Me dio la base de análisis y diseño: relevar requerimientos, modelar sistemas con UML y diseñar bases de datos antes de escribir código.',
        temas: ['Análisis de requerimientos', 'UML', 'Diseño de bases de datos', 'Metodologías ágiles'],
        hito: null,
      },
    ],
    autodidacta:
      'Lo que la facultad no cubre lo aprendo construyendo. Con Pinatech, mi e-commerce en producción, aprendí seguridad, integraciones con servicios de terceros y a desplegar y operar una aplicación real.',
    autodidactaTemas: ['Spring Security y JWT', 'Integración con Mercado Pago', 'Docker', 'CI con GitHub Actions', 'Trabajo con agentes de IA'],
    idiomas: [
      { nombre: 'Español', nivel: 'Nativo' },
      { nombre: 'Inglés', nivel: 'B2' },
    ],
  },

  /** Textos de la interfaz. */
  ui: {
    meta: {
      titulo: 'Federico Aris · Desarrollador Full Stack',
      descripcion: 'Federico Aris, desarrollador Full Stack de Córdoba. Java, Spring Boot, Angular y PostgreSQL. Mis proyectos, stack y formación, y un cuarto en 3D para recorrerlos.',
    },
    general: {
      disponible: 'Disponible',
      descargarCv: 'Descargar CV',
      cvDetalle: 'PDF, una página',
      verEn3d: 'Ver en 3D',
      entrarAlCuarto: 'Entrar al cuarto',
      cargandoCuarto: 'Armando el cuarto…',
      errorCuarto: 'No se pudo cargar el cuarto.',
      volverInicio: 'Volver al inicio',
      idioma: 'Idioma',
      temaClaro: 'Usar tema claro',
      temaOscuro: 'Usar tema oscuro',
    },
    inicio: {
      secciones: 'Secciones',
      ruta: 'Recorrido por la página',
      rutaInicio: 'Inicio',
      nav: { proyectos: 'Proyectos', trabajo: 'Cómo trabajo', stack: 'Stack', formacion: 'Formación', contacto: 'Contacto' },
      contactame: 'Contactame',
      puertaTitulo: 'Recorré mi cuarto en 3D',
      puertaTexto: 'El monitor es Pinatech, el póster AulaQuest y la PC mi stack. Tocá un objeto para abrirlo.',
      tecnologias: 'Tecnologías con las que trabajo',
      proyectos: 'Proyectos',
      proyectosBajada: 'Un e-commerce propio en producción y un proyecto de más de 100 personas',
      imagenesPinatech: 'Imágenes de Pinatech',
      verImagen: 'Ver imagen',
      visitarPinatech: 'Visitar pinatech.com.ar',
      verCodigo: 'Ver el código',
      queTiene: 'Qué tiene',
      comoEsta: 'Cómo está hecha',
      loQueHizoEquipo: 'Lo que hizo mi equipo',
      miAporte: 'Mi aporte, como full stack',
      verAulaquest: 'Ver AulaQuest',
      notaAulaquest: 'El código es privado de la cátedra, por eso no hay enlace al repositorio.',
      stackBajada: 'Por área, empezando por lo que más uso',
      diseno: 'Diseño de software:',
      disenoTexto: 'UML, arquitectura por capas, principios SOLID y patrones de diseño.',
      formacion: 'Formación',
      formacionBajada: 'Dos carreras de sistemas en la UTN Facultad Regional Córdoba y un proyecto propio en producción',
      aprendi: 'Lo que aprendí por mi cuenta',
      idiomas: 'Idiomas',
      hablemos: 'Hablemos',
      hablemosBajada: '¿Tenés una búsqueda abierta? Dejame un mensaje y coordinamos una charla.',
      otraVezTitulo: '¿Tenés un minuto más?',
      otraVezTexto: 'Esta misma información está en mi cuarto en 3D, que armé con Angular y Three.js.',
      firma: 'Hecho por Federico Aris con Angular y Three.js',
      volverArriba: 'Volver arriba',
      stackProyecto: 'Stack del proyecto',
    },
    formulario: {
      nombre: 'Nombre',
      empresa: 'Empresa',
      opcional: '(opcional)',
      email: 'Tu email, para responderte',
      mensaje: 'Mensaje',
      placeholder: 'Contame sobre la búsqueda o el proyecto',
      enviar: 'Enviar mensaje',
      enviando: 'Enviando…',
      gracias: '¡Gracias! Tu mensaje me llegó.',
      respuesta: 'Te respondo al email que dejaste, normalmente en el día.',
      otro: 'Enviar otro mensaje',
      noConectado: 'El formulario todavía no está conectado. Mientras tanto, escribime por LinkedIn.',
      error: 'No se pudo enviar el mensaje. Probá de nuevo en un rato o escribime por LinkedIn.',
      sinConexion: 'No se pudo conectar para enviar el mensaje. Revisá tu conexión y probá de nuevo, o escribime por LinkedIn.',
      irLinkedin: 'Ir a LinkedIn',
      asunto: 'Portfolio: mensaje de',
      sinEmpresa: 'No la indicó',
    },
    cuarto: {
      volverBoton: 'Versión simple',
      volver: 'Volver a la versión simple, sin 3D',
      volverCorto: 'Volver a la versión simple',
      rolExtra: 'Java, Spring Boot y Angular',
      disponible: 'Disponible: Córdoba o remoto',
      enlaces: 'Enlaces',
      verDesdeAfuera: 'Ver desde afuera',
      sinWebglTitulo: 'Tu navegador no muestra 3D',
      sinWebglTexto: 'Igual podés recorrer todo desde acá abajo, o',
      verSimple: 'ver la versión simple',
      ayudaAfuera: 'Arrastrá para girar · tocá un objeto para abrirlo',
      ayudaTactil: 'Arrastrá para mirar · tocá el piso para caminar hasta ahí · tocá un objeto para abrirlo',
      ayudaTeclado: 'Arrastrá para mirar · WASD para caminar (Shift corre) · ← → o Q/E para girar · clic en el piso para ir',
      secciones: 'Secciones',
      anterior: 'Sección anterior',
      siguiente: 'Sección siguiente',
      lienzo: 'Cuarto en 3D de Federico. Cada objeto abre una sección del portfolio.',
    },
    panel: {
      cerrar: 'Cerrar y volver al cuarto',
      contactarme: 'Contactarme',
      verPinatech: 'Ver Pinatech',
      pinatechEtiqueta: 'Lista para vender',
      pinatechBajada: 'Tienda online de hardware con servicio técnico',
      stack: 'Stack',
      aulaquestBajada: 'Plataforma gamificada para aprender programación',
      stackTitulo: 'Lo que tiene adentro',
      stackBajada: 'Mi stack por área, empezando por lo que más uso',
      diseno: 'Diseño de software',
      formacionEtiqueta: 'UTN Facultad Regional Córdoba',
      formacionBajada: 'Dos carreras de sistemas en la UTN y un proyecto propio en producción',
      recorrido: 'Recorrido',
      enCurso: 'En curso',
      verProyecto: 'Ver proyecto ›',
      tambienEstoy: 'También estoy en',
    },
  },
};

export type Contenido = typeof ES;
