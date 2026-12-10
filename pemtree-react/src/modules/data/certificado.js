import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { getPensumKey } from './cursos.js';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const CERT_KEY_PREFIX = 'pemtree_certificado';
const MODE_KEY_PREFIX = 'pemtree_visualizador_modo';
export const CERTIFICADO_UPDATED_EVENT = 'pemtree-certificado-updated';

export function normalizarCodigoCurso(codigo) {
    const raw = String(codigo ?? '').trim();
    if (!raw) return '';
    return /^\d+$/.test(raw) ? raw.padStart(4, '0') : raw.toUpperCase();
}

export function getCertificadoStorageKey() {
    let pensumKey = getPensumKey();
    if (!pensumKey) {
        try {
            const saved = localStorage.getItem('pemtree_pensum_actual');
            if (saved) {
                pensumKey = saved.split('/').pop().replace(/\.json$/i, '');
            }
        } catch {
            // ignore
        }
    }
    return pensumKey ? `${CERT_KEY_PREFIX}_${pensumKey}` : CERT_KEY_PREFIX;
}

export function getVisualizadorModoKey() {
    const pensumKey = getPensumKey();
    return pensumKey ? `${MODE_KEY_PREFIX}_${pensumKey}` : MODE_KEY_PREFIX;
}

export function getModoVisualizador() {
    const saved = localStorage.getItem(getVisualizadorModoKey());
    if (saved === 'certificado' || saved === 'normal') return saved;
    return cargarCertificado() ? 'certificado' : 'normal';
}

export function setModoVisualizador(modo) {
    const value = modo === 'certificado' ? 'certificado' : 'normal';
    localStorage.setItem(getVisualizadorModoKey(), value);
}

export function cargarCertificado() {
    try {
        const raw = localStorage.getItem(getCertificadoStorageKey());
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || !Array.isArray(parsed.cursos)) return null;
        return parsed;
    } catch {
        return null;
    }
}

export function guardarCertificado(certificado) {
    localStorage.setItem(getCertificadoStorageKey(), JSON.stringify(certificado));
    window.dispatchEvent(new CustomEvent(CERTIFICADO_UPDATED_EVENT, { detail: certificado }));
}

export function limpiarCertificado() {
    localStorage.removeItem(getCertificadoStorageKey());
    setModoVisualizador('normal');
    window.dispatchEvent(new CustomEvent(CERTIFICADO_UPDATED_EVENT, { detail: null }));
}

/**
 * Deduce el período académico FIUSAC a partir del mes y año de aprobación en el certificado.
 * - Ene-Feb: Vacaciones de Diciembre del año anterior (cierre/retrasada entre 2do sem y 1er sem)
 * - Mar-May: 1er Semestre del año
 * - Jun-Jul: Vacaciones de Junio del año
 * - Ago-Nov: 2do Semestre del año
 * - Dic: Vacaciones de Diciembre del año
 */
export function deducirPeriodoDesdeFecha(mes, anio) {
    const m = Number(mes);
    const y = Number(anio);
    if (!m || !y) {
        return {
            tipo: 'sem',
            numero: 1,
            anio: y || 0,
            id: 'sin-fecha',
            label: 'Sin fecha',
            shortLabel: 'Sin fecha',
            sortKey: 0
        };
    }

    if (m >= 3 && m <= 5) {
        return {
            tipo: 'sem',
            numero: 1,
            anio: y,
            id: `${y}-sem-1`,
            label: `1er Semestre ${y}`,
            shortLabel: `1er Sem. ${y}`,
            sortKey: y * 10 + 2
        };
    }

    if (m >= 6 && m <= 7) {
        return {
            tipo: 'vac',
            numero: 1,
            anio: y,
            id: `${y}-vac-1`,
            label: `Vacaciones Junio ${y}`,
            shortLabel: `Vac. Jun ${y}`,
            sortKey: y * 10 + 3
        };
    }

    if (m >= 8 && m <= 11) {
        return {
            tipo: 'sem',
            numero: 2,
            anio: y,
            id: `${y}-sem-2`,
            label: `2do Semestre ${y}`,
            shortLabel: `2do Sem. ${y}`,
            sortKey: y * 10 + 4
        };
    }

    const vacAnio = m <= 2 ? y - 1 : y;
    return {
        tipo: 'vac',
        numero: 2,
        anio: vacAnio,
        id: `${vacAnio}-vac-2`,
        label: `Vacaciones Diciembre ${vacAnio}`,
        shortLabel: `Vac. Dic ${vacAnio}`,
        sortKey: vacAnio * 10 + 5
    };
}

function agruparLineasPagina(textItems) {
    const rows = new Map();
    for (const item of textItems) {
        const str = item.str?.trim();
        if (!str) continue;
        const x = item.transform?.[4] ?? 0;
        const y = item.transform?.[5] ?? 0;

        let targetKey = null;
        for (const existingY of rows.keys()) {
            if (Math.abs(existingY - y) <= 3.5) {
                targetKey = existingY;
                break;
            }
        }
        if (targetKey === null) {
            targetKey = y;
            rows.set(targetKey, []);
        }
        rows.get(targetKey).push({ x, str });
    }

    return Array.from(rows.entries())
        .sort(([yA], [yB]) => yB - yA)
        .map(([, items]) =>
            items
                .sort((a, b) => a.x - b.x)
                .map(i => i.str)
                .join(' ')
                .replace(/\s+/g, ' ')
                .trim()
        )
        .filter(Boolean);
}

/**
 * Extrae cursos aprobados, fechas (mes/año), promedio y créditos desde un PDF de certificado FIUSAC/USAC.
 * No guarda ni retorna datos personales (nombre, CUI, carné).
 */
export async function extraerCertificadoDesdePDF(file) {
    const buffer = await file.arrayBuffer();
    const loadingTask = pdfjsLib.getDocument({ data: buffer });
    const pdf = await loadingTask.promise;

    const allLines = [];
    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
        const page = await pdf.getPage(pageNum);
        const content = await page.getTextContent();
        const pageLines = agruparLineasPagina(content.items || []);
        allLines.push(...pageLines);
    }

    const rowRegex = /(?:^|\s)(\d{3,4})\s+(\d{1,2})\s+(.+?)\s+(\d{2,3}|EQU|APROB|APR)\s+(\d{2})[-/](\d{4})(?:\s|$)/i;
    const promedioRegex = /PROMEDIO\s*:?\s*(\d+(?:[.,]\d+)?)/i;
    const creditosRegex = /CR[ÉE]DITOS\s+APROBADOS\s+(\d+)\s+DE\s+UN\s+TOTAL\s+DE\s*:?\s*(\d+)/i;
    const fechaEmisionRegex = /Fecha:\s*(\d{2}\/\d{2}\/\d{4}(?:\s+\d{2}:\d{2}:\d{2})?)/i;
    const carreraRegex = /(INGENIER[IÍ]A\s+[A-ZÁÉÍÓÚÑ\s]+)/;

    const cursosByCode = new Map();
    let promedio = null;
    let creditosAprobados = null;
    let creditosTotal = null;
    let fechaEmision = null;
    let carrera = null;

    for (const line of allLines) {
        const rowMatch = line.match(rowRegex);
        if (rowMatch) {
            const [, rawCode, rawCred, rawName, rawNota, rawMes, rawAnio] = rowMatch;
            const codigo = normalizarCodigoCurso(rawCode);
            const creditos = Number(rawCred) || 0;
            const nombre = rawName.replace(/\\O/g, 'Ñ').trim();
            const notaUpper = rawNota.toUpperCase();
            const esEquivalencia = notaUpper === 'EQU' || notaUpper === 'APROB' || notaUpper === 'APR';
            const nota = esEquivalencia ? notaUpper : Number(rawNota);
            const mes = Number(rawMes);
            const anio = Number(rawAnio);
            const periodo = deducirPeriodoDesdeFecha(mes, anio);

            const prev = cursosByCode.get(codigo);
            const currSort = anio * 100 + mes;
            const prevSort = prev ? prev.anio * 100 + prev.mes : -1;
            if (!prev || currSort >= prevSort) {
                cursosByCode.set(codigo, {
                    codigo,
                    creditos,
                    nombre,
                    nota,
                    esEquivalencia,
                    mes,
                    anio,
                    fechaTexto: `${String(mes).padStart(2, '0')}-${anio}`,
                    periodoId: periodo.id,
                    periodoLabel: periodo.label,
                    periodoShortLabel: periodo.shortLabel,
                    periodoTipo: periodo.tipo,
                    periodoNumero: periodo.numero,
                    periodoAnio: periodo.anio,
                    periodoSortKey: periodo.sortKey
                });
            }
            continue;
        }

        if (promedio === null) {
            const promMatch = line.match(promedioRegex);
            if (promMatch) {
                promedio = Number(promMatch[1].replace(',', '.'));
            }
        }

        if (creditosAprobados === null) {
            const credMatch = line.match(creditosRegex);
            if (credMatch) {
                creditosAprobados = Number(credMatch[1]);
                creditosTotal = Number(credMatch[2]);
            }
        }

        if (fechaEmision === null) {
            const fechaMatch = line.match(fechaEmisionRegex);
            if (fechaMatch) {
                fechaEmision = fechaMatch[1];
            }
        }

        if (carrera === null && /INGENIER[IÍ]A\s+/.test(line) && !/FACULTAD\s+DE\s+INGENIER/i.test(line)) {
            const carrMatch = line.match(carreraRegex);
            if (carrMatch) {
                carrera = carrMatch[1].trim();
            }
        }
    }

    const cursos = Array.from(cursosByCode.values()).sort((a, b) =>
        a.periodoSortKey - b.periodoSortKey || a.codigo.localeCompare(b.codigo)
    );

    if (cursos.length === 0) {
        throw new Error('No se encontraron cursos válidos en el PDF. Asegúrate de subir un certificado de estudios de Ingeniería USAC.');
    }

    return {
        archivoNombre: file.name,
        fechaCarga: new Date().toISOString(),
        fechaEmision,
        carrera,
        promedio,
        creditosAprobados,
        creditosTotal,
        cursos
    };
}

export function getCertificadoCodigosSet(certificado) {
    const set = new Set();
    if (!certificado?.cursos) return set;
    for (const c of certificado.cursos) {
        const norm = normalizarCodigoCurso(c.codigo);
        if (norm) set.add(norm);
    }
    return set;
}

export function getCertificadoMapaPorCodigo(certificado) {
    const map = new Map();
    if (!certificado?.cursos) return map;
    for (const c of certificado.cursos) {
        const norm = normalizarCodigoCurso(c.codigo);
        if (norm) map.set(norm, c);
    }
    return map;
}

export function esCursoAprobadoEnCertificado(curso, certCodigosSet) {
    if (!curso || !certCodigosSet || certCodigosSet.size === 0) return false;
    return certCodigosSet.has(normalizarCodigoCurso(curso.codigo));
}

export function sincronizarProgresoConCertificado(certificado, cursos, cursoMap, storageManager) {
    if (!certificado || !Array.isArray(cursos) || !storageManager) return;
    const certSet = getCertificadoCodigosSet(certificado);
    cursos.forEach(c => {
        const aprobado = certSet.has(normalizarCodigoCurso(c.codigo));
        c.completado = aprobado;
        if (aprobado) c.cursando = false;
    });
    storageManager.actualizarDisponibilidad(cursos, cursoMap);
    storageManager.actualizarContadorCreditos(cursos);
    storageManager.guardarProgreso(cursos);
}

export function agruparCursosCertificadoPorPeriodo(certificado) {
    if (!certificado?.cursos?.length) return [];
    const groups = new Map();
    for (const c of certificado.cursos) {
        const periodo = deducirPeriodoDesdeFecha(c.mes, c.anio);
        if (!groups.has(periodo.id)) {
            groups.set(periodo.id, {
                ...periodo,
                cursos: [],
                creditos: 0
            });
        }
        const g = groups.get(periodo.id);
        g.cursos.push(c);
        g.creditos += Number(c.creditos) || 0;
    }
    return Array.from(groups.values()).sort((a, b) => a.sortKey - b.sortKey);
}
