import { useMemo } from 'react';
import { PALETAS, getCursoBlockColors } from '../../theme/palettes';
import { SCHEDULE_TOKENS } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeContext';
import { parseHoraAMinutos } from '../../modules/schedule/policy';

const DIAS = [
    { key: 'lunes', label: 'Lun' },
    { key: 'martes', label: 'Mar' },
    { key: 'miercoles', label: 'Mié' },
    { key: 'jueves', label: 'Jue' },
    { key: 'viernes', label: 'Vie' },
    { key: 'sabado', label: 'Sáb' },
    { key: 'domingo', label: 'Dom' },
];

const PX_PER_HOUR = 36;

function tipoAbrev(tipo) {
    if (tipo === 'LABORATORIO') return 'LAB';
    if (tipo === 'PRACTICA') return 'PRA';
    if (tipo === 'DIBUJO') return 'DIB';
    if (tipo === 'TRABAJO_DIRIGIDO') return 'TD';
    return 'MAG';
}

function formatHourLabel(hour) {
    return `${String(hour).padStart(2, '0')}:00`;
}

/**
 * Mini-cuadrícula semanal comparativa para la vista previa Top-K.
 * Respeta paleta de cursos (`getCursoBlockColors`) y patrón rayado de laboratorios (`SCHEDULE_TOKENS`).
 */
export default function SchedulePreviewGrid({ rawSlotsPorCurso }) {
    const { isDarkMode } = useTheme();
    const tokens = isDarkMode ? SCHEDULE_TOKENS.dark : SCHEDULE_TOKENS.light;

    const { allSlots, showDomingo, startHour, endHour, byDay } = useMemo(() => {
        const list = [];
        for (const slots of Object.values(rawSlotsPorCurso || {})) {
            for (const s of slots || []) list.push(s);
        }

        let minMin = 7 * 60;
        let maxMin = 13 * 60;
        let hasDom = false;
        const grouped = Object.fromEntries(DIAS.map(d => [d.key, []]));

        if (list.length > 0) {
            minMin = Infinity;
            maxMin = -Infinity;
        }

        for (const s of list) {
            const ini = parseHoraAMinutos(s.inicio);
            const fin = parseHoraAMinutos(s.final);
            if (ini > 0 && fin > ini) {
                minMin = Math.min(minMin, ini);
                maxMin = Math.max(maxMin, fin);
            }
            for (const dia of s.dias || []) {
                const key = String(dia).toLowerCase();
                if (key === 'domingo') hasDom = true;
                if (grouped[key]) {
                    grouped[key].push({ ...s, _ini: ini, _fin: fin });
                }
            }
        }

        if (!Number.isFinite(minMin)) minMin = 7 * 60;
        if (!Number.isFinite(maxMin)) maxMin = 13 * 60;

        const sH = Math.max(6, Math.floor(minMin / 60));
        const eH = Math.min(22, Math.max(sH + 2, Math.ceil(maxMin / 60)));

        // Asignar carriles (lanes) si hay bloques que se traslapan en un mismo día
        for (const key of Object.keys(grouped)) {
            const items = grouped[key].sort((a, b) => a._ini - b._ini || a._fin - b._fin);
            const lanes = [];
            for (const item of items) {
                let placed = false;
                for (let l = 0; l < lanes.length; l++) {
                    const last = lanes[l][lanes[l].length - 1];
                    if (last._fin <= item._ini) {
                        lanes[l].push(item);
                        item._lane = l;
                        placed = true;
                        break;
                    }
                }
                if (!placed) {
                    item._lane = lanes.length;
                    lanes.push([item]);
                }
            }
            const totalLanes = Math.max(1, lanes.length);
            for (const item of items) {
                item._totalLanes = totalLanes;
            }
        }

        return {
            allSlots: list,
            showDomingo: hasDom,
            startHour: sH,
            endHour: eH,
            byDay: grouped,
        };
    }, [rawSlotsPorCurso]);

    const visibleDays = showDomingo ? DIAS : DIAS.slice(0, 6);
    const hours = [];
    for (let h = startHour; h < endHour; h++) hours.push(h);
    const gridHeight = hours.length * PX_PER_HOUR;

    if (allSlots.length === 0) {
        return null;
    }

    return (
        <div className="w-full overflow-x-auto rounded-xl bg-[#F4F5F7] dark:bg-[#0E1624]">
            <div className="min-w-[540px]">
                {/* Encabezado de días */}
                <div
                    className="grid"
                    style={{
                        gridTemplateColumns: `52px repeat(${visibleDays.length}, minmax(0, 1fr))`,
                        backgroundColor: tokens.dayHeaderBg,
                    }}
                >
                    <div className="py-1.5 px-1 text-[10px] font-bold text-center opacity-70" style={{ color: tokens.dayHeaderText }}>
                        Hora
                    </div>
                    {visibleDays.map(d => (
                        <div
                            key={d.key}
                            className="py-1.5 px-1 text-[11px] font-bold text-center"
                            style={{ color: tokens.dayHeaderText }}
                        >
                            {d.label}
                        </div>
                    ))}
                </div>

                {/* Cuerpo con horas y bloques */}
                <div
                    className="grid relative"
                    style={{
                        gridTemplateColumns: `52px repeat(${visibleDays.length}, minmax(0, 1fr))`,
                        height: `${gridHeight}px`,
                    }}
                >
                    {/* Columna de horas */}
                    <div className="relative">
                        {hours.map((h, idx) => (
                            <div
                                key={h}
                                className="absolute left-0 right-0 px-1 text-[10px] font-medium text-[#7A869A] dark:text-slate-400"
                                style={{ top: `${idx * PX_PER_HOUR}px`, height: `${PX_PER_HOUR}px` }}
                            >
                                {formatHourLabel(h)}
                            </div>
                        ))}
                    </div>

                    {/* Columnas de días */}
                    {visibleDays.map((d, dayIndex) => (
                        <div
                            key={d.key}
                            className={`relative ${dayIndex % 2 === 1 ? 'bg-black/[0.02] dark:bg-white/[0.02]' : ''}`}
                        >
                            {hours.map((h, idx) => (
                                <div
                                    key={h}
                                    className="absolute left-0 right-0 pointer-events-none"
                                    style={{ top: `${idx * PX_PER_HOUR}px`, height: `${PX_PER_HOUR}px` }}
                                />
                            ))}

                            {(byDay[d.key] || []).map((slot, idx) => {
                                const topPx = ((slot._ini - startHour * 60) / 60) * PX_PER_HOUR;
                                const heightPx = Math.max(18, ((slot._fin - slot._ini) / 60) * PX_PER_HOUR);
                                const widthPct = 100 / (slot._totalLanes || 1);
                                const leftPct = (slot._lane || 0) * widthPct;
                                const colors = getCursoBlockColors(slot.codigo, PALETAS.Default);
                                const isLabOrPrac = slot.tipo === 'LABORATORIO' || slot.tipo === 'PRACTICA';

                                const bgImage = isLabOrPrac
                                    ? `repeating-linear-gradient(-45deg, transparent, transparent 4px, ${tokens.labStripeSoft} 4px, ${tokens.labStripeSoft} 8px)`
                                    : undefined;

                                return (
                                    <div
                                        key={`${slot.codigo}-${slot.tipo}-${slot.seccion}-${idx}`}
                                        title={`${slot.codigo} - ${slot.nombre}\n${tipoAbrev(slot.tipo)} Sec. ${slot.seccion} (${slot.inicio}-${slot.final})\n${slot.catedratico || slot.auxiliar || ''}`}
                                        className="absolute rounded-md px-1.5 py-0.5 overflow-hidden text-[10px] leading-tight select-none"
                                        style={{
                                            top: `${Math.max(0, topPx)}px`,
                                            height: `${heightPx}px`,
                                            left: `calc(${leftPct}% + 1px)`,
                                            width: `calc(${widthPct}% - 2px)`,
                                            backgroundColor: colors.bg,
                                            backgroundImage: bgImage,
                                            color: colors.text,
                                            zIndex: 2 + (slot._lane || 0),
                                        }}
                                    >
                                        <div className="font-bold truncate">
                                            {slot.codigo}-{slot.seccion}
                                        </div>
                                        {heightPx >= 28 && (
                                            <div className="truncate opacity-85 text-[9px]">
                                                {tipoAbrev(slot.tipo)} · {slot.inicio}
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
