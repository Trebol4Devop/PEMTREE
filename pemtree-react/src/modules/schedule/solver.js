/**
 * @fileoverview Motor CSP + Branch-and-Bound para generación de horarios óptimos Top-K.
 */

const MAX_NODOS = 50000;
const MAX_MS = 2500;

const PESOS_OBJETIVO = {
    wVoto: 0.55,
    wTraslape: 0.20,
    wHuecos: 0.15,
    wDias: 0.10,
};

function calcularMetricasDeEstado(state, asignacion) {
    let horasMuertasMin = 0;
    let diasActivos = 0;

    for (let d = 0; d < 7; d++) {
        const blocks = state.ocupacionPorDia[d];
        if (!blocks || blocks.length === 0) continue;
        diasActivos++;
        if (blocks.length < 2) continue;

        const sorted = blocks.slice().sort((a, b) => a.inicioMin - b.inicioMin);
        let maxFin = sorted[0].finalMin;
        for (let i = 1; i < sorted.length; i++) {
            if (sorted[i].inicioMin > maxFin) {
                horasMuertasMin += (sorted[i].inicioMin - maxFin);
            }
            if (sorted[i].finalMin > maxFin) {
                maxFin = sorted[i].finalMin;
            }
        }
    }

    const n = Math.max(1, asignacion.length);
    const sumaVotos = asignacion.reduce((acc, o) => acc + o.scoreVoto, 0);
    const vBar = sumaVotos / (100 * n);
    const traslapesTotales = state.traslapesPermitidos + state.traslapesMenoresNoLab;
    const tNorm = Math.min(1, traslapesTotales / n);
    const hNorm = Math.min(1, horasMuertasMin / (n * 180));
    const dNorm = diasActivos / 7;

    const score =
        PESOS_OBJETIVO.wVoto * vBar -
        PESOS_OBJETIVO.wTraslape * tNorm -
        PESOS_OBJETIVO.wHuecos * hNorm -
        PESOS_OBJETIVO.wDias * dNorm;

    const conVotos = asignacion.filter(o => o.totalVotos > 0 && o.pctRecomienda != null);
    const reputacionPromedio = conVotos.length > 0
        ? Math.round(conVotos.reduce((acc, o) => acc + o.pctRecomienda, 0) / conVotos.length)
        : null;

    const advertenciasSet = new Set();
    for (const o of asignacion) {
        for (const a of o.advertenciasRestriccion || []) {
            advertenciasSet.add(`${o.codigoCurso} (${o.seccion}): ${a}`);
        }
    }

    return {
        score: Math.round(score * 10000) / 10000,
        metricas: {
            reputacionPromedio,
            votosConDatos: conVotos.length,
            scoreBayesianoPromedio: Math.round((sumaVotos / n) * 10) / 10,
            traslapesPermitidos: state.traslapesPermitidos,
            traslapesMenoresNoLab: state.traslapesMenoresNoLab,
            horasMuertasMin,
            diasActivos,
            advertenciasRestriccion: [...advertenciasSet],
        },
    };
}

function construirRawSlotsPorCurso(asignacion) {
    const porCurso = {};
    for (const opt of asignacion) {
        if (!porCurso[opt.codigoCurso]) porCurso[opt.codigoCurso] = [];
        for (const slot of opt.rawSlots || []) {
            porCurso[opt.codigoCurso].push({ ...slot });
        }
    }
    return porCurso;
}

function contarDiasActivos(state) {
    let count = 0;
    for (let d = 0; d < 7; d++) {
        if (state.ocupacionPorDia[d].length > 0) count++;
    }
    return count;
}

/**
 * Clasifica la causa raíz de una variable cuyo dominio quedó vacío antes del backtracking.
 */
function clasificarMotivoDominioVacio(variable) {
    const desc = variable.descartadas || [];
    if (desc.length === 0) return 'sinAperturaEnPeriodo';

    const conteo = {};
    for (const d of desc) {
        conteo[d.motivo] = (conteo[d.motivo] || 0) + 1;
    }

    if (conteo.fueraDeIntervalo) return 'fueraDeIntervalo';
    if (conteo.soloPrimerIngreso) return 'restringidaPorPrimerIngreso';
    if (conteo.restriccionCarrera || conteo.restriccionCarne || conteo.restriccionPerfil || conteo.restriccionOpaca) {
        return 'restringidaPorCarreraOCarne';
    }
    if (conteo.modalidadExcluida) return 'modalidadExcluida';
    if (conteo.excluidaPorUsuario || conteo.noFijada) return 'filtradaPorUsuario';
    if (conteo.CERRADO) return 'cerradaEnPortal';
    return 'sinAperturaEnPeriodo';
}

/**
 * Ejecuta el motor Branch-and-Bound sobre las variables construidas.
 */
export function resolverCSP({
    variables,
    cursosSinApertura = [],
    policy,
    topK = 5,
    maxNodos = MAX_NODOS,
    maxMs = MAX_MS,
    maxCreditos = Infinity,
    creditosPorCurso = {},
    forceEmptyDueToAcademicRule = false,
}) {
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const nowFn = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

    const excluidosPre = [];
    for (const s of cursosSinApertura) {
        excluidosPre.push({
            codigoCurso: s.codigoCurso,
            nombreCurso: s.nombreCurso,
            tipoSeccion: null,
            causa: s.razon,
            ruleCode: null,
        });
    }

    // Detectar variables con dominio vacío antes de buscar
    const vacias = variables.filter(v => v.dominio.length === 0);
    for (const v of vacias) {
        excluidosPre.push({
            codigoCurso: v.codigoCurso,
            nombreCurso: v.nombreCurso,
            tipoSeccion: v.tipoSeccion,
            causa: clasificarMotivoDominioVacio(v),
            ruleCode: null,
        });
    }

    if (variables.length === 0 || vacias.length > 0) {
        return {
            soluciones: [],
            mejorParcial: null,
            excluidos: excluidosPre,
            diagnostico: {
                nodosExplorados: 0,
                podas: 0,
                truncadoPorLimite: false,
                tiempoMs: Math.round(nowFn() - t0),
            },
        };
    }

    // 1. Ordenar dominio de cada variable por scoreVoto DESC
    const varsOrdenadas = variables.map(v => ({
        ...v,
        dominio: v.dominio.slice().sort((a, b) => b.scoreVoto - a.scoreVoto),
    }));

    // 2. Ordenar variables por |dominio| ASC (Heurística MRV)
    varsOrdenadas.sort((a, b) => a.dominio.length - b.dominio.length);

    const n = varsOrdenadas.length;
    const maxVotoRestante = new Array(n + 1).fill(0);
    for (let i = n - 1; i >= 0; i--) {
        const best = varsOrdenadas[i].dominio[0]?.scoreVoto || 0;
        maxVotoRestante[i] = maxVotoRestante[i + 1] + best;
    }

    const state = policy.createInitialState();
    const asignacion = [];
    let sumaVotos = 0;

    // Top-K mantenido ordenado DESC (tamaño pequeño <= 10)
    const topSolutions = [];
    let nodosExplorados = 0;
    let podas = 0;
    let truncadoPorLimite = false;
    const rechazosPorVariable = new Map(); // varId -> Map<ruleCode, count>

    function registrarRechazo(varId, code) {
        if (!rechazosPorVariable.has(varId)) rechazosPorVariable.set(varId, new Map());
        const m = rechazosPorVariable.get(varId);
        m.set(code, (m.get(code) || 0) + 1);
    }

    function upperBound(idx) {
        const vMax = (sumaVotos + maxVotoRestante[idx]) / (100 * n);
        const tMin = Math.min(1, (state.traslapesPermitidos + state.traslapesMenoresNoLab) / n);
        const dMin = contarDiasActivos(state) / 7;
        return (
            PESOS_OBJETIVO.wVoto * vMax -
            PESOS_OBJETIVO.wTraslape * tMin -
            PESOS_OBJETIVO.wDias * dMin
        );
    }

    function backtrack(idx) {
        if (truncadoPorLimite) return;
        nodosExplorados++;
        if (nodosExplorados > maxNodos || (nodosExplorados % 256 === 0 && (nowFn() - t0) > maxMs)) {
            truncadoPorLimite = true;
            return;
        }

        if (topSolutions.length >= topK) {
            const minTop = topSolutions[topSolutions.length - 1].score;
            if (upperBound(idx) <= minTop) {
                podas++;
                return;
            }
        }

        if (idx === n) {
            const ev = calcularMetricasDeEstado(state, asignacion);
            const sol = {
                score: ev.score,
                metricas: ev.metricas,
                asignacion: asignacion.slice(),
                rawSlotsPorCurso: construirRawSlotsPorCurso(asignacion),
            };
            topSolutions.push(sol);
            topSolutions.sort((a, b) => b.score - a.score);
            if (topSolutions.length > topK) topSolutions.pop();
            return;
        }

        const v = varsOrdenadas[idx];
        const dom = v.dominio;
        for (let i = 0; i < dom.length; i++) {
            const opt = dom[i];
            const check = policy.canAssign(state, opt);
            if (!check.ok) {
                registrarRechazo(v.id, check.code || 'CONFLICTO');
                continue;
            }
            policy.apply(state, opt);
            asignacion.push(opt);
            sumaVotos += opt.scoreVoto;

            backtrack(idx + 1);

            sumaVotos -= opt.scoreVoto;
            asignacion.pop();
            policy.revert(state, opt);

            if (truncadoPorLimite) return;
        }
    }

    if (!forceEmptyDueToAcademicRule) {
        backtrack(0);
    }

    const soluciones = topSolutions.map((s, idx) => ({
        rank: idx + 1,
        ...s,
    }));

    // Capa 5: Diagnóstico y fallback parcial si soluciones.length === 0
    let mejorParcial = null;
    const excluidos = [...excluidosPre];

    if (soluciones.length === 0) {
        // Identificar variables involucradas en rechazos por política
        for (const v of varsOrdenadas) {
            const counts = rechazosPorVariable.get(v.id);
            if (!counts || counts.size === 0) continue;
            let topCode = null;
            let topCount = 0;
            for (const [code, c] of counts.entries()) {
                if (c > topCount) {
                    topCount = c;
                    topCode = code;
                }
            }
            excluidos.push({
                codigoCurso: v.codigoCurso,
                nombreCurso: v.nombreCurso,
                tipoSeccion: v.tipoSeccion,
                causa: 'conflictoPolitica',
                ruleCode: topCode,
            });
        }

        // Segunda pasada acotada con SKIP para obtener subconjunto factible de máxima cardinalidad
        if (n >= 2 || (forceEmptyDueToAcademicRule && n >= 1)) {
            const partialState = policy.createInitialState();
            const partialAssign = [];
            const courseCountInPartial = new Map();
            let currentCredits = 0;
            let bestAssign = [];
            let bestScore = -Infinity;
            let partialNodes = 0;
            const partialBudget = Math.min(8000, Math.floor(maxNodos / 4));

            function backtrackPartial(idx) {
                if (partialNodes > partialBudget) return;
                partialNodes++;

                // Poda por cardinalidad máxima posible
                if (partialAssign.length + (n - idx) < bestAssign.length) return;

                if (idx === n) {
                    if (partialAssign.length === 0) return;
                    const ev = calcularMetricasDeEstado(partialState, partialAssign);
                    if (
                        partialAssign.length > bestAssign.length ||
                        (partialAssign.length === bestAssign.length && ev.score > bestScore)
                    ) {
                        bestAssign = partialAssign.slice();
                        bestScore = ev.score;
                    }
                    return;
                }

                const v = varsOrdenadas[idx];
                const courseCode = v.codigoCurso;
                const prevCount = courseCountInPartial.get(courseCode) || 0;
                const addedCredits = prevCount === 0 ? (creditosPorCurso[courseCode] || 0) : 0;

                if (!Number.isFinite(maxCreditos) || currentCredits + addedCredits <= maxCreditos) {
                    for (const opt of v.dominio) {
                        const check = policy.canAssign(partialState, opt);
                        if (!check.ok) continue;
                        policy.apply(partialState, opt);
                        partialAssign.push(opt);
                        courseCountInPartial.set(courseCode, prevCount + 1);
                        currentCredits += addedCredits;

                        backtrackPartial(idx + 1);

                        currentCredits -= addedCredits;
                        courseCountInPartial.set(courseCode, prevCount);
                        partialAssign.pop();
                        policy.revert(partialState, opt);
                    }
                }

                // Rama SKIP
                backtrackPartial(idx + 1);
            }

            backtrackPartial(0);

            if (bestAssign.length > 0) {
                const st = policy.createInitialState();
                for (const o of bestAssign) policy.apply(st, o);
                const ev = calcularMetricasDeEstado(st, bestAssign);
                const incluidosIds = new Set(bestAssign.map(o => `${o.codigoCurso}|${o.tipoSeccion}`));
                const omitidas = varsOrdenadas
                    .filter(v => !incluidosIds.has(v.id))
                    .map(v => `${v.codigoCurso} (${v.tipoSeccion})`);
                mejorParcial = {
                    rank: 1,
                    score: ev.score,
                    metricas: ev.metricas,
                    asignacion: bestAssign,
                    rawSlotsPorCurso: construirRawSlotsPorCurso(bestAssign),
                    omitidas,
                };
            }
        }
    }

    return {
        soluciones,
        mejorParcial,
        excluidos,
        diagnostico: {
            nodosExplorados,
            podas,
            truncadoPorLimite,
            tiempoMs: Math.round(nowFn() - t0),
        },
    };
}
