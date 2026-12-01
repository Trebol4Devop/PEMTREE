/**
 * @fileoverview Parser declarativo y evaluador de restricciones de secciones FIUSAC.
 */

import { claveNombre } from '../data/catalogo.js';

/**
 * Normaliza el nombre de una carrera para comparación tolerante a acentos,
 * mayúsculas y errores tipográficos conocidos del catálogo (ej. "Ingienería").
 * @param {string} nombre
 * @returns {string}
 */
export function normalizarNombreCarrera(nombre) {
    return claveNombre(nombre)
        .replace(/^(?:ingenieria|ingieneria)\s+(?:en\s+)?/i, '')
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * Construye un mapa normalizado de nombre de carrera -> carreraId desde catalogo.carreras.
 * @param {Array<{id:string, nombre:string}>} carrerasCatalogo
 * @returns {Map<string, string>}
 */
export function construirIndiceCarreras(carrerasCatalogo = []) {
    const map = new Map();
    for (const c of carrerasCatalogo) {
        if (!c || !c.id) continue;
        if (c.nombre) {
            map.set(normalizarNombreCarrera(c.nombre), c.id);
        }
        map.set(normalizarNombreCarrera(c.id.replace(/_/g, ' ')), c.id);
    }
    return map;
}

/**
 * @typedef {Object} ParsedRestrictions
 * @property {boolean} tieneRestriccionOpaca
 * @property {number[]|null} digitosCarnePermitidos
 * @property {string[]|null} carrerasPermitidasIds
 * @property {string[]} carrerasPermitidasNombres
 * @property {boolean} soloPrimerIngreso
 * @property {boolean} soloCierre
 * @property {boolean} soloRepitentes
 * @property {string} rawText
 */

/**
 * Parsea el campo polimórfico `restricciones` de una sección del catálogo.
 * @param {boolean|string|null|undefined} restricciones
 * @param {Map<string, string>} [indiceCarreras]
 * @returns {ParsedRestrictions}
 */
export function parsearRestricciones(restricciones, indiceCarreras = new Map()) {
    if (!restricciones) {
        return {
            tieneRestriccionOpaca: false,
            digitosCarnePermitidos: null,
            carrerasPermitidasIds: null,
            carrerasPermitidasNombres: [],
            soloPrimerIngreso: false,
            soloCierre: false,
            soloRepitentes: false,
            rawText: '',
        };
    }

    if (restricciones === true) {
        return {
            tieneRestriccionOpaca: true,
            digitosCarnePermitidos: null,
            carrerasPermitidasIds: null,
            carrerasPermitidasNombres: [],
            soloPrimerIngreso: false,
            soloCierre: false,
            soloRepitentes: false,
            rawText: '',
        };
    }

    const texto = String(restricciones).trim();
    const upper = texto.toUpperCase();

    // 1) Terminación de carné: "CARNE FINALIZADO EN: 1,3,5,7,9"
    let digitosCarnePermitidos = null;
    const carneMatch = /CARN[EÉ]\s+FINALIZADO\s+EN:\s*([0-9,\s]+)/i.exec(texto);
    if (carneMatch) {
        const nums = carneMatch[1]
            .split(',')
            .map(s => parseInt(s.trim(), 10))
            .filter(n => Number.isInteger(n) && n >= 0 && n <= 9);
        if (nums.length > 0) {
            digitosCarnePermitidos = nums;
        }
    }

    // 2) Carreras permitidas: puede aparecer múltiples veces concatenadas
    // Ej: "SE PERMITEN ESTUDIANTES DE: INGENIERIA INDUSTRIAL SE PERMITEN ESTUDIANTES DE: INGENIERIA MECANICA INDUSTRIAL"
    const carrerasPermitidasNombres = [];
    const carrerasPermitidasIds = [];
    const carreraRegex = /SE\s+PERMITEN\s+ESTUDIANTES\s+DE:\s*([^]+?)(?=(?:\s+SE\s+PERMITEN\s+ESTUDIANTES\s+DE:|\s+SOLO\s+PARA|\s+SECCION\s+PARA|$))/gi;
    let m;
    while ((m = carreraRegex.exec(texto)) !== null) {
        const rawName = m[1].trim();
        if (!rawName) continue;
        carrerasPermitidasNombres.push(rawName);
        const norm = normalizarNombreCarrera(rawName);
        const id = indiceCarreras.get(norm);
        if (id && !carrerasPermitidasIds.includes(id)) {
            carrerasPermitidasIds.push(id);
        }
    }

    const soloPrimerIngreso = upper.includes('PRIMER INGRESO');
    const soloCierre = /\bDE\s+CIERRE\b|\bCIERRE\b/.test(upper);
    const soloRepitentes = upper.includes('REPITENTE');

    return {
        tieneRestriccionOpaca: false,
        digitosCarnePermitidos,
        carrerasPermitidasIds: carrerasPermitidasNombres.length > 0 ? carrerasPermitidasIds : null,
        carrerasPermitidasNombres,
        soloPrimerIngreso,
        soloCierre,
        soloRepitentes,
        rawText: texto,
    };
}

/**
 * Evalúa las restricciones parseadas contra el contexto del usuario y sus carreras.
 * Si un dato de perfil no fue declarado (`null`/`undefined`), NO descarta la sección:
 * la conserva y agrega una advertencia legible.
 *
 * @param {ParsedRestrictions} parsed
 * @param {{ carreraIds?: string[], contextoUsuario?: Object }} params
 * @returns {{ elegible: boolean, motivoDescarte: string|null, advertencias: string[], tieneRestriccionOpaca: boolean }}
 */
export function evaluarRestricciones(parsed, { carreraIds = [], contextoUsuario = {} } = {}) {
    const advertencias = [];

    if (!parsed) {
        return { elegible: true, motivoDescarte: null, advertencias, tieneRestriccionOpaca: false };
    }

    if (parsed.tieneRestriccionOpaca) {
        if (contextoUsuario?.excluirRestringidas) {
            return {
                elegible: false,
                motivoDescarte: 'restriccionOpaca',
                advertencias,
                tieneRestriccionOpaca: true,
            };
        }
        advertencias.push('Sección con restricción especial (sin detalle en el portal)');
        return { elegible: true, motivoDescarte: null, advertencias, tieneRestriccionOpaca: true };
    }

    // Carrera
    if (parsed.carrerasPermitidasIds && carreraIds.length > 0) {
        const intersecta = parsed.carrerasPermitidasIds.some(id => carreraIds.includes(id));
        if (!intersecta) {
            return {
                elegible: false,
                motivoDescarte: 'restriccionCarrera',
                advertencias,
                tieneRestriccionOpaca: false,
            };
        }
    }

    // Dígito de carné
    if (parsed.digitosCarnePermitidos) {
        const dig = contextoUsuario?.digitoCarne;
        if (dig !== null && dig !== undefined && dig !== '') {
            const num = Number(dig);
            if (!parsed.digitosCarnePermitidos.includes(num)) {
                return {
                    elegible: false,
                    motivoDescarte: 'restriccionCarne',
                    advertencias,
                    tieneRestriccionOpaca: false,
                };
            }
        } else {
            advertencias.push(`Carné terminado en ${parsed.digitosCarnePermitidos.join(', ')}`);
        }
    }

    // Primer ingreso: la facultad asigna el horario, por lo que se excluye al armar horario propio
    if (parsed.soloPrimerIngreso) {
        if (contextoUsuario?.esPrimerIngreso !== true) {
            return {
                elegible: false,
                motivoDescarte: 'soloPrimerIngreso',
                advertencias,
                tieneRestriccionOpaca: false,
            };
        }
    }

    // Cierre
    if (parsed.soloCierre) {
        if (contextoUsuario?.esCierre === false) {
            return {
                elegible: false,
                motivoDescarte: 'restriccionPerfil',
                advertencias,
                tieneRestriccionOpaca: false,
            };
        }
        if (contextoUsuario?.esCierre !== true) {
            advertencias.push('Solo estudiantes de cierre');
        }
    }

    // Repitentes
    if (parsed.soloRepitentes) {
        if (contextoUsuario?.esRepitente === false) {
            return {
                elegible: false,
                motivoDescarte: 'restriccionPerfil',
                advertencias,
                tieneRestriccionOpaca: false,
            };
        }
        if (contextoUsuario?.esRepitente !== true) {
            advertencias.push('Solo estudiantes repitentes');
        }
    }

    return {
        elegible: true,
        motivoDescarte: null,
        advertencias,
        tieneRestriccionOpaca: false,
    };
}
