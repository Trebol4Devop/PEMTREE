import { useState, useEffect, useMemo, lazy, Suspense } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { X, Menu, Sun, Moon, CircleUserRound } from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { cargarCatalogoMeta, getCarreraDePensum, getPensumInfo } from '../modules/data/catalogo';
import { getPensumKey, STARTUP_LOADED_PENSUM } from '../modules/data/cursos';
import { StorageManager } from '../modules/storage/StorageManager';
import { CERTIFICADO_UPDATED_EVENT, cargarCertificado } from '../modules/data/certificado';
import AuthModal from './AuthModal';
const CertificadoModal = lazy(() => import('./CertificadoModal'));

export default function Navbar({ isDarkMode, onToggleTheme }) {
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
    const [authModalOpen, setAuthModalOpen] = useState(false);
    const [certModalOpen, setCertModalOpen] = useState(false);
    const [certificado, setCertificado] = useState(() => cargarCertificado());
    const [user, setUser] = useState(null);
    const [carreraTitulo, setCarreraTitulo] = useState('');
    const [carreraColor, setCarreraColor] = useState('');
    const storageManagerMemo = useMemo(() => new StorageManager(), []);

    useEffect(() => {
        const onCertUpdated = (e) => setCertificado(e?.detail ?? cargarCertificado());
        const onPensumReady = () => setCertificado(cargarCertificado());
        window.addEventListener(CERTIFICADO_UPDATED_EVENT, onCertUpdated);
        window.addEventListener('pemtree-pensum-ready', onPensumReady);
        return () => {
            window.removeEventListener(CERTIFICADO_UPDATED_EVENT, onCertUpdated);
            window.removeEventListener('pemtree-pensum-ready', onPensumReady);
        };
    }, []);

    useEffect(() => {
        if (!isSupabaseConfigured || !supabase) return;
        supabase.auth.getSession().then(({ data: { session } }) => {
            setUser(session?.user || null);
        });
        const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
            setUser(session?.user || null);
        });
        return () => subscription.unsubscribe();
    }, []);

    useEffect(() => {
        const handleOpenAuth = () => setAuthModalOpen(true);
        const handleOpenCert = () => setCertModalOpen(true);
        window.addEventListener('pemtree-open-auth-modal', handleOpenAuth);
        window.addEventListener('pemtree-open-cert-modal', handleOpenCert);
        return () => {
            window.removeEventListener('pemtree-open-auth-modal', handleOpenAuth);
            window.removeEventListener('pemtree-open-cert-modal', handleOpenCert);
        };
    }, []);

    const location = useLocation();
    const isVisualizerRoute = location.pathname === '/visualizador';

    useEffect(() => {
        if (!isVisualizerRoute) return;
        let active = true;
        const updateCarrera = () => {
            cargarCatalogoMeta()
                .then(() => {
                    if (!active) return;
                    const file = getPensumKey() || STARTUP_LOADED_PENSUM || '';
                    const info = getPensumInfo(file);
                    const carrera = getCarreraDePensum(file);
                    setCarreraTitulo(info ? info.nombre : (carrera ? carrera.nombre : ''));
                    setCarreraColor((carrera && carrera.colores && carrera.colores.color1) || '');
                })
                .catch(() => {});
        };
        updateCarrera();
        window.addEventListener('pemtree-pensum-ready', updateCarrera);
        window.addEventListener('storage', updateCarrera);
        return () => {
            active = false;
            window.removeEventListener('pemtree-pensum-ready', updateCarrera);
            window.removeEventListener('storage', updateCarrera);
        };
    }, [isVisualizerRoute, location.search]);
    const currentView = (() => {
        if (location.pathname === '/visualizador') {
            const params = new URLSearchParams(location.search);
            const v = params.get('view');
            if (v === 'planner') return 'planner';
            if (v === 'schedule') return 'schedule';
            return 'graph';
        }
        if (location.pathname === '/recuento') return 'recuento';
        return 'home';
    })();

    const boardLinkClass = (active) =>
        `px-2.5 sm:px-3 py-1.5 rounded-lg border-0 transition-all duration-150 active:scale-[0.96] cursor-pointer no-underline whitespace-nowrap text-xs sm:text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[#3B6988]/30 dark:focus-visible:ring-[#6BA3C8]/30 ${
            active
                ? 'bg-[#E6EFF5] dark:bg-[#1A2B38] text-[#3B6988] dark:text-[#6BA3C8] font-semibold'
                : 'bg-transparent text-[#5E6C84] dark:text-slate-300 font-medium hover:text-[#172B4D] dark:hover:text-white hover:bg-[#F8FAFC] dark:hover:bg-[#253247]/60'
        }`;

    const homeLinkClass = 'flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3 py-1.5 rounded-lg transition-transform duration-150 active:scale-[0.96] cursor-pointer no-underline shrink-0 text-sm sm:text-base tracking-tight font-bold';

    return (
        <>
        <nav className="h-12 sm:h-14 bg-white dark:bg-[#1C2636] sticky top-0 z-40 px-2 sm:px-4 flex items-center justify-between gap-2 transition-colors duration-300 shrink-0 select-none">
            <div className="flex items-center gap-2 sm:gap-4 shrink-0">
                <Link to="/" className={homeLinkClass}>
                    <span className="w-7 h-7 sm:w-9 sm:h-9 rounded-full flex items-center justify-center flex-shrink-0">
                        <img src="/images/logo_trebol.webp" alt="PEMTREE Logo" width={24} height={24} decoding="async" className="w-5 h-5 sm:w-6 sm:h-6 logo-trebol-blue" />
                    </span>
                    <span className="font-extrabold tracking-tight text-[#0052CC] dark:text-slate-100 hidden sm:inline">PEMTREE</span>
                </Link>

                <div className="hidden lg:flex items-center gap-1 lg:gap-2 text-xs sm:text-sm font-medium">
                    <Link to="/visualizador" className={boardLinkClass(currentView === 'graph')}>
                        Visualizador
                    </Link>
                    <Link to="/visualizador?view=planner" className={boardLinkClass(currentView === 'planner')}>
                        Planificador
                    </Link>
                    <Link to="/visualizador?view=schedule" className={boardLinkClass(currentView === 'schedule')}>
                        Horarios
                    </Link>
                    <Link to="/recuento" className={boardLinkClass(currentView === 'recuento')}>
                        Recuento
                    </Link>
                </div>
            </div>

            {isVisualizerRoute && carreraTitulo && (
                <span
                    className="flex items-center min-w-0 text-xs sm:text-sm lg:text-base font-extrabold tracking-wide whitespace-nowrap overflow-hidden text-ellipsis px-1 sm:px-2"
                    style={{ color: carreraColor }}
                    title="Carrera actual"
                >
                    {carreraTitulo}
                </span>
            )}

            <div className="flex items-center gap-1 sm:gap-1.5 lg:gap-2 shrink-0">
                <button
                    onClick={onToggleTheme}
                    className="p-1 sm:p-1.5 rounded-full cursor-pointer border-none bg-transparent flex items-center justify-center text-[#5E6C84] dark:text-slate-300 hover:opacity-80 transition-transform duration-150 active:scale-[0.96]"
                    aria-label="Toggle theme"
                >
                    {isDarkMode ? <Sun size={17} className="sm:w-5 sm:h-5 text-yellow-400" /> : <Moon size={17} className="sm:w-5 sm:h-5" />}
                </button>

                <button
                    type="button"
                    onClick={() => setAuthModalOpen(true)}
                    className="relative flex items-center justify-center p-1 sm:p-1.5 rounded-full bg-transparent text-[#5E6C84] dark:text-slate-300 border-0 transition-transform duration-150 active:scale-[0.96] hover:opacity-80 cursor-pointer"
                    aria-label={user ? 'Mi Cuenta · Recomendaciones' : 'Iniciar sesión para recomendar'}
                    title={user ? 'Mi Cuenta · Recomendaciones activas' : 'Iniciar sesión para opinar y recomendar'}
                >
                    <CircleUserRound size={18} className={`sm:w-5 sm:h-5 ${user ? 'text-[#4A7C6A] dark:text-[#6BA892]' : 'text-[#3B6988] dark:text-[#6BA3C8]'}`} />
                    {user && (
                        <span className="absolute top-0 right-0 w-2 h-2 rounded-full bg-[#4A7C6A] dark:bg-[#6BA892]" />
                    )}
                </button>

                <button onClick={() => setMobileMenuOpen(!mobileMenuOpen)} className="lg:hidden p-1 rounded text-[#172B4D] dark:text-slate-200 cursor-pointer bg-transparent border-none flex items-center justify-center"
                    aria-label="Toggle menu"
                >
                    {mobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
                </button>
            </div>

            {mobileMenuOpen && (
                <div className="absolute top-12 sm:top-14 left-0 w-full bg-white dark:bg-[#1C2636] py-2 px-2 flex flex-col gap-1 text-xs sm:text-sm font-semibold z-30 lg:hidden shadow-lg max-h-[calc(100dvh-3rem)] overflow-y-auto" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
                    <div className="px-2.5 py-1.5 text-[11px] font-semibold text-[#5E6C84] dark:text-slate-400 bg-transparent rounded-lg border-0 text-center mb-1">
                        Espacio estudiantil independiente no oficial
                    </div>
                    <Link to="/" onClick={() => setMobileMenuOpen(false)} className={`w-full text-left py-2 px-2 sm:px-3 rounded-lg no-underline focus:outline-none ${currentView === 'home' ? 'bg-[#E6EFF5] dark:bg-[#1A2B38] text-[#3B6988] dark:text-[#6BA3C8] font-semibold' : 'bg-transparent text-slate-700 dark:text-slate-200 hover:text-[#3B6988] dark:hover:text-[#6BA3C8]'}`}>
                        Inicio
                    </Link>
                    <Link to="/visualizador" onClick={() => setMobileMenuOpen(false)} className={`w-full text-left py-2 px-2 sm:px-3 rounded-lg no-underline focus:outline-none ${currentView === 'graph' ? 'bg-[#E6EFF5] dark:bg-[#1A2B38] text-[#3B6988] dark:text-[#6BA3C8] font-semibold' : 'bg-transparent text-slate-700 dark:text-slate-200 hover:text-[#3B6988] dark:hover:text-[#6BA3C8]'}`}>
                        Visualizador
                    </Link>
                    <Link to="/visualizador?view=planner" onClick={() => setMobileMenuOpen(false)} className={`w-full text-left py-2 px-2 sm:px-3 rounded-lg no-underline focus:outline-none ${currentView === 'planner' ? 'bg-[#E6EFF5] dark:bg-[#1A2B38] text-[#3B6988] dark:text-[#6BA3C8] font-semibold' : 'bg-transparent text-slate-700 dark:text-slate-200 hover:text-[#3B6988] dark:hover:text-[#6BA3C8]'}`}>
                        Planificador
                    </Link>
                    <Link to="/visualizador?view=schedule" onClick={() => setMobileMenuOpen(false)} className={`w-full text-left py-2 px-2 sm:px-3 rounded-lg no-underline focus:outline-none ${currentView === 'schedule' ? 'bg-[#E6EFF5] dark:bg-[#1A2B38] text-[#3B6988] dark:text-[#6BA3C8] font-semibold' : 'bg-transparent text-slate-700 dark:text-slate-200 hover:text-[#3B6988] dark:hover:text-[#6BA3C8]'}`}>
                        Horarios
                    </Link>
                    <Link to="/recuento" onClick={() => setMobileMenuOpen(false)} className={`w-full text-left py-2 px-2 sm:px-3 rounded-lg no-underline focus:outline-none ${currentView === 'recuento' ? 'bg-[#E6EFF5] dark:bg-[#1A2B38] text-[#3B6988] dark:text-[#6BA3C8] font-semibold' : 'bg-transparent text-slate-700 dark:text-slate-200 hover:text-[#3B6988] dark:hover:text-[#6BA3C8]'}`}>
                        Recuento
                    </Link>
                    <button
                        type="button"
                        onClick={() => { setMobileMenuOpen(false); setAuthModalOpen(true); }}
                        className="w-full text-left py-2 px-2 sm:px-3 rounded text-slate-700 dark:text-slate-200 hover:text-[#3B6988] dark:hover:text-[#6BA3C8] bg-transparent border-none cursor-pointer text-xs sm:text-sm font-semibold flex items-center justify-between"
                    >
                        <span>{user ? 'Mi Cuenta (Recomendaciones)' : 'Iniciar sesión / Recomendaciones'}</span>
                        {user && <span className="w-2 h-2 rounded-full bg-[#4A7C6A] dark:bg-[#6BA892]" />}
                    </button>
                </div>
            )}
        </nav>
        <AuthModal isOpen={authModalOpen} onClose={() => setAuthModalOpen(false)} />
        {certModalOpen && (
            <Suspense fallback={null}>
                <CertificadoModal
                    isOpen={certModalOpen}
                    onClose={() => setCertModalOpen(false)}
                    certificado={certificado}
                    storageManager={storageManagerMemo}
                    onCertificadoChange={(nextCert) => setCertificado(nextCert)}
                />
            </Suspense>
        )}
        </>
    );
}
