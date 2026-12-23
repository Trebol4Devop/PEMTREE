# 02 — Diagramas de Componentes, Despliegue y Paquetes (OMG UML 2.5 §11.6, §12, §19)

Vista estructural de **PEMTREE** en tres niveles de abstracción UML 2.5 usando notación nativa en Draw.io.

---

## 1. Diagrama de Componentes (*Component Diagram*, §11.6)

Muestra la separación entre la SPA React (`pemtree-react/src`), el motor imperativo SVG (`modules/graph`), el optimizador CSP en Web Worker (`modules/schedule`), la capa de datos (`modules/data` + `StorageManager`), las integraciones (`src/lib/`) y el pipeline offline (`scraper-*.mjs`), con dependencias `«use»` / `«read»` / `«write»` y artefactos de datos.

> Fuente Draw.io: [`02-componentes.drawio`](./drawio/02-componentes.drawio) · Imagen: [`02-componentes.png`](./png/02-componentes.png)

![Diagrama de Componentes](./png/02-componentes.png)

---

## 2. Diagrama de Despliegue (*Deployment Diagram*, §19)

Ubica los artefactos (`«artifact»`) en sus nodos físicos y entornos de ejecución (`«device»` y `«executionEnvironment»`), conectados mediante rutas de comunicación (*Communication Paths*) etiquetadas con protocolos.

> Fuente Draw.io: [`02-despliegue.drawio`](./drawio/02-despliegue.drawio) · Imagen: [`02-despliegue.png`](./png/02-despliegue.png)

![Diagrama de Despliegue](./png/02-despliegue.png)

---

## 3. Diagrama de Paquetes (*Package Diagram*, §12)

Dependencias `«import»` entre los paquetes de `pemtree-react/src/`, evidenciando que la capa de dominio (`modules/`) no depende de los paquetes de presentación (`pages/` ni `components/`).

> Fuente Draw.io: [`02-paquetes.drawio`](./drawio/02-paquetes.drawio) · Imagen: [`02-paquetes.png`](./png/02-paquetes.png)

![Diagrama de Paquetes](./png/02-paquetes.png)
