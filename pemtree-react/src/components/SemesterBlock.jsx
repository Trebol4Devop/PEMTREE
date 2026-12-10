import { CalendarCheck } from 'lucide-react';
import CourseChip from './CourseChip';

const ORDINAL_SEMESTERS = [
    '',
    'PRIMER',
    'SEGUNDO',
    'TERCER',
    'CUARTO',
    'QUINTO',
    'SEXTO',
    'SÉPTIMO',
    'OCTAVO',
    'NOVENO',
    'DÉCIMO',
    'UNDÉCIMO',
    'DUODÉCIMO',
];

export default function SemesterBlock({ semesterNum, courses, maxCredits, suficiencias = [], onDrop, onRemoveChip, onToggleSuficiencia, mergedMap, advertenciasMap, blockId, onOpenOptimizer, readOnly = false, periodBadge = null }) {
    const regularCourses = courses.filter(c => !suficiencias.includes(c.id));
    const suficienciaCourses = courses.filter(c => suficiencias.includes(c.id));
    const totalCredits = courses.reduce((sum, c) => sum + (c.creditos || 0), 0);
    const ratio = maxCredits > 0 ? totalCredits / maxCredits : 0;
    const isOver = totalCredits > maxCredits;
    const isNear = ratio >= 0.8 && !isOver;
    const hasSuficiencia = suficienciaCourses.length > 0;
    const ordinalTitle = ORDINAL_SEMESTERS[semesterNum] || `${semesterNum}°`;

    return (
        <div
            className={`planner-block planner-block-semester ${isOver ? 'planner-block-over-limit' : ''} ${isNear ? 'planner-block-near-limit' : ''}`}
            data-block-id={blockId || `sem-${semesterNum}`}
            onDragOver={readOnly ? undefined : (e) => { e.preventDefault(); e.currentTarget.classList.add('planner-block-over'); }}
            onDragLeave={readOnly ? undefined : (e) => { e.currentTarget.classList.remove('planner-block-over'); }}
            onDrop={readOnly ? undefined : (e) => {
                e.preventDefault();
                e.currentTarget.classList.remove('planner-block-over');
                const courseId = parseInt(e.dataTransfer.getData('courseId'), 10);
                const sourceBlock = e.dataTransfer.getData('sourceBlock');
                if (!isNaN(courseId) && onDrop) onDrop(courseId, `sem-${semesterNum}`, sourceBlock);
            }}
        >
            <div className="planner-block-header planner-block-header-semester">
                <div className="planner-sem-diagonal" aria-hidden="true">
                    <div className="planner-sem-diagonal-corner" />
                    <span className="planner-sem-number">{semesterNum}</span>
                </div>
                <div className="planner-sem-header-content">
                    <div className="planner-sem-title-row">
                        <div className="planner-sem-title">
                            <small>{ordinalTitle}</small>
                            <small>SEMESTRE</small>
                        </div>
                        <div className="flex items-center gap-1.5">
                            {periodBadge && (
                                <span className="text-[10px] font-bold opacity-65">{periodBadge}</span>
                            )}
                            <span className={`planner-block-credits ${isOver ? 'planner-credits-over' : isNear ? 'planner-credits-near' : ''}`}>
                                {readOnly ? `${totalCredits} cr` : `${totalCredits}/${maxCredits} cr`}
                            </span>
                            {onOpenOptimizer && (
                                <button
                                    type="button"
                                    disabled={regularCourses.length === 0}
                                    onClick={() => onOpenOptimizer({ blockId: blockId || `sem-${semesterNum}`, tipo: 'sem', numero: semesterNum, courses: regularCourses })}
                                    aria-label="Generar horario óptimo"
                                    title={regularCourses.length === 0 ? 'Agrega al menos un curso para generar horario óptimo' : 'Generar horario óptimo'}
                                    className={`border-0 bg-transparent p-0 text-inherit inline-flex items-center justify-center transition-opacity max-sm:min-w-[44px] max-sm:min-h-[44px] ${
                                        regularCourses.length === 0
                                            ? 'opacity-40 cursor-not-allowed'
                                            : 'opacity-60 hover:opacity-100 cursor-pointer'
                                    }`}
                                >
                                    <CalendarCheck size={14} />
                                </button>
                            )}
                        </div>
                    </div>
                    <div className="planner-sem-divider" />
                </div>
            </div>
            <div className="planner-credit-bar">
                <div
                    className={`planner-credit-bar-fill ${isOver ? 'planner-credit-bar-over' : isNear ? 'planner-credit-bar-near' : ''}`}
                    style={{ width: `${Math.min(ratio * 100, 100)}%` }}
                />
            </div>
            <div className="planner-block-body">
                {courses.length === 0 && !readOnly && (
                    <div className="planner-block-empty">Arrastra aquí</div>
                )}
                {regularCourses.map(curso => (
                        <CourseChip
                            key={curso.id}
                            curso={curso}
                            readOnly={readOnly}
                            onRemove={readOnly ? undefined : onRemoveChip}
                            onToggleSuficiencia={readOnly || !onToggleSuficiencia ? undefined : () => onToggleSuficiencia(curso.id, semesterNum)}
                            sourceBlock={blockId || `sem-${semesterNum}`}
                            mergedMap={mergedMap}
                            advertencias={advertenciasMap ? advertenciasMap.get(`${blockId}:${curso.id}`) : undefined}
                        />
                    ))}
                {hasSuficiencia && (
                    <div className="planner-suficiencia-separator">
                        <span>Suficiencias</span>
                    </div>
                )}
                {suficienciaCourses.map(curso => (
                        <CourseChip
                            key={curso.id}
                            curso={curso}
                            onRemove={onRemoveChip}
                            isSuficiencia
                            onToggleSuficiencia={onToggleSuficiencia ? () => onToggleSuficiencia(curso.id, semesterNum) : undefined}
                            sourceBlock={`sem-${semesterNum}`}
                            mergedMap={mergedMap}
                        />
                    ))}
            </div>
        </div>
    );
}
