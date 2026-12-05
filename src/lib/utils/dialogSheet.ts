let supportsDisplayTransition: boolean | undefined;

export function canTransitionDisplay(): boolean {
	if (supportsDisplayTransition !== undefined) return supportsDisplayTransition;
	if (
		typeof window === 'undefined' ||
		!window.CSS?.supports?.('transition-behavior', 'allow-discrete') ||
		!document.body
	) {
		return false;
	}
	const probe = document.createElement('div');
	probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
	document.body.appendChild(probe);
	getComputedStyle(probe).display;
	probe.style.display = 'none';
	supportsDisplayTransition = getComputedStyle(probe).display === 'block';
	probe.remove();
	return supportsDisplayTransition;
}

export function supportsTopLayerExit(): boolean {
	if (typeof window === 'undefined') return false;
	return Boolean(window.CSS?.supports?.('overlay', 'auto')) && canTransitionDisplay();
}

export function isPointerOutsideDialog(e: PointerEvent, el: HTMLDialogElement): boolean {
	const r = el.getBoundingClientRect();
	return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
}

export function createSheetDialogController() {
	let isClosing = false;
	let pressedOutside = false;

	async function close(el: HTMLDialogElement | undefined): Promise<void> {
		if (!el || !el.open || isClosing) return;
		isClosing = true;
		if (!supportsTopLayerExit()) {
			el.setAttribute('data-closing', '');
			const animations = el.getAnimations?.({ subtree: true }) ?? [];
			if (animations.length > 0) {
				await Promise.race([
					Promise.allSettled(animations.map((a) => a.finished)),
					new Promise((r) => setTimeout(r, 350))
				]);
			}
			if (!el.hasAttribute('data-closing')) {
				isClosing = false;
				return;
			}
			el.removeAttribute('data-closing');
		}
		if (el.open) {
			el.close();
		}
		isClosing = false;
	}

	function resetOnOpen(el: HTMLDialogElement): void {
		isClosing = false;
		el.removeAttribute('data-closing');
	}

	function resetOnClose(el: HTMLDialogElement | undefined): void {
		isClosing = false;
		if (el) {
			el.removeAttribute('data-closing');
			el.returnValue = '';
		}
	}

	function onCancel(e: Event, el: HTMLDialogElement | undefined): void {
		e.preventDefault();
		void close(el);
	}

	function onPointerDown(e: PointerEvent, el: HTMLDialogElement | undefined): void {
		if (!el || 'closedBy' in HTMLDialogElement.prototype) return;
		pressedOutside = isPointerOutsideDialog(e, el);
	}

	function onPointerUp(e: PointerEvent, el: HTMLDialogElement | undefined): void {
		if (!el || 'closedBy' in HTMLDialogElement.prototype) return;
		if (pressedOutside && isPointerOutsideDialog(e, el)) {
			void close(el);
		}
		pressedOutside = false;
	}

	function getClosing(): boolean {
		return isClosing;
	}

	return {
		get isClosing() {
			return getClosing();
		},
		close,
		resetOnOpen,
		resetOnClose,
		onCancel,
		onPointerDown,
		onPointerUp
	};
}
