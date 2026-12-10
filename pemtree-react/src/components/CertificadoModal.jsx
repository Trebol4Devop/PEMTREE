import { useRef, useState } from 'react';
import { FileText, Lock, Trash2, Upload } from 'lucide-react';
import { Modal } from './ui';
import {
    extraerCertificadoDesdePDF,
    guardarCertificado,
    limpiarCertificado,
    setModoVisualizador,
    sincronizarProgresoConCertificado
} from '../modules/data/certificado';
import { cursos, cursoMap } from '../modules/data/cursos';

export default function CertificadoModal({
    isOpen,
    onClose,
    certificado,
    storageManager,
    onCertificadoChange
}) {
    const fileInputRef = useRef(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    if (!isOpen) return null;

    const handleFile = async (file) => {
        if (!file) return;
        if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
            setError('Selecciona un archivo PDF válido.');
            return;
        }
        setError('');
        setLoading(true);
        try {
            const parsed = await extraerCertificadoDesdePDF(file);
            guardarCertificado(parsed);
            setModoVisualizador('certificado');
            if (storageManager && cursos.length > 0) {
                sincronizarProgresoConCertificado(parsed, cursos, cursoMap, storageManager);
            }
            onCertificadoChange?.(parsed);
            onClose();
        } catch (err) {
            setError(err?.message || 'No se pudo procesar el PDF del certificado.');
        } finally {
            setLoading(false);
            if (fileInputRef.current) fileInputRef.current.value = '';
        }
    };

    const handleClear = () => {
        limpiarCertificado();
        onCertificadoChange?.(null);
        onClose();
    };

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            title={
                <span className="inline-flex items-center gap-2">
                    <FileText size={18} className="text-[#3B6988] dark:text-[#6BA3C8] shrink-0" />
                    <span>Certificado de Estudios</span>
                </span>
            }
            size="md"
        >
            <div className="space-y-4">
                    {certificado && Array.isArray(certificado.cursos) && (
                        <p className="text-xs font-bold text-[#3B6988] dark:text-[#6BA3C8]">
                            Certificado cargado
                        </p>
                    )}

                    <div
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                            e.preventDefault();
                            const dropped = e.dataTransfer.files?.[0];
                            if (dropped) handleFile(dropped);
                        }}
                        className="rounded-xl transition-colors p-6 text-center space-y-3 bg-[#FAFBFC] dark:bg-[#0E1624]"
                    >
                        <Upload size={24} className="mx-auto text-[#3B6988] dark:text-[#6BA3C8]" />
                        <div className="space-y-1">
                            <p className="text-sm font-semibold text-[#172B4D] dark:text-slate-100">
                                {certificado ? 'Actualizar certificado' : 'Arrastra tu certificado o selecciónalo'}
                            </p>
                            <p className="text-xs text-[#5E6C84] dark:text-slate-400">
                                Extrae cursos aprobados, fechas y promedio actual.
                            </p>
                        </div>
                        <input
                            ref={fileInputRef}
                            type="file"
                            accept="application/pdf,.pdf"
                            className="hidden"
                            onChange={(e) => handleFile(e.target.files?.[0])}
                        />
                        <button
                            type="button"
                            disabled={loading}
                            onClick={() => fileInputRef.current?.click()}
                            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold bg-[#3B6988] hover:bg-[#2C526B] dark:bg-[#6BA3C8] dark:hover:bg-[#5690B6] dark:text-[#0E1624] text-white border-0 cursor-pointer disabled:opacity-60 transition-colors"
                        >
                            <Upload size={14} />
                            {loading ? 'Procesando...' : (certificado ? 'Actualizar PDF' : 'Selecciona PDF')}
                        </button>
                    </div>

                    <div className="flex items-start gap-2 text-[11px] text-[#5E6C84] dark:text-slate-400">
                        <Lock size={13} className="text-[#3B6988] dark:text-[#6BA3C8] shrink-0 mt-0.5" />
                        <span>
                            Tus datos no salen de tu navegador. Consulta nuestras{' '}
                            <a
                                href="https://politicas-de-privacidad-trebol4devop.netlify.app/policy.html?id=privacy_es_pemtree"
                                target="_blank"
                                rel="noreferrer"
                                className="text-[#3B6988] dark:text-[#6BA3C8] underline hover:opacity-80"
                            >
                                Políticas de Privacidad
                            </a>.
                        </span>
                    </div>

                    {error && (
                        <div className="rounded-xl bg-[#FFEBE6] dark:bg-[#450A0A]/50 px-3.5 py-2.5 text-xs font-semibold text-[#BF2600] dark:text-[#FF6369]">
                            {error}
                        </div>
                    )}

                    {certificado && Array.isArray(certificado.cursos) && (
                        <div className="flex justify-end pt-1">
                            <button
                                type="button"
                                onClick={handleClear}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border-0 bg-transparent text-[#C45D5D] dark:text-[#E88B8B] hover:opacity-80 cursor-pointer"
                            >
                                <Trash2 size={13} />
                                Quitar certificado
                            </button>
                        </div>
                    )}
            </div>
        </Modal>
    );
}
