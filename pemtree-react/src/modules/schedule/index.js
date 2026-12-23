/**
 * @fileoverview API pública del Generador de Horarios Óptimos (CSP + Branch-and-Bound).
 */

import { PolicyRegistry } from './policy.js';
import { resolverPeriodoDeBloque, construirDominios } from './domains.js';
import { resolverCSP } from './solver.js';
import { evaluarReglasAcademicas } from './academicRules.js';

/**
 * @typedef {Object} ScheduleRequest
 * @property {string[]} [carreraIds]
 * @property {{ tipo: 'sem'|'vac', numero: number }} bloque
 * @property {string[]} cursosObjetivo
 * @property {Array<{inicio:string, final:string, dias?:string[]}>} [intervalosDeseados]
 * @property {boolean} [admitirTraslapesPermitidos]
 * @property {Map<string, Object>} [votosPorSeccion]
 * @property {number} [topK]
 * @property {Object} [policyOverride]
 * @property {Object} [contextoUsuario]
 */

/**
 * Genera hasta `topK` horarios óptimos sin efectos secundarios en localStorage.
 * @param {ScheduleRequest} request
 */
export function generarHorariosOptimos(request) {
    const {
        carreraIds = [],
        bloque,
        cursosObjetivo = [],
        intervalosDeseados = [],
        admitirTraslapesPermitidos = true,
        votosPorSeccion = new Map(),
        topK = 5,
        policyOverride = null,
        contextoUsuario = {},
        pensumFile = null,
        promedio = 0,
        simultaneous = false,
    } = request || {};

    const periodoResuelto = resolverPeriodoDeBloque(bloque);

    const policy = PolicyRegistry.resolvePolicy({
        carreraIds,
        tipoPeriodo: periodoResuelto.tipoPeriodo,
        cicloId: periodoResuelto.cicloId,
        admitirTraslapesPermitidos,
        policyOverride,
    });

    const reglasAcademicas = evaluarReglasAcademicas({
        cursosObjetivo,
        pensumFile,
        esVacaciones: policy.esVacaciones,
        promedio,
        simultaneous,
    });

    const { variables, candidatosPorVariable, cursosSinApertura } = construirDominios({
        carreraIds,
        cursosObjetivo,
        periodoResuelto,
        intervalosDeseados,
        votosPorSeccion,
        contextoUsuario,
    });

    const forceEmptyDueToAcademicRule = reglasAcademicas.excedeCreditos;

    const solverRes = resolverCSP({
        variables,
        cursosSinApertura,
        policy,
        topK,
        maxCreditos: reglasAcademicas.maxCreditos,
        creditosPorCurso: reglasAcademicas.creditosPorCurso,
        forceEmptyDueToAcademicRule,
    });

    const excluidos = [...solverRes.excluidos];
    if (reglasAcademicas.excedeCreditos) {
        excluidos.unshift({
            codigoCurso: 'CRÉDITOS',
            nombreCurso: `Total ${reglasAcademicas.totalCreditos} / ${reglasAcademicas.maxCreditos} cr`,
            tipoSeccion: null,
            causa: 'excedeCreditosPromedio',
            ruleCode: null,
        });
    }

    return {
        periodoResuelto,
        politicaAplicada: {
            id: policy.id,
            version: policy.version,
            esVacaciones: policy.esVacaciones,
            admitirTraslapesPermitidos: policy.admitirTraslapesPermitidos,
        },
        reglasAcademicas,
        soluciones: solverRes.soluciones,
        mejorParcial: solverRes.mejorParcial,
        candidatosPorVariable,
        excluidos,
        diagnostico: solverRes.diagnostico,
    };
}

let solverWorkerInstance = null;
let workerRequestSeq = 0;
const pendingWorkerRequests = new Map();

function getSolverWorker() {
    if (typeof Worker === 'undefined') return null;
    if (solverWorkerInstance) return solverWorkerInstance;
    try {
        const worker = new Worker(new URL('./solver.worker.js', import.meta.url), { type: 'module' });
        worker.onmessage = (event) => {
            const { requestId, result, error } = event.data || {};
            const pending = pendingWorkerRequests.get(requestId);
            if (!pending) return;
            pendingWorkerRequests.delete(requestId);
            if (error) pending.reject(new Error(error));
            else pending.resolve(result);
        };
        worker.onerror = (err) => {
            for (const [id, pending] of pendingWorkerRequests.entries()) {
                pendingWorkerRequests.delete(id);
                pending.reject(err);
            }
            solverWorkerInstance = null;
        };
        solverWorkerInstance = worker;
        return worker;
    } catch {
        return null;
    }
}

function runSolverInWorker(policyParams, solverInput) {
    const worker = getSolverWorker();
    if (!worker) return null;
    const requestId = ++workerRequestSeq;
    return new Promise((resolve, reject) => {
        pendingWorkerRequests.set(requestId, { resolve, reject });
        try {
            worker.postMessage({ requestId, policyParams, solverInput });
        } catch (err) {
            pendingWorkerRequests.delete(requestId);
            reject(err);
        }
    });
}

/**
 * Versión asíncrona de `generarHorariosOptimos`: ejecuta `resolverCSP` en un Web Worker
 * para mantener el hilo principal fluido (con fallback síncrono automático).
 * @param {ScheduleRequest} request
 * @returns {Promise<Object>}
 */
export async function generarHorariosOptimosAsync(request) {
    const {
        carreraIds = [],
        bloque,
        cursosObjetivo = [],
        intervalosDeseados = [],
        admitirTraslapesPermitidos = true,
        votosPorSeccion = new Map(),
        topK = 5,
        policyOverride = null,
        contextoUsuario = {},
        pensumFile = null,
        promedio = 0,
        simultaneous = false,
    } = request || {};

    const periodoResuelto = resolverPeriodoDeBloque(bloque);

    const policyParams = {
        carreraIds,
        tipoPeriodo: periodoResuelto.tipoPeriodo,
        cicloId: periodoResuelto.cicloId,
        admitirTraslapesPermitidos,
        policyOverride,
    };

    const policy = PolicyRegistry.resolvePolicy(policyParams);

    const reglasAcademicas = evaluarReglasAcademicas({
        cursosObjetivo,
        pensumFile,
        esVacaciones: policy.esVacaciones,
        promedio,
        simultaneous,
    });

    const { variables, candidatosPorVariable, cursosSinApertura } = construirDominios({
        carreraIds,
        cursosObjetivo,
        periodoResuelto,
        intervalosDeseados,
        votosPorSeccion,
        contextoUsuario,
    });

    const forceEmptyDueToAcademicRule = reglasAcademicas.excedeCreditos;
    const solverInput = {
        variables,
        cursosSinApertura,
        topK,
        maxCreditos: reglasAcademicas.maxCreditos,
        creditosPorCurso: reglasAcademicas.creditosPorCurso,
        forceEmptyDueToAcademicRule,
    };

    let solverRes;
    try {
        const workerPromise = runSolverInWorker(policyParams, solverInput);
        solverRes = workerPromise ? await workerPromise : resolverCSP({ ...solverInput, policy });
    } catch {
        solverRes = resolverCSP({ ...solverInput, policy });
    }

    const excluidos = [...solverRes.excluidos];
    if (reglasAcademicas.excedeCreditos) {
        excluidos.unshift({
            codigoCurso: 'CRÉDITOS',
            nombreCurso: `Total ${reglasAcademicas.totalCreditos} / ${reglasAcademicas.maxCreditos} cr`,
            tipoSeccion: null,
            causa: 'excedeCreditosPromedio',
            ruleCode: null,
        });
    }

    return {
        periodoResuelto,
        politicaAplicada: {
            id: policy.id,
            version: policy.version,
            esVacaciones: policy.esVacaciones,
            admitirTraslapesPermitidos: policy.admitirTraslapesPermitidos,
        },
        reglasAcademicas,
        soluciones: solverRes.soluciones,
        mejorParcial: solverRes.mejorParcial,
        candidatosPorVariable,
        excluidos,
        diagnostico: solverRes.diagnostico,
    };
}

export {
    PolicyRegistry,
    FIUSAC_BASE_POLICY,
    createSchedulePolicy,
    DIAS_SEMANA,
} from './policy.js';
export { resolverPeriodoDeBloque, bloqueDePeriodId, calcularScoreVotoBayesiano } from './domains.js';
export {
    evaluarReglasAcademicas,
    calcularMaxCreditosPorPromedio,
    obtenerDatosPensumCurso,
} from './academicRules.js';
export {
    SCHEDULE_UPDATED_EVENT,
    getScheduleStorageKey,
    getScheduleBackupKey,
    readSavedSchedule,
    hasSavedSchedule,
    countSavedCourses,
    getScheduleBackup,
    clearScheduleBackup,
    applyGeneratedSchedule,
    restoreScheduleBackup,
} from './storage.js';
