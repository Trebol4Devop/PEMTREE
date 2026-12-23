import { Link } from 'react-router-dom';
import {
    ShieldCheck,
    ExternalLink, BookOpen, Scale, ChevronLeft
} from 'lucide-react';
import Seo from '../components/seo/Seo';
import { Card } from '../components/ui';
import { DISCLAIMER } from '../onboarding/normativo';

const TERMS_OF_SERVICE = [
    'Responsabilidad legal exclusiva del autor: Cada usuario es el único y exclusivo responsable legal de cualquier publicación, mensaje, comentario, enlace, imagen o dato que comparta en la plataforma.',
    'Exención de responsabilidad de PEMTREE y administradores: PEMTREE es una herramienta estudiantil independiente no oficial y no asume responsabilidad alguna (civil, penal o administrativa) por el contenido o conducta de terceros.',
    'Aceptación expresa de términos: Al publicar o interactuar en cualquier módulo, el usuario acepta expresamente estos Términos de Servicio.',
    'Prohibición de material ilícito: Queda prohibido compartir material confidencial, datos privados de terceros sin consentimiento, contenido que infrinja propiedad intelectual, difamatorio o contrario a la ley.',
    'Facultad de moderación: Los moderadores y administradores podrán suspender, bloquear u ocultar contenido y cuentas que infrinjan estas reglas.',
];

const SOURCES = [
    { label: 'Portal de Ingeniería (FIUSAC)', url: 'https://portal.ingenieria.usac.edu.gt' },
    { label: 'Redes de Estudio FIUSAC', url: 'https://redesestudio.ingenieria.usac.edu.gt/redesDeEstudio' },
    { label: 'Normativo PDF (Acta 33-2021)', url: 'https://portal.ingenieria.usac.edu.gt/reglamentos/NormativoGeneral_Evaluacion_y_Promocion.pdf' },
];

function SectionTitle({ icon: Icon, title }) {
    return (
        <div className="flex items-center gap-2.5 mb-4">
            <Icon size={18} className="text-[#3B6988] dark:text-[#6BA3C8] shrink-0" />
            <h2 className="text-base sm:text-lg font-extrabold text-[#172B4D] dark:text-white tracking-tight">
                {title}
            </h2>
        </div>
    );
}

function RuleList({ items }) {
    return (
        <ul className="flex flex-col gap-2.5">
            {items.map((item, i) => (
                <li key={i} className="flex items-start gap-2.5">
                    <span className="text-xs font-extrabold text-[#3B6988] dark:text-[#6BA3C8] shrink-0 mt-0.5 tabular-nums">
                        {i + 1}.
                    </span>
                    <span className="text-xs sm:text-sm text-[#5E6C84] dark:text-slate-300 leading-relaxed">{item}</span>
                </li>
            ))}
        </ul>
    );
}

export default function Normas() {
    return (
        <>
            <Seo
                title="Normas de la Comunidad"
                description="Términos de servicio, descargo de responsabilidad y fuentes de datos académicos de PEMTREE. El foro y los grupos estudiantiles operan en Zanate (zanate.pages.dev)."
                pathname="/normas"
            />
            <div className="flex-1 flex flex-col items-center overflow-y-auto w-full hide-scrollbar bg-[#FAFBFC] dark:bg-[#0E1624]">
                <div className="max-w-4xl w-full mx-auto px-4 py-8 flex flex-col gap-6">
                    <div className="flex items-start gap-3">
                        <Link
                            to="/"
                            aria-label="Volver al inicio"
                            title="Volver al inicio"
                            className="inline-flex items-center justify-center text-[#5E6C84] dark:text-slate-400 hover:text-[#3B6988] dark:hover:text-[#6BA3C8] transition no-underline shrink-0 p-1 mt-0.5 -ml-2"
                        >
                            <ChevronLeft size={28} />
                        </Link>
                        <div className="flex flex-col gap-2">
                            <div className="flex items-center gap-2.5">
                                <ShieldCheck size={24} className="text-[#3B6988] dark:text-[#6BA3C8] shrink-0" />
                                <h1 className="text-2xl sm:text-3xl font-extrabold text-[#172B4D] dark:text-white tracking-tight">
                                    Normas de la Comunidad
                                </h1>
                            </div>
                            <p className="text-xs sm:text-sm text-[#5E6C84] dark:text-slate-400 max-w-2xl leading-relaxed">
                                Términos de uso, descargo de responsabilidad y fuentes de datos. El foro y los grupos estudiantiles se encuentran en{' '}
                                <a
                                    href="https://zanate.pages.dev"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-[#3B6988] dark:text-[#6BA3C8] hover:underline font-semibold no-underline"
                                >
                                    zanate.pages.dev
                                </a>
                                .
                            </p>
                        </div>
                    </div>

                    <Card id="terminos">
                        <SectionTitle icon={Scale} title="Términos de Servicio y Responsabilidad Legal" />
                        <RuleList items={TERMS_OF_SERVICE} />
                    </Card>

                    <Card id="descargo">
                        <SectionTitle icon={ShieldCheck} title={DISCLAIMER.title} />
                        <p className="text-xs sm:text-sm text-[#5E6C84] dark:text-slate-300 leading-relaxed mb-3">{DISCLAIMER.text}</p>
                        <ul className="flex flex-col gap-2 mb-4">
                            {DISCLAIMER.points.map((point, i) => (
                                <li key={i} className="flex items-start gap-2">
                                    <span className="text-xs font-bold text-[#3B6988] dark:text-[#6BA3C8] shrink-0 mt-0.5">
                                        ✓
                                    </span>
                                    <span className="text-xs sm:text-sm text-[#5E6C84] dark:text-slate-300 leading-relaxed">{point}</span>
                                </li>
                            ))}
                        </ul>
                        <div className="flex flex-wrap items-center gap-4">
                            {DISCLAIMER.links.map((link) => (
                                <a
                                    key={link.url}
                                    href={link.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1.5 text-[#3B6988] dark:text-[#6BA3C8] hover:underline text-xs font-bold no-underline"
                                >
                                    <ExternalLink size={13} className="shrink-0" />
                                    {link.label}
                                </a>
                            ))}
                        </div>
                    </Card>

                    <Card>
                        <SectionTitle icon={BookOpen} title="Fuentes de datos" />
                        <p className="text-xs sm:text-sm text-[#5E6C84] dark:text-slate-300 leading-relaxed mb-4">
                            Los pensums, horarios, secciones y docentes se basan en las publicaciones oficiales de la Facultad de Ingeniería de la Universidad de San Carlos de Guatemala (FIUSAC). Para información oficial y vigente consulta siempre los portales de la Facultad.
                        </p>
                        <div className="flex flex-wrap items-center gap-4">
                            {SOURCES.map((link) => (
                                <a
                                    key={link.url}
                                    href={link.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1.5 text-[#3B6988] dark:text-[#6BA3C8] hover:underline text-xs font-bold no-underline"
                                >
                                    <ExternalLink size={13} className="shrink-0" />
                                    {link.label}
                                </a>
                            ))}
                        </div>
                    </Card>
                </div>
            </div>
        </>
    );
}
