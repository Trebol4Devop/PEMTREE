import { LayoutCalculator } from './LayoutCalculator.js';
import { NodeRenderer } from './NodeRenderer.js';
import { EdgeRenderer } from './EdgeRenderer.js';
import { CriticalPathAnalyzer } from './CriticalPathAnalyzer.js';

const ORDINAL_SEMESTERS = [
    '',
    'PRIMER',
    'SEGUNDO',
    'TERCER',
    'CUARTO',
    'QUINTO',
    'SEXTO',
    'SÉPTIMO',
    'OCTAVO',
    'NOVENO',
    'DÉCIMO',
    'UNDÉCIMO',
    'DUODÉCIMO',
];

export class GraphManager {
    constructor(cursos, cursoMap) {
        this.cursos = cursos;
        this.cursoMap = cursoMap;
        this.selectedNode = null;
        this.showOptional = true;
        this.currentLayout = 'horizontal';
        this.viewMode = 'semester';
        this.showCriticalPath = false;
        this.hidePathLines = false;
        this.temaOscuro = false;
        this.idiomaEquivalencia = false;
        this.activePathIndex = 0;
        this.editMode = false;
        this.persistEdits = true;

        // Tracking de elementos DOM para mutación selectiva
        this.nodeElements = new Map();
        this.edgeElements = new Map();
        this.needsFullRebuild = true;

        // Componentes
        this.layoutCalculator = new LayoutCalculator(cursos, cursoMap);
        this.nodeRenderer = new NodeRenderer();
        this.edgeRenderer = new EdgeRenderer();
        this.criticalPathAnalyzer = new CriticalPathAnalyzer(cursos, cursoMap);

        // Managers que se asignan después
        this.storageManager = null;
        this.infoCardManager = null;
        this.onCreditsChange = null;

        // Inicializar análisis
        this.init();
    }

    init() {
        this.cursos.forEach(curso => curso.posrequisitos = []);
        this.cursos.forEach(curso => {
            curso.prerequisitos.forEach(prereqId => {
                const prereq = this.cursoMap.get(prereqId);
                if (prereq && !prereq.posrequisitos.includes(curso.id)) {
                    prereq.posrequisitos.push(curso.id);
                }
            });
        });
        this.criticalPathAnalyzer.calcularRutasCriticas(this.idiomaEquivalencia);
        this.criticalPathAnalyzer.setRutaActiva(this.activePathIndex);
    }

    updateCursos(nuevosCursos, nuevoMapa) {
        this.cursos = nuevosCursos;
        this.cursoMap = nuevoMapa;
        this.layoutCalculator = new LayoutCalculator(this.cursos, this.cursoMap);
        this.criticalPathAnalyzer = new CriticalPathAnalyzer(this.cursos, this.cursoMap);
        this.selectedNode = null;
        this.nodeElements.clear();
        this.edgeElements.clear();
        this.needsFullRebuild = true;
        this.init();
    }

    async dibujarGrafo() {
        const graphGroup = document.getElementById('grafica-group');
        if (!graphGroup) return;

        if (this.needsFullRebuild) {
            this.layoutCalculator.calcularLayout(
                this.showOptional,
                this.currentLayout,
                this.viewMode
            );
            graphGroup.replaceChildren();
            this.nodeElements.clear();
            this.edgeElements.clear();

            await this._fullRebuild(graphGroup);
            this.needsFullRebuild = false;
            this.ajustarTamanioSVG();
        } else {
            this._updateVisualState();
        }
    }

    async _fullRebuild(graphGroup) {
        const visibleCursos = this.cursos.filter(c => this.showOptional || c.obligatorio);

        if (this.viewMode === 'semester') {
            this._dibujarEncabezadosSemestre(graphGroup, visibleCursos);
        }

        const edgesFragment = document.createDocumentFragment();
        const nodesFragment = document.createDocumentFragment();

        visibleCursos.forEach(curso => {
            curso.posrequisitos.forEach(posreqId => {
                const posreq = this.cursoMap.get(posreqId);
                if (!posreq || (!this.showOptional && !posreq.obligatorio)) return;

                const path = this.edgeRenderer.dibujarArista(
                    edgesFragment, curso, posreq, this.currentLayout,
                    this.selectedNode, this.showCriticalPath, this.temaOscuro, this.hidePathLines
                );
                this.edgeElements.set(path, `${curso.id}->${posreqId}`);
            });
        });

        const nodePromises = visibleCursos.map(curso =>
            this.nodeRenderer.dibujarNodo(
                nodesFragment, curso, this.showCriticalPath, this.temaOscuro,
                (c) => this.onNodeClick(c),
                (c) => this.onNodeDoubleClick(c),
                (c) => this.onNodeLongPress(c),
                this.selectedNode
            ).then(group => {
                this.nodeElements.set(curso.id, group);
            })
        );

        await Promise.all(nodePromises);

        graphGroup.appendChild(edgesFragment);
        graphGroup.appendChild(nodesFragment);

        // Construir índice reverso: key -> path element
        this._edgeKeyToPath = new Map();
        this.edgeElements.forEach((key, path) => {
            this._edgeKeyToPath.set(key, path);
        });
    }

    _dibujarEncabezadosSemestre(graphGroup, visibleCursos) {
        const dims = this.layoutCalculator.getNodeDimensions();
        const nodeWidth = dims.width;
        const nodeHeight = dims.height;
        const isVertical = this.currentLayout === 'vertical';
        const semestres = new Map();

        visibleCursos.forEach(curso => {
            const sem = curso.semestre;
            if (!semestres.has(sem)) semestres.set(sem, []);
            semestres.get(sem).push(curso);
        });

        Array.from(semestres.entries()).sort(([a], [b]) => a - b).forEach(([sem, cursos]) => {
            let minX = Infinity;
            let maxX = -Infinity;
            let minY = Infinity;
            let maxY = -Infinity;
            let totalCreditos = 0;

            cursos.forEach(curso => {
                minX = Math.min(minX, curso.x);
                maxX = Math.max(maxX, curso.x + nodeWidth);
                minY = Math.min(minY, curso.y);
                maxY = Math.max(maxY, curso.y + nodeHeight);
                totalCreditos += Number(curso.creditos) || 0;
            });

            const SVG_NS = 'http://www.w3.org/2000/svg';
            const headerWidth = isVertical ? 176 : Math.max(nodeWidth, 176);
            const headerHeight = 58;
            const headerX = isVertical
                ? minX - headerWidth - 18
                : minX + (maxX - minX) / 2 - headerWidth / 2;
            const headerY = isVertical
                ? minY + (maxY - minY) / 2 - headerHeight / 2
                : minY - headerHeight - 14;

            const group = document.createElementNS(SVG_NS, 'g');
            group.setAttribute('class', 'semester-header');

            const cornerSize = 30;
            const cornerRadius = 6;
            const corner = document.createElementNS(SVG_NS, 'path');
            corner.setAttribute('class', 'semester-header-corner');
            corner.setAttribute(
                'd',
                `M ${headerX} ${headerY + cornerRadius} ` +
                `A ${cornerRadius} ${cornerRadius} 0 0 1 ${headerX + cornerRadius} ${headerY} ` +
                `L ${headerX + cornerSize} ${headerY} ` +
                `L ${headerX} ${headerY + cornerSize} Z`
            );

            const numText = document.createElementNS(SVG_NS, 'text');
            numText.setAttribute('class', 'semester-header-number');
            numText.setAttribute('x', (headerX + (sem >= 10 ? 34 : 28)).toString());
            numText.setAttribute('y', (headerY + 50).toString());
            numText.setAttribute('text-anchor', 'middle');
            numText.textContent = String(sem);

            const contentX = headerX + (sem >= 10 ? 66 : 52);
            const ordinal = ORDINAL_SEMESTERS[sem] || `${sem}.º`;

            const line1 = document.createElementNS(SVG_NS, 'text');
            line1.setAttribute('class', 'semester-label');
            line1.setAttribute('x', contentX.toString());
            line1.setAttribute('y', (headerY + 23).toString());
            line1.setAttribute('text-anchor', 'start');
            line1.textContent = ordinal;

            const line2 = document.createElementNS(SVG_NS, 'text');
            line2.setAttribute('class', 'semester-label');
            line2.setAttribute('x', contentX.toString());
            line2.setAttribute('y', (headerY + 36).toString());
            line2.setAttribute('text-anchor', 'start');
            line2.textContent = 'SEMESTRE';

            const credits = document.createElementNS(SVG_NS, 'text');
            credits.setAttribute('class', 'semester-sublabel');
            credits.setAttribute('x', (headerX + headerWidth).toString());
            credits.setAttribute('y', (headerY + 23).toString());
            credits.setAttribute('text-anchor', 'end');
            credits.textContent = `${totalCreditos} cr`;

            const divider = document.createElementNS(SVG_NS, 'rect');
            divider.setAttribute('class', 'semester-header-divider');
            divider.setAttribute('x', contentX.toString());
            divider.setAttribute('y', (headerY + 46).toString());
            divider.setAttribute('width', Math.max(headerWidth - (contentX - headerX), 40).toString());
            divider.setAttribute('height', '2');
            divider.setAttribute('rx', '1');

            group.appendChild(corner);
            group.appendChild(numText);
            group.appendChild(line1);
            group.appendChild(line2);
            group.appendChild(credits);
            group.appendChild(divider);
            graphGroup.appendChild(group);
        });
    }

    _updateVisualState() {
        const visibleCursos = this.cursos.filter(c => this.showOptional || c.obligatorio);

        visibleCursos.forEach(curso => {
            const group = this.nodeElements.get(curso.id);
            if (group) {
                this.nodeRenderer.actualizarNodo(
                    group, curso, this.showCriticalPath, this.temaOscuro, this.selectedNode
                );
            }

            curso.posrequisitos.forEach(posreqId => {
                const posreq = this.cursoMap.get(posreqId);
                if (!posreq || (!this.showOptional && !posreq.obligatorio)) return;
                const key = `${curso.id}->${posreqId}`;
                const path = this._edgeKeyToPath.get(key);
                if (path) {
                    this.edgeRenderer.actualizarArista(
                        path, curso, posreq, this.selectedNode,
                        this.showCriticalPath, this.temaOscuro, this.hidePathLines
                    );
                }
            });
        });
    }

    seleccionarNodo(curso) {
        if (this.selectedNode && this.selectedNode.id === curso.id) {
            this.desseleccionarNodo();
            if (this.infoCardManager) {
                this.infoCardManager.ocultar?.();
            }
            return null;
        }

        if (this.selectedNode) {
            this.selectedNode.selected = false;
        }

        curso.selected = true;
        this.selectedNode = curso;

        this.cursos.forEach(c => c.highlighted = false);

        const ruta = this.encontrarRutaHastaCurso(curso);
        ruta.forEach(id => {
            const c = this.cursoMap.get(id);
            if (c) c.highlighted = true;
        });

        // También resaltar los posrequisitos (cursos que dependen de este)
        this.cursos.forEach(c => {
            if (c.prerequisitos.includes(curso.id)) {
                c.highlighted = true;
            }
        });

        this.dibujarGrafo();

        return curso;
    }

    encontrarRutaHastaCurso(cursoObjetivo) {
        const visitados = new Set();
        const ruta = new Set();

        const buscarPrerequisitos = (curso) => {
            if (visitados.has(curso.id)) return;
            visitados.add(curso.id);
            ruta.add(curso.id);

            curso.prerequisitos.forEach(prereqId => {
                const prereq = this.cursoMap.get(prereqId);
                if (prereq) {
                    buscarPrerequisitos(prereq);
                }
            });
        };

        buscarPrerequisitos(cursoObjetivo);
        return ruta;
    }

    onNodeClick(curso) {
        if (this.editMode) {
            return this._cycleCursoEstado(curso);
        }
        return this.seleccionarNodo(curso);
    }

    onNodeLongPress(curso) {
        if (this.selectedNode && this.selectedNode.id === curso.id) {
            if (this.infoCardManager) {
                this.infoCardManager.mostrar(curso);
            }
            return curso;
        }
        const result = this.seleccionarNodo(curso);
        if (result && this.infoCardManager) {
            this.infoCardManager.mostrar(curso);
        }
        return result;
    }

    async onNodeDoubleClick(curso) {
        return this._cycleCursoEstado(curso);
    }

    async _cycleCursoEstado(curso) {
        if (typeof this.canEditCurso === 'function' && !this.canEditCurso(curso)) return;
        if (this.storageManager) {
            await this.storageManager.cycleEstado(curso.id, this, this.infoCardManager, {
                persist: this.persistEdits
            });
            if (this.onCreditsChange) this.onCreditsChange();
        } else {
            if (!curso.completado && !curso.cursando) {
                curso.completado = true;
            } else if (curso.completado) {
                curso.completado = false;
                curso.cursando = true;
            } else {
                curso.cursando = false;
            }
            await this.dibujarGrafo();
            if (this.onCreditsChange) this.onCreditsChange();
        }

        if (window.innerWidth <= 768 && this.infoCardManager) {
            this.infoCardManager.ocultar?.();
        }
    }

    desseleccionarNodo() {
        if (this.selectedNode) {
            this.selectedNode.selected = false;
            this.selectedNode = null;
            this.cursos.forEach(c => c.highlighted = false);
            this.dibujarGrafo();
        }
        const infoCard = document.getElementById('infoCard');
        if (infoCard) infoCard.classList.add('hidden');
    }

    ajustarTamanioSVG() {
        const svg = document.getElementById('svg-grafica');
        if (!svg) return;

        let maxX = 0, maxY = 0;
        this.cursos.forEach(c => {
            if (!this.showOptional && !c.obligatorio) return;
            const dims = this.layoutCalculator.getNodeDimensions();
            maxX = Math.max(maxX, c.x + dims.width);
            maxY = Math.max(maxY, c.y + dims.height);
        });

        svg.setAttribute("width", `${Math.max(maxX + 100, 2000)}px`);
        svg.setAttribute("height", `${Math.max(maxY + 100, 2000)}px`);
    }

    setShowOptional(value) {
        this.showOptional = value;
        this.needsFullRebuild = true;
        this.dibujarGrafo();
    }

    setEditMode(value) {
        this.editMode = Boolean(value);
        if (this.nodeRenderer) {
            this.nodeRenderer.editMode = this.editMode;
        }
    }

    setCurrentLayout(layout) {
        this.currentLayout = layout;
        this.needsFullRebuild = true;
        this.dibujarGrafo();
    }

    setViewMode(mode) {
        this.viewMode = mode;
        this.needsFullRebuild = true;
        this.dibujarGrafo();
    }

    setShowCriticalPath(value) {
        this.showCriticalPath = value;
        this.dibujarGrafo();
    }

    setIdiomaEquivalencia(value) {
        this.idiomaEquivalencia = value;
        this.criticalPathAnalyzer.calcularRutasCriticas(value);
        this.criticalPathAnalyzer.setRutaActiva(this.activePathIndex);
        this.dibujarGrafo();
    }

    setRutaActiva(index) {
        this.activePathIndex = index;
        this.criticalPathAnalyzer.setRutaActiva(index);
        this.dibujarGrafo();
    }

    setHidePathLines(value) {
        this.hidePathLines = value;
        this.dibujarGrafo();
    }

    getRutas() {
        return this.criticalPathAnalyzer.rutas;
    }

    getRutaActiva() {
        return this.criticalPathAnalyzer.getRutaActiva();
    }

    setTemaOscuro(value) {
        this.temaOscuro = value;
        this.dibujarGrafo();
    }

    getSelectedNode() {
        return this.selectedNode;
    }
}
