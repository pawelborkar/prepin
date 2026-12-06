/**
 * Shared helpers for native `[popover]` dropdowns and `focusgroup="toolbar"` fallbacks
 * following Modern Web Guidance progressive-enhancement patterns.
 */

export function positionPopoverFallback(
	popover: HTMLElement,
	trigger: HTMLElement,
	align: 'start' | 'end' = 'start'
): void {
	if (typeof window === 'undefined') return;
	if (typeof CSS !== 'undefined' && CSS.supports?.('position-area', 'block-end')) return;

	const t = trigger.getBoundingClientRect();
	const m = popover.getBoundingClientRect();
	const pad = 8;
	const gap = 6;
	const fitsBelow = t.bottom + gap + m.height <= window.innerHeight - pad;
	const top = fitsBelow
		? t.bottom + gap
		: Math.max(pad, t.top - gap - m.height);

	const rawLeft = align === 'end' ? t.right - m.width : t.left;
	const left = Math.max(pad, Math.min(rawLeft, window.innerWidth - m.width - pad));

	popover.style.top = `${Math.round(top)}px`;
	popover.style.left = `${Math.round(left)}px`;
}

export function attachPopoverToggle(
	popover: HTMLElement | undefined,
	trigger: HTMLElement | undefined,
	options: { align?: 'start' | 'end'; onOpen?: () => void; onClose?: () => void } = {}
): () => void {
	if (!popover || !trigger) return () => {};
	const { align = 'start', onOpen, onClose } = options;

	const onToggle = (e: Event) => {
		const toggleEvent = e as ToggleEvent;
		const isOpen = toggleEvent.newState === 'open';
		trigger.setAttribute('aria-expanded', String(isOpen));
		if (isOpen) {
			positionPopoverFallback(popover, trigger, align);
			onOpen?.();
		} else {
			onClose?.();
		}
	};

	popover.addEventListener('toggle', onToggle);
	return () => popover.removeEventListener('toggle', onToggle);
}

export function handleToolbarArrowKeydown(
	e: KeyboardEvent,
	toolbarEl: HTMLElement | undefined,
	onActiveIndex?: (idx: number) => void
): void {
	if (typeof HTMLElement !== 'undefined' && 'focusGroup' in HTMLElement.prototype) return;
	if (!toolbarEl) return;

	const buttons = Array.from(toolbarEl.querySelectorAll<HTMLButtonElement>('button')).filter(
		(b) => b.closest('[role="toolbar"]') === toolbarEl && !b.closest('[popover]')
	);
	if (!buttons.length) return;

	const currentIdx = buttons.indexOf(document.activeElement as HTMLButtonElement);
	if (currentIdx === -1) return;

	const isRtl = getComputedStyle(toolbarEl).direction === 'rtl';
	let nextIdx: number | null = null;
	if (e.key === 'ArrowRight') {
		nextIdx = (currentIdx + (isRtl ? -1 : 1) + buttons.length) % buttons.length;
	} else if (e.key === 'ArrowLeft') {
		nextIdx = (currentIdx + (isRtl ? 1 : -1) + buttons.length) % buttons.length;
	} else if (e.key === 'Home') {
		nextIdx = 0;
	} else if (e.key === 'End') {
		nextIdx = buttons.length - 1;
	}

	if (nextIdx !== null) {
		e.preventDefault();
		onActiveIndex?.(nextIdx);
		buttons[nextIdx]?.focus({ preventScroll: true });
	}
}
