import { currentPensumColors, cursoMap } from '../modules/data/cursos';
import { Award, AlertTriangle, ThumbsUp, ThumbsDown, Minus } from 'lucide-react';

function peorNivel(avisos) {
    if (!avisos || avisos.length === 0) return null;
    if (avisos.some(a => a.nivel === 'error')) return 'error';
    if (avisos.some(a => a.nivel === 'warn')) return 'warn';
    return 'info';
}

export default function CourseChip({ curso, onDragStart, onRemove, isSuficiencia, onToggleSuficiencia, sourceBlock, mergedMap, advertencias, readOnly = false, className = '' }) {
    const primary = (curso.colors?.leftTop?.fill) || currentPensumColors.primary || '#fc904f';
    const secondary = (curso.colors?.leftBottom?.fill) || currentPensumColors.secondary || '#ffd0b6';
    const textFill = (curso.colors?.text?.fill) || '#333';

    const prereqCodes = (curso.prerequisitos || [])
        .map(id => {
            const c = (mergedMap ? mergedMap.get(id) : null) || cursoMap.get(id);
            return c ? c.codigo : null;
        })
        .filter(Boolean);

    const chipPrimary = isSuficiencia ? '#4A7C6A' : primary;
    const chipSecondary = isSuficiencia ? '#D5E6DF' : secondary;
    const chipText = isSuficiencia ? '#4A7C6A' : textFill;
    const chipCenter = isSuficiencia ? '#E8F1EE' : secondary;

    const isDark = document.documentElement.classList.contains('dark');
    const codeSuffix = curso.completado ? ' ✓' : (curso.cursando ? ' ●' : '');
    const canDrag = !isSuficiencia && !readOnly;

    return (
        <div
            className={`planner-chip ${isSuficiencia ? 'planner-chip-suficiencia' : ''} ${className}`.trim()}
            draggable={canDrag}
            onDragStart={!canDrag ? undefined : (e) => {
                e.dataTransfer.setData('courseId', String(curso.id));
                e.dataTransfer.setData('sourceBlock', sourceBlock || '');
                e.dataTransfer.effectAllowed = 'move';
                if (onDragStart) onDragStart(curso.id);
            }}
            onTouchStart={!canDrag ? undefined : (e) => {
                e.preventDefault();
                window.__touchDrag = {
                    courseId: curso.id,
                    sourceBlock: sourceBlock || '',
                    ghost: {
                        codigo: curso.codigo,
                        nombre: curso.nombre,
                        creditos: curso.creditos,
                        primary: chipPrimary,
                        secondary: chipSecondary,
                        text: chipText,
                        center: chipCenter,
                        isDark,
                    }
                };
            }}
            onTouchMove={!canDrag ? undefined : (e) => {
                if (window.__touchDrag) e.preventDefault();
            }}
        >
            <div className="planner-chip-left">
                <div className="planner-chip-left-top" style={{ backgroundColor: chipPrimary }}>
                    <span className="planner-chip-code" style={{ color: curso.completado ? (isDark ? '#6ee7b7' : '#ffffff') : '#ffffff' }}>
                        {curso.codigo}{codeSuffix}
                    </span>
                </div>
                <div className="planner-chip-left-bottom" style={{ backgroundColor: chipSecondary }}>
                    <span className="planner-chip-credits" style={{ color: chipText }}>
                        {curso.creditos}
                    </span>
                </div>
            </div>
            <div className="planner-chip-center" style={{ backgroundColor: chipCenter }}>
                <span className="planner-chip-name" style={{ color: chipText }}>
                    {curso.nombre}
                </span>
                {curso.obligatorio && !isSuficiencia && (
                    <span className="planner-chip-obligatorio-marker" style={{ color: chipText }} title="Curso obligatorio">•</span>
                )}
            </div>
            <div className="planner-chip-right" style={{ backgroundColor: chipPrimary }}>
                {isSuficiencia ? (
                    <span className="planner-chip-prereq" style={{ color: '#fff', fontSize: '0.5rem', fontWeight: 800 }}>SUF</span>
                ) : prereqCodes.length > 0 ? (
                    prereqCodes.map(code => (
                        <span key={code} className="planner-chip-prereq" style={{ color: '#ffffff' }}>
                            {code}
                        </span>
                    ))
                ) : (
                    <span className="planner-chip-prereq planner-chip-prereq-none" style={{ color: 'rgba(255,255,255,0.65)' }}>
                        
                    </span>
                )}
            </div>
            {!isSuficiencia && advertencias && (
                <div className="planner-chip-warnings">
                    {advertencias.reputacion && (
                        <span
                            className={`planner-chip-warn planner-chip-warn-${advertencias.reputacion.nivel}`}
                            title={advertencias.reputacion.nivel === 'soloBuenos'
                                ? `Todas sus secciones son bien recomendadas (${advertencias.reputacion.promedio}%).`
                                : advertencias.reputacion.nivel === 'variado'
                                    ? `Recomendaciones variadas de sus secciones (${advertencias.reputacion.promedio}%).`
                                    : `Recomendaciones desfavorables de sus secciones (${advertencias.reputacion.promedio}%).`}
                        >
                            {advertencias.reputacion.nivel === 'soloBuenos' ? <ThumbsUp size={9} />
                                : advertencias.reputacion.nivel === 'variado' ? <Minus size={9} />
                                    : <ThumbsDown size={9} />}
                        </span>
                    )}
                    {advertencias.avisos && advertencias.avisos.length > 0 && (
                        <span
                            className={`planner-chip-warn planner-chip-warn-${peorNivel(advertencias.avisos)}`}
                            title={advertencias.avisos.map(a => a.texto).join('\n')}
                        >
                            <AlertTriangle size={9} />
                        </span>
                    )}
                </div>
            )}
            {onToggleSuficiencia && (
                <button
                    className={`planner-chip-suf-toggle ${isSuficiencia ? 'planner-chip-suf-toggle-active' : ''}`}
                    onClick={(e) => { e.stopPropagation(); onToggleSuficiencia(); }}
                    title={isSuficiencia ? 'Quitar suficiencia' : 'Marcar como suficiencia'}
                >
                    <Award size={11} />
                </button>
            )}
            {onRemove && (
                <button className="planner-chip-remove" onClick={() => onRemove(curso.id)} title="Quitar">
                    ×
                </button>
            )}
        </div>
    );
}
