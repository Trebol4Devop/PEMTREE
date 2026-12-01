import { getHorariosPorPeriodo } from './catalogo.js';
import { PolicyRegistry } from '../schedule/policy.js';

let cachedData = {};

const TIPO_LAB = 'LABORATORIO';
const TIPO_PRACTICA = 'PRACTICA';
// Categorías "no laboratorio" del portal oficial (MAGISTRAL, TRABAJO_DIRIGIDO, DIBUJO)
const TIPOS_NO_LAB = ['MAGISTRAL', 'TRABAJO_DIRIGIDO', 'DIBUJO'];

export async function cargarHorarios(periodId) {
    if (cachedData[periodId]) return cachedData[periodId];

    // Tras la migración, los horarios se leen del catálogo unificado
    // (cursos[].secciones acumuladas por ciclo). Se usa el ciclo más reciente
    // con datos para el periodo; si el vigente no lo capturó, se cae al anterior
    // con `datoAnterior: true` (los objetos lo etiquetan).
    const data = await getHorariosPorPeriodo(periodId);
    cachedData[periodId] = data;
    return data;
}

export function getTipo(horario) {
    return horario.tipo || 'MAGISTRAL';
}

export function esLaboratorio(horario) {
    return getTipo(horario) === TIPO_LAB;
}

export function esTraslapePermitido(horario) {
    const t = getTipo(horario);
    return t === TIPO_LAB || t === TIPO_PRACTICA;
}

export function esNoLaboratorio(horario) {
    return TIPOS_NO_LAB.includes(getTipo(horario));
}

export function minutos(hora) {
    if (!hora || typeof hora !== 'string') return 0;
    const [h, m] = hora.split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
}

export function duracionMinutos(horario) {
    return minutos(horario.final) - minutos(horario.inicio);
}

export function calcularTraslapeMinutos(h1, h2) {
    const diasComunes = (h1.dias || []).filter(d => (h2.dias || []).includes(d));
    if (diasComunes.length === 0) return 0;
    
    const ini1 = minutos(h1.inicio);
    const fin1 = minutos(h1.final);
    const ini2 = minutos(h2.inicio);
    const fin2 = minutos(h2.final);
    
    if (fin1 <= ini2 || fin2 <= ini1) return 0;
    
    return Math.min(fin1, fin2) - Math.max(ini1, ini2);
}

export function hayTraslape(h1, h2) {
    return calcularTraslapeMinutos(h1, h2) > 0;
}

export function detectarConflictosSemestral(horarios) {
    const policy = PolicyRegistry.resolvePolicy({
        tipoPeriodo: 'semestre-impar',
        admitirTraslapesPermitidos: true,
    });
    const ev = policy.evaluateFull(horarios);

    const conflictos = ev.conflictos.map(c => ({
        dia: c.dia,
        curso1: c.b1.raw || c.b1,
        curso2: c.b2.raw || c.b2,
        minutos: c.minutos,
    }));
    const traslapesMenores = ev.traslapesMenores.map(c => ({
        dia: c.dia,
        curso1: c.b1.raw || c.b1,
        curso2: c.b2.raw || c.b2,
        minutos: c.minutos,
    }));

    return {
        conflictos,
        traslapesMenores50: traslapesMenores,
        tieneTraslapeMayor50: conflictos.length > 0,
        unicoTraslapeMenor50: traslapesMenores.length === 1 ? traslapesMenores[0] : null
    };
}

export function validarReglasVacaciones(horarios) {
    const policy = PolicyRegistry.resolvePolicy({
        tipoPeriodo: 'vacaciones-impar',
        admitirTraslapesPermitidos: true,
    });
    const ev = policy.evaluateFull(horarios);

    const traslapes = ev.conflictos.map(c => ({
        tipo: 'TRASLAPE',
        dia: c.dia,
        curso1: c.b1.raw || c.b1,
        curso2: c.b2.raw || c.b2,
    }));
    const limitesHoras = ev.limitesHoras.map(l => ({
        tipo: 'LIMITE_HORAS',
        dia: l.dia,
        horas: l.horas,
        max: l.maxHoras,
    }));
    const errores = [...traslapes, ...limitesHoras];

    return {
        errores,
        tieneErrores: errores.length > 0,
        traslapes,
        limitesHoras,
    };
}

export function validarHorarioCompleto(horarios, esVacaciones) {
    if (esVacaciones) {
        return validarReglasVacaciones(horarios);
    }
    return detectarConflictosSemestral(horarios);
}

export function formatearHorario(horario) {
    const diasStr = (horario.dias || []).map(d => d.substring(0, 2).toUpperCase()).join(' ');
    return `${diasStr} ${horario.inicio}-${horario.final}`;
}

export function formatearDuracion(horario) {
    const min = duracionMinutos(horario);
    const h = Math.floor(min / 60);
    const m = min % 60;
    if (h === 0) return `${m}min`;
    if (m === 0) return `${h}h`;
    return `${h}h ${m}min`;
}