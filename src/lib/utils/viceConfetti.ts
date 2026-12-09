const VICE_PALETTE = ['#ff3d9a', '#ffb84d', '#00e5c3', '#a78bfa', '#ffffff'];

/**
 * Lightweight zero-dependency canvas confetti burst in Vice City neon colors.
 * Automatically respects prefers-reduced-motion and cleans up its DOM canvas.
 */
export function launchViceConfetti(origin?: { xRatio?: number; yRatio?: number; count?: number }): void {
	if (typeof window === 'undefined' || typeof document === 'undefined') return;
	if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

	const canvas = document.createElement('canvas');
	canvas.style.cssText =
		'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:120;';
	const dpr = Math.min(2, window.devicePixelRatio || 1);
	const w = window.innerWidth;
	const h = window.innerHeight;
	canvas.width = Math.round(w * dpr);
	canvas.height = Math.round(h * dpr);
	document.body.appendChild(canvas);

	const ctx = canvas.getContext('2d');
	if (!ctx) {
		canvas.remove();
		return;
	}
	ctx.scale(dpr, dpr);

	const ox = w * (origin?.xRatio ?? 0.5);
	const oy = h * (origin?.yRatio ?? 0.32);
	const total = origin?.count ?? 48;

	const particles = Array.from({ length: total }, (_, i) => {
		const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.9;
		const speed = 4 + Math.random() * 7.5;
		return {
			x: ox,
			y: oy,
			vx: Math.cos(angle) * speed,
			vy: Math.sin(angle) * speed - 2,
			size: 5 + Math.random() * 5,
			rot: Math.random() * Math.PI * 2,
			vRot: (Math.random() - 0.5) * 0.25,
			color: VICE_PALETTE[i % VICE_PALETTE.length],
			alpha: 1
		};
	});

	const start = performance.now();
	const duration = 1650;

	function frame(now: number) {
		const elapsed = now - start;
		if (elapsed >= duration) {
			canvas.remove();
			return;
		}
		ctx!.clearRect(0, 0, w, h);
		for (const p of particles) {
			p.vy += 0.26;
			p.vx *= 0.985;
			p.x += p.vx;
			p.y += p.vy;
			p.rot += p.vRot;
			p.alpha = Math.max(0, 1 - elapsed / duration);

			ctx!.save();
			ctx!.globalAlpha = p.alpha;
			ctx!.translate(p.x, p.y);
			ctx!.rotate(p.rot);
			ctx!.fillStyle = p.color;
			ctx!.fillRect(-p.size / 2, -p.size / 4, p.size, p.size * 0.55);
			ctx!.restore();
		}
		requestAnimationFrame(frame);
	}

	requestAnimationFrame(frame);
}
