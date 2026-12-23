# 03 — Diagramas de Clases: Dominio y Base de Datos (*Class Diagrams*, OMG UML 2.5 §9 / §11)

Representa el modelo estático de objetos del dominio académico/grafo y el esquema relacional consumido desde Supabase, con estereotipos (`<<entity>>`, `<<controller>>`, `<<service>>`), visibilidad (`+`/`-`), tipos de retorno y multiplicidades en ambos extremos.

---

## 1. Dominio Académico, Grafo y Catálogo v4

> Fuente Mermaid: [`03-clases-dominio.mmd`](./mmd/03-clases-dominio.mmd) · Imagen: [`03-clases-dominio.png`](./png/03-clases-dominio.png)

![Diagrama de Clases del Dominio](./png/03-clases-dominio.png)

```mermaid
classDiagram
    class NodoCurso {
        <<entity>>
        +number id
        +string codigo
        +string nombre
        +number creditos
        +boolean obligatorio
        +number semestre
        +number[] prerequisitos
        +number[] posrequisitos
        +boolean completado
        +boolean cursando
        +boolean disponible
        +boolean enRutaCritica
    }

    class GraphManager {
        <<controller>>
        +NodoCurso[] cursos
        +Map cursoMap
        +string currentLayout
        +boolean showCriticalPath
        +init() void
        +updateCursos(cursos, map) void
        +render(container) void
    }

    class LayoutCalculator {
        <<service>>
        +calculate(cursos, layout) Map
    }

    class NodeRenderer {
        <<service>>
        +renderNode(curso, dims) SVGElement
    }

    class EdgeRenderer {
        <<service>>
        +renderEdges(cursos, pos) void
    }

    class CriticalPathAnalyzer {
        <<service>>
        +calcularRutasCriticas(eq) Array
        +setRutaActiva(index) void
    }

    class StorageManager {
        <<service>>
        -string _baseKey
        +string storageKey
        +guardarProgreso(cursos) void
        +cargarProgreso(cursos, map) void
        +actualizarDisponibilidad(cursos, map) void
    }

    class Catalogo {
        <<entity>>
        +string schemaVersion
        +CicloAcademico[] ciclosAcademicos
        +Carrera[] carreras
        +Pensum[] pensums
        +Map~string,Curso~ cursos
        +Map~string,Docente~ docentes
    }

    class CicloAcademico {
        <<entity>>
        +string id
        +string lastRun
    }

    class Carrera {
        <<entity>>
        +string id
        +string nombre
        +object colores
        +string[] pensums
    }

    class Pensum {
        <<entity>>
        +string file
        +string name
        +string cohort
        +string vigencia
    }

    class Curso {
        <<entity>>
        +string codigo
        +string nombre
        +string claveNombre
        +number creditos
        +boolean enPensum
        +boolean vistoEnHorarios
        +Seccion[] secciones
    }

    class Seccion {
        <<entity>>
        +string seccion
        +string tipoSeccion
        +string ciclo
        +string tipoPeriodo
        +string inicio
        +string final
        +string[] dias
        +string catedraticoId
        +string auxiliarId
    }

    class Docente {
        <<entity>>
        +string id
        +string nombre
        +string rol
        +boolean activo
        +string ultimoCicloVisto
    }

    class PolicyRegistry {
        <<service>>
        +resolvePolicy(opts) SchedulePolicy
    }

    GraphManager "1" --> "1" LayoutCalculator
    GraphManager "1" --> "1" NodeRenderer
    GraphManager "1" --> "1" EdgeRenderer
    GraphManager "1" --> "1" CriticalPathAnalyzer
    GraphManager "1" --> "0..1" StorageManager
    GraphManager "1" o-- "*" NodoCurso
    Catalogo "1" *-- "*" CicloAcademico
    Catalogo "1" *-- "*" Carrera
    Catalogo "1" *-- "*" Pensum
    Catalogo "1" *-- "*" Curso
    Catalogo "1" *-- "*" Docente
    Curso "1" *-- "*" Seccion
    Seccion "*" --> "0..1" Docente : catedraticoId / auxiliarId
```

---

## 2. Modelo de Datos en Supabase

> Fuente Mermaid: [`03-clases-supabase.mmd`](./mmd/03-clases-supabase.mmd) · Imagen: [`03-clases-supabase.png`](./png/03-clases-supabase.png)

![Diagrama de Modelo Supabase](./png/03-clases-supabase.png)

```mermaid
classDiagram
    class auth_users {
        <<external>>
        +uuid id PK
        +string email
    }

    class seccion_reviews {
        <<table / RLS>>
        +uuid id PK
        +text curso_codigo
        +text tipo_seccion
        +text seccion
        +uuid user_id FK
        +boolean recomienda
        +timestamptz created_at
        +timestamptz updated_at
    }

    class seccion_reputation {
        <<view / security_invoker>>
        +text curso_codigo
        +text tipo_seccion
        +text seccion
        +bigint total
        +bigint recomendados
        +numeric pct_recomienda
    }

    class student_groups {
        <<table / read-only>>
        +uuid id PK
        +text title
        +text carrera
        +text curso
        +text section
        +text link
        +text platform
        +int upvotes
        +int moderation_status
    }

    class v_public_posts {
        <<view / read-only>>
        +uuid id
        +text title
        +text content
        +text carrera
        +int score
        +int comment_count
        +int moderation_status
    }

    auth_users "1" --> "0..*" seccion_reviews : user_id
    seccion_reputation ..> seccion_reviews : derive
```
