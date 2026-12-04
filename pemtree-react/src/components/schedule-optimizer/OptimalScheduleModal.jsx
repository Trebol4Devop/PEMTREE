import { useState, useMemo, useEffect, useCallback } from 'react';
import {
    CalendarCheck,
    Clock,
    SlidersHorizontal,
    AlertTriangle,
    Check,
    Copy,
    ArrowLeft,
    Plus,
    Trash2,
    Pin,
    Ban,
    ChevronDown,
    ChevronUp,
    ThumbsUp,
    Layers,
    Sparkles,
    Search,
    X,
} from 'lucide-react';
import { Modal, Button, Input, Select, WarningBanner } from '../ui';
import HelpButton from '../onboarding/HelpButton';
import useCloseOnEscape from '../onboarding/useCloseOnEscape';
import { useOnboarding } from '../../context/OnboardingContext';
import { OPTIMAL_SCHEDULE_TUTORIAL_STEP } from '../../onboarding/tutorials';
import { cargarCatalogo, cargarReputacion } from '../../modules/data/catalogo';
import {
    generarHorariosOptimos,
    resolverPeriodoDeBloque,
    hasSavedSchedule,
    countSavedCourses,
    applyGeneratedSchedule,
    evaluarReglasAcademicas,
} from '../../modules/schedule';
import SchedulePreviewGrid from './SchedulePreviewGrid';

const CAUSA_LABELS = {
    sinAperturaEnPeriodo: 'No abrió en el último ciclo registrado de este período',
    cursoNoEncontrado: 'No encontrado en el catálogo de horarios',
    fueraDeIntervalo: 'Todas sus secciones están fuera de tu franja horaria',
    restringidaPorPrimerIngreso: 'Exclusiva para primer ingreso (horario asignado por la facultad)',
    restringidaPorCarreraOCarne: 'Todas sus secciones tienen restricción de carrera, carné o perfil',
    modalidadExcluida: 'No tiene secciones en la modalidad seleccionada',
    filtradaPorUsuario: 'Todas sus secciones fueron excluidas manualmente',
    cerradaEnPortal: 'Todas sus secciones figuran como CERRADO en el portal',
    conflictoPolitica: 'Conflicto de horario o regla académica con los demás cursos',
    excedeCreditosPromedio: 'El total de créditos excede el máximo permitido por tu promedio',
};

const RULE_LABELS = {
    CERO_TRASLAPES: 'Cero traslapes activado',
    TRASLAPE_EXCEDIDO: 'Traslape excede el límite permitido',
    LIMITE_HORAS_DIARIAS: 'Excede el límite de 4h magistrales/día en vacaciones',
};

const MOTIVO_DESCARTADA_LABELS = {
    CERRADO: 'Cerrada en portal',
    fueraDeIntervalo: 'Fuera de franja horaria',
    soloPrimerIngreso: 'Exclusiva de primer ingreso (asignación de facultad)',
    restriccionCarrera: 'Restringida a otra carrera',
    restriccionCarne: 'No coincide tu dígito de carné',
    restriccionPerfil: 'Restricción de perfil (cierre o repitente de otro curso)',
    restriccionOpaca: 'Restricción especial sin detalle',
    modalidadExcluida: 'Otra modalidad',
    excluidaPorUsuario: 'Excluida por ti',
    noFijada: 'Otra sección fijada',
    omitidoPorUsuario: 'Componente omitido',
};

function formatMinutesAsHours(min) {
    if (!min || min <= 0) return '0 min';
    const h = Math.floor(min / 60);
    const m = min % 60;
    if (h === 0) return `${m} min`;
    if (m === 0) return `${h}h`;
    return `${h}h ${m}m`;
}

function formatDias(dias) {
    return (dias || []).map(d => d.substring(0, 2).toUpperCase()).join(' ');
}

function buildCopySummary(solucion, periodoResuelto) {
    const lines = [
        `Horario Óptimo #${solucion.rank} — ${periodoResuelto.periodLabel}${periodoResuelto.cicloId ? ` (${periodoResuelto.cicloId})` : ''}`,
        `Reputación: ${solucion.metricas.reputacionPromedio != null ? `${solucion.metricas.reputacionPromedio}%` : 'Sin votos'} | Traslapes permitidos: ${solucion.metricas.traslapesPermitidos} | Tiempo muerto: ${formatMinutesAsHours(solucion.metricas.horasMuertasMin)}`,
        '',
    ];
    for (const opt of solucion.asignacion) {
        const horarios = opt.rawSlots
            .map(s => `${formatDias(s.dias)} ${s.inicio}-${s.final}`)
            .join(', ');
        lines.push(`• ${opt.codigoCurso} ${opt.nombreCurso} [${opt.tipoSeccion} Sec. ${opt.seccion}] — ${horarios} (${opt.modalidad})`);
    }
    return lines.join('\n');
}

export default function OptimalScheduleModal({
    isOpen,
    onClose,
    bloque,
    cursosObjetivo = [],
    availableCourses = null,
    carreraIds = [],
    pensumFile = null,
    promedio = 0,
    simultaneous = false,
    onApplied,
}) {
    const { openTutorialStep, isOnboardingModalOpen } = useOnboarding();
    const allowCourseSelection = Array.isArray(availableCourses);

    // Máquina de estados: 'config' | 'calculating' | 'empty' | 'preview' | 'confirmReplace'
    const [step, setStep] = useState('config');

    // Selección de cursos cuando se abre desde el Armador de Horarios
    const [selectedCodes, setSelectedCodes] = useState(() => (
        Array.isArray(cursosObjetivo) ? cursosObjetivo.map(String) : []
    ));
    const [courseQuery, setCourseQuery] = useState('');

    const effectiveCursosObjetivo = allowCourseSelection ? selectedCodes : cursosObjetivo;

    const courseNameByCode = useMemo(() => {
        const map = new Map();
        if (Array.isArray(availableCourses)) {
            for (const c of availableCourses) {
                if (c?.codigo) map.set(String(c.codigo), c.nombre || String(c.codigo));
            }
        }
        return map;
    }, [availableCourses]);

    const filteredAvailableCourses = useMemo(() => {
        if (!allowCourseSelection || !availableCourses) return [];
        const selectedSet = new Set(selectedCodes);
        const norm = (s) => String(s || '')
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .trim();
        const terms = norm(courseQuery).split(/\s+/).filter(Boolean);
        return availableCourses
            .filter(c => {
                const code = String(c.codigo);
                if (selectedSet.has(code)) return false;
                if (terms.length === 0) return true;
                const hay = norm(`${code} ${c.nombre || ''}`);
                return terms.every(t => hay.includes(t));
            })
            .slice(0, 40);
    }, [allowCourseSelection, availableCourses, selectedCodes, courseQuery]);

    // Parámetros configurables (preservados al ir/volver entre vistas)
    const [intervalos, setIntervalos] = useState([{ inicio: '07:00', final: '21:00' }]);
    const [admitirTraslapes, setAdmitirTraslapes] = useState(true);
    const [topK, setTopK] = useState(5);
    const [promedioLocal, setPromedioLocal] = useState(() => (promedio > 0 ? String(promedio) : ''));
    const [showAdvanced, setShowAdvanced] = useState(false);
    const [modalidades, setModalidades] = useState(['PRESENCIAL', 'SEMIPRESENCIAL', 'VIRTUAL']);
    const [digitoCarne, setDigitoCarne] = useState('');
    const [excluirRestringidas, setExcluirRestringidas] = useState(false);
    const [tiposOmitidosPorCurso, setTiposOmitidosPorCurso] = useState({});
    const [seccionesFijadas, setSeccionesFijadas] = useState({});
    const [seccionesExcluidas, setSeccionesExcluidas] = useState({});

    // Resultados efímeros en memoria (cero escritura en localStorage)
    const [result, setResult] = useState(null);
    const [selectedIdx, setSelectedIdx] = useState(0);
    const [showingPartial, setShowingPartial] = useState(false);
    const [showCandidates, setShowCandidates] = useState(false);
    const [copied, setCopied] = useState(false);
    const [catalogoReady, setCatalogoReady] = useState(false);

    // Cargar catálogo y reputación al abrir
    useEffect(() => {
        if (!isOpen) return;
        let active = true;
        Promise.all([cargarCatalogo(), cargarReputacion().catch(() => new Map())])
            .then(() => { if (active) setCatalogoReady(true); })
            .catch(() => { if (active) setCatalogoReady(true); });
        return () => { active = false; };
    }, [isOpen]);

    // Escape seguro solo cuando el modal de tutorial/ayuda NO está encima
    useCloseOnEscape(() => {
        if (!isOpen || isOnboardingModalOpen) return;
        onClose();
    });

    const periodoResuelto = useMemo(() => {
        if (!catalogoReady || !bloque) return resolverPeriodoDeBloque(bloque || { tipo: 'sem', numero: 1 });
        return resolverPeriodoDeBloque(bloque);
    }, [catalogoReady, bloque]);

    const periodHasSaved = useMemo(() => {
        return hasSavedSchedule(periodoResuelto.periodId);
    }, [periodoResuelto.periodId]);

    const savedCoursesCount = useMemo(() => {
        return countSavedCourses(periodoResuelto.periodId);
    }, [periodoResuelto.periodId]);

    // Evaluación en vivo de reglas académicas (créditos por promedio)
    const reglasPreview = useMemo(() => {
        if (!catalogoReady || !bloque) return null;
        return evaluarReglasAcademicas({
            cursosObjetivo: effectiveCursosObjetivo,
            pensumFile,
            esVacaciones: bloque.tipo === 'vac',
            promedio: Number(promedioLocal) || 0,
            simultaneous,
        });
    }, [catalogoReady, bloque, effectiveCursosObjetivo, pensumFile, promedioLocal, simultaneous]);

    const runOptimization = useCallback(async (overrides = {}) => {
        setStep('calculating');
        setShowingPartial(false);
        setCopied(false);

        await cargarCatalogo();
        const votosMap = await cargarReputacion().catch(() => new Map());

        const effectiveIntervalos = overrides.intervalos ?? intervalos;
        const effectiveTraslapes = overrides.admitirTraslapes ?? admitirTraslapes;
        const effectiveFijadas = overrides.seccionesFijadas ?? seccionesFijadas;
        const effectiveExcluidas = overrides.seccionesExcluidas ?? seccionesExcluidas;
        const effectiveOmitidos = overrides.tiposOmitidosPorCurso ?? tiposOmitidosPorCurso;

        setTimeout(() => {
            const res = generarHorariosOptimos({
                carreraIds,
                bloque,
                cursosObjetivo: effectiveCursosObjetivo,
                intervalosDeseados: effectiveIntervalos,
                admitirTraslapesPermitidos: effectiveTraslapes,
                votosPorSeccion: votosMap,
                topK: Number(topK) || 5,
                pensumFile,
                promedio: Number(promedioLocal) || 0,
                simultaneous,
                contextoUsuario: {
                    digitoCarne: digitoCarne === '' ? null : Number(digitoCarne),
                    esPrimerIngreso: false,
                    excluirRestringidas,
                    modalidades: modalidades.length === 3 ? undefined : modalidades,
                    tiposOmitidosPorCurso: effectiveOmitidos,
                    seccionesFijadas: effectiveFijadas,
                    seccionesExcluidas: effectiveExcluidas,
                },
            });

            setResult(res);
            setSelectedIdx(0);
            setStep(res.soluciones.length > 0 ? 'preview' : 'empty');
        }, 30);
    }, [
        intervalos, admitirTraslapes, seccionesFijadas, seccionesExcluidas,
        tiposOmitidosPorCurso, carreraIds, bloque, effectiveCursosObjetivo, topK,
        pensumFile, promedioLocal, simultaneous, digitoCarne,
        excluirRestringidas, modalidades,
    ]);

    const activeSolution = useMemo(() => {
        if (!result) return null;
        if (showingPartial && result.mejorParcial) return result.mejorParcial;
        return result.soluciones[selectedIdx] || null;
    }, [result, selectedIdx, showingPartial]);

    const handleApply = () => {
        if (!activeSolution) return;
        if (periodHasSaved && step !== 'confirmReplace') {
            setStep('confirmReplace');
            return;
        }
        applyGeneratedSchedule(periodoResuelto.periodId, activeSolution);
        onApplied?.({
            periodId: periodoResuelto.periodId,
            periodLabel: periodoResuelto.periodLabel,
            replaced: periodHasSaved,
        });
    };

    const handleCopySummary = async () => {
        if (!activeSolution) return;
        const text = buildCopySummary(activeSolution, periodoResuelto);
        try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 2500);
        } catch {
            /* clipboard no disponible */
        }
    };

    const toggleModalidad = (mod) => {
        setModalidades(prev => {
            if (prev.includes(mod)) {
                return prev.length > 1 ? prev.filter(m => m !== mod) : prev;
            }
            return [...prev, mod];
        });
    };

    const handleQuickPin = (opt) => {
        const varId = `${opt.codigoCurso}|${opt.tipoSeccion}`;
        const next = { ...seccionesFijadas };
        if (next[varId] === opt.seccion) delete next[varId];
        else next[varId] = opt.seccion;
        setSeccionesFijadas(next);
        runOptimization({ seccionesFijadas: next });
    };

    const handleQuickExclude = (opt) => {
        const varId = `${opt.codigoCurso}|${opt.tipoSeccion}`;
        const current = seccionesExcluidas[varId] || [];
        const next = {
            ...seccionesExcluidas,
            [varId]: current.includes(opt.seccion) ? current : [...current, opt.seccion],
        };
        setSeccionesExcluidas(next);
        runOptimization({ seccionesExcluidas: next });
    };

    const handleToggleOmitComponent = (codigoCurso, tipoSeccion) => {
        const cur = tiposOmitidosPorCurso[codigoCurso] || [];
        const nextList = cur.includes(tipoSeccion)
            ? cur.filter(t => t !== tipoSeccion)
            : [...cur, tipoSeccion];
        const next = { ...tiposOmitidosPorCurso, [codigoCurso]: nextList };
        setTiposOmitidosPorCurso(next);
        return next;
    };

    if (!isOpen || !bloque) return null;

    const esVacaciones = bloque.tipo === 'vac';
    const modalSize = step === 'preview' ? 'xl' : 'lg';

    const headerActions = (
        <div className="flex items-center gap-1.5">
            <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-[#E6EFF5] text-[#3B6988] dark:bg-[#1A2B38] dark:text-[#6BA3C8]">
                {periodoResuelto.periodLabel}
                {periodoResuelto.cicloId ? ` · ${periodoResuelto.cicloId.replace('ciclo-', '')}` : ''}
            </span>
            <HelpButton
                onClick={() => openTutorialStep('planificador', OPTIMAL_SCHEDULE_TUTORIAL_STEP)}
                title="Ayuda sobre el Generador de Horarios Óptimos"
                className="max-sm:min-w-[44px] max-sm:min-h-[44px]"
            />
        </div>
    );

    const modalTitle = step === 'preview'
        ? 'Alternativas de Horario Óptimo'
        : step === 'confirmReplace'
            ? 'Confirmar reemplazo de horario'
            : step === 'empty'
                ? 'Sin combinaciones exactas'
                : 'Generador de Horarios Óptimos';

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            title={modalTitle}
            icon={CalendarCheck}
            headerActions={headerActions}
            size={modalSize}
            borderless
            contentClassName="optimizer-course-scroll"
            footer={
                step === 'config' ? (
                    <>
                        <Button variant="ghost" onClick={onClose} className="max-sm:min-h-[44px]">
                            Cancelar
                        </Button>
                        <Button
                            variant="primary"
                            onClick={() => runOptimization()}
                            disabled={effectiveCursosObjetivo.length === 0}
                            className="max-sm:min-h-[44px]"
                        >
                            <Sparkles size={16} className="mr-1.5" />
                            Generar horarios
                        </Button>
                    </>
                ) : step === 'empty' ? (
                    <>
                        <Button variant="ghost" onClick={() => setStep('config')} className="max-sm:min-h-[44px]">
                            <ArrowLeft size={16} className="mr-1.5" />
                            Ajustar parámetros
                        </Button>
                        <Button variant="secondary" onClick={onClose} className="max-sm:min-h-[44px]">
                            Cerrar
                        </Button>
                    </>
                ) : step === 'preview' ? (
                    <div className="w-full flex flex-wrap items-center justify-between gap-2">
                        <Button variant="ghost" onClick={() => setStep('config')} className="max-sm:min-h-[44px]">
                            <ArrowLeft size={16} className="mr-1.5" />
                            Ajustar parámetros
                        </Button>
                        <div className="flex flex-wrap items-center gap-2">
                            <Button variant="secondary" onClick={handleCopySummary} className="max-sm:min-h-[44px]">
                                {copied ? <Check size={15} className="mr-1.5 text-[#4A7C6A] dark:text-[#6BA892]" /> : <Copy size={15} className="mr-1.5" />}
                                {copied ? 'Copiado' : 'Copiar resumen'}
                            </Button>
                            <Button variant="primary" onClick={handleApply} className="max-sm:min-h-[44px]">
                                <CalendarCheck size={16} className="mr-1.5" />
                                Aplicar al Armador
                            </Button>
                        </div>
                    </div>
                ) : step === 'confirmReplace' ? (
                    <>
                        <Button variant="ghost" onClick={() => setStep('preview')} className="max-sm:min-h-[44px]">
                            Cancelar
                        </Button>
                        <Button variant="danger" onClick={handleApply} className="max-sm:min-h-[44px]">
                            Confirmar y reemplazar
                        </Button>
                    </>
                ) : null
            }
        >
            <div className="space-y-4">
                {/* Indicador móvil + resumen de cursos y créditos */}
                <div className="flex flex-wrap items-center gap-2">
                    <span className="sm:hidden inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-[#E6EFF5] text-[#3B6988] dark:bg-[#1A2B38] dark:text-[#6BA3C8]">
                        {periodoResuelto.periodLabel}
                        {periodoResuelto.cicloId ? ` · ${periodoResuelto.cicloId.replace('ciclo-', '')}` : ''}
                    </span>
                    <span className="text-xs text-[#5E6C84] dark:text-slate-300">
                        {effectiveCursosObjetivo.length} {effectiveCursosObjetivo.length === 1 ? 'curso' : 'cursos'}
                        {!esVacaciones && reglasPreview
                            ? ` · ${reglasPreview.totalCreditos} / ${reglasPreview.maxCreditos} cr`
                            : ''}
                    </span>
                </div>

                {periodoResuelto.esHistorico && (
                    <WarningBanner className="!border-0">
                        <span>
                            <strong>Datos históricos ({periodoResuelto.cicloId}):</strong> el ciclo vigente aún no publicó este período; se usan las secciones del último ciclo disponible.
                        </span>
                    </WarningBanner>
                )}

                {/* PASO: CONFIGURACIÓN */}
                {step === 'config' && (
                    <div className="space-y-4">
                        {/* Selector de cursos (cuando se abre desde el Armador de Horarios) */}
                        {allowCourseSelection && (
                            <div className="space-y-2 p-3 rounded-xl bg-[#F4F5F7] dark:bg-[#232F3E] border border-[#DFE1E6] dark:border-[#3E4C5E]">
                                <div className="flex items-center justify-between gap-2">
                                    <label className="font-bold text-xs sm:text-sm text-[#172B4D] dark:text-slate-200">
                                        Cursos a programar
                                    </label>
                                    {selectedCodes.length > 0 && (
                                        <button
                                            type="button"
                                            onClick={() => setSelectedCodes([])}
                                            className="text-xs font-semibold text-[#5E6C84] hover:text-[#BF2600] dark:text-slate-400 dark:hover:text-[#FF6369] transition-colors"
                                        >
                                            Limpiar
                                        </button>
                                    )}
                                </div>

                                {selectedCodes.length > 0 ? (
                                    <div className="flex flex-wrap gap-1.5">
                                        {selectedCodes.map(code => (
                                            <span
                                                key={code}
                                                className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-full text-xs font-semibold bg-white dark:bg-[#1C2636] text-[#172B4D] dark:text-slate-100 border border-[#DFE1E6] dark:border-[#3E4C5E]"
                                            >
                                                <span className="text-[#3B6988] dark:text-[#6BA3C8] font-bold">{code}</span>
                                                <span className="max-w-[180px] truncate">{courseNameByCode.get(code) || code}</span>
                                                <button
                                                    type="button"
                                                    onClick={() => setSelectedCodes(prev => prev.filter(c => c !== code))}
                                                    aria-label={`Quitar ${code}`}
                                                    className="p-0.5 rounded-full hover:bg-[#DFE1E6] dark:hover:bg-[#3E4C5E] text-[#5E6C84] dark:text-slate-300"
                                                >
                                                    <X size={12} />
                                                </button>
                                            </span>
                                        ))}
                                    </div>
                                ) : (
                                    <p className="text-xs text-[#5E6C84] dark:text-slate-400">
                                        Agrega al menos un curso para generar horarios óptimos.
                                    </p>
                                )}

                                <div className="relative">
                                    <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#5E6C84] dark:text-slate-400 pointer-events-none" />
                                    <input
                                        type="text"
                                        value={courseQuery}
                                        onChange={e => setCourseQuery(e.target.value)}
                                        placeholder="Buscar curso por código o nombre para agregar..."
                                        className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg bg-white dark:bg-[#1C2636] text-[#172B4D] dark:text-slate-100 border border-[#DFE1E6] dark:border-[#3E4C5E] focus:outline-none focus:ring-2 focus:ring-[#3B6988]/30 dark:focus:ring-[#6BA3C8]/30"
                                    />
                                </div>

                                {filteredAvailableCourses.length > 0 ? (
                                    <div className="max-h-32 overflow-y-auto optimizer-course-scroll rounded-lg border border-[#DFE1E6] dark:border-[#3E4C5E] bg-white dark:bg-[#1C2636] divide-y divide-[#DFE1E6]/60 dark:divide-[#3E4C5E]/60">
                                        {filteredAvailableCourses.map(c => (
                                            <button
                                                key={c.codigo}
                                                type="button"
                                                onClick={() => setSelectedCodes(prev => [...prev, String(c.codigo)])}
                                                className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-left text-xs hover:bg-[#E6EFF5]/60 dark:hover:bg-[#1A2B38]/60 transition-colors"
                                            >
                                                <span className="truncate text-[#172B4D] dark:text-slate-100">
                                                    <strong className="text-[#3B6988] dark:text-[#6BA3C8] mr-1.5">{c.codigo}</strong>
                                                    {c.nombre}
                                                </span>
                                                <Plus size={13} className="shrink-0 text-[#3B6988] dark:text-[#6BA3C8]" />
                                            </button>
                                        ))}
                                    </div>
                                ) : (
                                    <p className="text-[11px] text-[#5E6C84] dark:text-slate-400">
                                        {availableCourses.length === 0
                                            ? 'No hay cursos disponibles cargados para este período.'
                                            : 'No hay más cursos que coincidan con la búsqueda.'}
                                    </p>
                                )}
                            </div>
                        )}

                        {/* Franjas horarias */}
                        <div className="space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <label className="font-bold text-xs sm:text-sm text-[#5E6C84] dark:text-slate-300">
                                    Franjas horarias deseadas
                                </label>
                                <div className="flex flex-wrap gap-1.5">
                                    {[
                                        { label: 'Todo el día', w: [{ inicio: '07:00', final: '21:00' }] },
                                        { label: 'Mañana', w: [{ inicio: '07:00', final: '13:00' }] },
                                        { label: 'Tarde', w: [{ inicio: '13:00', final: '18:00' }] },
                                        { label: 'Noche', w: [{ inicio: '17:00', final: '21:00' }] },
                                    ].map(preset => (
                                        <button
                                            key={preset.label}
                                            type="button"
                                            onClick={() => setIntervalos(preset.w)}
                                            className="border-0 px-2.5 py-1 rounded-lg text-xs font-semibold bg-[#F4F5F7] dark:bg-[#0E1624] text-[#172B4D] dark:text-slate-200 hover:bg-[#E6EFF5] dark:hover:bg-[#1A2B38] transition max-sm:min-h-[36px] cursor-pointer"
                                        >
                                            {preset.label}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div className="space-y-2">
                                {intervalos.map((w, idx) => (
                                    <div key={idx} className="flex items-end gap-2">
                                        <Input
                                            borderless
                                            type="time"
                                            label={idx === 0 ? 'Desde' : undefined}
                                            value={w.inicio}
                                            onChange={e => {
                                                const next = [...intervalos];
                                                next[idx] = { ...next[idx], inicio: e.target.value };
                                                setIntervalos(next);
                                            }}
                                        />
                                        <Input
                                            borderless
                                            type="time"
                                            label={idx === 0 ? 'Hasta' : undefined}
                                            value={w.final}
                                            onChange={e => {
                                                const next = [...intervalos];
                                                next[idx] = { ...next[idx], final: e.target.value };
                                                setIntervalos(next);
                                            }}
                                        />
                                        {intervalos.length > 1 && (
                                            <Button
                                                type="button"
                                                variant="danger"
                                                size="sm"
                                                onClick={() => setIntervalos(intervalos.filter((_, i) => i !== idx))}
                                                aria-label="Eliminar franja horaria"
                                                className="min-w-[44px] min-h-[44px]"
                                            >
                                                <Trash2 size={16} />
                                            </Button>
                                        )}
                                    </div>
                                ))}
                                <Button
                                    type="button"
                                    variant="primary"
                                    size="sm"
                                    onClick={() => setIntervalos([...intervalos, { inicio: '14:00', final: '19:00' }])}
                                    className="max-sm:min-h-[44px]"
                                >
                                    <Plus size={15} className="mr-1" />
                                    Agregar franja
                                </Button>
                            </div>
                        </div>

                        {/* Traslapes permitidos + Top-K */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="flex flex-col gap-1.5">
                                <span className="font-bold text-xs sm:text-sm text-[#5E6C84] dark:text-slate-300">
                                    Regla de traslapes
                                </span>
                                <label className="flex items-start gap-2.5 rounded-xl bg-[#F4F5F7] dark:bg-[#0E1624] px-3.5 py-2.5 cursor-pointer focus-within:ring-2 focus-within:ring-[#3B6988]/20 dark:focus-within:ring-[#6BA3C8]/20 min-h-[44px]">
                                    <input
                                        type="checkbox"
                                        checked={admitirTraslapes}
                                        onChange={e => setAdmitirTraslapes(e.target.checked)}
                                        className="mt-1 accent-[#3B6988] dark:accent-[#6BA3C8]"
                                    />
                                    <span className="text-xs text-[#172B4D] dark:text-slate-200 leading-snug">
                                        <strong className="block">Admitir traslapes permitidos</strong>
                                        <span className="text-[#5E6C84] dark:text-slate-400">
                                            {esVacaciones
                                                ? 'Vacaciones: 0 traslapes magistrales, máx. 4h/día; permite traslape con lab/práctica.'
                                                : 'Semestre: hasta 1 traslape menor (≤50 min) entre clases y traslapes con lab/práctica.'}
                                        </span>
                                    </span>
                                </label>
                            </div>

                            <Select
                                borderless
                                label="Alternativas a mostrar"
                                value={String(topK)}
                                onChange={e => setTopK(Number(e.target.value))}
                                options={[
                                    { value: '3', label: 'Top 3 alternativas' },
                                    { value: '5', label: 'Top 5 alternativas' },
                                    { value: '10', label: 'Top 10 alternativas' },
                                ]}
                            />
                        </div>

                        {/* Promedio y límite de créditos por semestre */}
                        {!esVacaciones && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                                <Input
                                    borderless
                                    type="number"
                                    min="0"
                                    max="100"
                                    label="Promedio académico (límite de créditos)"
                                    placeholder="Ej. 78"
                                    value={promedioLocal}
                                    onChange={e => setPromedioLocal(e.target.value)}
                                />
                                {reglasPreview && (
                                    <div className="rounded-xl bg-[#F4F5F7] dark:bg-[#0E1624] px-3.5 py-2.5 text-xs">
                                        <div className="font-bold text-[#172B4D] dark:text-slate-100">
                                            Límite: {reglasPreview.maxCreditos} cr/sem {simultaneous ? '(+5 simultánea)' : ''}
                                        </div>
                                        <div className={reglasPreview.excedeCreditos
                                            ? 'text-[#C45D5D] dark:text-[#E88B8B] font-semibold'
                                            : 'text-[#5E6C84] dark:text-slate-400'}
                                        >
                                            Créditos seleccionados: {reglasPreview.totalCreditos} cr
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}

                        {!esVacaciones && reglasPreview?.excedeCreditos && (
                            <WarningBanner className="!border-0">
                                <span>
                                    Excedes tu límite por promedio ({reglasPreview.totalCreditos} / {reglasPreview.maxCreditos} cr). El generador buscará una propuesta parcial que respete el tope de créditos.
                                </span>
                            </WarningBanner>
                        )}

                        {/* Opciones avanzadas */}
                        <div className="rounded-xl bg-[#F4F5F7] dark:bg-[#0E1624] overflow-hidden">
                            <button
                                type="button"
                                onClick={() => setShowAdvanced(v => !v)}
                                className="w-full flex items-center justify-between px-3.5 py-2.5 bg-transparent text-xs sm:text-sm font-bold text-[#172B4D] dark:text-slate-200 border-0 cursor-pointer min-h-[44px]"
                            >
                                <span className="flex items-center gap-2">
                                    <SlidersHorizontal size={15} className="text-[#3B6988] dark:text-[#6BA3C8]" />
                                    Opciones avanzadas y restricciones
                                </span>
                                {showAdvanced ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                            </button>

                            {showAdvanced && (
                                <div className="p-3.5 space-y-3 bg-[#FAFBFC] dark:bg-[#141D2B]">
                                    <p className="text-[11px] text-[#5E6C84] dark:text-slate-400">
                                        Las secciones exclusivas de primer ingreso se omiten automáticamente (la facultad asigna ese horario).
                                    </p>

                                    {/* Modalidades */}
                                    <div className="space-y-1.5">
                                        <span className="font-bold text-xs text-[#5E6C84] dark:text-slate-300">
                                            Modalidades permitidas
                                        </span>
                                        <div className="flex flex-wrap gap-2">
                                            {['PRESENCIAL', 'SEMIPRESENCIAL', 'VIRTUAL'].map(mod => {
                                                const active = modalidades.includes(mod);
                                                return (
                                                    <button
                                                        key={mod}
                                                        type="button"
                                                        onClick={() => toggleModalidad(mod)}
                                                        className={`border-0 px-3 py-1.5 rounded-xl text-xs font-bold transition min-h-[36px] cursor-pointer ${
                                                            active
                                                                ? 'bg-[#E6EFF5] text-[#3B6988] dark:bg-[#1A2B38] dark:text-[#6BA3C8]'
                                                                : 'bg-[#F4F5F7] dark:bg-[#0E1624] text-[#5E6C84] dark:text-slate-400'
                                                        }`}
                                                    >
                                                        {mod}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>

                                    {/* Perfil para restricciones */}
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <Select
                                            borderless
                                            label="Último dígito de carné (opcional)"
                                            value={digitoCarne}
                                            onChange={e => setDigitoCarne(e.target.value)}
                                            options={[
                                                { value: '', label: 'Cualquiera (mostrar advertencia)' },
                                                ...Array.from({ length: 10 }, (_, i) => ({
                                                    value: String(i),
                                                    label: `Terminado en ${i}`,
                                                })),
                                            ]}
                                        />

                                        <div className="flex flex-col gap-2 justify-end">
                                            <label className="flex items-center gap-2 text-xs text-[#172B4D] dark:text-slate-200 cursor-pointer">
                                                <input
                                                    type="checkbox"
                                                    checked={excluirRestringidas}
                                                    onChange={e => setExcluirRestringidas(e.target.checked)}
                                                    className="accent-[#3B6988] dark:accent-[#6BA3C8]"
                                                />
                                                Excluir secciones con restricción sin detalle
                                            </label>
                                        </div>
                                    </div>

                                    {(Object.keys(seccionesFijadas).length > 0 || Object.keys(seccionesExcluidas).length > 0) && (
                                        <div className="flex flex-wrap items-center gap-2 pt-1">
                                            <span className="text-xs font-bold text-[#5E6C84] dark:text-slate-400">Filtros manuales:</span>
                                            <Button
                                                type="button"
                                                variant="danger"
                                                size="sm"
                                                onClick={() => { setSeccionesFijadas({}); setSeccionesExcluidas({}); }}
                                            >
                                                Limpiar fijadas/excluidas
                                            </Button>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {/* PASO: CALCULANDO */}
                {step === 'calculating' && (
                    <div className="py-12 flex flex-col items-center justify-center gap-3 text-center">
                        <Clock size={32} className="animate-spin text-[#3B6988] dark:text-[#6BA3C8]" />
                        <p className="text-sm font-bold text-[#172B4D] dark:text-slate-100">
                            Buscando las mejores combinaciones...
                        </p>
                        <p className="text-xs text-[#5E6C84] dark:text-slate-400">
                            Evaluando reputación de secciones, traslapes, créditos y reglas académicas.
                        </p>
                    </div>
                )}

                {/* PASO: SIN RESULTADOS */}
                {step === 'empty' && result && (
                    <div className="space-y-4">
                        <WarningBanner className="!border-0">
                            <span>
                                No se encontró un horario completo que incluya todos los cursos cumpliendo los parámetros y reglas académicas actuales.
                            </span>
                        </WarningBanner>

                        {result.excluidos.length > 0 && (
                            <div className="space-y-2">
                                <h3 className="text-xs font-bold uppercase tracking-wide text-[#5E6C84] dark:text-slate-400">
                                    Diagnóstico por curso / regla
                                </h3>
                                <div className="space-y-1.5">
                                    {result.excluidos.map((ex, idx) => (
                                        <div
                                            key={`${ex.codigoCurso}-${ex.tipoSeccion}-${idx}`}
                                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 px-3 py-2 rounded-xl bg-[#F4F5F7] dark:bg-[#0E1624] text-xs"
                                        >
                                            <span className="font-bold text-[#172B4D] dark:text-slate-100">
                                                {ex.codigoCurso} · {ex.nombreCurso}
                                                {ex.tipoSeccion ? ` (${ex.tipoSeccion})` : ''}
                                            </span>
                                            <span className="text-[#C45D5D] dark:text-[#E88B8B] font-medium">
                                                {ex.ruleCode ? RULE_LABELS[ex.ruleCode] || CAUSA_LABELS[ex.causa] : (CAUSA_LABELS[ex.causa] || ex.causa)}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        <div className="flex flex-wrap gap-2">
                            {!admitirTraslapes && (
                                <Button
                                    type="button"
                                    variant="primary"
                                    size="sm"
                                    onClick={() => {
                                        setAdmitirTraslapes(true);
                                        runOptimization({ admitirTraslapes: true });
                                    }}
                                    className="max-sm:min-h-[44px]"
                                >
                                    Activar traslapes permitidos
                                </Button>
                            )}
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => {
                                    const wide = [{ inicio: '06:00', final: '22:00' }];
                                    setIntervalos(wide);
                                    runOptimization({ intervalos: wide });
                                }}
                                className="max-sm:min-h-[44px]"
                            >
                                Ampliar franja (06:00–22:00)
                            </Button>
                            {result.mejorParcial && (
                                <Button
                                    type="button"
                                    variant="success"
                                    size="sm"
                                    onClick={() => {
                                        setShowingPartial(true);
                                        setStep('preview');
                                    }}
                                    className="max-sm:min-h-[44px]"
                                >
                                    Ver propuesta parcial ({result.mejorParcial.asignacion.length} bloques)
                                </Button>
                            )}
                        </div>

                        <div className="rounded-xl bg-[#F4F5F7] dark:bg-[#0E1624] overflow-hidden">
                            <button
                                type="button"
                                onClick={() => setShowCandidates(v => !v)}
                                className="w-full flex items-center justify-between px-3.5 py-2.5 bg-transparent text-xs font-bold text-[#172B4D] dark:text-slate-200 border-0 cursor-pointer min-h-[44px]"
                            >
                                <span>Inspeccionar secciones disponibles y omitir componentes (ej. lab ya ganado)</span>
                                {showCandidates ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                            </button>
                            {showCandidates && (
                                <div className="p-3 space-y-2.5 max-h-64 overflow-y-auto optimizer-course-scroll bg-[#FAFBFC] dark:bg-[#141D2B]">
                                    {Object.values(result.candidatosPorVariable || {}).map(v => (
                                        <div key={v.id} className="p-2.5 rounded-xl bg-[#F4F5F7] dark:bg-[#0E1624] text-xs space-y-1.5">
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="font-bold text-[#172B4D] dark:text-slate-100">
                                                    {v.codigoCurso} {v.nombreCurso} · {v.tipoSeccion}
                                                </span>
                                                {v.tipoSeccion !== 'MAGISTRAL' && (
                                                    <Button
                                                        type="button"
                                                        variant={v.omitido ? 'primary' : 'ghost'}
                                                        size="sm"
                                                        onClick={() => {
                                                            const next = handleToggleOmitComponent(v.codigoCurso, v.tipoSeccion);
                                                            runOptimization({ tiposOmitidosPorCurso: next });
                                                        }}
                                                    >
                                                        {v.omitido ? 'Incluir' : 'Ya ganado (omitir)'}
                                                    </Button>
                                                )}
                                            </div>
                                            <div className="text-[#5E6C84] dark:text-slate-400">
                                                Elegibles: {v.elegibles.length} · Descartadas: {v.descartadas.length}
                                            </div>
                                            {v.descartadas.slice(0, 4).map(d => (
                                                <div key={d.id} className="text-[11px] text-[#7A869A] dark:text-slate-400 pl-2">
                                                    Sec. {d.seccion} ({d.rawSlots.map(s => `${formatDias(s.dias)} ${s.inicio}-${s.final}`).join(', ')}) — {MOTIVO_DESCARTADA_LABELS[d.motivo] || d.motivo}
                                                </div>
                                            ))}
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {/* PASO: VISTA PREVIA TOP-K */}
                {step === 'preview' && result && activeSolution && (
                    <div className="space-y-4">
                        {showingPartial && (
                            <WarningBanner className="!border-0">
                                <span>
                                    <strong>Propuesta parcial:</strong> se omitieron {result.mejorParcial?.omitidas?.join(', ')} para respetar las reglas de horario y créditos.
                                </span>
                            </WarningBanner>
                        )}

                        {periodHasSaved && (
                            <WarningBanner className="!border-0">
                                <span>
                                    Ya tienes <strong>{savedCoursesCount}</strong> {savedCoursesCount === 1 ? 'curso guardado' : 'cursos guardados'} en <strong>{periodoResuelto.periodLabel}</strong>. Explorar estas alternativas no modifica tu horario; si decides aplicarlo, se guardará un respaldo automático.
                                </span>
                            </WarningBanner>
                        )}

                        {!showingPartial && result.soluciones.length > 1 && (
                            <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-xs font-bold text-[#5E6C84] dark:text-slate-400 mr-1">
                                    Alternativas:
                                </span>
                                {result.soluciones.map((sol, idx) => {
                                    const active = idx === selectedIdx;
                                    return (
                                        <button
                                            key={sol.rank}
                                            type="button"
                                            onClick={() => setSelectedIdx(idx)}
                                            className={`border-0 px-3 py-1.5 rounded-xl text-xs font-bold transition min-w-[44px] min-h-[44px] sm:min-h-[34px] cursor-pointer ${
                                                active
                                                    ? 'bg-[#3B6988] text-white dark:bg-[#6BA3C8] dark:text-[#0E1624]'
                                                    : 'bg-[#F4F5F7] dark:bg-[#0E1624] text-[#172B4D] dark:text-slate-200 hover:bg-[#E6EFF5] dark:hover:bg-[#1A2B38]'
                                            }`}
                                        >
                                            #{sol.rank}
                                        </button>
                                    );
                                })}
                            </div>
                        )}

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                            <div className="rounded-xl bg-[#F4F5F7] dark:bg-[#0E1624] px-3 py-2">
                                <div className="text-[11px] text-[#5E6C84] dark:text-slate-400 flex items-center gap-1">
                                    <ThumbsUp size={12} /> Reputación
                                </div>
                                <div className="text-sm font-bold text-[#172B4D] dark:text-slate-100">
                                    {activeSolution.metricas.reputacionPromedio != null
                                        ? `${activeSolution.metricas.reputacionPromedio}% recomienda`
                                        : 'Sin votos aún'}
                                </div>
                            </div>

                            <div className="rounded-xl bg-[#F4F5F7] dark:bg-[#0E1624] px-3 py-2">
                                <div className="text-[11px] text-[#5E6C84] dark:text-slate-400 flex items-center gap-1">
                                    <AlertTriangle size={12} /> Traslapes permitidos
                                </div>
                                <div className="text-sm font-bold text-[#172B4D] dark:text-slate-100">
                                    {activeSolution.metricas.traslapesPermitidos + activeSolution.metricas.traslapesMenoresNoLab}
                                </div>
                            </div>

                            <div className="rounded-xl bg-[#F4F5F7] dark:bg-[#0E1624] px-3 py-2">
                                <div className="text-[11px] text-[#5E6C84] dark:text-slate-400 flex items-center gap-1">
                                    <Clock size={12} /> Horas muertas
                                </div>
                                <div className="text-sm font-bold text-[#172B4D] dark:text-slate-100">
                                    {formatMinutesAsHours(activeSolution.metricas.horasMuertasMin)}
                                </div>
                            </div>

                            <div className="rounded-xl bg-[#F4F5F7] dark:bg-[#0E1624] px-3 py-2">
                                <div className="text-[11px] text-[#5E6C84] dark:text-slate-400 flex items-center gap-1">
                                    <Layers size={12} /> Días activos
                                </div>
                                <div className="text-sm font-bold text-[#172B4D] dark:text-slate-100">
                                    {activeSolution.metricas.diasActivos} días
                                </div>
                            </div>
                        </div>

                        {activeSolution.metricas.advertenciasRestriccion?.length > 0 && (
                            <WarningBanner className="!border-0">
                                <div className="space-y-0.5 text-xs">
                                    <strong>Verifica estas restricciones de sección antes de inscribirte:</strong>
                                    {activeSolution.metricas.advertenciasRestriccion.map((a, i) => (
                                        <div key={i}>• {a}</div>
                                    ))}
                                </div>
                            </WarningBanner>
                        )}

                        <SchedulePreviewGrid rawSlotsPorCurso={activeSolution.rawSlotsPorCurso} />

                        <div className="space-y-1.5">
                            <h3 className="text-xs font-bold uppercase tracking-wide text-[#5E6C84] dark:text-slate-400">
                                Secciones incluidas
                            </h3>
                            <div className="space-y-1.5">
                                {activeSolution.asignacion.map(opt => {
                                    const varId = `${opt.codigoCurso}|${opt.tipoSeccion}`;
                                    const isPinned = seccionesFijadas[varId] === opt.seccion;
                                    return (
                                        <div
                                            key={opt.id}
                                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#F4F5F7] dark:bg-[#0E1624] text-xs"
                                        >
                                            <div className="min-w-0">
                                                <div className="font-bold text-[#172B4D] dark:text-slate-100 truncate">
                                                    {opt.codigoCurso} {opt.nombreCurso} · {opt.tipoSeccion} Sec. {opt.seccion}
                                                </div>
                                                <div className="text-[#5E6C84] dark:text-slate-400">
                                                    {opt.rawSlots.map(s => `${formatDias(s.dias)} ${s.inicio}-${s.final}`).join(' · ')}
                                                    {opt.catedratico ? ` · ${opt.catedratico}` : ''}
                                                    {opt.pctRecomienda != null ? ` · ${opt.pctRecomienda}% (${opt.totalVotos})` : ''}
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-1 shrink-0">
                                                <Button
                                                    type="button"
                                                    variant={isPinned ? 'primary' : 'ghost'}
                                                    size="sm"
                                                    onClick={() => handleQuickPin(opt)}
                                                    title={isPinned ? 'Quitar fijación' : 'Fijar esta sección y recalcular'}
                                                    className="max-sm:min-w-[44px] max-sm:min-h-[44px]"
                                                >
                                                    <Pin size={14} className="mr-1" />
                                                    {isPinned ? 'Fijada' : 'Fijar'}
                                                </Button>
                                                <Button
                                                    type="button"
                                                    variant="danger"
                                                    size="sm"
                                                    onClick={() => handleQuickExclude(opt)}
                                                    title="Excluir esta sección y recalcular"
                                                    className="max-sm:min-w-[44px] max-sm:min-h-[44px]"
                                                >
                                                    <Ban size={14} className="mr-1" />
                                                    Excluir
                                                </Button>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    </div>
                )}

                {/* PASO: CONFIRMAR REEMPLAZO */}
                {step === 'confirmReplace' && (
                    <div className="space-y-3">
                        <WarningBanner className="!border-0">
                            <span>
                                Al aplicar esta propuesta se reemplazará tu horario actual de <strong>{periodoResuelto.periodLabel}</strong> ({savedCoursesCount} {savedCoursesCount === 1 ? 'curso' : 'cursos'}).
                            </span>
                        </WarningBanner>
                        <p className="text-sm text-[#5E6C84] dark:text-slate-300">
                            Se guardará una copia de seguridad automática antes de reemplazar. Podrás volver a tu horario anterior con un clic usando <strong>«Deshacer»</strong> o desde el Armador de Horarios.
                        </p>
                    </div>
                )}
            </div>
        </Modal>
    );
}
