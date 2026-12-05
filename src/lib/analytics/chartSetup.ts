import {
	ArcElement,
	BarController,
	BarElement,
	CategoryScale,
	Chart,
	DoughnutController,
	Filler,
	LinearScale,
	LineController,
	LineElement,
	PointElement,
	Tooltip
} from 'chart.js';

let registered = false;

export function ensureChartRegistered(): void {
	if (registered) return;
	Chart.register(
		LineController,
		BarController,
		DoughnutController,
		CategoryScale,
		LinearScale,
		PointElement,
		LineElement,
		BarElement,
		ArcElement,
		Filler,
		Tooltip
	);
	registered = true;
}

export interface ChartThemeColors {
	isDark: boolean;
	text: string;
	secondary: string;
	accent: string;
	accentSoft: string;
	good: string;
	goodSoft: string;
	warn: string;
	border: string;
	track: string;
	surface: string;
	tooltipBg: string;
	tooltipText: string;
	tooltipBorder: string;
}

export function readChartTheme(el?: HTMLElement | null, resolvedTheme?: 'light' | 'dark'): ChartThemeColors {
	const host = el?.closest<HTMLElement>('.cr-app') ?? (typeof document !== 'undefined' ? document.querySelector<HTMLElement>('.cr-app') : null);
	const isDark = resolvedTheme ? resolvedTheme === 'dark' : host?.dataset.theme !== 'light';
	const cs = host && typeof getComputedStyle === 'function' ? getComputedStyle(host) : null;
	const cssVar = (name: string, fallback: string) => cs?.getPropertyValue(name).trim() || fallback;

	return {
		isDark,
		text: cssVar('--cr-text', isDark ? '#f8fafc' : '#0f172a'),
		secondary: cssVar('--cr-secondary', isDark ? '#a1a1aa' : '#64748b'),
		accent: cssVar('--cr-accent', isDark ? '#3b82f6' : '#2563eb'),
		accentSoft: isDark ? 'rgba(59, 130, 246, 0.24)' : 'rgba(37, 99, 235, 0.16)',
		good: cssVar('--cr-good', isDark ? '#34d399' : '#059669'),
		goodSoft: isDark ? 'rgba(52, 211, 153, 0.24)' : 'rgba(5, 150, 105, 0.16)',
		warn: isDark ? '#f59e0b' : '#d97706',
		border: cssVar('--cr-border', isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)'),
		track: cssVar('--cr-track', isDark ? 'rgba(255,255,255,0.1)' : 'rgba(15,23,42,0.08)'),
		surface: cssVar('--cr-surface', isDark ? '#181a20' : '#ffffff'),
		tooltipBg: isDark ? 'rgba(15, 17, 23, 0.96)' : 'rgba(255, 255, 255, 0.98)',
		tooltipText: isDark ? '#f8fafc' : '#0f172a',
		tooltipBorder: isDark ? 'rgba(255,255,255,0.14)' : 'rgba(15,23,42,0.15)'
	};
}

export function prefersReducedMotion(): boolean {
	return (
		typeof window !== 'undefined' &&
		Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
	);
}

export { Chart };
