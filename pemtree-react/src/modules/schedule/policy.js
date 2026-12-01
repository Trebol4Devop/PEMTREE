/**
 * @fileoverview Motor de políticas institucionales y evaluación de traslapes para horarios FIUSAC.
 * Fuente única de verdad compartida entre el optimizador CSP, ScheduleBuilder y scraper.js.
 * Las políticas se cargan 100% localmente desde ./policies/schedulePolicies.json.
 */

import schedulePoliciesData from './policies/schedulePolicies.json' with { type: 'json' };

/** @typedef {'MAGISTRAL'|'LABORATORIO'|'PRACTICA'|'DIBUJO'|'TRABAJO_DIRIGIDO'} TipoSeccion */

/**
 * @typedef {Object} TimeBlock
 * @property {number} diaMask - Máscara de bits de días (bit i = DIAS_SEMANA[i])
 * @property {string[]} [dias] - Nombres de días opcionales
 * @property {number} inicioMin - Minutos desde medianoche
 * @property {number} finalMin - Minutos desde medianoche
 * @property {number} duracionMin - Duración en minutos
 * @property {TipoSeccion} tipoSeccion
 * @property {string} [codigo]
 * @property {string} [seccion]
 * @property {*} [raw] - Referencia al slot original (útil en evaluateFull)
 */

/**
 * @typedef {Object} PeriodPolicyConfig
 * @property {number} maxMinutosTraslape
 * @property {number} maxCantidadTraslapesMenores
 * @property {number} maxMinutosDiarios
 */

/**
 * @typedef {Object} SchedulePolicyConfig
 * @property {string} id
 * @property {string} version
 * @property {string[]} diasActivos
 * @property {TipoSeccion[]} tiposExentosTraslape
 * @property {TipoSeccion[]} tiposConLimiteDiario
 * @property {PeriodPolicyConfig} semestre
 * @property {PeriodPolicyConfig} vacaciones
 * @property {boolean} exigirMismaSeccionLab
 * @property {boolean} permitirTraslapeMismoCurso
 */

export const DIAS_SEMANA = [
    'lunes',
    'martes',
    'miercoles',
    'jueves',
    'viernes',
    'sabado',
    'domingo',
];

export const DIA_A_INDICE = Object.fromEntries(DIAS_SEMANA.map((d, i) => [d, i]));

/** Configuración base institucional FIUSAC v2026.1 */
export const FIUSAC_BASE_POLICY = {
    id: 'fiusac-default',
    version: '2026.1',
    diasActivos: [...DIAS_SEMANA],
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

/**
 * Convierte "HH:MM" a minutos desde medianoche.
 * @param {string} hora
 * @returns {number}
 */
export function parseHoraAMinutos(hora) {
    if (!hora || typeof hora !== 'string') return 0;
    const [h, m] = hora.split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
}

/**
 * Convierte arreglo de días a máscara de bits.
 * @param {string[]} dias
 * @returns {number}
 */
export function diasAMask(dias) {
    let mask = 0;
    for (const d of dias || []) {
        const idx = DIA_A_INDICE[String(d).toLowerCase()];
        if (idx !== undefined) mask |= (1 << idx);
    }
    return mask;
}

/**
 * Normaliza un slot crudo (de ScheduleBuilder o catalogo) a TimeBlock.
 * @param {Object} item
 * @returns {TimeBlock}
 */
export function toTimeBlock(item) {
    if (item && typeof item.inicioMin === 'number' && typeof item.diaMask === 'number') {
        return item;
    }
    const inicioMin = parseHoraAMinutos(item?.inicio);
    const finalMin = parseHoraAMinutos(item?.final);
    const dias = Array.isArray(item?.dias) ? item.dias : [];
    const tipoSeccion = String(item?.tipoSeccion || item?.tipo || 'MAGISTRAL').toUpperCase();
    return {
        diaMask: diasAMask(dias),
        dias,
        inicioMin,
        finalMin,
        duracionMin: Math.max(0, finalMin - inicioMin),
        tipoSeccion,
        codigo: item?.codigo ? String(item.codigo) : undefined,
        seccion: item?.seccion ? String(item.seccion) : undefined,
        raw: item,
    };
}

function traslapeMinEntreBloques(b1, b2) {
    if ((b1.diaMask & b2.diaMask) === 0) return 0;
    if (b1.finalMin <= b2.inicioMin || b2.finalMin <= b1.inicioMin) return 0;
    return Math.min(b1.finalMin, b2.finalMin) - Math.max(b1.inicioMin, b2.inicioMin);
}

function contarDiasComunes(b1, b2) {
    let m = b1.diaMask & b2.diaMask;
    let c = 0;
    while (m) {
        m &= m - 1;
        c++;
    }
    return c;
}

function diasComunes(b1, b2) {
    const commonMask = b1.diaMask & b2.diaMask;
    const res = [];
    for (let i = 0; i < DIAS_SEMANA.length; i++) {
        if (commonMask & (1 << i)) res.push(DIAS_SEMANA[i]);
    }
    return res;
}

/**
 * Regla de cero traslapes (cuando admitirTraslapesPermitidos === false).
 */
export const ZeroOverlapRule = {
    code: 'CERO_TRASLAPES',
    checkIncremental(state, candidateBlocks) {
        for (let i = 0; i < candidateBlocks.length; i++) {
            const cb = candidateBlocks[i];
            // Contra bloques ya asignados
            for (let d = 0; d < DIAS_SEMANA.length; d++) {
                if ((cb.diaMask & (1 << d)) === 0) continue;
                const dayBlocks = state.ocupacionPorDia[d];
                for (let k = 0; k < dayBlocks.length; k++) {
                    if (traslapeMinEntreBloques(cb, dayBlocks[k]) > 0) {
                        return { ok: false, code: 'CERO_TRASLAPES' };
                    }
                }
            }
            // Contra otros bloques del mismo candidato
            for (let j = i + 1; j < candidateBlocks.length; j++) {
                if (traslapeMinEntreBloques(cb, candidateBlocks[j]) > 0) {
                    return { ok: false, code: 'CERO_TRASLAPES' };
                }
            }
        }
        return { ok: true };
    },
    checkFull(blocks) {
        const violations = [];
        for (let i = 0; i < blocks.length; i++) {
            for (let j = i + 1; j < blocks.length; j++) {
                const min = traslapeMinEntreBloques(blocks[i], blocks[j]);
                if (min > 0) {
                    for (const dia of diasComunes(blocks[i], blocks[j])) {
                        violations.push({
                            code: 'CERO_TRASLAPES',
                            dia,
                            minutos: min,
                            b1: blocks[i],
                            b2: blocks[j],
                        });
                    }
                }
            }
        }
        return violations;
    },
};

/**
 * Crea la regla de traslapes por pares según la configuración activa.
 * @param {SchedulePolicyConfig} config
 * @param {boolean} esVacaciones
 * @param {boolean} admitirTraslapesPermitidos
 */
function createPairwiseOverlapRule(config, esVacaciones, admitirTraslapesPermitidos) {
    const periodCfg = esVacaciones ? config.vacaciones : config.semestre;
    const exentos = new Set(config.tiposExentosTraslape || []);

    function evaluarPar(b1, b2) {
        const min = traslapeMinEntreBloques(b1, b2);
        if (min <= 0) return { ok: true, tipo: 'none', min: 0 };

        const b1Exento = exentos.has(b1.tipoSeccion);
        const b2Exento = exentos.has(b2.tipoSeccion);
        const ambosNoLab = !b1Exento && !b2Exento;

        if (!ambosNoLab) {
            if (esVacaciones && !admitirTraslapesPermitidos) {
                return { ok: false, tipo: 'lab_no_permitido', min };
            }
            return { ok: true, tipo: 'permitido_lab', min };
        }

        // Ambos son no-lab (MAGISTRAL / DIBUJO / TRABAJO_DIRIGIDO)
        if (esVacaciones) {
            return { ok: false, tipo: 'conflicto', min };
        }
        if (min > periodCfg.maxMinutosTraslape) {
            return { ok: false, tipo: 'conflicto', min };
        }
        return { ok: true, tipo: 'menor_no_lab', min };
    }

    return {
        code: 'TRASLAPE_EXCEDIDO',
        checkIncremental(state, candidateBlocks) {
            let nuevosMenoresNoLab = 0;
            let nuevosPermitidos = 0;

            for (let i = 0; i < candidateBlocks.length; i++) {
                const cb = candidateBlocks[i];
                const visto = new Set();
                for (let d = 0; d < DIAS_SEMANA.length; d++) {
                    if ((cb.diaMask & (1 << d)) === 0) continue;
                    const dayBlocks = state.ocupacionPorDia[d];
                    for (let k = 0; k < dayBlocks.length; k++) {
                        const existing = dayBlocks[k];
                        if (visto.has(existing)) continue;
                        visto.add(existing);

                        const ev = evaluarPar(cb, existing);
                        if (!ev.ok) return { ok: false, code: 'TRASLAPE_EXCEDIDO' };
                        if (ev.tipo === 'menor_no_lab') {
                            // Contar por cada día compartido, igual que detectarConflictosSemestral
                            nuevosMenoresNoLab += contarDiasComunes(cb, existing);
                        } else if (ev.tipo === 'permitido_lab') {
                            nuevosPermitidos += contarDiasComunes(cb, existing);
                        }
                    }
                }
                for (let j = i + 1; j < candidateBlocks.length; j++) {
                    const ev = evaluarPar(cb, candidateBlocks[j]);
                    if (!ev.ok) return { ok: false, code: 'TRASLAPE_EXCEDIDO' };
                    if (ev.tipo === 'menor_no_lab') {
                        nuevosMenoresNoLab += contarDiasComunes(cb, candidateBlocks[j]);
                    } else if (ev.tipo === 'permitido_lab') {
                        nuevosPermitidos += contarDiasComunes(cb, candidateBlocks[j]);
                    }
                }
            }

            if (state.traslapesMenoresNoLab + nuevosMenoresNoLab > periodCfg.maxCantidadTraslapesMenores) {
                return { ok: false, code: 'TRASLAPE_EXCEDIDO' };
            }

            return {
                ok: true,
                deltaMenoresNoLab: nuevosMenoresNoLab,
                deltaPermitidos: nuevosPermitidos,
            };
        },
        checkFull(blocks) {
            const violations = [];
            const minorOverlaps = [];
            const allowedOverlaps = [];

            for (let i = 0; i < blocks.length; i++) {
                for (let j = i + 1; j < blocks.length; j++) {
                    const b1 = blocks[i];
                    const b2 = blocks[j];
                    const ev = evaluarPar(b1, b2);
                    if (ev.tipo === 'none') continue;

                    for (const dia of diasComunes(b1, b2)) {
                        const info = { dia, minutos: ev.min, b1, b2 };
                        if (!ev.ok) {
                            violations.push({ code: 'TRASLAPE_EXCEDIDO', ...info });
                        } else if (ev.tipo === 'menor_no_lab') {
                            minorOverlaps.push(info);
                        } else if (ev.tipo === 'permitido_lab') {
                            allowedOverlaps.push(info);
                        }
                    }
                }
            }

            return { violations, minorOverlaps, allowedOverlaps };
        },
    };
}

/**
 * Crea la regla de límite diario de minutos (ej. 240 min en vacaciones).
 * @param {SchedulePolicyConfig} config
 * @param {boolean} esVacaciones
 */
function createDailyDurationLimitRule(config, esVacaciones) {
    const periodCfg = esVacaciones ? config.vacaciones : config.semestre;
    const maxMin = periodCfg.maxMinutosDiarios;
    const tiposLimitados = new Set(config.tiposConLimiteDiario || []);

    return {
        code: 'LIMITE_HORAS_DIARIAS',
        checkIncremental(state, candidateBlocks) {
            if (!Number.isFinite(maxMin)) return { ok: true };
            const deltaPorDia = [0, 0, 0, 0, 0, 0, 0];
            for (let i = 0; i < candidateBlocks.length; i++) {
                const cb = candidateBlocks[i];
                if (!tiposLimitados.has(cb.tipoSeccion)) continue;
                for (let d = 0; d < 7; d++) {
                    if (cb.diaMask & (1 << d)) {
                        deltaPorDia[d] += cb.duracionMin;
                    }
                }
            }
            for (let d = 0; d < 7; d++) {
                if (state.minutosLimitadosPorDia[d] + deltaPorDia[d] > maxMin) {
                    return { ok: false, code: 'LIMITE_HORAS_DIARIAS' };
                }
            }
            return { ok: true };
        },
        checkFull(blocks) {
            if (!Number.isFinite(maxMin)) return [];
            const totals = [0, 0, 0, 0, 0, 0, 0];
            for (const b of blocks) {
                if (!tiposLimitados.has(b.tipoSeccion)) continue;
                for (let d = 0; d < 7; d++) {
                    if (b.diaMask & (1 << d)) totals[d] += b.duracionMin;
                }
            }
            const violations = [];
            for (let d = 0; d < 7; d++) {
                if (totals[d] > maxMin) {
                    violations.push({
                        code: 'LIMITE_HORAS_DIARIAS',
                        dia: DIAS_SEMANA[d],
                        minutos: totals[d],
                        horas: parseFloat((totals[d] / 60).toFixed(2)),
                        maxHoras: maxMin / 60,
                    });
                }
            }
            return violations;
        },
    };
}

/**
 * Construye una instancia de SchedulePolicy.
 * @param {SchedulePolicyConfig} config
 * @param {{ esVacaciones?: boolean, admitirTraslapesPermitidos?: boolean }} [opts]
 */
export function createSchedulePolicy(config = FIUSAC_BASE_POLICY, opts = {}) {
    const esVacaciones = !!opts.esVacaciones;
    const admitirTraslapesPermitidos = opts.admitirTraslapesPermitidos !== false;
    const tiposLimitados = new Set(config.tiposConLimiteDiario || []);

    const pairwiseRule = createPairwiseOverlapRule(config, esVacaciones, admitirTraslapesPermitidos);
    const dailyRule = createDailyDurationLimitRule(config, esVacaciones);

    const rules = admitirTraslapesPermitidos
        ? [pairwiseRule, dailyRule]
        : [ZeroOverlapRule, dailyRule];

    return {
        id: config.id,
        version: config.version,
        config,
        esVacaciones,
        admitirTraslapesPermitidos,
        rules,

        createInitialState() {
            return {
                ocupacionPorDia: [[], [], [], [], [], [], []],
                minutosLimitadosPorDia: [0, 0, 0, 0, 0, 0, 0],
                traslapesMenoresNoLab: 0,
                traslapesPermitidos: 0,
                penalizacionStack: [],
            };
        },

        /**
         * Devuelve `{ ok, code? }` y, si es asignable, los deltas de traslapes que
         * aportaría (`deltaMenoresNoLab`, `deltaPermitidos`) para que el solver
         * pueda acotar y reutilizarlos en `apply` sin recalcular.
         */
        canAssign(state, candidate) {
            const blocks = candidate.bloques || [];
            let deltaMenoresNoLab = 0;
            let deltaPermitidos = 0;
            if (!admitirTraslapesPermitidos) {
                const z = ZeroOverlapRule.checkIncremental(state, blocks);
                if (!z.ok) return z;
            } else {
                const p = pairwiseRule.checkIncremental(state, blocks);
                if (!p.ok) return p;
                deltaMenoresNoLab = p.deltaMenoresNoLab || 0;
                deltaPermitidos = p.deltaPermitidos || 0;
            }
            const d = dailyRule.checkIncremental(state, blocks);
            if (!d.ok) return d;
            return { ok: true, deltaMenoresNoLab, deltaPermitidos };
        },

        /**
         * @param {Object} state
         * @param {Object} candidate
         * @param {{ deltaMenoresNoLab?: number, deltaPermitidos?: number }} [precheck]
         *   Resultado previo de `canAssign` sobre el MISMO estado (evita recalcular).
         */
        apply(state, candidate, precheck = null) {
            const blocks = candidate.bloques || [];
            let deltaMenores = 0;
            let deltaPermitidos = 0;

            if (admitirTraslapesPermitidos) {
                const p = precheck && precheck.ok ? precheck : pairwiseRule.checkIncremental(state, blocks);
                deltaMenores = p.deltaMenoresNoLab || 0;
                deltaPermitidos = p.deltaPermitidos || 0;
            }

            state.traslapesMenoresNoLab += deltaMenores;
            state.traslapesPermitidos += deltaPermitidos;
            state.penalizacionStack.push({ deltaMenores, deltaPermitidos });

            for (let i = 0; i < blocks.length; i++) {
                const b = blocks[i];
                const isLimited = tiposLimitados.has(b.tipoSeccion);
                for (let d = 0; d < 7; d++) {
                    if (b.diaMask & (1 << d)) {
                        state.ocupacionPorDia[d].push(b);
                        if (isLimited) {
                            state.minutosLimitadosPorDia[d] += b.duracionMin;
                        }
                    }
                }
            }
        },

        revert(state, candidate) {
            const blocks = candidate.bloques || [];
            const prev = state.penalizacionStack.pop();
            if (prev) {
                state.traslapesMenoresNoLab -= prev.deltaMenores;
                state.traslapesPermitidos -= prev.deltaPermitidos;
            }

            for (let i = blocks.length - 1; i >= 0; i--) {
                const b = blocks[i];
                const isLimited = tiposLimitados.has(b.tipoSeccion);
                for (let d = 0; d < 7; d++) {
                    if (b.diaMask & (1 << d)) {
                        state.ocupacionPorDia[d].pop();
                        if (isLimited) {
                            state.minutosLimitadosPorDia[d] -= b.duracionMin;
                        }
                    }
                }
            }
        },

        evaluateFull(items) {
            const blocks = (items || []).map(toTimeBlock);
            const pairwise = pairwiseRule.checkFull(blocks);
            const dailyViolations = dailyRule.checkFull(blocks);
            const zeroViolations = admitirTraslapesPermitidos ? [] : ZeroOverlapRule.checkFull(blocks);

            return {
                valido: pairwise.violations.length === 0 && dailyViolations.length === 0 && zeroViolations.length === 0,
                conflictos: pairwise.violations,
                traslapesMenores: pairwise.minorOverlaps,
                traslapesPermitidos: pairwise.allowedOverlaps,
                limitesHoras: dailyViolations,
                zeroViolations,
            };
        },
    };
}

function compararCiclo(a, b) {
    return String(a || '').replace('ciclo-', '').localeCompare(
        String(b || '').replace('ciclo-', ''),
        undefined,
        { numeric: true }
    );
}

function convertirConfigLocalAInterna(policyKey, version, rawConfig) {
    const c = rawConfig || {};
    const maxHorasVac = typeof c.maxHorasNoLabVacaciones === 'number' ? c.maxHorasNoLabVacaciones : 4;
    const permitirNoLabVac = !!c.permitirTraslapeNoLabVacaciones;
    return {
        id: policyKey || FIUSAC_BASE_POLICY.id,
        version: version || FIUSAC_BASE_POLICY.version,
        diasActivos: [...DIAS_SEMANA],
        tiposExentosTraslape: Array.isArray(c.tiposTraslapePermitido)
            ? [...c.tiposTraslapePermitido]
            : [...FIUSAC_BASE_POLICY.tiposExentosTraslape],
        tiposConLimiteDiario: Array.isArray(c.tiposNoLab)
            ? [...c.tiposNoLab]
            : [...FIUSAC_BASE_POLICY.tiposConLimiteDiario],
        semestre: {
            maxMinutosTraslape: typeof c.maxTraslapeNoLabMin === 'number' ? c.maxTraslapeNoLabMin : 50,
            maxCantidadTraslapesMenores: typeof c.maxTraslapesNoLabPermitidos === 'number' ? c.maxTraslapesNoLabPermitidos : 1,
            maxMinutosDiarios: Infinity,
        },
        vacaciones: {
            maxMinutosTraslape: permitirNoLabVac ? (typeof c.maxTraslapeNoLabMin === 'number' ? c.maxTraslapeNoLabMin : 50) : 0,
            maxCantidadTraslapesMenores: permitirNoLabVac ? (typeof c.maxTraslapesNoLabPermitidos === 'number' ? c.maxTraslapesNoLabPermitidos : 1) : 0,
            maxMinutosDiarios: maxHorasVac * 60,
        },
        exigirMismaSeccionLab: !!c.acoplarLabConMagistral,
        permitirTraslapeMismoCurso: true,
    };
}

/**
 * Registro de políticas 100% local, síncrono y determinista.
 * Combina políticas vigentes por especificidad creciente:
 * 1) carreraId: null, tipoPeriodo: null (base)
 * 2) carreraId: null, tipoPeriodo: <exacto>
 * 3) carreraId: <exacto>, tipoPeriodo: null
 * 4) carreraId: <exacto>, tipoPeriodo: <exacto>
 */
export const PolicyRegistry = {
    policies: Array.isArray(schedulePoliciesData?.policies) ? schedulePoliciesData.policies : [],

    /**
     * @param {{ carreraIds?: string[], tipoPeriodo?: string, cicloId?: string, admitirTraslapesPermitidos?: boolean, policyOverride?: Object, policiesList?: Array }} params
     */
    resolvePolicy({
        carreraIds = [],
        tipoPeriodo = 'semestre-impar',
        cicloId = null,
        admitirTraslapesPermitidos = true,
        policyOverride = null,
        policiesList = null,
    } = {}) {
        const esVacaciones = String(tipoPeriodo).startsWith('vacaciones');
        const source = Array.isArray(policiesList) ? policiesList : this.policies;

        // Filtrar por vigencia de ciclo
        const vigentes = source.filter(p =>
            p && (!p.vigenteDesdeCiclo || !cicloId || compararCiclo(p.vigenteDesdeCiclo, cicloId) <= 0)
        );

        const porVigencia = (a, b) => {
            if (!a.vigenteDesdeCiclo && !b.vigenteDesdeCiclo) return 0;
            if (!a.vigenteDesdeCiclo) return -1;
            if (!b.vigenteDesdeCiclo) return 1;
            return compararCiclo(a.vigenteDesdeCiclo, b.vigenteDesdeCiclo);
        };

        const capaBase = vigentes
            .filter(p => p.carreraId === null && p.tipoPeriodo === null)
            .sort(porVigencia);
        const capaPeriodo = vigentes
            .filter(p => p.carreraId === null && p.tipoPeriodo === tipoPeriodo)
            .sort(porVigencia);
        const capaCarrera = vigentes
            .filter(p => p.carreraId !== null && carreraIds.includes(p.carreraId) && p.tipoPeriodo === null)
            .sort(porVigencia);
        const capaEspecifica = vigentes
            .filter(p => p.carreraId !== null && carreraIds.includes(p.carreraId) && p.tipoPeriodo === tipoPeriodo)
            .sort(porVigencia);

        const capasOrdenadas = [...capaBase, ...capaPeriodo, ...capaCarrera, ...capaEspecifica];

        let activeKey = FIUSAC_BASE_POLICY.id;
        let activeVersion = FIUSAC_BASE_POLICY.version;
        let rawConfig = {};

        for (const p of capasOrdenadas) {
            if (p.policyKey) activeKey = p.policyKey;
            if (p.version) activeVersion = p.version;
            if (p.config && typeof p.config === 'object') {
                rawConfig = { ...rawConfig, ...p.config };
            }
        }

        // Aplicar override si viene en formato plano (schedulePolicies.json)
        if (policyOverride && typeof policyOverride === 'object') {
            const flatKeys = [
                'maxTraslapeNoLabMin', 'maxTraslapesNoLabPermitidos', 'tiposTraslapePermitido',
                'tiposNoLab', 'maxHorasNoLabVacaciones', 'permitirTraslapeNoLabVacaciones', 'acoplarLabConMagistral',
            ];
            for (const k of flatKeys) {
                if (k in policyOverride) rawConfig[k] = policyOverride[k];
            }
        }

        let merged = convertirConfigLocalAInterna(activeKey, activeVersion, rawConfig);

        // Aplicar override si viene en formato interno (semestre/vacaciones)
        if (policyOverride && typeof policyOverride === 'object') {
            merged = {
                ...merged,
                ...policyOverride,
                semestre: { ...merged.semestre, ...(policyOverride.semestre || {}) },
                vacaciones: { ...merged.vacaciones, ...(policyOverride.vacaciones || {}) },
            };
        }

        return createSchedulePolicy(merged, { esVacaciones, admitirTraslapesPermitidos });
    },
};
