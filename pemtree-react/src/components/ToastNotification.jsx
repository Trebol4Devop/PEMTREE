import { X } from 'lucide-react';

export default function ToastNotification({ toasts, onRemove }) {
    return (
        <div className="planner-toast-container">
            {toasts.map(toast => (
                <div key={toast.id} className={`planner-toast planner-toast-${toast.type}`}>
                    <span>{toast.message}</span>
                    {toast.action && (
                        <button
                            type="button"
                            onClick={() => {
                                toast.action.onClick();
                                onRemove(toast.id);
                            }}
                            className="planner-toast-action"
                        >
                            {toast.action.label}
                        </button>
                    )}
                    <button onClick={() => onRemove(toast.id)} className="planner-toast-close" aria-label="Cerrar aviso">
                        <X size={14} />
                    </button>
                </div>
            ))}
        </div>
    );
}
