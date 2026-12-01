# Arquitectura del Algoritmo de Generación de Horarios Óptimos

> **Nota de implementación (PEMTREE2):**
> - El proyecto está escrito en JavaScript (`.js`/`.jsx`) sin TypeScript. Todas las estructuras descritas aquí se documentan mediante JSDoc (`@typedef`) y se ubican bajo `pemtree-react/src/modules/schedule/`, reutilizando `src/modules/data/catalogo.js` como capa de acceso al catálogo y reputación.
> - **Fuente única de ingesta:** `scraper-catalogo.mjs` es el único scraper vigente que genera `pemtree-react/public/json/catalogo.json` (los demás scrapers del repositorio han sido deprecados).

## 1. Contrato de Entrada / Salida

| Dirección | Estructura | Especificación |
| :--- | :--- | :--- |
| **Input** | `ScheduleRequest` | `carreraIds: string[]` (principal + opcional segunda carrera simultánea), `bloque: { tipo: 'sem' \| 'vac', numero: number }`, `cursosObjetivo: string[]`, `intervalosDeseados: TimeWindow[]`, `admitirTraslapesPermitidos: boolean`, `votosPorSeccion: Map<string, RatingStats>` (clave independiente `curso_codigo\|tipoSeccion\|seccion`), `topK: number`, `policyOverride?: Partial<SchedulePolicyConfig>`, `contextoUsuario?: { digitoCarne?: number \| null, esPrimerIngreso?: boolean \| null, esCierre?: boolean \| null, esRepitente?: boolean \| null, tiposOmitidosPorCurso?: Record<string, TipoSeccion[]>, seccionesFijadas?: Record<string, string>, seccionesExcluidas?: Record<string, string[]>, excluirRestringidas?: boolean, modalidades?: string[] }` |
| **Output** | `ScheduleResult` | `periodoResuelto: { tipoPeriodo, cicloId, esHistorico }`, `politicaAplicada: { id, version, carreraId }`, `soluciones: RankedSchedule[]` (máx. `topK`), **`candidatosPorVariable: Record<string, VariableCandidates>`** (todas las opciones elegibles y descartadas con su motivo), `excluidos: ExcludedCourse[]`, `diagnostico: { nodosExplorados, podas, truncadoPorLimite, tiempoMs }` |

---

## 2. Invariantes Descubiertos en `catalogo.json` (Restricciones de Diseño)

La inspección del catálogo (`schemaVersion` v4, generado por `scraper-catalogo.mjs`) impone 5 invariantes estructurales que condicionan el modelo:

1. **Desacople de variables por `tipoSeccion`:** Un curso en un mismo `(ciclo, tipoPeriodo)` puede presentar hasta 4 tipos simultáneos (`MAGISTRAL`, `LABORATORIO`, `PRACTICA`, `DIBUJO`, `TRABAJO_DIRIGIDO`) e incluso existir únicamente como `LABORATORIO`. En 330 de 741 cursos con laboratorio/práctica, las letras de sección no coinciden con `MAGISTRAL` (ej. `0074`: MAG `[A, R]` vs. LAB `[X, Y, Z]`). Cada par `(codigoCurso, tipoSeccion)` debe modelarse como variable CSP independiente.
2. **Secciones multibloque:** Existen 313 instancias donde una misma tupla `(codigo, tipoSeccion, seccion)` abarca múltiples registros horarios (días/franjas distintas). La unidad atómica de selección es el grupo `OptionGroup = (codigo, tipoSeccion, seccion) -> Block[]`.
3. **Campo `restricciones` polimórfico:** Admite `false`, `true` (restricción opaca sin detalle) o texto compuesto (terminación de carné, carreras permitidas en nombre oficial en español —requiere normalización contra `catalogo.carreras[].nombre`—, primer ingreso, cierre, repitentes). Requiere un parser declarativo de predicados en la capa de filtrado.
4. **Cobertura temporal desigual:** Un `cicloAcademico` puede no capturar los 4 `tipoPeriodos` (`ciclo-2026-1` omite `vacaciones-par`). La resolución de periodo debe implementar *fallback* al ciclo previo más reciente con datos (reutilizando `getCicloConDatos` con ordenamiento numérico).
5. **Estado de cierre:** `modalidad` incluye el valor `CERRADO` (32 registros), que debe excluirse en ingesta.

---

## 3. Diagrama de Arquitectura del Pipeline

```mermaid
flowchart LR
    subgraph IN["Entradas"]
        P["Planificador\n(bloqueId, cursosObjetivo)"]
        U["Contexto Usuario\n(carreras, intervalos, perfil,\ntiposOmitidos, pin/ban)"]
        C[("catalogo.js /\ncatalogo.json\n(scraper-catalogo.mjs)")]
        V[("Reputación Supabase\n(codigo|tipoSeccion|seccion)")]
    end

    subgraph L1["1. Resolución Temporal y Política"]
        R1["Mapper Paridad\nsem/vac + N -> tipoPeriodo"]
        R2["Selector de Ciclo\ngetCicloConDatos()"]
        R3["PolicyRegistry\nResuelve SchedulePolicy\n(carrera, periodo, ciclo)"]
    end

    subgraph L2["2. Construcción de Dominios (CSP Prep)"]
        D1["Filtro de Elegibilidad\ncarreras, modalidad != CERRADO,\nparser de restricciones"]
        D2["Agrupador Atómico\n(codigo, tipoSeccion, seccion)"]
        D3["Filtro de Ventanas y Pin/Ban\n+ Registro de Descartados"]
        D4["Scorer Bayesiano\nscoreVoto(codigo, tipoSeccion, s)"]
    end

    subgraph L3["3. Motor de Optimización"]
        M1["Ordenador MRV +\nValue Ordering"]
        M2["Branch-and-Bound\n(Backtracking + Cota Superior)"]
        M3["ConflictEvaluator\n(SchedulePolicy inyectada)"]
        M4["Evaluador Multiobjetivo +\nMin-Heap Top-K"]
    end

    subgraph L4["4. Post-procesamiento y Transparencia"]
        O1["Diagnóstico / Fallback\n(Cobertura Máxima si K=0)\n+ Catálogo de Candidatas"]
    end

    P --> R1 --> R2
    C --> R2
    R2 --> R3
    U --> R3
    R2 --> D1
    U --> D1
    D1 --> D2 --> D3 --> D4
    U --> D3
    V --> D4
    D4 --> M1 --> M2
    R3 --> M3
    M2 <--> M3
    M2 --> M4 --> O1
    D3 -.-> O1
```

---

## 4. Modelo de Dominio Interno

```mermaid
classDiagram
    class CSPProblem {
        +TipoPeriodo tipoPeriodo
        +string cicloId
        +boolean esVacaciones
        +boolean admitirTraslapesPermitidos
        +SchedulePolicy policy
        +Variable[] variables
        +float[] maxVotoRestante
    }

    class SchedulePolicy {
        <<interface>>
        +string id
        +string version
        +SchedulePolicyConfig config
        +Rule[] rules
        +createInitialState() PolicyState
        +canAssign(state, candidate, ctx) ValidationDecision
        +apply(state, candidate, ctx) void
        +revert(state, candidate, ctx) void
        +evaluateFull(assignment, ctx) ValidationReport
    }

    class Rule {
        <<interface>>
        +string code
        +checkIncremental(state, candidate, ctx) RuleResult
        +checkFull(assignment, ctx) RuleViolation[]
    }

    class Variable {
        +string id
        +string codigoCurso
        +TipoSeccion tipoSeccion
        +OptionGroup[] dominio
        +DiscardedOption[] descartadas
    }

    class OptionGroup {
        +string seccion
        +TipoSeccion tipoSeccion
        +string modalidad
        +string catedratico
        +string auxiliar
        +TimeBlock[] bloques
        +float scoreVoto
        +string[] advertenciasRestriccion
        +boolean tieneRestriccionOpaca
    }

    class TimeBlock {
        +int diaMask
        +int inicioMin
        +int finalMin
        +int duracionMin
        +TipoSeccion tipoSeccion
    }

    class SearchState {
        +Map~Dia, TimeBlock[]~ ocupacionPorDia
        +PolicyState policyState
        +float sumaVotos
        +float penalizacionAcumulada
        +OptionGroup[] asignacion
    }

    CSPProblem "1" *-- "1" SchedulePolicy
    SchedulePolicy "1" *-- "*" Rule
    CSPProblem "1" *-- "*" Variable
    Variable "1" *-- "*" OptionGroup
    OptionGroup "1" *-- "1..*" TimeBlock
    CSPProblem ..> SearchState : transiciona
```

---

## 5. Especificación Formal por Capa

### Capa 1: Resolución Temporal y Resolución de Política

- **Regla de paridad** (reutiliza `tipoPeriodoDeBloque` de `plannerWarnings.js`):
  - `numero % 2 !== 0` $\Rightarrow$ `impar` (`semestre-impar` / `vacaciones-impar`).
  - `numero % 2 === 0` $\Rightarrow$ `par` (`semestre-par` / `vacaciones-par`).
- **Selección de ciclo** (reutiliza `getCicloConDatos` de `catalogo.js`): ordenar `ciclosAcademicos` por identificador usando comparación numérica (`localeCompare(..., { numeric: true })`) y tomar el más reciente donde `tipoPeriodo` $\in$ `periodosCapturados`. Marcar `esHistorico = datoAnterior`.
- **Resolución de política (`PolicyRegistry`):** seleccionar la instancia de `SchedulePolicy` aplicable al contexto `(carreraIds, tipoPeriodo, cicloId)`.

### Capa 2: Construcción de Variables, Dominios y Transparencia de Candidatas

- **Filtrado de elegibilidad y trazabilidad:**
  - `curso.carreras` intersecta con `carreraIds`.
  - `seccion.ciclo === cicloId && seccion.tipoPeriodo === tipoPeriodo`.
  - `seccion.modalidad !== 'CERRADO'` (si es `CERRADO`, se registra en `descartadas` con motivo `CERRADO`).
  - **Datos que la plataforma no puede inferir automáticamente (`contextoUsuario`):**
    - `tiposOmitidosPorCurso`: permite indicar componentes que el estudiante no necesita cursar (por ejemplo, un `LABORATORIO` o `PRACTICA` ya ganado en un semestre anterior). Si no se especifica, el algoritmo asume por defecto que deben cursarse todos los `tipoSeccion` ofertados del curso.
    - `digitoCarne`, `esPrimerIngreso`, `esCierre`, `esRepitente`: si el usuario los declara, el parser de restricciones filtra con certeza; **si no los declara (`null`/`undefined`), el algoritmo NO descarta silenciosamente esas secciones**, sino que las conserva como candidatas y adjunta `advertenciasRestriccion` (ej. `"Requiere carné terminado en 1,3,5,7,9"` o `"Solo primer ingreso"`) para que el usuario decida.
    - `seccionesFijadas` / `seccionesExcluidas`: permiten al usuario fijar una opción específica o descartar manualmente opciones vistas en el catálogo de candidatas.
- **Parser de restricciones:**
  - Extraer cláusula `"SE PERMITEN ESTUDIANTES DE: ..."` y normalizar nombres del portal contra `catalogo.carreras[].nombre` (vía `claveNombre()` de `catalogo.js`) para compararlos con `carreraIds`.
  - Extraer terminación de carné (`"CARNE FINALIZADO EN: ..."`) y condiciones de perfil (`PRIMER INGRESO`, `CIERRE`, `REPITENTES`).
  - Si `restricciones === true` y `excluirRestringidas === true`, descartar; de lo contrario marcar `tieneRestriccionOpaca = true`.
- **Ventana horaria:** $\forall b \in \text{bloques}(o), \exists w \in \text{intervalosDeseados}$ tal que $b.\text{inicioMin} \ge w.\text{inicioMin} \land b.\text{finalMin} \le w.\text{finalMin}$ (en los días aplicables). Las secciones fuera de ventana se conservan en `descartadas` con motivo `fueraDeIntervalo`.
- **Normalización de votación independiente por `tipoSeccion` (Estimador Bayesiano):**

  $$\text{scoreVoto}(o) = \frac{R \cdot p + m \cdot C}{R + m}$$

  donde $R$ = votos totales (`total`), $p \in [0, 100]$ = porcentaje de recomendación (`pct_recomienda`), $C$ = media previa neutral (ej. $60$), $m$ = masa de confianza (ej. $5$). Para secciones sin votos ($R = 0$), $\text{scoreVoto}(o) = C$.
  - **Independencia Magistral vs. Laboratorio/Práctica:** La reputación de una `MAGISTRAL` y la de su `LABORATORIO` o `PRACTICA` deben ser **completamente independientes**, ya que pueden ser impartidos por un catedrático o auxiliar/tutor distinto aunque compartan letra de sección.
  - **Clave objetivo y migración en Supabase:** La clave de reputación es `curso_codigo|tipoSeccion|seccion` (requiere incorporar la columna `tipo_seccion` con default `'MAGISTRAL'` en `seccion_reviews`, actualizar la restricción `UNIQUE (curso_codigo, tipo_seccion, seccion, user_id)` y agrupar `seccion_reputation` por `(curso_codigo, tipo_seccion, seccion)`). Durante la transición antes de dicha migración, el *fallback* a la clave legada `curso_codigo|seccion` solo aplica a `MAGISTRAL`; `LABORATORIO`/`PRACTICA` nunca heredan votos de `MAGISTRAL` y usan el prior neutro $C$ hasta contar con votos propios.
- **Visibilidad de todas las opciones candidatas (`candidatosPorVariable`):**
  - El algoritmo siempre expone en `ScheduleResult.candidatosPorVariable` el universo completo de opciones por cada `(codigoCurso, tipoSeccion)`: las **elegibles** (con su `scoreVoto`, horarios, modalidad, docentes y advertencias de restricción) y las **descartadas** (con su razón exacta: `CERRADO`, `fueraDeIntervalo`, `restriccionCarrera`, `restriccionCarne`, `restriccionPerfil`, `excluidaPorUsuario`, `omitidoPorUsuario`).
  - Esto garantiza que la UI pueda mostrar al estudiante todas las secciones candidatas disponibles antes y después de optimizar, permitiéndole descubrir opciones filtradas, indicar laboratorios ya aprobados o fijar/descartar secciones concretas.

### Capa 3: Evaluación de Traslapes y Reglas Institucionales (Arquitectura Variable y Resiliente)

> **Principio de diseño:** Las reglas de traslapes, límites horarios y restricciones académicas **varían según la carrera y cambian por disposición institucional** (normativos de facultad, acuerdos de escuela, cambios de reglamento en vacaciones, etc.). Por ello, el motor CSP **nunca hardcodea** umbrales ni reglas de traslape; en su lugar delega toda validación a una **`SchedulePolicy` inyectable**, compartida como única fuente de verdad entre el motor de optimización, `ScheduleBuilder.jsx` (`src/modules/data/scraper.js`) y `plannerWarnings.js`.

#### 3.1 Jerarquía de resolución (`PolicyRegistry`)

La política efectiva se construye componiendo configuración por capas (de más general a más específica):

1. **Política base institucional** (reglamento general FIUSAC).
2. **Override por tipo de periodo** (`semestre` vs. `vacaciones`).
3. **Override por carrera** (ej. reglas específicas de una escuela o departamento, como exigir misma letra entre magistral y laboratorio, límites de horas distintos, o límites de traslapes propios).
4. **Override por vigencia / ciclo** (si la institución cambia el reglamento a partir de un ciclo dado).
5. **Override de usuario** (`admitirTraslapesPermitidos = false` endurece la política a cero traslapes).

#### 3.2 Configuración declarativa (`SchedulePolicyConfig`)

Los parámetros sujetos a cambio frecuente viven en un objeto de configuración puro (fácil de versionar y modificar sin tocar el solver):

```js
// Ejemplo de configuración base FIUSAC (default)
const FIUSAC_BASE_POLICY = {
  id: 'fiusac-default',
  version: '2026.1',
  diasActivos: ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo'],
  tiposExentosTraslape: ['LABORATORIO', 'PRACTICA'],
  tiposConLimiteDiario: ['MAGISTRAL', 'TRABAJO_DIRIGIDO', 'DIBUJO'],
  semestre: {
    maxMinutosTraslape: 50,
    maxCantidadTraslapesMenores: 1,
    maxMinutosDiarios: Infinity,
  },
  vacaciones: {
    maxMinutosTraslape: 0,
    maxCantidadTraslapesMenores: 0,
    maxMinutosDiarios: 240, // 4 horas
  },
  exigirMismaSeccionLab: false,
  permitirTraslapeMismoCurso: true,
};
```

#### 3.3 Pipeline de reglas componibles (`Rule[]`)

Para cambios que no sean solo numéricos (ej. nuevas reglas de traslado entre edificios, máximo de cursos por periodo, o compatibilidad entre carreras simultáneas), cada `SchedulePolicy` ejecuta una lista ordenada de reglas (`Rule`) sobre un estado propio (`PolicyState`):

- **`ZeroOverlapRule`** (activa cuando `admitirTraslapesPermitidos === false`): exige $\Delta = 0$ para todo par $(b_1, b_2)$.
- **`PairwiseOverlapRule`**: evalúa cada par $(b_1, b_2)$ en el mismo día con $\Delta = \min(b_1.\text{fin}, b_2.\text{fin}) - \max(b_1.\text{ini}, b_2.\text{ini}) > 0$ según `tiposExentosTraslape`, `maxMinutosTraslape` y `maxCantidadTraslapesMenores` de la política activa.
- **`DailyDurationLimitRule`**: verifica que $\forall d$, la suma de minutos de bloques en `tiposConLimiteDiario` no exceda `maxMinutosDiarios` (ej. `240` min en vacaciones).
- **Extensibilidad futura (sin modificar el solver):** cualquier regla nueva (ej. `BuildingTransitRule`, `LabSectionMatchRule`, `MaxCoursesPerPeriodRule`) solo implementa `{ code, checkIncremental, checkFull }` y se registra en la política correspondiente.

#### 3.4 Reglas vigentes por defecto (FIUSAC `v2026.1`)

| Contexto | Regla de Factibilidad por Defecto |
| :--- | :--- |
| `admitirTraslapesPermitidos = false` | $\Delta = 0$ para todo par $(b_1, b_2)$. |
| **Semestre** + `admitirTraslapesPermitidos = true` | Si $b_1 \in T_{\text{lab}} \lor b_2 \in T_{\text{lab}}$: permitido.<br>Si $b_1, b_2 \in T_{\text{no-lab}}$: rechazar si $\Delta > 50$ o si `traslapesNoLabMenores50 + nuevos > 1`. |
| **Vacaciones** (`esVacaciones = true`) | 1. Si $b_1, b_2 \in T_{\text{no-lab}}$: rechazar si $\Delta > 0$ (siempre).<br>2. $\forall d \in \text{diasActivos}$: `minutosNoLabPorDia[d] <= 240`.<br>3. Traslapes con $T_{\text{lab}}$ solo si `admitirTraslapesPermitidos = true`. |

*(Nota: Las utilidades de validación actuales en `src/modules/data/scraper.js` —`detectarConflictosSemestral`, `validarReglasVacaciones` y `validarHorarioCompleto`— deben delegar a `SchedulePolicy.evaluateFull()` para garantizar paridad total entre el armador manual, el planificador y el optimizador automático).*

### Capa 4: Estrategia de Búsqueda (CSP + Branch-and-Bound)

```mermaid
flowchart TD
    A["Inicio: Variables V[0..n-1]"] --> B["Ordenar dominio de cada V[i]\npor scoreVoto DESC"]
    B --> C["Ordenar V por |dominio| ASC\n(Heurística MRV)"]
    C --> D["Precalcular sufijo\nmaxVotoRestante[i]"]
    D --> E["backtrack(idx = 0)"]
    E --> F{"nodos > MAX_NODOS\nOR tiempo > MAX_MS?"}
    F -- Sí --> Z["Retornar Top-K\n(truncado = true)"]
    F -- No --> G{"|TopK| == K AND\nCotaSuperior(idx) <= min(TopK)?"}
    G -- Sí --> P["Podar rama"]
    G -- No --> H{"idx == n?"}
    H -- Sí --> I["Evaluar Score(H)\nActualizar Min-Heap Top-K"]
    H -- No --> J["Iterar o ∈ V[idx].dominio"]
    J --> K{"policy.canAssign(state, o)\ncompatible?"}
    K -- No --> J
    K -- Sí --> L["policy.apply(state, o)\nbacktrack(idx + 1)\npolicy.revert(state, o)"]
    L --> J
```

- **Función objetivo (términos normalizados a $[0, 1]$):**

  $$\text{Score}(H) = w_1 \cdot \bar{V}(H) - w_2 \cdot \hat{T}_{\text{permitidos}}(H) - w_3 \cdot \hat{M}_{\text{huecos}}(H) - w_4 \cdot \hat{D}_{\text{activos}}(H)$$

  donde $\bar{V}(H) = \frac{1}{n}\sum_{i=1}^{n}\frac{\text{scoreVoto}(o_i)}{100}$ y los términos de penalización están normalizados en $[0, 1]$ (y son $\ge 0$).
- **Admisibilidad de la cota superior (Branch-and-Bound):** dado que las penalizaciones de la política y los días activos son monótonamente no decrecientes y $\ge 0$, una cota superior admisible y ajustada en el nivel `idx` es:

  $$UB(\text{idx}) = w_1 \cdot \frac{\text{sumaVotos} + \text{maxVotoRestante}[\text{idx}]}{100 \cdot n} - \text{penalizacionMinimaAcumulada}(\text{idx})$$

- **Complejidad y acotamiento:** peor caso $O(\prod |D_i|)$ con poda temprana por MRV + $UB(\text{idx})$ + guardas deterministas (`MAX_NODOS` y presupuesto de tiempo `MAX_MS`) para ejecución no bloqueante en cliente (escalable a Web Worker si fuera necesario).

### Capa 5: Degradación y Diagnóstico

Si `soluciones.length === 0`:

- Registrar causa raíz por variable (`sinAperturaEnPeriodo`, `fueraDeIntervalo`, `restringidaPorCarreraOCarne`, `conflictoPolitica` con el `rule.code` específico que provocó el rechazo, ej. `TRASLAPE_EXCEDIDO`, `LIMITE_HORAS_DIARIAS`).
- Opcionalmente ejecutar una segunda pasada con opción centinela `SKIP` (penalización $-\infty_{\text{soft}}$) para devolver el subconjunto factible de cardinalidad máxima ($n - 1$).
- Mostrar siempre `candidatosPorVariable` junto al diagnóstico para que el usuario pueda inspeccionar qué secciones existen y ajustar su `contextoUsuario` (por ejemplo, omitir un laboratorio ya aprobado o relajar intervalos deseados).
