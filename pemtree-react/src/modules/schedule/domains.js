/**
 * @fileoverview Construcción de variables CSP, dominios y trazabilidad de candidatas.
 */

import {
    getCatalogo,
    getCursoInfo,
    getCicloConDatos,
    getSeccionesDeCurso,
    getDocentePorId,
    claveSeccion,
} from '../data/catalogo.js';
import { tipoPeriodoDeBloque } from '../data/plannerWarnings.js';
import { diasAMask, parseHoraAMinutos } from './policy.js';
import { construirIndiceCarreras, parsearRestricciones, evaluarRestricciones } from './restrictions.js';

const TIPO_PERIODO_A_PERIOD_ID = {
    'semestre-impar': 'semestre1',
    'semestre-par': 'semestre2',
    'vacaciones-impar': 'vacaciones1',
    'vacaciones-par': 'vacaciones2',
};

const PERIOD_ID_A_LABEL = {
    semestre1: 'Semestre 1',
    semestre2: 'Semestre 2',
    vacaciones1: 'Vacaciones 1',
    vacaciones2: 'Vacaciones 2',
};

const PERIOD_ID_A_BLOQUE = {
    semestre1: { tipo: 'sem', numero: 1 },
    semestre2: { tipo: 'sem', numero: 2 },
    vacaciones1: { tipo: 'vac', numero: 1 },
    vacaciones2: { tipo: 'vac', numero: 2 },
};

/**
 * Convierte un periodId ('semestre1' | 'semestre2' | 'vacaciones1' | 'vacaciones2')
 * en el objeto bloque esperado por el optimizador.
 * @param {string} periodId
 * @returns {{ tipo: 'sem'|'vac', numero: number }}
 */
export function bloqueDePeriodId(periodId) {
    return PERIOD_ID_A_BLOQUE[periodId] || { tipo: 'sem', numero: 1 };
}

const PRIOR_NEUTRAL_C = 60;
const CONFIDENCE_MASS_M = 5;

/**
 * @typedef {Object} TimeWindow
 * @property {string} inicio - "HH:MM"
 * @property {string} final - "HH:MM"
 * @property {string[]} [dias] - Opcional; si se omite aplica a todos los días
 */

/**
 * @typedef {Object} OptionGroup
 * @property {string} id
 * @property {string} codigoCurso
 * @property {string} nombreCurso
 * @property {string} tipoSeccion
 * @property {string} seccion
 * @property {string} modalidad
 * @property {string} catedratico
 * @property {string} auxiliar
 * @property {Array} bloques
 * @property {Array} rawSlots
 * @property {number} scoreVoto
 * @property {number|null} pctRecomienda
 * @property {number} totalVotos
 * @property {string[]} advertenciasRestriccion
 * @property {boolean} tieneRestriccionOpaca
 */

/**
 * @typedef {Object} Variable
 * @property {string} id - `${codigoCurso}|${tipoSeccion}`
 * @property {string} codigoCurso
 * @property {string} nombreCurso
 * @property {string} tipoSeccion
 * @property {OptionGroup[]} dominio
 * @property {Array} descartadas
 */

/**
 * Resuelve tipoPeriodo, periodId y el ciclo con datos más reciente para un bloque del planificador.
 * @param {{ tipo: 'sem'|'vac', numero: number }} bloque
 */
export function resolverPeriodoDeBloque(bloque) {
    const blockId = `${bloque?.tipo === 'vac' ? 'vac' : 'sem'}-${bloque?.numero || 1}`;
    const tipoPeriodo = tipoPeriodoDeBloque(blockId) || 'semestre-impar';
    const periodId = TIPO_PERIODO_A_PERIOD_ID[tipoPeriodo] || 'semestre1';
    const periodLabel = PERIOD_ID_A_LABEL[periodId] || 'Semestre 1';
    const cicloInfo = getCicloConDatos(tipoPeriodo);

    return {
        blockId,
        tipoPeriodo,
        periodId,
        periodLabel,
        cicloId: cicloInfo ? cicloInfo.cicloId : null,
        esHistorico: cicloInfo ? !!cicloInfo.datoAnterior : false,
        vigenteId: cicloInfo ? cicloInfo.vigenteId : null,
        lastRun: cicloInfo ? cicloInfo.lastRun : null,
    };
}

/**
 * Estimador Bayesiano independiente por (curso_codigo, tipoSeccion, seccion).
 * Nunca hereda votos de MAGISTRAL hacia LABORATORIO o PRACTICA.
 * @param {{ total?: number, pct_recomienda?: number|null }|null|undefined} stats
 * @returns {number}
 */
export function calcularScoreVotoBayesiano(stats) {
    if (!stats || !stats.total || stats.total <= 0 || stats.pct_recomienda == null) {
        return PRIOR_NEUTRAL_C;
    }
    const R = Number(stats.total);
    const p = Number(stats.pct_recomienda);
    return (R * p + CONFIDENCE_MASS_M * PRIOR_NEUTRAL_C) / (R + CONFIDENCE_MASS_M);
}

function bloquesEnVentanas(bloques, ventanas) {
    if (!Array.isArray(ventanas) || ventanas.length === 0) return true;
    const windowsParsed = ventanas.map(w => ({
        ini: parseHoraAMinutos(w.inicio),
        fin: parseHoraAMinutos(w.final),
        diaMask: Array.isArray(w.dias) && w.dias.length > 0 ? diasAMask(w.dias) : null,
    }));

    return bloques.every(b => {
        if (b.inicioMin <= 0 && b.finalMin <= 0) return true;
        return windowsParsed.some(w => {
            if (w.diaMask !== null && (b.diaMask & w.diaMask) !== b.diaMask) return false;
            return b.inicioMin >= w.ini && b.finalMin <= w.fin;
        });
    });
}

/**
 * Construye las variables CSP, dominios y el catálogo completo de candidatas/descartadas.
 */
export function construirDominios({
    carreraIds = [],
    cursosObjetivo = [],
    periodoResuelto,
    intervalosDeseados = [],
    votosPorSeccion = new Map(),
    contextoUsuario = {},
}) {
    const catalogo = getCatalogo();
    const indiceCarreras = construirIndiceCarreras(catalogo?.carreras || []);
    const { tipoPeriodo, cicloId, esHistorico } = periodoResuelto;

    const variables = [];
    const candidatosPorVariable = {};
    const cursosSinApertura = [];

    const modalidadesPermitidas = Array.isArray(contextoUsuario?.modalidades) && contextoUsuario.modalidades.length > 0
        ? new Set(contextoUsuario.modalidades.map(m => String(m).toUpperCase()))
        : null;

    const tiposOmitidosPorCurso = contextoUsuario?.tiposOmitidosPorCurso || {};
    const seccionesFijadas = contextoUsuario?.seccionesFijadas || {};
    const seccionesExcluidas = contextoUsuario?.seccionesExcluidas || {};

    for (const rawCodigo of cursosObjetivo) {
        const codigo = String(rawCodigo);
        const curso = getCursoInfo(codigo);
        const nombreCurso = curso?.nombre || `Curso ${codigo}`;

        // Verificar si la carrera aplica al curso (si el curso tiene carreras definidas y carreraIds también)
        const cursoCarreras = Array.isArray(curso?.carreras) ? curso.carreras : [];
        const perteneceACarrera = carreraIds.length === 0 || cursoCarreras.length === 0
            || cursoCarreras.some(c => carreraIds.includes(c));

        const seccionesRaw = cicloId
            ? getSeccionesDeCurso(codigo, { ciclo: cicloId, tipoPeriodo })
            : [];

        if (!curso || seccionesRaw.length === 0) {
            cursosSinApertura.push({
                codigoCurso: codigo,
                nombreCurso,
                razon: !curso ? 'cursoNoEncontrado' : 'sinAperturaEnPeriodo',
            });
            continue;
        }

        // Agrupar atómicamente por (tipoSeccion, seccion)
        const porTipoYSeccion = new Map();
        for (const s of seccionesRaw) {
            const tipoSeccion = String(s.tipoSeccion || 'MAGISTRAL').toUpperCase();
            const seccion = String(s.seccion || '').trim().toUpperCase() || '?';
            const groupKey = `${tipoSeccion}|${seccion}`;
            if (!porTipoYSeccion.has(groupKey)) {
                porTipoYSeccion.set(groupKey, {
                    tipoSeccion,
                    seccion,
                    slots: [],
                });
            }
            porTipoYSeccion.get(groupKey).slots.push(s);
        }

        // Desacoplar en variables por tipoSeccion
        const tiposPresentes = new Set([...porTipoYSeccion.values()].map(g => g.tipoSeccion));
        const omitidos = new Set((tiposOmitidosPorCurso[codigo] || []).map(t => String(t).toUpperCase()));

        for (const tipoSeccion of tiposPresentes) {
            const varId = `${codigo}|${tipoSeccion}`;
            const elegibles = [];
            const descartadas = [];

            const gruposDelTipo = [...porTipoYSeccion.values()].filter(g => g.tipoSeccion === tipoSeccion);

            for (const grupo of gruposDelTipo) {
                const { seccion, slots } = grupo;
                const first = slots[0];
                const modalidad = String(first.modalidad || 'PRESENCIAL').toUpperCase();
                const catedratico = (getDocentePorId(first.catedraticoId) || {}).nombre || '';
                const auxiliar = (getDocentePorId(first.auxiliarId) || {}).nombre || '';

                const bloques = slots.map(s => {
                    const inicioMin = parseHoraAMinutos(s.inicio);
                    const finalMin = parseHoraAMinutos(s.final);
                    const dias = Array.isArray(s.dias) ? [...s.dias] : [];
                    return {
                        diaMask: diasAMask(dias),
                        dias,
                        inicioMin,
                        finalMin,
                        duracionMin: Math.max(0, finalMin - inicioMin),
                        tipoSeccion,
                        codigo,
                        seccion,
                    };
                });

                const rawSlots = slots.map(s => ({
                    codigo,
                    nombre: nombreCurso,
                    seccion,
                    modalidad,
                    tipo: tipoSeccion,
                    edificio: s.edificio || '',
                    salon: s.salon || '',
                    inicio: s.inicio || '',
                    final: s.final || '',
                    dias: Array.isArray(s.dias) ? [...s.dias] : [],
                    catedratico: (getDocentePorId(s.catedraticoId) || {}).nombre || '',
                    auxiliar: (getDocentePorId(s.auxiliarId) || {}).nombre || '',
                    restricciones: s.restricciones ?? false,
                    periodo_restriccion: s.periodo_restriccion || null,
                    ciclo: s.ciclo,
                    datoAnterior: esHistorico,
                }));

                const repKey = claveSeccion(codigo, seccion, tipoSeccion);
                const stats = votosPorSeccion instanceof Map ? votosPorSeccion.get(repKey) : null;
                const scoreVoto = calcularScoreVotoBayesiano(stats);

                const baseOption = {
                    id: `${varId}|${seccion}`,
                    codigoCurso: codigo,
                    nombreCurso,
                    tipoSeccion,
                    seccion,
                    modalidad,
                    catedratico,
                    auxiliar,
                    bloques,
                    rawSlots,
                    scoreVoto,
                    pctRecomienda: stats && stats.total > 0 ? stats.pct_recomienda : null,
                    totalVotos: stats ? (stats.total || 0) : 0,
                    advertenciasRestriccion: [],
                    tieneRestriccionOpaca: false,
                };

                // 1) Omitido por usuario (ej. laboratorio ya ganado)
                if (omitidos.has(tipoSeccion)) {
                    descartadas.push({ ...baseOption, motivo: 'omitidoPorUsuario' });
                    continue;
                }

                // 2) Modalidad CERRADO
                if (modalidad === 'CERRADO') {
                    descartadas.push({ ...baseOption, motivo: 'CERRADO' });
                    continue;
                }

                // 3) Carrera del curso
                if (!perteneceACarrera) {
                    descartadas.push({ ...baseOption, motivo: 'restriccionCarrera' });
                    continue;
                }

                // 4) Filtro de modalidad
                if (modalidadesPermitidas && !modalidadesPermitidas.has(modalidad)) {
                    descartadas.push({ ...baseOption, motivo: 'modalidadExcluida' });
                    continue;
                }

                // 5) Secciones excluidas manualmente por usuario
                const excluidasVar = seccionesExcluidas[varId] || seccionesExcluidas[codigo] || [];
                if (excluidasVar.map(s => String(s).toUpperCase()).includes(seccion)) {
                    descartadas.push({ ...baseOption, motivo: 'excluidaPorUsuario' });
                    continue;
                }

                // 6) Secciones fijadas manualmente (pin)
                const fijada = seccionesFijadas[varId] || (tipoSeccion === 'MAGISTRAL' ? seccionesFijadas[codigo] : null);
                if (fijada && String(fijada).toUpperCase() !== seccion) {
                    descartadas.push({ ...baseOption, motivo: 'noFijada' });
                    continue;
                }

                // 7) Restricciones del portal (evaluar todas las de sus bloques)
                let motivoRestriccion = null;
                const advSet = new Set();
                let opaca = false;
                const ctxCurso = {
                    ...contextoUsuario,
                    esPrimerIngreso: false,
                };
                for (const s of slots) {
                    const parsed = parsearRestricciones(s.restricciones, indiceCarreras);
                    const ev = evaluarRestricciones(parsed, { carreraIds, contextoUsuario: ctxCurso });
                    if (!ev.elegible) {
                        motivoRestriccion = ev.motivoDescarte;
                        break;
                    }
                    if (ev.tieneRestriccionOpaca) opaca = true;
                    for (const a of ev.advertencias) advSet.add(a);
                }
                if (motivoRestriccion) {
                    descartadas.push({ ...baseOption, motivo: motivoRestriccion });
                    continue;
                }

                // 8) Ventanas horarias deseadas
                if (!bloquesEnVentanas(bloques, intervalosDeseados)) {
                    descartadas.push({ ...baseOption, motivo: 'fueraDeIntervalo' });
                    continue;
                }

                baseOption.advertenciasRestriccion = [...advSet];
                baseOption.tieneRestriccionOpaca = opaca;
                elegibles.push(baseOption);
            }

            candidatosPorVariable[varId] = {
                id: varId,
                codigoCurso: codigo,
                nombreCurso,
                tipoSeccion,
                omitido: omitidos.has(tipoSeccion),
                elegibles,
                descartadas,
            };

            if (!omitidos.has(tipoSeccion)) {
                variables.push({
                    id: varId,
                    codigoCurso: codigo,
                    nombreCurso,
                    tipoSeccion,
                    dominio: elegibles,
                    descartadas,
                });
            }
        }
    }

    return {
        variables,
        candidatosPorVariable,
        cursosSinApertura,
    };
}
