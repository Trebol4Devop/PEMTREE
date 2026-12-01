import { useState, useCallback } from 'react';

const DURATION = 3000;

export function useToast() {
    const [toasts, setToasts] = useState([]);

    const removeToast = useCallback((id) => {
        setToasts(prev => prev.filter(t => t.id !== id));
    }, []);

    const addToast = useCallback((message, type = 'error', options = {}) => {
        const id = Date.now() + Math.random();
        const duration = typeof options.duration === 'number' ? options.duration : DURATION;
        const action = options.action || null;
        setToasts(prev => [...prev, { id, message, type, action }]);
        if (duration > 0) {
            setTimeout(() => removeToast(id), duration);
        }
    }, [removeToast]);

    return { toasts, addToast, removeToast };
}
