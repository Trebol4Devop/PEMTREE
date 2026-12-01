/**
 * @fileoverview Persistencia aislada, snapshot automático y restauración (Undo) para horarios.
 */

import { getPensumKey } from '../data/cursos.js';

export const SCHEDULE_UPDATED_EVENT = 'pemtree-schedule-updated';

export function getScheduleStorageKey(period) {
    const pensum = getPensumKey() || 'default';
    return `pemtree_schedule_${pensum}_${period}`;
}

export function getScheduleBackupKey(period) {
    const pensum = getPensumKey() || 'default';
    return `pemtree_schedule_backup_${pensum}_${period}`;
}

export function readSavedSchedule(period) {
    try {
        const raw = localStorage.getItem(getScheduleStorageKey(period));
        if (!raw) return {};
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
        return parsed;
    } catch {
        return {};
    }
}

export function hasSavedSchedule(period) {
    const saved = readSavedSchedule(period);
    return Object.keys(saved).some(k => Array.isArray(saved[k]) && saved[k].length > 0);
}

export function countSavedCourses(period) {
    const saved = readSavedSchedule(period);
    return Object.keys(saved).filter(k => Array.isArray(saved[k]) && saved[k].length > 0).length;
}

export function getScheduleBackup(period) {
    try {
        const raw = localStorage.getItem(getScheduleBackupKey(period));
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') return null;
        return parsed;
    } catch {
        return null;
    }
}

export function clearScheduleBackup(period) {
    try {
        localStorage.removeItem(getScheduleBackupKey(period));
    } catch {
        /* localStorage no disponible */
    }
}

/**
 * Crea snapshot automático del horario previo y escribe la propuesta elegida.
 * @param {string} period
 * @param {{ rawSlotsPorCurso: Record<string, Array> }} rankedSchedule
 */
export function applyGeneratedSchedule(period, rankedSchedule) {
    const storageKey = getScheduleStorageKey(period);
    const backupKey = getScheduleBackupKey(period);
    const previousRaw = localStorage.getItem(storageKey);
    const previous = readSavedSchedule(period);
    const hadPrevious = previousRaw !== null && Object.keys(previous).length > 0;

    const backupPayload = {
        timestamp: Date.now(),
        period,
        hadPrevious,
        previous: hadPrevious ? previous : {},
    };

    localStorage.setItem(backupKey, JSON.stringify(backupPayload));
    localStorage.setItem(storageKey, JSON.stringify(rankedSchedule?.rawSlotsPorCurso || {}));
    localStorage.setItem('pemtree_schedule_period', period);

    window.dispatchEvent(new CustomEvent(SCHEDULE_UPDATED_EVENT, { detail: { period, action: 'apply' } }));
    window.dispatchEvent(new CustomEvent('pemtree-schedule-period-changed'));

    return backupPayload;
}

/**
 * Restaura el snapshot previo del período y elimina el respaldo.
 * @param {string} period
 * @returns {boolean} true si existía respaldo y se restauró
 */
export function restoreScheduleBackup(period) {
    const backup = getScheduleBackup(period);
    if (!backup) return false;

    const storageKey = getScheduleStorageKey(period);
    if (backup.hadPrevious && backup.previous && Object.keys(backup.previous).length > 0) {
        localStorage.setItem(storageKey, JSON.stringify(backup.previous));
    } else {
        localStorage.removeItem(storageKey);
    }
    clearScheduleBackup(period);

    window.dispatchEvent(new CustomEvent(SCHEDULE_UPDATED_EVENT, { detail: { period, action: 'restore' } }));
    return true;
}
