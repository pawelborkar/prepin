<script lang="ts">
	import { onMount } from 'svelte';
	import { Spring } from 'svelte/motion';
	import { viceStore } from '$lib/stores/vice.svelte';

	const WAYPOINTS: Array<{ xPct: number; yPct: number }> = [
		{ xPct: 86, yPct: 74 },
		{ xPct: 76, yPct: 78 },
		{ xPct: 12, yPct: 78 },
		{ xPct: 88, yPct: 52 }
	];

	const companion = $derived(viceStore.activeCompanion);
	const pose = $derived(viceStore.effectivePose);
	const spriteSrc = $derived(companion.sprites[pose] ?? companion.sprites.idle);
	const speech = $derived(viceStore.companionSpeech);
	const isZen = $derived(viceStore.autoZenActive);
	const isReactiveHidden = $derived(
		viceStore.patrolMode === 'reactive' && !speech && pose === 'idle'
	);

	const pos = new Spring(
		{ xPct: viceStore.companionAnchor?.xPct ?? 86, yPct: viceStore.companionAnchor?.yPct ?? 74 },
		{ stiffness: 0.05, damping: 0.65 }
	);

	let waypointIdx = $state(0);
	let hovered = $state(false);
	let dragging = $state(false);
	let pointerMoved = false;
	let dragOffsetX = 0;
	let dragOffsetY = 0;
	let reducedMotion = $state(false);
	let actorEl = $state<HTMLDivElement | undefined>(undefined);

	const flipSpeechLeft = $derived(pos.current.xPct > 52);

	function clampEdgeAnchor(xPct: number, yPct: number) {
		return {
			xPct: Math.max(4, Math.min(91, xPct)),
			yPct: Math.max(12, Math.min(84, yPct))
		};
	}

	onMount(() => {
		const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
		if (mq) {
			reducedMotion = mq.matches;
			mq.addEventListener?.('change', (e) => {
				reducedMotion = e.matches;
			});
		}

		const patrolTimer = window.setInterval(() => {
			if (
				!viceStore.companionEnabled ||
				viceStore.patrolMode !== 'roam' ||
				isZen ||
				hovered ||
				dragging ||
				reducedMotion ||
				document.visibilityState !== 'visible'
			) {
				return;
			}
			waypointIdx = (waypointIdx + 1) % WAYPOINTS.length;
			const next = WAYPOINTS[waypointIdx];
			void pos.set(next);
		}, 11_000);

		return () => {
			window.clearInterval(patrolTimer);
		};
	});

	$effect(() => {
		if (viceStore.patrolMode === 'corner' && viceStore.companionAnchor && !dragging) {
			void pos.set(clampEdgeAnchor(viceStore.companionAnchor.xPct, viceStore.companionAnchor.yPct));
		}
	});

	function handlePointerDown(e: PointerEvent) {
		if ((e.target as HTMLElement)?.closest('button')) return;
		if (!actorEl) return;
		dragging = true;
		pointerMoved = false;
		const rect = actorEl.getBoundingClientRect();
		dragOffsetX = e.clientX - rect.left;
		dragOffsetY = e.clientY - rect.top;
		actorEl.setPointerCapture?.(e.pointerId);
	}

	function handlePointerMove(e: PointerEvent) {
		if (!dragging || typeof window === 'undefined') return;
		pointerMoved = true;
		const vw = Math.max(320, window.innerWidth);
		const vh = Math.max(320, window.innerHeight);
		const rawX = ((e.clientX - dragOffsetX) / vw) * 100;
		const rawY = ((e.clientY - dragOffsetY) / vh) * 100;
		void pos.set(clampEdgeAnchor(rawX, rawY), { instant: true });
	}

	function handlePointerUp(e: PointerEvent) {
		if (!dragging) return;
		dragging = false;
		actorEl?.releasePointerCapture?.(e.pointerId);
		if (pointerMoved) {
			const snapped = clampEdgeAnchor(pos.current.xPct, pos.current.yPct);
			viceStore.setCompanionAnchor(snapped);
			if (viceStore.patrolMode === 'roam') {
				viceStore.setPatrolMode('corner');
			}
		} else {
			viceStore.pokeCompanion();
		}
	}
</script>

{#if viceStore.companionEnabled && !isReactiveHidden}
	<div class="vice-stage" aria-live="polite">
		<div
			bind:this={actorEl}
			class="vice-actor"
			class:is-zen={isZen}
			class:is-dragging={dragging}
			class:is-celebrate={pose === 'celebrate'}
			style="transform: translate3d({pos.current.xPct}vw, {pos.current.yPct}vh, 0) translate(-50%, -50%); --comp-accent: {companion.accentHex}; --comp-glow: {companion.glowHex};"
			onmouseenter={() => (hovered = true)}
			onmouseleave={() => (hovered = false)}
			onpointerdown={handlePointerDown}
			onpointermove={handlePointerMove}
			onpointerup={handlePointerUp}
			role="region"
			aria-label={`${companion.name} companion overlay`}
		>
			{#if speech && !isZen}
				<div class="vice-bubble" class:flip-left={flipSpeechLeft}>
					<div class="vice-bubble-name">{companion.codename}</div>
					<p class="vice-bubble-text">{speech.text}</p>
				</div>
			{/if}

			<div class="vice-sprite-frame">
				<img
					src={spriteSrc}
					alt={`${companion.name} (${pose})`}
					class="vice-sprite-img"
					draggable="false"
					decoding="async"
				/>
			</div>

			<div class="vice-actor-controls" class:visible={hovered || dragging}>
				<button
					type="button"
					class="vice-mini-btn"
					onclick={() => viceStore.pokeCompanion()}
					title="Talk / Tip"
					aria-label={`Get a tip from ${companion.codename}`}
				>
					💬
				</button>
				<button
					type="button"
					class="vice-mini-btn"
					onclick={() =>
						viceStore.setPatrolMode(viceStore.patrolMode === 'roam' ? 'corner' : 'roam')}
					title={viceStore.patrolMode === 'roam' ? 'Pause roaming' : 'Resume roaming'}
					aria-label={viceStore.patrolMode === 'roam' ? 'Pause roaming' : 'Resume roaming'}
				>
					{viceStore.patrolMode === 'roam' ? '⏸' : '▶'}
				</button>
				<button
					type="button"
					class="vice-mini-btn"
					onclick={() => viceStore.openHub('crew')}
					title="Open Crew Roster"
					aria-label="Open Vice Crew Roster"
				>
					Crew
				</button>
				<button
					type="button"
					class="vice-mini-btn"
					onclick={() => viceStore.setCompanionEnabled(false)}
					title="Hide companion (Alt+V)"
					aria-label="Hide companion overlay"
				>
					×
				</button>
			</div>
		</div>
	</div>
{/if}

<style>
	.vice-stage {
		position: fixed;
		inset: 0;
		z-index: 60;
		pointer-events: none;
		overflow: hidden;
	}

	.vice-actor {
		position: fixed;
		top: 0;
		left: 0;
		pointer-events: auto;
		display: flex;
		flex-direction: column;
		align-items: center;
		cursor: grab;
		user-select: none;
		touch-action: none;
		transition: opacity 0.25s ease;
		will-change: transform;
	}

	.vice-actor.is-dragging {
		cursor: grabbing;
	}

	.vice-actor.is-zen {
		opacity: 0.34;
	}

	.vice-actor.is-zen:hover {
		opacity: 0.85;
	}

	.vice-sprite-frame {
		position: relative;
		width: clamp(92px, 11vw, 136px);
		height: clamp(148px, 21vh, 210px);
		display: flex;
		align-items: flex-end;
		justify-content: center;
	}

	.vice-sprite-img {
		max-width: 100%;
		max-height: 100%;
		width: auto;
		height: auto;
		object-fit: contain;
		filter: drop-shadow(0 12px 18px rgba(4, 2, 14, 0.58))
			drop-shadow(0 0 12px var(--comp-glow, rgba(255, 61, 154, 0.35)));
		transition: transform 0.25s ease;
	}

	@media (prefers-reduced-motion: no-preference) {
		.vice-sprite-img {
			animation: vice-breathe 4.4s ease-in-out infinite;
		}
		.vice-actor.is-celebrate .vice-sprite-img {
			animation: vice-pop 0.45s cubic-bezier(0.22, 1, 0.36, 1);
		}
	}

	@keyframes vice-breathe {
		0%,
		100% {
			transform: translateY(0px);
		}
		50% {
			transform: translateY(-4px);
		}
	}

	@keyframes vice-pop {
		0% {
			transform: scale(0.94) translateY(6px);
		}
		60% {
			transform: scale(1.06) translateY(-6px);
		}
		100% {
			transform: scale(1) translateY(0);
		}
	}

	.vice-bubble {
		position: absolute;
		bottom: calc(100% - 8px);
		left: 55%;
		width: min(15.5rem, 62vw);
		padding: 0.52rem 0.72rem;
		border-radius: 14px;
		border: 1px solid color-mix(in srgb, var(--comp-accent) 55%, transparent);
		background: rgba(16, 12, 30, 0.94);
		color: #f5f2ff;
		box-shadow: 0 14px 30px rgba(4, 2, 12, 0.65);
		backdrop-filter: blur(14px);
		pointer-events: none;
	}

	.vice-bubble.flip-left {
		left: auto;
		right: 55%;
	}

	.vice-bubble-name {
		font-size: 0.67rem;
		font-weight: 800;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--comp-accent);
		margin-bottom: 0.14rem;
	}

	.vice-bubble-text {
		margin: 0;
		font-size: 0.76rem;
		line-height: 1.38;
	}

	.vice-actor-controls {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		margin-top: 0.22rem;
		padding: 0.2rem 0.32rem;
		border-radius: 999px;
		border: 1px solid rgba(255, 255, 255, 0.14);
		background: rgba(16, 12, 30, 0.9);
		opacity: 0;
		transform: translateY(4px);
		transition: opacity 0.16s ease, transform 0.16s ease;
	}

	.vice-actor-controls.visible,
	.vice-actor:focus-within .vice-actor-controls {
		opacity: 1;
		transform: translateY(0);
	}

	.vice-mini-btn {
		border: 0;
		background: rgba(255, 255, 255, 0.08);
		color: #f5f2ff;
		border-radius: 999px;
		padding: 0.18rem 0.46rem;
		font-size: 0.7rem;
		font-weight: 600;
		cursor: pointer;
		line-height: 1.2;
	}

	.vice-mini-btn:hover {
		background: rgba(255, 61, 154, 0.32);
	}

	@media (max-width: 768px) {
		.vice-sprite-frame {
			width: 82px;
			height: 128px;
		}
		.vice-actor-controls {
			opacity: 1;
			transform: none;
		}
	}
</style>
