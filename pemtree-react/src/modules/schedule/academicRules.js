/**
 * @fileoverview Reglas académicas FIUSAC: límite de créditos por promedio y carrera simultánea.
 */

import { getCursoInfo } from '../data/catalogo.js';

const SIMULTANEOUS_BONUS = 5;

/**
 * Calcula el máximo de créditos permitidos por semestre según promedio y carrera simultánea.
 * @param {number} promedio
 * @param {boolean} [simultaneous=false]
 * @returns {number}
 */
export function calcularMaxCreditosPorPromedio(promedio, simultaneous = false) {
    const prom = Number(promedio) || 0;
    let base;
    if (prom <= 70) base = 32;
    else if (prom <= 85) base = 37;
    else base = 42;
    return simultaneous ? base + SIMULTANEOUS_BONUS : base;
}

/**
 * Obtiene créditos de un curso en un pensum específico.
 * @param {string} codigo
 * @param {string|null} [pensumFile]
 */
export function obtenerDatosPensumCurso(codigo, pensumFile = null) {
    const c = String(codigo);
    const info = getCursoInfo(c);
    if (!info) {
        return {
            codigo: c,
            nombre: `Curso ${c}`,
            creditos: 0,
        };
    }

    const cleanFile = pensumFile ? String(pensumFile).split('/').pop() : null;
    const pensumEntry = (info.pensums || []).find(p => cleanFile && p.file === cleanFile)
        || (info.pensums || [])[0]
        || null;

    return {
        codigo: c,
        nombre: info.nombre || `Curso ${c}`,
        creditos: Number(pensumEntry?.creditos ?? info.creditos ?? 0) || 0,
    };
}

/**
 * Evalúa las reglas académicas de créditos por promedio en el bloque.
 */
export function evaluarReglasAcademicas({
    cursosObjetivo = [],
    pensumFile = null,
    esVacaciones = false,
    promedio = 0,
    simultaneous = false,
}) {
    const codigos = cursosObjetivo.map(c => String(c));
    const creditosPorCurso = {};
    let totalCreditos = 0;

    for (const cod of codigos) {
        const datos = obtenerDatosPensumCurso(cod, pensumFile);
        creditosPorCurso[cod] = datos.creditos;
        totalCreditos += datos.creditos;
    }

    const maxCreditos = esVacaciones
        ? Infinity
        : calcularMaxCreditosPorPromedio(promedio, simultaneous);
    const excedeCreditos = !esVacaciones && totalCreditos > maxCreditos;
    const excesoCreditos = excedeCreditos ? totalCreditos - maxCreditos : 0;

    return {
        totalCreditos,
        maxCreditos,
        excedeCreditos,
        excesoCreditos,
        creditosPorCurso,
    };
}
