import { AlertTriangle, Trash2, CalendarCheck } from 'lucide-react';
import CourseChip from './CourseChip';

const ORDINAL_VACATIONS = [
    '',
    'PRIMERAS',
    'SEGUNDAS',
    'TERCERAS',
    'CUARTAS',
    'QUINTAS',
    'SEXTAS',
    'SÉPTIMAS',
    'OCTAVAS',
    'NOVENAS',
    'DÉCIMAS',
    'UNDÉCIMAS',
    'DUODÉCIMAS',
];

export default function VacationBlock({ vacNum, courses, onDrop, onRemoveChip, mergedMap, onToggle, advertenciasMap, blockId, magTotales, onOpenOptimizer, readOnly = false, periodBadge = null }) {
    const isFull = courses.length >= 2;
    const excedeMagistral = magTotales && magTotales.excede;
    const ordinalTitle = ORDINAL_VACATIONS[vacNum] || `${vacNum}ªs`;
    const ratio = Math.min(courses.length / 2, 1);

    return (
        <div
            className={`planner-block planner-block-vacation ${isFull ? 'planner-block-vacation-full' : ''} ${excedeMagistral ? 'planner-block-vacation-over' : ''}`}
            data-block-id={blockId || `vac-${vacNum}`}
            onDragOver={readOnly ? undefined : (e) => { e.preventDefault(); e.currentTarget.classList.add('planner-block-over'); }}
            onDragLeave={readOnly ? undefined : (e) => { e.currentTarget.classList.remove('planner-block-over'); }}
            onDrop={readOnly ? undefined : (e) => {
                e.preventDefault();
                e.currentTarget.classList.remove('planner-block-over');
                const courseId = parseInt(e.dataTransfer.getData('courseId'), 10);
                const sourceBlock = e.dataTransfer.getData('sourceBlock');
                if (!isNaN(courseId) && onDrop) onDrop(courseId, `vac-${vacNum}`, sourceBlock);
            }}
        >
            <div className="planner-block-header planner-block-header-vacation">
                <div className="planner-sem-diagonal" aria-hidden="true">
                    <div className="planner-sem-diagonal-corner" />
                    <span className="planner-sem-number">{vacNum}</span>
                </div>
                <div className="planner-sem-header-content">
                    <div className="planner-sem-title-row">
                        <div className="planner-sem-title">
                            <small>{ordinalTitle}</small>
                            <small>VACACIONES</small>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                            {periodBadge && (
                                <span className="text-[10px] font-bold opacity-65">{periodBadge}</span>
                            )}
                            <span className="planner-block-capacity">{readOnly ? `${courses.reduce((s, c) => s + (c.creditos || 0), 0)} cr` : `${courses.length}/2`}</span>
                            {onOpenOptimizer && (
                                <button
                                    type="button"
                                    disabled={courses.length === 0}
                                    onClick={() => onOpenOptimizer({ blockId: blockId || `vac-${vacNum}`, tipo: 'vac', numero: vacNum, courses })}
                                    aria-label="Generar horario óptimo"
                                    title={courses.length === 0 ? 'Agrega al menos un curso para generar horario óptimo' : 'Generar horario óptimo'}
                                    className={`border-0 bg-transparent p-0 text-inherit inline-flex items-center justify-center transition-opacity max-sm:min-w-[44px] max-sm:min-h-[44px] ${
                                        courses.length === 0
                                            ? 'opacity-40 cursor-not-allowed'
                                            : 'opacity-60 hover:opacity-100 cursor-pointer'
                                    }`}
                                >
                                    <CalendarCheck size={13} />
                                </button>
                            )}
                            {onToggle && (
                                <button
                                    type="button"
                                    onClick={() => onToggle(vacNum)}
                                    title="Eliminar escuela de vacaciones"
                                    style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', padding: 0, display: 'flex', alignItems: 'center', opacity: 0.6 }}
                                    onMouseEnter={e => e.currentTarget.style.opacity = 1}
                                    onMouseLeave={e => e.currentTarget.style.opacity = 0.6}
                                >
                                    <Trash2 size={13} />
                                </button>
                            )}
                        </div>
                    </div>
                    <div className="planner-sem-divider" />
                </div>
            </div>
            <div className="planner-credit-bar">
                <div
                    className="planner-credit-bar-fill"
                    style={{ width: `${ratio * 100}%` }}
                />
            </div>
            <div className="planner-block-body">
                {courses.length === 0 && !readOnly && (
                    <div className="planner-block-empty">Max 2</div>
                )}
                {courses.map(curso => (
                    <CourseChip
                        key={curso.id}
                        curso={curso}
                        readOnly={readOnly}
                        onRemove={readOnly ? undefined : onRemoveChip}
                        sourceBlock={blockId || `vac-${vacNum}`}
                        mergedMap={mergedMap}
                        advertencias={advertenciasMap ? advertenciasMap.get(`${blockId}:${curso.id}`) : undefined}
                    />
                ))}
                {excedeMagistral && (
                    <div className="planner-vac-mag-warning" title="Regla de vacaciones: máximo 4h de cursos magistrales por día (laboratorios, prácticas y complementarios no cuentan)">
                        <AlertTriangle size={11} className="shrink-0" />
                        <span>Máximo 4h de cursos magistrales en vacaciones</span>
                    </div>
                )}
            </div>
        </div>
    );
}
