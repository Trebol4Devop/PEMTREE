import { useState, useEffect, useCallback } from 'react';
import {
    ShieldCheck, LogOut,
    Sparkles, AlertTriangle, User, FileText, Upload, CheckCircle2
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { initiateCommunityLogin } from '../lib/communityAuth';
import { CERTIFICADO_UPDATED_EVENT, cargarCertificado } from '../modules/data/certificado';
import { Modal, Button } from './ui';

export default function AuthModal({ isOpen, onClose }) {
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(false);
    const [errorMsg, setErrorMsg] = useState(null);
    const [certVersion, setCertVersion] = useState(0);

    useEffect(() => {
        const refreshCert = () => setCertVersion(v => v + 1);
        window.addEventListener(CERTIFICADO_UPDATED_EVENT, refreshCert);
        window.addEventListener('pemtree-pensum-ready', refreshCert);
        return () => {
            window.removeEventListener(CERTIFICADO_UPDATED_EVENT, refreshCert);
            window.removeEventListener('pemtree-pensum-ready', refreshCert);
        };
    }, []);

    const certificado = isOpen && certVersion >= 0 ? cargarCertificado() : null;

    const checkUser = useCallback((sessionUser) => {
        setUser(sessionUser ?? null);
    }, []);

    useEffect(() => {
        if (!isSupabaseConfigured || !supabase) return;
        supabase.auth.getSession().then(({ data: { session } }) => {
            checkUser(session?.user || null);
        });
        const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
            checkUser(session?.user || null);
        });
        return () => subscription.unsubscribe();
    }, [checkUser]);

    const handleCommunityLogin = () => {
        setLoading(true);
        setErrorMsg(null);
        try {
            initiateCommunityLogin();
        } catch (err) {
            console.error('Error al redirigir al portal de la comunidad:', err);
            setErrorMsg('No se pudo conectar con el portal de autenticación. Intenta de nuevo.');
            setLoading(false);
        }
    };

    const handleLogout = async () => {
        setLoading(true);
        try {
            if (supabase) await supabase.auth.signOut({ scope: 'local' });
            setUser(null);
        } catch (err) {
            console.error('Error al cerrar sesión:', err);
        } finally {
            setLoading(false);
        }
    };

    const userMetadata = user?.user_metadata || {};
    const displayName = userMetadata.full_name || userMetadata.name || userMetadata.display_name || user?.email || 'Estudiante';
    const email = user?.email || '';
    const avatarUrl = userMetadata.avatar_url || userMetadata.picture || null;

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            title={
                user ? (
                    <span className="inline-flex items-center gap-2">
                        <User size={18} className="text-[#3B6988] dark:text-[#6BA3C8] shrink-0" />
                        <span>Mi Cuenta</span>
                    </span>
                ) : null
            }
            borderless
            centeredTitle
            contentClassName="px-6 sm:px-8 pb-7 pt-2"
            size="sm"
        >
            <div className="flex flex-col gap-3.5">
                {errorMsg && (
                    <div className="flex items-start gap-2 bg-[#FFEBE6] dark:bg-[#450A0A]/50 text-[#BF2600] dark:text-[#FF6369] p-3 rounded-xl text-xs font-semibold">
                        <AlertTriangle size={15} className="shrink-0 mt-0.5" />
                        <span>{errorMsg}</span>
                    </div>
                )}

                {user ? (
                    <div className="flex flex-col gap-3.5">
                        <div className="flex items-center gap-3 p-3.5 rounded-xl bg-[#FAFBFC] dark:bg-[#0E1624]">
                            {avatarUrl && (
                                <img
                                    src={avatarUrl}
                                    alt={displayName}
                                    className="w-10 h-10 rounded-full object-cover shrink-0"
                                />
                            )}
                            <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5">
                                    <h3 className="font-extrabold text-sm text-[#172B4D] dark:text-white truncate">
                                        {displayName}
                                    </h3>
                                    <ShieldCheck size={14} className="text-[#3B6988] dark:text-[#6BA3C8] shrink-0" title="Sesión activa" />
                                </div>
                                {email && (
                                    <p className="text-xs text-[#5E6C84] dark:text-slate-400 truncate">
                                        {email}
                                    </p>
                                )}
                            </div>
                        </div>

                        <div className="bg-[#FAFBFC] dark:bg-[#0E1624] rounded-xl p-3.5 text-xs text-[#5E6C84] dark:text-slate-300 flex flex-col gap-1.5 leading-relaxed">
                            <div className="flex items-center gap-2 font-bold text-[#172B4D] dark:text-slate-100">
                                <Sparkles size={14} className="text-[#3B6988] dark:text-[#6BA3C8] shrink-0" />
                                <span>Cómo recomendar</span>
                            </div>
                            <p>
                                Califica secciones de forma anónima desde <strong>Horarios</strong> y <strong>Planificador</strong>.
                            </p>
                        </div>

                        <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#FAFBFC] dark:bg-[#0E1624]">
                            <div className="flex items-center gap-2.5 min-w-0">
                                <FileText size={16} className="text-[#3B6988] dark:text-[#6BA3C8] shrink-0" />
                                <div className="min-w-0">
                                    <p className="text-xs font-extrabold text-[#172B4D] dark:text-white truncate">
                                        Certificado de Estudios
                                    </p>
                                    <p className="text-[11px] text-[#5E6C84] dark:text-slate-400 truncate">
                                        {certificado && Array.isArray(certificado.cursos)
                                            ? `${certificado.cursos.length} cursos cargados`
                                            : 'Carga tu PDF para marcar aprobados'}
                                    </p>
                                </div>
                            </div>
                            <Button
                                variant={certificado ? 'secondary' : 'primary'}
                                onClick={() => {
                                    onClose?.();
                                    window.dispatchEvent(new CustomEvent('pemtree-open-cert-modal'));
                                }}
                                className="text-xs flex items-center gap-1.5 shrink-0"
                            >
                                <Upload size={13} />
                                <span>{certificado ? 'Actualizar' : 'Subir'}</span>
                            </Button>
                        </div>

                        <div className="flex justify-end items-center pt-1">
                            <Button
                                variant="danger"
                                onClick={handleLogout}
                                disabled={loading}
                                className="text-xs flex items-center gap-1.5"
                            >
                                <LogOut size={13} />
                                <span>Cerrar sesión</span>
                            </Button>
                        </div>
                    </div>
                ) : (
                    <div className="flex flex-col gap-5">
                        <div className="flex flex-col items-center text-center gap-3 pt-1">
                            <User size={64} strokeWidth={1.5} className="text-[#3B6988] dark:text-[#6BA3C8]" />
                            <h2 className="font-bold text-lg sm:text-xl text-[#172B4D] dark:text-slate-100 mt-1">
                                Iniciar sesión
                            </h2>
                            <p className="text-xs sm:text-sm text-[#5E6C84] dark:text-slate-300 leading-relaxed">
                                Inicia sesión para calificar secciones y ayudar a otros estudiantes.
                            </p>
                        </div>

                        <div className="flex flex-col gap-3 p-4 bg-[#FAFBFC] dark:bg-[#0E1624] rounded-xl text-xs text-[#5E6C84] dark:text-slate-300">
                            <div className="flex items-start gap-2.5">
                                <CheckCircle2 size={14} className="text-[#3B6988] dark:text-[#6BA3C8] shrink-0 mt-0.5" />
                                <span><strong>Vota en tiempo real</strong> en Horarios y Planificador.</span>
                            </div>
                            <div className="flex items-start gap-2.5">
                                <ShieldCheck size={14} className="text-[#3B6988] dark:text-[#6BA3C8] shrink-0 mt-0.5" />
                                <span><strong>Voto anónimo</strong>, sin comentarios ni nombres públicos.</span>
                            </div>
                            <div className="flex items-start gap-2.5">
                                <Sparkles size={14} className="text-[#3B6988] dark:text-[#6BA3C8] shrink-0 mt-0.5" />
                                <span><strong>Porcentaje comunitario</strong> visible antes de asignarte.</span>
                            </div>
                        </div>

                        <button
                            type="button"
                            onClick={handleCommunityLogin}
                            disabled={loading}
                            className="w-full mt-1 flex items-center justify-center gap-2 bg-[#3B6988] hover:bg-[#2C526B] dark:bg-[#6BA3C8] dark:hover:bg-[#5690B6] dark:text-[#0E1624] active:scale-[0.98] text-white font-bold text-xs sm:text-sm py-3 px-4 rounded-xl transition border-0 cursor-pointer disabled:opacity-50"
                        >
                            <span>{loading ? 'Redirigiendo...' : 'Entrar'}</span>
                        </button>
                    </div>
                )}
            </div>
        </Modal>
    );
}
