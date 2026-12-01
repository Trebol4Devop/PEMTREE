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

const REGLAS_ESTANDAR = new Set([
    'CERO_TRASLAPES',
    'TRASLAPE_EXCEDIDO',
    'LIMITE_HORAS_DIARIAS',
]);

function popcount7(m) {
    let c = 0;
    let x = m & 0x7f;
    while (x) {
        x &= x - 1;
        c++;
    }
    return c;
}

function calcularHuecosDia(blocks) {
    const len = blocks.length;
    if (len < 2) return 0;
    const sorted = blocks.slice().sort((a, b) => a.inicioMin - b.inicioMin);
    let maxFin = sorted[0].finalMin;
    let huecos = 0;
    for (let i = 1; i < len; i++) {
        if (sorted[i].inicioMin > maxFin) {
            huecos += (sorted[i].inicioMin - maxFin);
        }
        if (sorted[i].finalMin > maxFin) {
            maxFin = sorted[i].finalMin;
        }
    }
    return huecos;
}

function calcularGeometriaDeEstado(state, n) {
    let horasMuertasMin = 0;
    let diasActivos = 0;
    for (let d = 0; d < 7; d++) {
        const blocks = state.ocupacionPorDia[d];
        if (!blocks || blocks.length === 0) continue;
        diasActivos++;
        if (blocks.length >= 2) {
            horasMuertasMin += calcularHuecosDia(blocks);
        }
    }
    const denom = Math.max(1, n);
    const traslapesTotales = state.traslapesPermitidos + state.traslapesMenoresNoLab;
    const tNorm = Math.min(1, traslapesTotales / denom);
    const hNorm = Math.min(1, horasMuertasMin / (denom * 180));
    const dNorm = diasActivos / 7;
    const penalizacion =
        PESOS_OBJETIVO.wTraslape * tNorm +
        PESOS_OBJETIVO.wHuecos * hNorm +
        PESOS_OBJETIVO.wDias * dNorm;

    return {
        horasMuertasMin,
        diasActivos,
        traslapesPermitidos: state.traslapesPermitidos,
        traslapesMenoresNoLab: state.traslapesMenoresNoLab,
        penalizacion,
    };
}

function construirMetricas(geometria, asignacion, sumaVotos) {
    const n = Math.max(1, asignacion.length);
    const vBar = sumaVotos / (100 * n);
    const score = PESOS_OBJETIVO.wVoto * vBar - geometria.penalizacion;

    let sumPct = 0;
    let conVotos = 0;
    const advertenciasSet = new Set();
    for (let i = 0; i < asignacion.length; i++) {
        const o = asignacion[i];
        if (o.totalVotos > 0 && o.pctRecomienda != null) {
            sumPct += o.pctRecomienda;
            conVotos++;
        }
        const advs = o.advertenciasRestriccion;
        if (advs && advs.length > 0) {
            for (let k = 0; k < advs.length; k++) {
                advertenciasSet.add(`${o.codigoCurso} (${o.seccion}): ${advs[k]}`);
            }
        }
    }

    return {
        score: Math.round(score * 10000) / 10000,
        metricas: {
            reputacionPromedio: conVotos > 0 ? Math.round(sumPct / conVotos) : null,
            votosConDatos: conVotos,
            scoreBayesianoPromedio: Math.round((sumaVotos / n) * 10) / 10,
            traslapesPermitidos: geometria.traslapesPermitidos,
            traslapesMenoresNoLab: geometria.traslapesMenoresNoLab,
            horasMuertasMin: geometria.horasMuertasMin,
            diasActivos: geometria.diasActivos,
            advertenciasRestriccion: [...advertenciasSet],
        },
    };
}

function calcularMetricasDeEstado(state, asignacion) {
    const geometria = calcularGeometriaDeEstado(state, asignacion.length);
    let sumaVotos = 0;
    for (let i = 0; i < asignacion.length; i++) sumaVotos += asignacion[i].scoreVoto;
    return construirMetricas(geometria, asignacion, sumaVotos);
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

function firmaHoraria(opt) {
    const bloques = opt.bloques || [];
    if (bloques.length === 1) {
        const b = bloques[0];
        return `${b.diaMask}:${b.inicioMin}-${b.finalMin}:${b.tipoSeccion}`;
    }
    return bloques
        .map(b => `${b.diaMask}:${b.inicioMin}-${b.finalMin}:${b.tipoSeccion}`)
        .sort()
        .join('|');
}

function mascaraDeBloques(bloques) {
    let m = 0;
    for (let i = 0; i < bloques.length; i++) m |= bloques[i].diaMask;
    return m;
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

    if (variables.length === 0) {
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

    // Solo políticas con reglas puramente horarias admiten agrupación por firma y
    // tabla de compatibilidad por pares (si en el futuro se agrega una regla por
    // sección o edificio, el solver cae de forma transparente al modo genérico).
    const esPoliticaEstandar =
        !policy.config?.exigirMismaSeccionLab &&
        Array.isArray(policy.rules) &&
        policy.rules.every(r => REGLAS_ESTANDAR.has(r.code));

    // 1. Preparar variables con dominio no vacío y agrupar opciones con horario idéntico
    const varsOrdenadas = variables
        .filter(v => v.dominio.length > 0)
        .map(v => {
            const sorted = v.dominio.slice().sort((a, b) => b.scoreVoto - a.scoreVoto);
            const grupos = [];
            if (esPoliticaEstandar) {
                const porFirma = new Map();
                for (let i = 0; i < sorted.length; i++) {
                    const opt = sorted[i];
                    const sig = firmaHoraria(opt);
                    let g = porFirma.get(sig);
                    if (!g) {
                        g = {
                            rep: opt,
                            miembros: [opt],
                            diaMask: mascaraDeBloques(opt.bloques || []),
                            bloques: opt.bloques || [],
                            maxScoreVoto: opt.scoreVoto,
                            gid: -1,
                            selfMenores: 0,
                            selfPermitidos: 0,
                        };
                        porFirma.set(sig, g);
                        grupos.push(g);
                    } else {
                        g.miembros.push(opt);
                    }
                }
            } else {
                for (let i = 0; i < sorted.length; i++) {
                    const opt = sorted[i];
                    grupos.push({
                        rep: opt,
                        miembros: [opt],
                        diaMask: mascaraDeBloques(opt.bloques || []),
                        bloques: opt.bloques || [],
                        maxScoreVoto: opt.scoreVoto,
                        gid: -1,
                        selfMenores: 0,
                        selfPermitidos: 0,
                    });
                }
            }
            return { ...v, dominio: sorted, grupos };
        });

    // Orden estático MRV por cantidad de clases horarias
    varsOrdenadas.sort((a, b) => a.grupos.length - b.grupos.length);

    const n = varsOrdenadas.length;
    const hayVacias = vacias.length > 0;

    const topSolutions = [];
    let nodosExplorados = 0;
    let podas = 0;
    let truncadoPorLimite = false;
    const rechazosPorVariable = new Map(); // varId -> Map<ruleCode, count>

    function registrarRechazo(varId, code) {
        let m = rechazosPorVariable.get(varId);
        if (!m) {
            m = new Map();
            rechazosPorVariable.set(varId, m);
        }
        m.set(code, (m.get(code) || 0) + 1);
    }

    // 2. Precalcular autoconsistencia y matriz por pares (solo para políticas estándar)
    const periodCfg = policy.esVacaciones ? policy.config?.vacaciones : policy.config?.semestre;
    const maxMenores = policy.admitirTraslapesPermitidos
        ? (periodCfg?.maxCantidadTraslapesMenores ?? 1)
        : 0;
    const maxMinDiarios = periodCfg?.maxMinutosDiarios ?? Infinity;
    const tieneLimiteDiario = Number.isFinite(maxMinDiarios);
    const tiposLimitados = new Set(policy.config?.tiposConLimiteDiario || []);

    let totalGrupos = 0;
    let allGroups = [];
    let pairOk = null;
    let pairCode = null;
    let pairMenores = null;
    let pairPermitidos = null;
    let durLimPorGrupo = null;
    let algunaSinOpcionesValidas = false;

    if (esPoliticaEstandar) {
        const emptyState = policy.createInitialState();
        for (let i = 0; i < n; i++) {
            const v = varsOrdenadas[i];
            const validos = [];
            for (let j = 0; j < v.grupos.length; j++) {
                const g = v.grupos[j];
                const chk = policy.canAssign(emptyState, g.rep);
                if (!chk.ok) {
                    registrarRechazo(v.id, chk.code || 'CONFLICTO');
                    continue;
                }
                g.selfMenores = chk.deltaMenoresNoLab || 0;
                g.selfPermitidos = chk.deltaPermitidos || 0;
                g.gid = totalGrupos++;
                allGroups.push(g);
                validos.push(g);
            }
            v.grupos = validos;
            if (validos.length === 0) algunaSinOpcionesValidas = true;
        }

        const M = totalGrupos;
        pairOk = new Uint8Array(M * M);
        pairCode = new Array(M * M);
        pairMenores = new Uint16Array(M * M);
        pairPermitidos = new Uint16Array(M * M);

        if (tieneLimiteDiario) {
            durLimPorGrupo = new Int32Array(M * 7);
            for (let gid = 0; gid < M; gid++) {
                const blocks = allGroups[gid].bloques;
                const base = gid * 7;
                for (let k = 0; k < blocks.length; k++) {
                    const b = blocks[k];
                    if (!tiposLimitados.has(b.tipoSeccion)) continue;
                    for (let d = 0; d < 7; d++) {
                        if (b.diaMask & (1 << d)) durLimPorGrupo[base + d] += b.duracionMin;
                    }
                }
            }
        }

        // Consultar a la política cada par (A, B) de variables distintas
        const tempState = policy.createInitialState();
        for (let i = 0; i < n; i++) {
            const gA = varsOrdenadas[i].grupos;
            for (let a = 0; a < gA.length; a++) {
                const ga = gA[a];
                const preA = { ok: true, deltaMenoresNoLab: ga.selfMenores, deltaPermitidos: ga.selfPermitidos };
                policy.apply(tempState, ga.rep, preA);

                for (let j = i + 1; j < n; j++) {
                    const gB = varsOrdenadas[j].grupos;
                    for (let b = 0; b < gB.length; b++) {
                        const gb = gB[b];
                        const chk = policy.canAssign(tempState, gb.rep);
                        const idxAB = ga.gid * M + gb.gid;
                        const idxBA = gb.gid * M + ga.gid;
                        if (chk.ok) {
                            pairOk[idxAB] = 1;
                            pairOk[idxBA] = 1;
                            const pMen = Math.max(0, (chk.deltaMenoresNoLab || 0) - gb.selfMenores);
                            const pPerm = Math.max(0, (chk.deltaPermitidos || 0) - gb.selfPermitidos);
                            pairMenores[idxAB] = pMen;
                            pairMenores[idxBA] = pMen;
                            pairPermitidos[idxAB] = pPerm;
                            pairPermitidos[idxBA] = pPerm;
                        } else {
                            const code = chk.code || 'CONFLICTO';
                            pairCode[idxAB] = code;
                            pairCode[idxBA] = code;
                        }
                    }
                }
                policy.revert(tempState, ga.rep);
            }
        }
    }

    const state = policy.createInitialState();
    const asignacionGrupos = [];
    const asignada = new Array(n).fill(false);
    let sumaVotos = 0;
    let mascaraDiasActual = 0;

    /**
     * Cota inferior admisible de horas muertas: los minutos de los huecos actuales
     * que ninguna clase factible de las variables pendientes puede cubrir seguirán
     * siendo hueco en cualquier solución completa de esta rama.
     */
    function cotaInferiorHuecos(doms) {
        let total = 0;
        for (let d = 0; d < 7; d++) {
            const blocks = state.ocupacionPorDia[d];
            if (blocks.length < 2) continue;
            const sorted = blocks.slice().sort((a, b) => a.inicioMin - b.inicioMin);
            let maxFin = sorted[0].finalMin;
            const bit = 1 << d;
            for (let i = 1; i < sorted.length; i++) {
                const ini = sorted[i].inicioMin;
                if (ini > maxFin) {
                    const cubre = [];
                    for (let vi = 0; vi < n; vi++) {
                        if (asignada[vi]) continue;
                        const dom = doms[vi];
                        for (let k = 0; k < dom.length; k++) {
                            const g = dom[k].grupo;
                            if ((g.diaMask & bit) === 0) continue;
                            const gBloques = g.bloques;
                            for (let bi = 0; bi < gBloques.length; bi++) {
                                const b = gBloques[bi];
                                if ((b.diaMask & bit) === 0) continue;
                                const a = Math.max(b.inicioMin, maxFin);
                                const z = Math.min(b.finalMin, ini);
                                if (z > a) cubre.push([a, z]);
                            }
                        }
                    }
                    let hueco = ini - maxFin;
                    if (cubre.length > 0) {
                        cubre.sort((x, y) => x[0] - y[0]);
                        let ca = cubre[0][0];
                        let cz = cubre[0][1];
                        for (let k = 1; k < cubre.length; k++) {
                            if (cubre[k][0] <= cz) {
                                if (cubre[k][1] > cz) cz = cubre[k][1];
                            } else {
                                hueco -= (cz - ca);
                                ca = cubre[k][0];
                                cz = cubre[k][1];
                            }
                        }
                        hueco -= (cz - ca);
                    }
                    total += hueco;
                }
                if (sorted[i].finalMin > maxFin) maxFin = sorted[i].finalMin;
            }
        }
        return total;
    }

    /**
     * Expande en una hoja hasta `topK` mejores combinaciones del producto cartesiano
     * de las clases horarias elegidas (sin duplicados y con corte temprano).
     */
    function registrarHoja() {
        const geometria = calcularGeometriaDeEstado(state, n);
        const minTopInicial = topSolutions.length >= topK ? topSolutions[topSolutions.length - 1].score : -Infinity;
        const scoreMax = Math.round((PESOS_OBJETIVO.wVoto * (sumaVotos / (100 * n)) - geometria.penalizacion) * 10000) / 10000;
        if (scoreMax <= minTopInicial) return;

        // Cola de prioridad pequeña (tamaño <= topK * n) en orden best-first
        const cola = [{ idx: new Array(n).fill(0), sumaV: sumaVotos, lastDim: 0 }];
        let extraidas = 0;

        while (cola.length > 0 && extraidas < topK) {
            let bestPos = 0;
            for (let k = 1; k < cola.length; k++) {
                if (cola[k].sumaV > cola[bestPos].sumaV) bestPos = k;
            }
            const cur = cola[bestPos];
            cola[bestPos] = cola[cola.length - 1];
            cola.pop();

            const scoreCur = Math.round((PESOS_OBJETIVO.wVoto * (cur.sumaV / (100 * n)) - geometria.penalizacion) * 10000) / 10000;
            if (topSolutions.length >= topK && scoreCur <= topSolutions[topSolutions.length - 1].score) {
                break;
            }

            const asig = new Array(n);
            for (let d = 0; d < n; d++) {
                asig[d] = asignacionGrupos[d].miembros[cur.idx[d]];
            }
            const ev = construirMetricas(geometria, asig, cur.sumaV);
            topSolutions.push({
                score: ev.score,
                metricas: ev.metricas,
                asignacion: asig,
                rawSlotsPorCurso: construirRawSlotsPorCurso(asig),
            });
            topSolutions.sort((a, b) => b.score - a.score);
            if (topSolutions.length > topK) topSolutions.pop();
            extraidas++;

            for (let d = cur.lastDim; d < n; d++) {
                const miembros = asignacionGrupos[d].miembros;
                const nextM = cur.idx[d] + 1;
                if (nextM < miembros.length) {
                    const nextIdx = cur.idx.slice();
                    nextIdx[d] = nextM;
                    const nextSumaV = cur.sumaV - miembros[cur.idx[d]].scoreVoto + miembros[nextM].scoreVoto;
                    cola.push({ idx: nextIdx, sumaV: nextSumaV, lastDim: d });
                }
            }
        }
    }

    /**
     * Estima el cambio exacto en minutos muertos al agregar `grupo` sobre `state`.
     */
    function calcularDeltaHuecos(grupo, huecosBase) {
        let delta = 0;
        const gMask = grupo.diaMask;
        const gBloques = grupo.bloques;
        for (let d = 0; d < 7; d++) {
            const bit = 1 << d;
            if ((gMask & bit) === 0) continue;
            const existentes = state.ocupacionPorDia[d];
            if (existentes.length === 0) {
                // Solo importa si el propio grupo aporta >= 2 bloques en este día
                let count = 0;
                for (let k = 0; k < gBloques.length; k++) {
                    if (gBloques[k].diaMask & bit) count++;
                }
                if (count >= 2) {
                    const tmp = [];
                    for (let k = 0; k < gBloques.length; k++) {
                        if (gBloques[k].diaMask & bit) tmp.push(gBloques[k]);
                    }
                    delta += calcularHuecosDia(tmp);
                }
                continue;
            }
            const combinado = existentes.slice();
            for (let k = 0; k < gBloques.length; k++) {
                if (gBloques[k].diaMask & bit) combinado.push(gBloques[k]);
            }
            delta += (calcularHuecosDia(combinado) - huecosBase[d]);
        }
        return delta;
    }

    /**
     * Filtra dominios sobrevivientes tras asignar `chosenGrupo` en modo estándar (O(1) por opción)
     * o en modo genérico (consultando `policy.canAssign`).
     */
    function propagarDominios(domsPrev, chosenGrupo) {
        const nextDoms = new Array(n);
        if (esPoliticaEstandar) {
            const M = totalGrupos;
            const row = chosenGrupo.gid * M;
            const minActual = state.minutosLimitadosPorDia;
            const menActual = state.traslapesMenoresNoLab;

            for (let i = 0; i < n; i++) {
                if (asignada[i]) continue;
                const prev = domsPrev[i];
                const sobrevivientes = [];
                const varId = varsOrdenadas[i].id;

                for (let k = 0; k < prev.length; k++) {
                    const entry = prev[k];
                    const gid = entry.grupo.gid;
                    if (!pairOk[row + gid]) {
                        registrarRechazo(varId, pairCode[row + gid] || 'CONFLICTO');
                        continue;
                    }
                    const dMen = entry.accMenores + pairMenores[row + gid];
                    if (menActual + dMen > maxMenores) {
                        registrarRechazo(varId, 'TRASLAPE_EXCEDIDO');
                        continue;
                    }
                    if (tieneLimiteDiario) {
                        const base = gid * 7;
                        let excede = false;
                        for (let d = 0; d < 7; d++) {
                            if (minActual[d] + durLimPorGrupo[base + d] > maxMinDiarios) {
                                excede = true;
                                break;
                            }
                        }
                        if (excede) {
                            registrarRechazo(varId, 'LIMITE_HORAS_DIARIAS');
                            continue;
                        }
                    }
                    const dPerm = entry.accPermitidos + pairPermitidos[row + gid];
                    sobrevivientes.push({
                        grupo: entry.grupo,
                        accMenores: dMen,
                        accPermitidos: dPerm,
                    });
                }

                if (sobrevivientes.length === 0) return null;
                nextDoms[i] = sobrevivientes;
            }
            return nextDoms;
        }

        // Modo genérico (políticas con reglas personalizadas)
        for (let i = 0; i < n; i++) {
            if (asignada[i]) continue;
            const prev = domsPrev[i];
            const sobrevivientes = [];
            const varId = varsOrdenadas[i].id;
            for (let k = 0; k < prev.length; k++) {
                const g = prev[k].grupo;
                const check = policy.canAssign(state, g.rep);
                if (!check.ok) {
                    registrarRechazo(varId, check.code || 'CONFLICTO');
                    continue;
                }
                sobrevivientes.push({
                    grupo: g,
                    accMenores: check.deltaMenoresNoLab || 0,
                    accPermitidos: check.deltaPermitidos || 0,
                    check,
                });
            }
            if (sobrevivientes.length === 0) return null;
            nextDoms[i] = sobrevivientes;
        }
        return nextDoms;
    }

    /**
     * Búsqueda Branch-and-Bound con forward checking incremental, MRV dinámico,
     * clases de equivalencia horaria y orden de valores con huecos.
     */
    function backtrack(profundidad, doms) {
        if (truncadoPorLimite) return;
        nodosExplorados++;
        if (nodosExplorados > maxNodos || (nodosExplorados % 256 === 0 && (nowFn() - t0) > maxMs)) {
            truncadoPorLimite = true;
            return;
        }

        if (profundidad === n) {
            registrarHoja();
            return;
        }

        // MRV dinámico + estadísticas para cota superior sobre dominios sobrevivientes
        let elegidaIdx = -1;
        let minDomLen = Infinity;
        let votoMaxRestante = 0;
        let traslapesInevitables = 0;
        let mascaraForzada = mascaraDiasActual;

        for (let i = 0; i < n; i++) {
            if (asignada[i]) continue;
            const dom = doms[i];
            const len = dom.length;
            if (len === 0) {
                podas++;
                return;
            }
            if (len < minDomLen) {
                minDomLen = len;
                elegidaIdx = i;
            }
            // Como `grupos` viene ordenado por maxScoreVoto DESC, dom[0] tiene el voto máximo
            votoMaxRestante += dom[0].grupo.maxScoreVoto;
            let minT = Infinity;
            let diasComunes = 0x7f;
            for (let k = 0; k < len; k++) {
                const e = dom[k];
                const t = e.accMenores + e.accPermitidos;
                if (t < minT) minT = t;
                diasComunes &= e.grupo.diaMask;
            }
            traslapesInevitables += minT;
            mascaraForzada |= diasComunes;
        }

        if (topSolutions.length >= topK) {
            const minTop = topSolutions[topSolutions.length - 1].score;
            const tMin = Math.min(1, (state.traslapesPermitidos + state.traslapesMenoresNoLab + traslapesInevitables) / n);
            let ub =
                PESOS_OBJETIVO.wVoto * ((sumaVotos + votoMaxRestante) / (100 * n)) -
                PESOS_OBJETIVO.wTraslape * tMin -
                PESOS_OBJETIVO.wDias * (popcount7(mascaraForzada) / 7);
            if (ub <= minTop) {
                podas++;
                return;
            }
            const hMin = Math.min(1, cotaInferiorHuecos(doms) / (n * 180));
            ub -= PESOS_OBJETIVO.wHuecos * hMin;
            if (ub <= minTop) {
                podas++;
                return;
            }
        }

        // Ordenar opciones de la variable elegida por ganancia local (incluyendo huecos)
        const domElegida = doms[elegidaIdx];
        let orden;
        if (domElegida.length === 1) {
            orden = domElegida;
        } else {
            const huecosBase = [0, 0, 0, 0, 0, 0, 0];
            for (let d = 0; d < 7; d++) {
                if (state.ocupacionPorDia[d].length >= 2) {
                    huecosBase[d] = calcularHuecosDia(state.ocupacionPorDia[d]);
                }
            }
            orden = domElegida.map(entry => {
                const g = entry.grupo;
                const nuevosDias = popcount7(g.diaMask & ~mascaraDiasActual);
                const t = entry.accMenores + entry.accPermitidos;
                const dHuecos = calcularDeltaHuecos(g, huecosBase);
                const ganancia =
                    PESOS_OBJETIVO.wVoto * (g.maxScoreVoto / (100 * n)) -
                    PESOS_OBJETIVO.wTraslape * (t / n) -
                    PESOS_OBJETIVO.wHuecos * (dHuecos / (n * 180)) -
                    PESOS_OBJETIVO.wDias * (nuevosDias / 7);
                return { entry, ganancia };
            });
            orden.sort((a, b) => b.ganancia - a.ganancia);
        }

        asignada[elegidaIdx] = true;
        const mascaraPrev = mascaraDiasActual;
        const nextProf = profundidad + 1;

        for (let k = 0; k < orden.length; k++) {
            const entry = domElegida.length === 1 ? orden[k] : orden[k].entry;
            const g = entry.grupo;
            const precheck = entry.check || {
                ok: true,
                deltaMenoresNoLab: entry.accMenores,
                deltaPermitidos: entry.accPermitidos,
            };

            policy.apply(state, g.rep, precheck);
            asignacionGrupos.push(g);
            sumaVotos += g.maxScoreVoto;
            mascaraDiasActual = mascaraPrev | g.diaMask;

            if (nextProf === n) {
                nodosExplorados++;
                registrarHoja();
            } else {
                const nextDoms = propagarDominios(doms, g);
                if (nextDoms !== null) {
                    backtrack(nextProf, nextDoms);
                } else {
                    podas++;
                }
            }

            mascaraDiasActual = mascaraPrev;
            sumaVotos -= g.maxScoreVoto;
            asignacionGrupos.pop();
            policy.revert(state, g.rep);

            if (truncadoPorLimite) break;
        }
        asignada[elegidaIdx] = false;
    }

    if (!forceEmptyDueToAcademicRule && !hayVacias && !algunaSinOpcionesValidas) {
        const domsIniciales = varsOrdenadas.map(v => {
            if (esPoliticaEstandar) {
                return v.grupos.map(g => ({
                    grupo: g,
                    accMenores: g.selfMenores,
                    accPermitidos: g.selfPermitidos,
                }));
            }
            const list = [];
            for (const g of v.grupos) {
                const check = policy.canAssign(state, g.rep);
                if (!check.ok) {
                    registrarRechazo(v.id, check.code || 'CONFLICTO');
                    continue;
                }
                list.push({
                    grupo: g,
                    accMenores: check.deltaMenoresNoLab || 0,
                    accPermitidos: check.deltaPermitidos || 0,
                    check,
                });
            }
            return list;
        });

        if (domsIniciales.every(d => d.length > 0)) {
            backtrack(0, domsIniciales);
        }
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
        // (también cuando alguna variable quedó sin opciones: se arma el resto)
        if (n >= 2 || ((forceEmptyDueToAcademicRule || hayVacias) && n >= 1)) {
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
                    for (const g of v.grupos) {
                        const opt = g.rep;
                        const check = policy.canAssign(partialState, opt);
                        if (!check.ok) continue;
                        policy.apply(partialState, opt, check);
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
                    .concat(vacias)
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
