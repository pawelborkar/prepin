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
import type { ResolvedTheme } from '$lib/gamification/viceTypes';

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
	isVice: boolean;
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

export function readChartTheme(el?: HTMLElement | null, resolvedTheme?: ResolvedTheme): ChartThemeColors {
	const host = el?.closest<HTMLElement>('.cr-app') ?? (typeof document !== 'undefined' ? document.querySelector<HTMLElement>('.cr-app') : null);
	const isVice = resolvedTheme === 'vice' || (!resolvedTheme && host?.dataset.theme === 'vice');
	const isDark = resolvedTheme ? resolvedTheme !== 'light' : host?.dataset.theme !== 'light';
	const cs = host && typeof getComputedStyle === 'function' ? getComputedStyle(host) : null;
	const cssVar = (name: string, fallback: string) => cs?.getPropertyValue(name).trim() || fallback;

	return {
		isDark,
		isVice,
		text: cssVar('--cr-text', isDark ? '#e6edf3' : '#0f172a'),
		secondary: cssVar('--cr-secondary', isDark ? '#8b949e' : '#64748b'),
		accent: cssVar('--cr-accent', isVice ? '#ff3d9a' : isDark ? '#2f81f7' : '#2563eb'),
		accentSoft: isVice
			? 'rgba(255, 61, 154, 0.24)'
			: isDark
				? 'rgba(47, 129, 247, 0.24)'
				: 'rgba(37, 99, 235, 0.16)',
		good: cssVar('--cr-good', isVice ? '#00e5c3' : isDark ? '#3fb950' : '#059669'),
		goodSoft: isVice
			? 'rgba(0, 229, 195, 0.24)'
			: isDark
				? 'rgba(63, 185, 80, 0.24)'
				: 'rgba(5, 150, 105, 0.16)',
		warn: isVice ? '#ffb84d' : isDark ? '#d29922' : '#d97706',
		border: cssVar('--cr-border', isDark ? '#30363d' : 'rgba(15,23,42,0.08)'),
		track: cssVar('--cr-track', isDark ? 'rgba(110, 118, 129, 0.22)' : 'rgba(15,23,42,0.08)'),
		surface: cssVar('--cr-surface', isDark ? '#161b22' : '#ffffff'),
		tooltipBg: isVice
			? 'rgba(20, 16, 38, 0.96)'
			: isDark
				? 'rgba(22, 27, 34, 0.96)'
				: 'rgba(255, 255, 255, 0.98)',
		tooltipText: isDark ? '#e6edf3' : '#0f172a',
		tooltipBorder: isVice
			? 'rgba(255, 61, 154, 0.45)'
			: isDark
				? '#30363d'
				: 'rgba(15,23,42,0.15)'
	};
}

export function prefersReducedMotion(): boolean {
	return (
		typeof window !== 'undefined' &&
		Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
	);
}

export { Chart };
