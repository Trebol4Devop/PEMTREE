# 04 — Diagramas de Secuencia (*Sequence Diagrams*, OMG UML 2.5 §17)

Documentan los tres flujos de interacción cronológica más críticos de **PEMTREE**, con líneas de vida `instancia : Tipo`, especificaciones de ejecución (barras de activación), retornos punteados y fragmentos combinados `alt`/`else`.

---

## 1. Carga de Pensum, Hidratación de Progreso y Renderizado del Grafo

> Fuente Mermaid: [`04-secuencia-carga-grafo.mmd`](./mmd/04-secuencia-carga-grafo.mmd) · Imagen: [`04-secuencia-carga-grafo.png`](./png/04-secuencia-carga-grafo.png)

![Secuencia de Carga del Grafo](./png/04-secuencia-carga-grafo.png)

```mermaid
sequenceDiagram
    actor User as : Estudiante
    participant Vis as vis : Visualizer
    participant Cur as cur : cursos.js
    participant Cat as cat : catalogo.js
    participant Imp as imp : importFromJSON
    participant Sto as sto : StorageManager
    participant GM as gm : GraphManager

    User->>+Vis: abrir /visualizador o cambiar pensum
    Vis->>+Cur: loadPensum(pensumFile)
    Cur->>+Cat: cargarCatalogoPensums() / cargarCatalogo()
    Cat-->>-Cur: catalogo
    Cur->>+Imp: construirCursosDesdeCatalogo(catalogo, pensumFile)
    Imp-->>-Cur: { cursos, cursoMap }
    Cur->>Cur: applyPensumColors() + emit "pemtree-pensum-ready"
    Cur-->>-Vis: cursos[]
    Vis->>+Sto: cargarProgreso(cursos, cursoMap)
    Sto->>Sto: actualizarDisponibilidad()
    Sto-->>-Vis: estado hidratado
    Vis->>+GM: updateCursos(cursos, cursoMap)
    GM->>GM: init() + criticalPathAnalyzer + layoutCalculator
    GM-->>-Vis: SVG renderizado
    deactivate Vis
```

---

## 2. Generación de Horarios Óptimos (Web Worker + CSP)

> Fuente Mermaid: [`04-secuencia-horarios-optimos.mmd`](./mmd/04-secuencia-horarios-optimos.mmd) · Imagen: [`04-secuencia-horarios-optimos.png`](./png/04-secuencia-horarios-optimos.png)

![Secuencia de Horarios Óptimos](./png/04-secuencia-horarios-optimos.png)

```mermaid
sequenceDiagram
    actor User as : Estudiante
    participant Modal as modal : OptimalScheduleModal
    participant Cat as cat : catalogo.js
    participant Supa as supa : Supabase
    participant API as api : schedule/index.js
    participant W as worker : solver.worker.js
    participant Core as core : Solver + Policy + Rules

    User->>+Modal: solicitar horarios optimos
    Modal->>+Cat: cargarReputacion()
    Cat->>+Supa: SELECT seccion_reputation
    Supa-->>-Cat: votosPorSeccion
    Cat-->>-Modal: Map reputacion
    Modal->>+API: generarHorariosOptimosAsync(request)
    API->>+W: postMessage(request)
    W->>+Core: resolvePolicy() + evaluarReglasAcademicas()
    Core->>Core: construirDominios()
    alt [excedeCreditos == true]
        Core-->>W: soluciones=[], causa="excedeCreditosPromedio"
    else [excedeCreditos == false]
        Core->>Core: resolverCSP() (Branch-and-Bound, topK)
        Core-->>-W: soluciones[], mejorParcial, excluidos, diagnostico
    end
    W-->>-API: postMessage(result)
    API-->>-Modal: resultados
    deactivate Modal
```

---

## 3. Autenticación SSO con Zanate (`communityAuth.js`)

> Fuente Mermaid: [`04-secuencia-sso-zanate.mmd`](./mmd/04-secuencia-sso-zanate.mmd) · Imagen: [`04-secuencia-sso-zanate.png`](./png/04-secuencia-sso-zanate.png)

![Secuencia SSO Zanate](./png/04-secuencia-sso-zanate.png)

```mermaid
sequenceDiagram
    actor User as : Estudiante
    participant Modal as modal : AuthModal
    participant Auth as auth : communityAuth.js
    participant Sess as sess : sessionStorage
    participant Zanate as z : Zanate SSO
    participant CB as cb : AuthCallback
    participant Supa as supa : Supabase Auth

    User->>+Modal: clic en "Iniciar sesion con Zanate"
    Modal->>+Auth: initiateCommunityLogin(returnTo)
    Auth->>Auth: generar state criptografico
    Auth->>+Sess: setItem(state, returnTo)
    Sess-->>-Auth: ok
    Auth-->>-Modal: redirect /auth/authorize?client_id=pemtree&state=...
    deactivate Modal

    User->>+Zanate: autenticacion y consentimiento
    Zanate->>+CB: redirect /auth/callback?code=...&state=...
    deactivate Zanate
    CB->>+Auth: handleCommunityAuthCallback()
    Auth->>+Sess: getItem/removeItem(pemtree_auth_state)
    Sess-->>-Auth: savedState
    alt [state != savedState o ausente]
        Auth-->>CB: throw "State mismatch"
    else [state == savedState]
        Auth->>+Supa: exchangeCodeForSession(code)
        Supa-->>-Auth: session
        Auth->>Auth: history.replaceState()
        Auth-->>-CB: { session, returnTo }
        CB-->>-User: navigate(returnTo)
    end
```
