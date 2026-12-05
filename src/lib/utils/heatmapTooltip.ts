export interface TooltipCoords {
	x: number;
	y: number;
}

/**
 * Computes viewport-clamped fixed coordinates for a heatmap tooltip anchored
 * to `cellRect`, using the actual rendered tooltip dimensions when available.
 */
export function computeHeatmapTooltipCoords(
	cellRect: DOMRect,
	tooltipRect?: { width: number; height: number } | null,
	pad = 8
): TooltipCoords {
	const vw = document.documentElement.clientWidth || window.innerWidth;
	const vh = document.documentElement.clientHeight || window.innerHeight;
	const tipW = Math.min(tooltipRect?.width || 280, Math.max(160, vw - pad * 2));
	const tipH = tooltipRect?.height || 140;

	const centeredX = cellRect.left + cellRect.width / 2 - tipW / 2;
	const x = Math.max(pad, Math.min(centeredX, vw - tipW - pad));

	const above = cellRect.top - tipH - 8;
	const below = Math.max(pad, cellRect.bottom + 8);
	let y: number;
	if (above >= pad) {
		y = above;
	} else if (below + tipH <= vh - pad) {
		y = below;
	} else {
		y = Math.max(pad, vh - tipH - pad);
	}

	return { x: Math.round(x), y: Math.round(y) };
}
