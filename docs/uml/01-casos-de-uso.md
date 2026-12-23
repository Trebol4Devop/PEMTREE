# 01 — Diagrama de Casos de Uso (*Use Case Diagram*, OMG UML 2.5 §18)

Modela las capacidades de **PEMTREE** desde la perspectiva de sus actores externos:
- **Estudiante Anónimo** y **Estudiante Autenticado** (relacionados mediante **generalización** UML).
- **Mantenedor / CLI**: ejecuta el pipeline de actualización del catálogo.
- **Actores secundarios** (`«actor» Zanate SSO` y `«actor» Portal FIUSAC` según §18.1.4 para sistemas externos), conectados mediante asociaciones sólidas sin flecha.
- **Relaciones `«include»`**: modeladas exclusivamente entre casos de uso (nunca hacia actores).

> Fuente Draw.io: [`01-casos-de-uso.drawio`](./drawio/01-casos-de-uso.drawio) · Imagen: [`01-casos-de-uso.png`](./png/01-casos-de-uso.png)

![Diagrama de Casos de Uso](./png/01-casos-de-uso.png)
