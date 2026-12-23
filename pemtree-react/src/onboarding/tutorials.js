// Contenido de los tutoriales paso a paso por pantalla.
// Cada pantalla tiene un array de `pasos` ({ icon, titulo, descripcion }).
// Los pasos que mencionan las reglas/temática de la facultad o de Supabase
// van marcados con `tema: true` para resaltarlos en el tutorial.

import {
  Network,
  Grid3x3,
  Calendar,
  Users,
  MousePointerClick,
  Eye,
  Route,
  Sparkles,
  Clock,
  ZoomIn,
  CheckCircle2,
  Lock,
  Share2,
  ThumbsUp,
  GraduationCap,
  ListChecks,
  CalendarCheck,
  RotateCcw,
} from 'lucide-react';

export const SCREEN_KEYS = {
  VISUALIZADOR: 'visualizador',
  PLANIFICADOR: 'planificador',
  HORARIOS: 'horarios',
  RECUENTO: 'recuento',
};

export const OPTIMAL_SCHEDULE_TUTORIAL_STEP = 6;

export const SCREENS = {
  visualizador: {
    key: 'visualizador',
    titulo: 'Visualizador de Pensum',
    descripcionCorta: 'Explora la malla de tu carrera como un grafo interactivo.',
    pasos: [
      {
        icon: Network,
        titulo: '¿Qué es?',
        descripcion:
          'El Visualizador muestra la malla (pensum) de tu carrera como un grafo de cursos. ' +
          'Cada nodo es un curso y las flechas indican en qué orden debes llevarlos.',
      },
      {
        icon: CheckCircle2,
        titulo: 'Estados de cada curso',
        descripcion:
          'Los nodos se pintan según su estado: completado, cursando, disponible o bloqueado. ' +
          'Marca tus cursos como completados/cursando para que el grafo se actualice y se calculen tus créditos.',
      },
      {
        icon: ZoomIn,
        titulo: 'Navegación',
        descripcion:
          'Haz zoom con los botones +/− y arrastra el lienzo para moverte. Usa el buscador para localizar ' +
          'cualquier curso al instante y haz clic en un nodo para ver sus detalles.',
      },
      {
        icon: Route,
        titulo: 'Ruta crítica',
        descripcion:
          'Activa la ruta crítica para ver tres formas de completar la carrera: la más rápida, la más flexible ' +
          'y la balanceada. Es una herramienta ilustrativa: no garantiza la planificación exacta de tu carrera.',
      },
      {
        icon: Lock,
        titulo: 'Regla: pre-requisitos y post-requisitos',
        tema: true,
        descripcion:
          'El grafo refleja las reglas de la facultad sobre pre-requisitos y post-requisitos: un curso se desbloquea ' +
          'solo cuando cumples sus requisitos. Por eso las flechas siempre van en una sola dirección.',
      },
    ],
  },

  planificador: {
    key: 'planificador',
    titulo: 'Planificador',
    descripcionCorta: 'Organiza tus cursos por semestre y escuela de vacaciones.',
    pasos: [
      {
        icon: Grid3x3,
        titulo: '¿Qué es?',
        descripcion:
          'El Planificador te permite armar tu carga académica por semestres y periodos de vacaciones, arrastrando ' +
          'los cursos desde el panel de cursos disponibles hasta los bloques.',
      },
      {
        icon: MousePointerClick,
        titulo: 'Cómo usarlo',
        descripcion:
          'Arrastra (drag & drop) un curso al bloque semestre o vacaciones donde lo quieras llevar. Los chips ' +
          'repiten los colores del pensum para que reconozcas cada curso fácilmente.',
      },
      {
        icon: Lock,
        titulo: 'Regla: pre-requisitos y post-requisitos',
        tema: true,
        descripcion:
          'Al soltar un curso, el planificador valida las reglas de la facultad sobre pre-requisitos: no podrás ' +
          'colocar un curso si no has planificado antes sus requisitos.',
      },
      {
        icon: Sparkles,
        titulo: 'Avisos y recomendaciones',
        descripcion:
          'Cada curso muestra avisos inteligentes: si abrió en el último ciclo del periodo, si su sección suele ' +
          'tener traslapes y la reputación del catedrático.',
      },
      {
        icon: Clock,
        titulo: 'Regla: horas magistrales en vacaciones',
        tema: true,
        descripcion:
          'En vacaciones hay un máximo de 4 horas de cursos magistrales por día. El planificador te avisa si ' +
          'estás excediendo el límite.',
      },
      {
        icon: GraduationCap,
        titulo: 'Carrera simultánea',
        descripcion:
          'Puedes planificar un segundo pensum (carrera simultánea) y compartir tu plan con otros estudiantes ' +
          'mediante un enlace.',
      },
      {
        icon: CalendarCheck,
        titulo: 'Generador de horarios óptimos',
        descripcion:
          'Pulsa el ícono de calendario en el encabezado de cualquier bloque con cursos para generar alternativas ' +
          'de horario. El sistema infiere automáticamente el período por paridad (impar → 1, par → 2) y avisa si ' +
          'el ciclo vigente usa datos históricos.',
      },
      {
        icon: ThumbsUp,
        titulo: 'Priorización por votación',
        descripcion:
          'Las combinaciones se ordenan priorizando secciones mejor valoradas (de forma independiente entre magistral, ' +
          'laboratorio y práctica), menos huecos y menos días activos.',
      },
      {
        icon: Clock,
        titulo: 'Regla: traslapes en el generador',
        tema: true,
        descripcion:
          'Puedes exigir cero traslapes o activar traslapes permitidos: en semestre se admite hasta 1 traslape menor ' +
          '(≤50 min) entre clases y traslapes con laboratorio/práctica; en vacaciones se exige 0 traslapes magistrales y máximo 4h diarias.',
      },
      {
        icon: RotateCcw,
        titulo: 'Respaldo automático y deshacer',
        descripcion:
          'Si el período ya tenía un horario guardado, el generador pide confirmación y crea una copia de seguridad. ' +
          'Tras aplicar, puedes revertir en un clic con «Deshacer» o desde «Restaurar horario anterior» en el Armador.',
      },
    ],
  },

  horarios: {
    key: 'horarios',
    titulo: 'Armador de Horarios',
    descripcionCorta: 'Combina secciones sin traslapes y exporta tu horario.',
    pasos: [
      {
        icon: Calendar,
        titulo: '¿Qué es?',
        descripcion:
          'El Armador de Horarios muestra las secciones disponibles de cada curso por periodo (semestre o ' +
          'vacaciones) en una cuadrícula semanal.',
      },
      {
        icon: MousePointerClick,
        titulo: 'Cómo usarlo',
        descripcion:
          'Elige las secciones de tus cursos; se acomodan en la cuadrícula por día y hora. Puedes filtrar por ' +
          'modalidad y buscar cursos.',
      },
      {
        icon: Clock,
        titulo: 'Regla: traslapes',
        tema: true,
        descripcion:
          'El armador aplica las reglas de la facultad sobre traslapes: un traslape mayor a 50 minutos es un ' +
          'error; uno de hasta 50 minutos es solo una advertencia. Laboratorios y prácticas permiten traslaparse con la ' +
          'magistral.',
      },
      {
        icon: ListChecks,
        titulo: 'Validación de tu horario',
        descripcion:
          'Al armar tu horario verás un resumen de conflictos y traslapes menores, para que lo ajustes antes de ' +
          'inscribirte.',
      },
      {
        icon: Share2,
        titulo: 'Exportar',
        descripcion:
          'Exporta tu horario como imagen con el fondo y colores que prefieras, lista para compartir.',
      },
      {
        icon: Eye,
        titulo: 'Datos del ciclo',
        descripcion:
          'Si el portal de la facultad no publicó el periodo vigente, la app te avisa que muestra los datos del ' +
          'ciclo anterior.',
      },
      {
        icon: CalendarCheck,
        titulo: 'Generador desde el Planificador',
        descripcion:
          'También puedes generar horarios óptimos directamente desde cualquier bloque del Planificador y aplicarlos aquí. ' +
          'Si reemplazas un horario existente, aparecerá «Restaurar horario anterior» en la barra superior.',
      },
    ],
  },

  recuento: {
    key: 'recuento',
    titulo: 'Recuento académico',
    descripcionCorta: 'Tu avance, tu horario y avisos en una sola vista.',
    pasos: [
      {
        icon: GraduationCap,
        titulo: '¿Qué es?',
        descripcion:
          'Recuento reúne lo que ya hiciste: créditos aprobados, cursos en curso, tu avance por semestre y tu horario.',
      },
      {
        icon: Clock,
        titulo: 'Avance y horario',
        descripcion:
          'Revisa los cursos y créditos de cada semestre, tu promedio y el horario que armaste para el periodo activo.',
      },
      {
        icon: Users,
        titulo: 'Avisos y comunidad',
        descripcion:
          'Verás avisos del planificador (aperturas, traslapes, límites de vacaciones) y sugerencias de grupos de estudio y publicaciones destacadas.',
      },
    ],
  },
};
