import { trackEvent } from '$lib/analytics/posthog';

export type BgPresetKey = 'aurora' | 'nebula' | 'emerald' | 'obsidian';
export type LinkPlatform = 'leetcode' | 'neetcode';

export interface AppearanceSettings {
	title: string;
	subtitle: string;
	bgPreset: BgPresetKey;
	bgImage: string | null;
	bgBlur: number;
	bgDim: number;
	glassOpacity: number;
	glassBlur: number;
	glassBorder: number;
	radius: number;
	showGrid: boolean;
}

export const KEY_APPEARANCE = 'dsa_appearance_v2';
export const KEY_LINK_PLATFORM = 'dsa_link_platform';

export const BG_PRESETS: Record<BgPresetKey, { label: string; css: string; previewCss: string }> = {
	aurora: {
		label: 'Midnight Aurora',
		css: 'radial-gradient(circle at 16% 18%, rgba(37, 99, 235, 0.55) 0%, transparent 48%), radial-gradient(circle at 84% 22%, rgba(16, 185, 129, 0.36) 0%, transparent 46%), radial-gradient(circle at 52% 88%, rgba(99, 102, 241, 0.45) 0%, #070a10 68%)',
		previewCss:
			'radial-gradient(circle at 18% 20%, #1d4ed8 0%, transparent 55%), radial-gradient(circle at 82% 28%, #0f766e 0%, transparent 50%), radial-gradient(circle at 50% 85%, #4338ca 0%, #070a10 70%)'
	},
	nebula: {
		label: 'Cosmic Nebula',
		css: 'radial-gradient(circle at 20% 22%, rgba(147, 51, 234, 0.52) 0%, transparent 50%), radial-gradient(circle at 82% 72%, rgba(219, 39, 119, 0.40) 0%, transparent 48%), radial-gradient(circle at 60% 14%, rgba(37, 99, 235, 0.42) 0%, #080712 72%)',
		previewCss:
			'radial-gradient(circle at 22% 25%, #7e22ce 0%, transparent 52%), radial-gradient(circle at 80% 70%, #be185d 0%, transparent 50%), radial-gradient(circle at 60% 15%, #1d4ed8 0%, #090714 75%)'
	},
	emerald: {
		label: 'Emerald Dusk',
		css: 'radial-gradient(circle at 14% 78%, rgba(5, 150, 105, 0.48) 0%, transparent 52%), radial-gradient(circle at 85% 18%, rgba(2, 132, 199, 0.44) 0%, transparent 48%), linear-gradient(135deg, #06131a 0%, #070a10 100%)',
		previewCss:
			'radial-gradient(circle at 15% 75%, #047857 0%, transparent 55%), radial-gradient(circle at 85% 20%, #0369a1 0%, transparent 52%), linear-gradient(135deg, #06131a, #070b12)'
	},
	obsidian: {
		label: 'Minimal Obsidian',
		css: 'radial-gradient(circle at 50% -10%, rgba(51, 65, 85, 0.55) 0%, #070a10 70%)',
		previewCss: 'radial-gradient(circle at 50% 0%, #1e293b 0%, #070a10 75%)'
	}
};

export const DEFAULT_APPEARANCE: AppearanceSettings = {
	title: 'DSA Interview Prep 150',
	subtitle: 'Stay consistent — one problem at a time',
	bgPreset: 'aurora',
	bgImage: null,
	bgBlur: 0,
	bgDim: 42,
	glassOpacity: 34,
	glassBlur: 18,
	glassBorder: 14,
	radius: 18,
	showGrid: true
};

export const safeStorage = {
	get<T>(key: string, fallback: T): T {
		if (typeof window === 'undefined') return fallback;
		try {
			const raw = window.localStorage.getItem(key);
			return raw ? (JSON.parse(raw) as T) : fallback;
		} catch {
			return fallback;
		}
	},
	set(key: string, value: unknown): boolean {
		if (typeof window === 'undefined') return false;
		try {
			window.localStorage.setItem(key, JSON.stringify(value));
			return true;
		} catch {
			return false;
		}
	}
};

function clampNum(value: unknown, min: number, max: number, fallback: number): number {
	const num = Number(value);
	if (!Number.isFinite(num)) return fallback;
	return Math.max(min, Math.min(max, Math.round(num)));
}

/**
 * Validates background image URLs: allows http(s) URLs and safe raster data:image/* URIs.
 * Rejects javascript:, vbscript:, and SVG data URIs to avoid injection vectors.
 */
export function sanitizeBgImageUrl(raw: unknown): string | null {
	if (typeof raw !== 'string') return null;
	const trimmed = raw.trim();
	if (!trimmed) return null;
	if (/^data:image\/(png|jpeg|jpg|webp|gif|avif);base64,[a-z0-9+/=]+$/i.test(trimmed)) {
		return trimmed;
	}
	try {
		const parsed = new URL(trimmed);
		if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
			return parsed.toString();
		}
		return null;
	} catch {
		return null;
	}
}

export function sanitizeAppearance(raw: unknown): AppearanceSettings {
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
		return { ...DEFAULT_APPEARANCE };
	}
	const obj = raw as Partial<AppearanceSettings>;
	const preset =
		obj.bgPreset === 'aurora' ||
		obj.bgPreset === 'nebula' ||
		obj.bgPreset === 'emerald' ||
		obj.bgPreset === 'obsidian'
			? obj.bgPreset
			: DEFAULT_APPEARANCE.bgPreset;

	return {
		title:
			typeof obj.title === 'string'
				? obj.title.slice(0, 80)
				: DEFAULT_APPEARANCE.title,
		subtitle:
			typeof obj.subtitle === 'string'
				? obj.subtitle.slice(0, 140)
				: DEFAULT_APPEARANCE.subtitle,
		bgPreset: preset,
		bgImage: sanitizeBgImageUrl(obj.bgImage),
		bgBlur: clampNum(obj.bgBlur, 0, 40, DEFAULT_APPEARANCE.bgBlur),
		bgDim: clampNum(obj.bgDim, 0, 90, DEFAULT_APPEARANCE.bgDim),
		glassOpacity: clampNum(obj.glassOpacity, 8, 85, DEFAULT_APPEARANCE.glassOpacity),
		glassBlur: clampNum(obj.glassBlur, 0, 36, DEFAULT_APPEARANCE.glassBlur),
		glassBorder: clampNum(obj.glassBorder, 4, 35, DEFAULT_APPEARANCE.glassBorder),
		radius: clampNum(obj.radius, 8, 28, DEFAULT_APPEARANCE.radius),
		showGrid: typeof obj.showGrid === 'boolean' ? obj.showGrid : DEFAULT_APPEARANCE.showGrid
	};
}

class AppearanceStore {
	settings = $state<AppearanceSettings>({ ...DEFAULT_APPEARANCE });
	linkPlatform = $state<LinkPlatform>('leetcode');
	private initialized = false;

	readonly effectiveBackgroundImage = $derived.by(() => {
		if (this.settings.bgImage) {
			const safe = sanitizeBgImageUrl(this.settings.bgImage);
			if (safe) return `url("${safe.replace(/"/g, '\\"')}")`;
		}
		return (BG_PRESETS[this.settings.bgPreset] ?? BG_PRESETS.aurora).css;
	});

	init(): void {
		if (typeof window === 'undefined') return;
		this.reload();
		this.applyCssVars();
		if (this.initialized) return;
		this.initialized = true;

		window.addEventListener('storage', (e) => {
			if (e.key === KEY_APPEARANCE || e.key === KEY_LINK_PLATFORM) {
				this.reload();
				this.applyCssVars();
			}
		});
	}

	reload(): void {
		const rawAppearance = safeStorage.get<unknown>(KEY_APPEARANCE, null);
		this.settings = sanitizeAppearance(rawAppearance);
		const rawPlatform = safeStorage.get<unknown>(KEY_LINK_PLATFORM, 'leetcode');
		this.linkPlatform = rawPlatform === 'neetcode' ? 'neetcode' : 'leetcode';
	}

	applyCssVars(): void {
		if (typeof document === 'undefined') return;
		const root = document.documentElement;
		const s = this.settings;
		root.style.setProperty('--bg-blur', `${s.bgBlur}px`);
		root.style.setProperty('--bg-scale', s.bgBlur > 0 ? '1.08' : '1');
		root.style.setProperty('--bg-dim', (s.bgDim / 100).toFixed(2));
		root.style.setProperty('--glass-opacity', (s.glassOpacity / 100).toFixed(2));
		root.style.setProperty('--glass-blur', `${s.glassBlur}px`);
		root.style.setProperty('--glass-border', (s.glassBorder / 100).toFixed(2));
		root.style.setProperty('--glass-sat', '145%');
		root.style.setProperty('--radius-card', `${s.radius}px`);
		root.style.setProperty('--grid-opacity', s.showGrid ? '0.032' : '0');
	}

	update<K extends keyof AppearanceSettings>(key: K, value: AppearanceSettings[K]): boolean {
		const next = sanitizeAppearance({ ...this.settings, [key]: value });
		this.settings = next;
		this.applyCssVars();
		return safeStorage.set(KEY_APPEARANCE, next);
	}

	applyPreset(preset: BgPresetKey): boolean {
		const next = sanitizeAppearance({ ...this.settings, bgPreset: preset, bgImage: null });
		this.settings = next;
		this.applyCssVars();
		trackEvent('appearance_preset_changed', { preset });
		return safeStorage.set(KEY_APPEARANCE, next);
	}

	applyCustomBgImage(rawUrl: string): { ok: boolean; persisted: boolean } {
		const safe = sanitizeBgImageUrl(rawUrl);
		if (!safe) return { ok: false, persisted: false };
		const next = sanitizeAppearance({ ...this.settings, bgImage: safe });
		this.settings = next;
		this.applyCssVars();
		const persisted = safeStorage.set(KEY_APPEARANCE, next);
		return { ok: true, persisted };
	}

	clearBgImage(): boolean {
		return this.applyPreset('aurora');
	}

	reset(): boolean {
		this.settings = { ...DEFAULT_APPEARANCE };
		this.applyCssVars();
		trackEvent('appearance_reset');
		return safeStorage.set(KEY_APPEARANCE, this.settings);
	}

	setLinkPlatform(platform: LinkPlatform): boolean {
		if (platform !== 'leetcode' && platform !== 'neetcode') return false;
		this.linkPlatform = platform;
		trackEvent('platform_link_switched', { platform });
		return safeStorage.set(KEY_LINK_PLATFORM, platform);
	}
}

export const appearanceStore = new AppearanceStore();
