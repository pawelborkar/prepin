import { afterEach, describe, expect, it } from 'vitest';
import {
	DEFAULT_APPEARANCE,
	safeStorage,
	sanitizeAppearance,
	sanitizeBgImageUrl
} from '$lib/stores/appearance.svelte';

describe('Appearance Store Sanitization & Safe Storage', () => {
	const origWindow = globalThis.window;

	afterEach(() => {
		if (origWindow === undefined) {
			delete (globalThis as { window?: unknown }).window;
		} else {
			(globalThis as { window?: unknown }).window = origWindow;
		}
	});

	it('sanitizes background image URLs and rejects unsafe schemes', () => {
		expect(sanitizeBgImageUrl('https://images.example.com/bg.jpg')).toBe(
			'https://images.example.com/bg.jpg'
		);
		expect(sanitizeBgImageUrl('data:image/png;base64,iVBORw0KGgo=')).toBe(
			'data:image/png;base64,iVBORw0KGgo='
		);
		expect(sanitizeBgImageUrl('javascript:alert(1)')).toBeNull();
		expect(sanitizeBgImageUrl('data:image/svg+xml;base64,PHN2Zz4=')).toBeNull();
		expect(sanitizeBgImageUrl('not a url')).toBeNull();
	});

	it('clamps slider values and falls back cleanly on malformed appearance JSON', () => {
		expect(sanitizeAppearance(null)).toEqual(DEFAULT_APPEARANCE);

		const clamped = sanitizeAppearance({
			bgBlur: 999,
			bgDim: -10,
			glassOpacity: 2,
			glassBlur: 100,
			glassBorder: 90,
			radius: 2,
			bgPreset: 'unknown',
			bgImage: 'javascript:alert(1)',
			showGrid: false
		});

		expect(clamped.bgBlur).toBe(40);
		expect(clamped.bgDim).toBe(0);
		expect(clamped.glassOpacity).toBe(8);
		expect(clamped.glassBlur).toBe(36);
		expect(clamped.glassBorder).toBe(35);
		expect(clamped.radius).toBe(8);
		expect(clamped.bgPreset).toBe('aurora');
		expect(clamped.bgImage).toBeNull();
		expect(clamped.showGrid).toBe(false);
	});

	it('handles localStorage quota exceeded errors without throwing', () => {
		(globalThis as { window?: unknown }).window = {
			localStorage: {
				getItem: () => {
					throw new Error('denied');
				},
				setItem: () => {
					throw new DOMException('QuotaExceededError');
				}
			}
		};

		expect(safeStorage.get('k', 'fallback')).toBe('fallback');
		expect(safeStorage.set('k', { large: true })).toBe(false);
	});
});
