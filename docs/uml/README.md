# Documentación UML 2.5 — PEMTREE

Documentación arquitectónica y de comportamiento de **PEMTREE**, apegada a la especificación oficial **OMG UML 2.5** ([omg.org/spec/UML/2.5/](https://www.omg.org/spec/UML/2.5/)) y a la taxonomía de [uml-diagrams.org](https://www.uml-diagrams.org/).

Los diagramas cuya notación UML 2.5 requiere simbología específica (actores, elipses, cubos 3D, carpetas de paquetes, componentes, barras *fork/join*, rombos de decisión con guardas) se mantienen como **Draw.io XML nativo** en [`drawio/`](./drawio/). Los diagramas de clases, secuencia y máquinas de estado se mantienen en **Mermaid** dentro de [`mmd/`](./mmd/). Todos cuentan con su exportación en **PNG** dentro de [`png/`](./png/).

---

## Diagramas de Estructura (*Structure Diagrams*)

| Tipo UML 2.5 | Documento | Fuente | Imagen PNG | Alcance |
|---|---|---|---|---|
| **Component Diagram** | [02-componentes-y-despliegue.md](./02-componentes-y-despliegue.md) | [`02-componentes.drawio`](./drawio/02-componentes.drawio) | [`02-componentes.png`](./png/02-componentes.png) | SPA React, motor SVG imperativo, optimizador CSP, capa de datos y pipeline CLI |
| **Deployment Diagram** | [02-componentes-y-despliegue.md](./02-componentes-y-despliegue.md) | [`02-despliegue.drawio`](./drawio/02-despliegue.drawio) | [`02-despliegue.png`](./png/02-despliegue.png) | Nodos `«device»` y `«executionEnvironment»` (Navegador, Netlify, Supabase, Zanate, FIUSAC) |
| **Package Diagram** | [02-componentes-y-despliegue.md](./02-componentes-y-despliegue.md) | [`02-paquetes.drawio`](./drawio/02-paquetes.drawio) | [`02-paquetes.png`](./png/02-paquetes.png) | Organización y dependencias `«import»` entre paquetes de `pemtree-react/src/` |
| **Class Diagram** (Dominio) | [03-clases-dominio-y-bd.md](./03-clases-dominio-y-bd.md) | [`03-clases-dominio.mmd`](./mmd/03-clases-dominio.mmd) | [`03-clases-dominio.png`](./png/03-clases-dominio.png) | `NodoCurso`, `GraphManager`, `StorageManager` y esquema v4 de `catalogo.json` |
| **Class Diagram** (Supabase) | [03-clases-dominio-y-bd.md](./03-clases-dominio-y-bd.md) | [`03-clases-supabase.mmd`](./mmd/03-clases-supabase.mmd) | [`03-clases-supabase.png`](./png/03-clases-supabase.png) | Tablas y vistas en Supabase (`seccion_reviews`, `seccion_reputation`, `student_groups`, `v_public_posts`) |

---

## Diagramas de Comportamiento (*Behavior Diagrams*)

| Tipo UML 2.5 | Documento | Fuente | Imagen PNG | Alcance |
|---|---|---|---|---|
| **Use Case Diagram** | [01-casos-de-uso.md](./01-casos-de-uso.md) | [`01-casos-de-uso.drawio`](./drawio/01-casos-de-uso.drawio) | [`01-casos-de-uso.png`](./png/01-casos-de-uso.png) | Actores primarios/secundarios, generalización, límite del sistema y dependencias `«include»` |
| **Sequence Diagram** (Grafo) | [04-secuencias.md](./04-secuencias.md) | [`04-secuencia-carga-grafo.mmd`](./mmd/04-secuencia-carga-grafo.mmd) | [`04-secuencia-carga-grafo.png`](./png/04-secuencia-carga-grafo.png) | Carga de pensum desde catálogo, hidratación de progreso y render SVG |
| **Sequence Diagram** (Horarios) | [04-secuencias.md](./04-secuencias.md) | [`04-secuencia-horarios-optimos.mmd`](./mmd/04-secuencia-horarios-optimos.mmd) | [`04-secuencia-horarios-optimos.png`](./png/04-secuencia-horarios-optimos.png) | Generación de horarios óptimos en Web Worker (CSP + Branch-and-Bound) |
| **Sequence Diagram** (SSO) | [04-secuencias.md](./04-secuencias.md) | [`04-secuencia-sso-zanate.mmd`](./mmd/04-secuencia-sso-zanate.mmd) | [`04-secuencia-sso-zanate.png`](./png/04-secuencia-sso-zanate.png) | Flujo SSO con Zanate, validación `state` anti-CSRF y sesión Supabase |
| **Activity Diagram** (Pipeline) | [05-actividades-pipeline-y-planner.md](./05-actividades-pipeline-y-planner.md) | [`05-actividad-pipeline-catalogo.drawio`](./drawio/05-actividad-pipeline-catalogo.drawio) | [`05-actividad-pipeline-catalogo.png`](./png/05-actividad-pipeline-catalogo.png) | Flujo paralelo (*fork/join*) de scrapers, fuentes vacías y depuración de docentes |
| **Activity Diagram** (Planner) | [05-actividades-pipeline-y-planner.md](./05-actividades-pipeline-y-planner.md) | [`05-actividad-validacion-planner.drawio`](./drawio/05-actividad-validacion-planner.drawio) | [`05-actividad-validacion-planner.png`](./png/05-actividad-validacion-planner.png) | Validación de prerrequisitos, apertura, límite 4h/día en vacaciones y traslapes |
| **State Machine** (Curso) | [06-maquinas-de-estado.md](./06-maquinas-de-estado.md) | [`06-estado-nodo-curso.mmd`](./mmd/06-estado-nodo-curso.mmd) | [`06-estado-nodo-curso.png`](./png/06-estado-nodo-curso.png) | Estados de `NodoCurso` (`<<choice>>`) y estado compuesto `ModoCertificado` |
| **State Machine** (Docente) | [06-maquinas-de-estado.md](./06-maquinas-de-estado.md) | [`06-estado-docente.mmd`](./mmd/06-estado-docente.mmd) | [`06-estado-docente.png`](./png/06-estado-docente.png) | Ciclo de vida de docentes en `catalogo.json` (depuración tras 3 ciclos) |
| **State Machine** (Onboarding) | [06-maquinas-de-estado.md](./06-maquinas-de-estado.md) | [`06-estado-onboarding.mmd`](./mmd/06-estado-onboarding.mmd) | [`06-estado-onboarding.png`](./png/06-estado-onboarding.png) | Flujo de `OnboardingProvider` (`AnunciosPendientes` → `TutorialPantalla` → `CentroDeAyuda`) |
