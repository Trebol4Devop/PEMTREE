// modules/data/catalogo.js - Catálogo unificado (carreras, cursos, docentes) y reputación
//
// Expone el catálogo local (public/json/catalogo.json) y la reputación de docentes
// agregada desde Supabase (vista docente_reputation + voto del usuario actual).
// La reputación se fusiona en memoria con el catálogo; no bloquea si Supabase
// no está configurado.
//
// Modelo v4: además de la apertura por tipoPeriodo, expone secciones/horarios
// (getSeccionesDeCurso) y horarios por periodo (getHorariosPorPeriodo).
// Nota: el catálogo referencia docentes con ids `doc_rol_...`; Supabase usa uuids.
// La reputación se une por (claveNombre|rol) en cargarReputacion().

import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import { aplicarFiltroPaletaCarreras } from '../../theme/palettes';

const CATALOGO_URL = '/json/catalogo.json';
const CATALOGO_META_URL = '/json/catalogo-meta.json';
const CATALOGO_PENSUMS_URL = '/json/catalogo-pensums.json';

let catalogo = null;          // objeto completo del catálogo (o null si aún no carga)
let catalogoPromise = null;   // evita fetchs duplicados mientras carga
let catalogoMeta = null;
let catalogoMetaPromise = null;
let catalogoPensums = null;
let catalogoPensumsPromise = null;
let reputacionCache = null;   // Map<"curso_codigo|tipo_seccion|seccion", { curso_codigo, tipo_seccion, seccion, total, recomendados, pct_recomienda, miVoto }>
let reputacionPromise = null;
let docenteIndex = null;      // Map<id catálogo `doc_*`, docente> (caché perezoso)
let cursoIndex = null;        // Map<codigo, curso> (caché perezoso)

// ---------- Normalización de nombres (misma regla que el pipeline) ----------

export function normalizarNombre(n) {
    if (!n) return '';
    return String(n).replace(/\s+/g, ' ').trim().toUpperCase();
}

export function claveNombre(n) {
    return normalizarNombre(n)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
}

// ---------- Catálogo ----------

export async function cargarCatalogo(force = false) {
    if (catalogo && !force) return catalogo;
    if (catalogoPromise && !force) return catalogoPromise;
    catalogoPromise = fetch(CATALOGO_URL)
        .then(res => {
            if (!res.ok) throw new Error(`Catálogo no disponible (${res.status})`);
            return res.json();
        })
        .then(data => {
            catalogo = aplicarFiltroPaletaCarreras(data);
            docenteIndex = null;
            cursoIndex = null;
            return catalogo;
        })
        .catch(err => {
            catalogoPromise = null;
            throw err;
        });
    return catalogoPromise;
}

export async function cargarCatalogoMeta(force = false) {
    if (!force) {
        if (catalogo) return catalogo;
        if (catalogoPensums) return catalogoPensums;
        if (catalogoMeta) return catalogoMeta;
        if (catalogoMetaPromise) return catalogoMetaPromise;
    }
    catalogoMetaPromise = fetch(CATALOGO_META_URL)
        .then(res => {
            if (!res.ok) throw new Error(`Catálogo meta no disponible (${res.status})`);
            return res.json();
        })
        .then(data => {
            catalogoMeta = aplicarFiltroPaletaCarreras(data);
            return catalogoMeta;
        })
        .catch(err => {
            catalogoMetaPromise = null;
            throw err;
        });
    return catalogoMetaPromise;
}

export async function cargarCatalogoPensums(force = false) {
    if (!force) {
        if (catalogo) return catalogo;
        if (catalogoPensums) return catalogoPensums;
        if (catalogoPensumsPromise) return catalogoPensumsPromise;
    }
    catalogoPensumsPromise = fetch(CATALOGO_PENSUMS_URL)
        .then(res => {
            if (!res.ok) throw new Error(`Catálogo pensums no disponible (${res.status})`);
            return res.json();
        })
        .then(data => {
            catalogoPensums = aplicarFiltroPaletaCarreras(data);
            if (!catalogo) cursoIndex = null;
            return catalogoPensums;
        })
        .catch(err => {
            catalogoPensumsPromise = null;
            throw err;
        });
    return catalogoPensumsPromise;
}

export function getCatalogo() {
    return catalogo;
}

export function getCatalogoPensums() {
    return catalogo || catalogoPensums || null;
}

function getCatalogoBase() {
    return catalogo || catalogoPensums || catalogoMeta || null;
}

/**
 * Información del pensum en el catálogo por nombre de archivo (p. ej. 'ciencias_y_sistemas_22.json').
 * @returns {{id:string, file:string, carrera:string, nombre:string, cohort:string, vigencia:string, clar:boolean}|null}
 */
export function getPensumInfo(file) {
    const base = getCatalogoBase();
    if (!base || !Array.isArray(base.pensums)) return null;
    const f = String(file || '').split('/').pop();
    if (!f) return null;
    return base.pensums.find(p => p.file === f || p.id === f) || null;
}

/**
 * Carrera del catálogo a la que pertenece un pensum (por nombre de archivo).
 * @returns {{id:string, nombre:string, pensums:string[], colores:object, cursos:string[]}|null}
 */
export function getCarreraDePensum(file) {
    const base = getCatalogoBase();
    const info = getPensumInfo(file);
    if (!info || !base || !Array.isArray(base.carreras)) return null;
    return base.carreras.find(c => c.id === info.carrera) || null;
}

export function getCursoInfo(codigo) {
    const src = catalogo || catalogoPensums;
    if (!src || !Array.isArray(src.cursos)) return null;
    if (!cursoIndex) {
        cursoIndex = new Map(src.cursos.map(curso => [String(curso.codigo), curso]));
    }
    return cursoIndex.get(String(codigo)) || null;
}

// ---------- Reputación de Secciones (Supabase) ----------

export function claveSeccion(cursoCodigo, seccion, tipoSeccion = 'MAGISTRAL') {
    const c = String(cursoCodigo || '').trim();
    const t = String(tipoSeccion || 'MAGISTRAL').trim().toUpperCase();
    const s = String(seccion || '').trim().toUpperCase();
    return `${c}|${t}|${s}`;
}

export async function cargarReputacion(force = false) {
    if (reputacionCache && !force) return reputacionCache;
    if (reputacionPromise && !force) return reputacionPromise;
    if (!isSupabaseConfigured || !supabase) {
        reputacionCache = new Map();
        return reputacionCache;
    }
    reputacionPromise = (async () => {
        const map = new Map();
        try {
            const { data, error } = await supabase
                .from('seccion_reputation')
                .select('curso_codigo, tipo_seccion, seccion, total, recomendados, pct_recomienda');
            if (error) throw error;
            for (const fila of data || []) {
                const tipoSeccion = String(fila.tipo_seccion || 'MAGISTRAL').trim().toUpperCase();
                const key = claveSeccion(fila.curso_codigo, fila.seccion, tipoSeccion);
                map.set(key, {
                    curso_codigo: String(fila.curso_codigo).trim(),
                    tipo_seccion: tipoSeccion,
                    seccion: String(fila.seccion).trim().toUpperCase(),
                    total: fila.total,
                    recomendados: fila.recomendados,
                    pct_recomienda: fila.pct_recomienda,
                    miVoto: null,
                });
            }

            const { data: { user } } = await supabase.auth.getUser();
            if (user) {
                const { data: misVotos, error: errVotos } = await supabase
                    .from('seccion_reviews')
                    .select('curso_codigo, tipo_seccion, seccion, recomienda')
                    .eq('user_id', user.id);
                if (!errVotos) {
                    for (const voto of misVotos || []) {
                        const tipoSeccion = String(voto.tipo_seccion || 'MAGISTRAL').trim().toUpperCase();
                        const key = claveSeccion(voto.curso_codigo, voto.seccion, tipoSeccion);
                        const rec = map.get(key) || {
                            curso_codigo: String(voto.curso_codigo).trim(),
                            tipo_seccion: tipoSeccion,
                            seccion: String(voto.seccion).trim().toUpperCase(),
                            total: 0,
                            recomendados: 0,
                            pct_recomienda: null,
                            miVoto: null,
                        };
                        rec.miVoto = voto.recomienda;
                        map.set(key, rec);
                    }
                }
            }
        } catch (err) {
            console.warn('No se pudo cargar la reputación de secciones:', err.message);
        }
        reputacionCache = map;
        return map;
    })();
    return reputacionPromise;
}

export function getReputacionSeccion(cursoCodigo, seccion, tipoSeccion = 'MAGISTRAL') {
    if (!reputacionCache || !cursoCodigo || !seccion) return null;
    return reputacionCache.get(claveSeccion(cursoCodigo, seccion, tipoSeccion)) || null;
}

/**
 * Registra/actualiza el voto del usuario actual sobre una sección de curso (1 voto por usuario/curso/tipo_sección/sección).
 * @returns {{data:object|null, error:object|null}}
 */
export async function recomendarSeccion(cursoCodigo, seccion, recomienda, tipoSeccion = 'MAGISTRAL') {
    if (!isSupabaseConfigured || !supabase) {
        return { data: null, error: { message: 'Supabase no está configurado' } };
    }
    if (!cursoCodigo || !seccion) {
        return { data: null, error: { message: 'Curso o sección no válidos' } };
    }
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
        return { data: null, error: { message: 'Necesitas iniciar sesión para opinar' } };
    }
    const c = String(cursoCodigo).trim();
    const t = String(tipoSeccion || 'MAGISTRAL').trim().toUpperCase();
    const s = String(seccion).trim().toUpperCase();
    const { data, error } = await supabase
        .from('seccion_reviews')
        .upsert(
            {
                curso_codigo: c,
                tipo_seccion: t,
                seccion: s,
                user_id: user.id,
                recomienda: !!recomienda,
            },
            { onConflict: 'curso_codigo,tipo_seccion,seccion,user_id' }
        );
    if (!error) {
        reputacionCache = null;
        reputacionPromise = null;
    }
    return { data, error };
}

// ---------- Modelo v4: secciones y horarios por periodo ----------

export function getDocentePorId(docenteId) {
    if (!catalogo || !Array.isArray(catalogo.docentes)) return null;
    if (!docenteIndex) docenteIndex = new Map(catalogo.docentes.map(d => [d.id, d]));
    return docenteIndex.get(docenteId) || null;
}

/**
 * Secciones (horarios) de un curso desde el catálogo, opcionalmente filtradas por
 * (ciclo, tipoPeriodo). Cada sección trae `restricciones`, `periodo_restriccion`,
 * `anio` y referencias a docentes (catedraticoId/auxiliarId). Las de ciclos
 * anteriores quedan etiquetadas con su `ciclo` para distinguir vigente vs. histórico.
 */
export function getSeccionesDeCurso(codigo, { ciclo, tipoPeriodo } = {}) {
    const curso = getCursoInfo(codigo);
    if (!curso || !Array.isArray(curso.secciones)) return [];
    return curso.secciones.filter(s =>
        (!ciclo || s.ciclo === ciclo) &&
        (!tipoPeriodo || s.tipoPeriodo === tipoPeriodo)
    );
}

// ---------- Horarios por periodo (migración Fase 2) ----------

const PERIODO_A_TIPO_PERIODO = {
    semestre1: 'semestre-impar',
    semestre2: 'semestre-par',
    vacaciones1: 'vacaciones-impar',
    vacaciones2: 'vacaciones-par',
};

function ordenCiclo(a, b) {
    return String(a).replace('ciclo-', '').localeCompare(String(b).replace('ciclo-', ''), undefined, { numeric: true });
}

/**
 * Elige el ciclo más reciente que capturó un tipoPeriodo. Si el ciclo vigente
 * no lo capturó (p. ej. el portal borró el periodo), cae al ciclo anterior con
 * `datoAnterior: true` para conservar la última info acumulada.
 */
function cicloConDatos(catalogo, tipoPeriodo) {
    const ciclos = (catalogo.ciclosAcademicos || []).slice().sort((a, b) => ordenCiclo(a.id, b.id));
    const vigente = ciclos[ciclos.length - 1] || null;
    for (let i = ciclos.length - 1; i >= 0; i--) {
        const c = ciclos[i];
        if ((c.periodosCapturados || []).includes(tipoPeriodo)) {
            return {
                cicloId: c.id,
                lastRun: c.lastRun || null,
                vigenteId: vigente ? vigente.id : null,
                datoAnterior: vigente ? c.id !== vigente.id : false,
            };
        }
    }
    return null;
}

/**
 * Ciclo más reciente con datos capturados para un tipoPeriodo (público).
 * @returns {{cicloId:string, datoAnterior:boolean, vigenteId:string}|null}
 */
export function getCicloConDatos(tipoPeriodo) {
    const base = getCatalogoBase();
    if (!base) return null;
    return cicloConDatos(base, tipoPeriodo);
}

/**
 * Horarios de un periodo desde el catálogo (migración Fase 2): agrega las
 * secciones de todos los cursos para el (ciclo, tipoPeriodo) elegido y las
 * devuelve con el esquema que consume scraper.js/ScheduleBuilder (campo `tipo`
 * = tipoSeccion, `catedratico`/`auxiliar` resueltos por id a nombre).
 * Cada objeto lleva `ciclo` y `datoAnterior` para etiquetar procedencia.
 * @param {string} periodId 'semestre1'|'semestre2'|'vacaciones1'|'vacaciones2'
 * @param {{ciclo?:string}} [opts] forzar un ciclo específico
 * @returns {Promise<Array>}
 */
export async function getHorariosPorPeriodo(periodId, { ciclo } = {}) {
    const catalogo = await cargarCatalogo();
    if (!catalogo || !Array.isArray(catalogo.cursos)) return [];
    const tp = PERIODO_A_TIPO_PERIODO[periodId];
    if (!tp) return [];

    let objetivo;
    if (ciclo) {
        objetivo = { cicloId: ciclo, datoAnterior: false };
    } else {
        objetivo = cicloConDatos(catalogo, tp);
    }
    if (!objetivo) return [];

    const out = [];
    for (const curso of catalogo.cursos) {
        const codigo = String(curso.codigo);
        for (const s of curso.secciones || []) {
            if (s.tipoPeriodo !== tp || s.ciclo !== objetivo.cicloId) continue;
            out.push({
                codigo,
                nombre: curso.nombre || '',
                seccion: s.seccion || '',
                modalidad: s.modalidad || '',
                tipo: s.tipoSeccion || 'MAGISTRAL',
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
                datoAnterior: objetivo.datoAnterior,
            });
        }
    }
    out.sort((a, b) => a.codigo.localeCompare(b.codigo, undefined, { numeric: true }));
    return out;
}
