# 06 — Diagramas de Máquina de Estados (*State Machine Diagrams*, OMG UML 2.5 §14)

Modelan los ciclos de vida discretos con transiciones `evento [guarda] / acción`, pseudoestados `«choice»` y estados compuestos con comportamientos `entry` / `exit`.

---

## 1. Estados de `NodoCurso` y `ModoCertificado`

> Fuente Mermaid: [`06-estado-nodo-curso.mmd`](./mmd/06-estado-nodo-curso.mmd) · Imagen: [`06-estado-nodo-curso.png`](./png/06-estado-nodo-curso.png)

![Máquina de Estados de NodoCurso](./png/06-estado-nodo-curso.png)

```mermaid
stateDiagram-v2
    state initChoice <<choice>>
    [*] --> initChoice : inicializarNodo()
    initChoice --> Disponible : [sin prerrequisitos]
    initChoice --> Bloqueado : [con prerrequisitos]

    Bloqueado --> Disponible : actualizarDisponibilidad [prerrequisitos completos]
    Disponible --> Bloqueado : actualizarDisponibilidad [prerrequisito incompleto]
    Disponible --> Cursando : toggleCursando()
    Cursando --> Disponible : toggleCursando()
    Disponible --> Completado : toggleCompletado()
    Cursando --> Completado : toggleCompletado()
    Completado --> Disponible : toggleCompletado()

    state "ModoCertificado" as Cert {
        [*] --> CargadoDesdeCertificado : entry / cargarCertificado()
        CargadoDesdeCertificado --> [*] : exit / limpiarCertificado()
    }
```

---

## 2. Ciclo de Vida de Docente en `catalogo.json`

> Fuente Mermaid: [`06-estado-docente.mmd`](./mmd/06-estado-docente.mmd) · Imagen: [`06-estado-docente.png`](./png/06-estado-docente.png)

![Máquina de Estados de Docente](./png/06-estado-docente.png)

```mermaid
stateDiagram-v2
    [*] --> Activo : detectarEnHorarios()
    Activo --> Ausente : cicloProcesado [ausente]
    Ausente --> Activo : detectarEnHorarios()
    Ausente --> Inactivo : cicloProcesado [ausente >= 3] / activo = false
    Inactivo --> Activo : detectarEnHorarios() / activo = true
```

---

## 3. Flujo de Onboarding (`OnboardingProvider`)

> Fuente Mermaid: [`06-estado-onboarding.mmd`](./mmd/06-estado-onboarding.mmd) · Imagen: [`06-estado-onboarding.png`](./png/06-estado-onboarding.png)

![Máquina de Estados de Onboarding](./png/06-estado-onboarding.png)

```mermaid
stateDiagram-v2
    direction LR
    state checkAnuncios <<choice>>
    [*] --> checkAnuncios : montarOnboarding()
    checkAnuncios --> AnunciosPendientes : [sin visto]
    checkAnuncios --> TutorialPantalla : [con visto]

    AnunciosPendientes --> TutorialPantalla : cerrarAnuncios()
    TutorialPantalla --> Completado : finalizarTutorial()
    Completado --> CentroDeAyuda : clicHelpButton()
    CentroDeAyuda --> Completado : cerrarHelpModal()
```
