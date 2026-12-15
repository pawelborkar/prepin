<script lang="ts">
	import { onMount } from 'svelte';
	import { Spring } from 'svelte/motion';
	import { COMPANION_ORDER } from '$lib/gamification/viceCatalog';
	import { viceStore } from '$lib/stores/vice.svelte';

	const WAYPOINTS: Array<{ xPct: number; yPct: number }> = [
		{ xPct: 87, yPct: 74 },
		{ xPct: 76, yPct: 79 },
		{ xPct: 14, yPct: 79 },
		{ xPct: 89, yPct: 50 }
	];

	const companion = $derived(viceStore.activeCompanion);
	const secondary = $derived(viceStore.secondaryCompanion);
	const showDuo = $derived(viceStore.squadMode === 'duo');
	const companionIdx = $derived(COMPANION_ORDER.indexOf(viceStore.activeCompanionId) + 1);
	const pose = $derived(viceStore.effectivePose);
	const spriteSrc = $derived(companion.sprites[pose] ?? companion.sprites.idle);
	const secPose = $derived(
		viceStore.autoZenActive && viceStore.secondaryPose === 'idle'
			? 'focus'
			: viceStore.secondaryPose
	);
	const secondarySprite = $derived(secondary.sprites[secPose] ?? secondary.sprites.idle);
	const speech = $derived(viceStore.companionSpeech);
	const secSpeech = $derived(viceStore.secondarySpeech);
	const badge = $derived(viceStore.floatingBadge);
	const isZen = $derived(viceStore.autoZenActive);
	const isReactiveHidden = $derived(
		viceStore.patrolMode === 'reactive' && !speech && !secSpeech && pose === 'idle'
	);

	const pos = new Spring(
		{ xPct: viceStore.companionAnchor?.xPct ?? 87, yPct: viceStore.companionAnchor?.yPct ?? 74 },
		{ stiffness: 0.05, damping: 0.65 }
	);

	let waypointIdx = $state(0);
	let hovered = $state(false);
	let dragging = $state(false);
	let moveDir = $state<1 | -1>(1);
	let parallaxDeg = $state(0);
	let pointerMoved = false;
	let dragOffsetX = 0;
	let dragOffsetY = 0;
	let reducedMotion = $state(false);
	let actorEl = $state<HTMLDivElement | undefined>(undefined);

	const flipSpeechLeft = $derived(pos.current.xPct > 52);
	const duoX = $derived(pos.current.xPct > 50 ? 12 : 88);
	const flipSecSpeechLeft = $derived(duoX > 52);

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
			moveDir = next.xPct >= pos.current.xPct ? 1 : -1;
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
		if (dragging && typeof window !== 'undefined') {
			pointerMoved = true;
			const vw = Math.max(320, window.innerWidth);
			const vh = Math.max(320, window.innerHeight);
			const rawX = ((e.clientX - dragOffsetX) / vw) * 100;
			const rawY = ((e.clientY - dragOffsetY) / vh) * 100;
			moveDir = rawX >= pos.current.xPct ? 1 : -1;
			void pos.set(clampEdgeAnchor(rawX, rawY), { instant: true });
			return;
		}
		if (hovered && !reducedMotion && actorEl) {
			const rect = actorEl.getBoundingClientRect();
			const relX = (e.clientX - (rect.left + rect.width / 2)) / Math.max(1, rect.width / 2);
			parallaxDeg = Math.max(-3.5, Math.min(3.5, relX * 3.2));
		}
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
		{#if showDuo}
			<div
				class="vice-actor vice-actor--duo"
				class:is-zen={isZen}
				class:is-celebrate={secPose === 'celebrate'}
				style="transform: translate3d({duoX}vw, 76vh, 0) translate(-50%, -50%); --comp-accent: {secondary.accentHex}; --comp-glow: {secondary.glowHex};"
				aria-label={`${secondary.name} co-star`}
			>
				{#if badge && badge.isSecondary}
					<div class="vice-xp-float">{badge.text}</div>
				{/if}

				{#if secSpeech && !isZen}
					<div class="vice-bubble" class:flip-left={flipSecSpeechLeft}>
						<div class="vice-bubble-name">{secondary.codename} · {secondary.originLabel}</div>
						<p class="vice-bubble-text">{secSpeech.text}</p>
					</div>
				{/if}

				<button
					type="button"
					class="vice-duo-hit"
					onclick={() => viceStore.fistBump(true)}
					title={`Fist bump ${secondary.codename} (+Bond XP)`}
					aria-label={`Fist bump ${secondary.name}`}
				>
					<div class="vice-sprite-frame vice-sprite-frame--duo">
						<div class="vice-neon-aura" aria-hidden="true"></div>
						<img
							src={secondarySprite}
							alt={`${secondary.name} (${secPose})`}
							class="vice-sprite-img"
							draggable="false"
							decoding="async"
						/>
					</div>
				</button>
				<div class="vice-costar-tag">{secondary.codename} · {secondary.originLabel}</div>
			</div>
		{/if}

		<div
			bind:this={actorEl}
			class="vice-actor"
			class:is-zen={isZen}
			class:is-dragging={dragging}
			class:is-celebrate={pose === 'celebrate'}
			style="transform: translate3d({pos.current.xPct}vw, {pos.current.yPct}vh, 0) translate(-50%, -50%); --comp-accent: {companion.accentHex}; --comp-glow: {companion.glowHex}; --vice-tilt: {hovered && !dragging ? parallaxDeg : moveDir * 1.1}deg;"
			onmouseenter={() => (hovered = true)}
			onmouseleave={() => {
				hovered = false;
				parallaxDeg = 0;
			}}
			onpointerdown={handlePointerDown}
			onpointermove={handlePointerMove}
			onpointerup={handlePointerUp}
			role="region"
			aria-label={`${companion.name} companion overlay`}
		>
			{#if badge && !badge.isSecondary}
				<div class="vice-xp-float">{badge.text}</div>
			{/if}

			{#if speech && !isZen}
				<div class="vice-bubble" class:flip-left={flipSpeechLeft}>
					<div class="vice-bubble-name">{companion.codename} · {companion.originLabel}</div>
					<p class="vice-bubble-text">{speech.text}</p>
				</div>
			{/if}

			<div class="vice-sprite-frame">
				<div class="vice-neon-aura" aria-hidden="true"></div>
				<img
					src={spriteSrc}
					alt={`${companion.name} (${pose})`}
					class="vice-sprite-img vice-sprite-img--primary"
					draggable="false"
					decoding="async"
				/>
			</div>

			<div class="vice-actor-controls" class:visible={hovered || dragging}>
				<button
					type="button"
					class="vice-mini-btn"
					onclick={() => viceStore.cycleCompanion(-1)}
					title="Previous character"
					aria-label="Previous companion"
				>
					‹
				</button>
				<button
					type="button"
					class="vice-mini-btn"
					onclick={() => viceStore.fistBump(false)}
					title="Fist bump (+5 Bond XP)"
					aria-label={`Fist bump ${companion.codename}`}
				>
					👊
				</button>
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
					onclick={() => viceStore.openHub('crew')}
					title="Open 8-Crew Roster"
					aria-label="Open Vice Crew Roster"
				>
					{companion.codename} ({companionIdx}/8)
				</button>
				<button
					type="button"
					class="vice-mini-btn"
					onclick={() => viceStore.cycleCompanion(1)}
					title="Next character"
					aria-label="Next companion"
				>
					›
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

	.vice-actor--duo {
		transition: transform 0.6s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.25s ease;
	}

	.vice-duo-hit {
		border: 0;
		background: transparent;
		padding: 0;
		cursor: pointer;
	}

	.vice-actor.is-dragging {
		cursor: grabbing;
	}

	.vice-actor.is-zen {
		opacity: 0.34;
	}

	.vice-actor.is-zen:hover {
		opacity: 0.88;
	}

	.vice-sprite-frame {
		position: relative;
		width: clamp(106px, 12.5vw, 152px);
		height: clamp(168px, 23.5vh, 238px);
		display: flex;
		align-items: flex-end;
		justify-content: center;
	}

	.vice-sprite-frame--duo {
		width: clamp(88px, 10vw, 126px);
		height: clamp(140px, 19vh, 196px);
	}

	.vice-neon-aura {
		position: absolute;
		bottom: 4px;
		width: 82%;
		height: 22px;
		border-radius: 999px;
		background: radial-gradient(circle, var(--comp-glow, rgba(255, 61, 154, 0.45)), transparent 72%);
		filter: blur(8px);
		pointer-events: none;
	}

	.vice-sprite-img {
		position: relative;
		max-width: 100%;
		max-height: 100%;
		width: auto;
		height: auto;
		object-fit: contain;
		filter: drop-shadow(0 14px 20px rgba(4, 2, 14, 0.64))
			drop-shadow(0 0 14px var(--comp-glow, rgba(255, 61, 154, 0.4)));
		transition: transform 0.25s ease;
	}

	.vice-sprite-img--primary {
		transform: rotate(var(--vice-tilt, 0deg));
	}

	@media (prefers-reduced-motion: no-preference) {
		.vice-sprite-img {
			animation: vice-breathe 4.4s ease-in-out infinite;
		}
		.vice-actor.is-celebrate .vice-sprite-img {
			animation: vice-pop 0.45s cubic-bezier(0.22, 1, 0.36, 1);
		}
		.vice-xp-float {
			animation: vice-float-up 1.8s cubic-bezier(0.22, 1, 0.36, 1) forwards;
		}
	}

	@keyframes vice-breathe {
		0%,
		100% {
			translate: 0 0;
		}
		50% {
			translate: 0 -4px;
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

	@keyframes vice-float-up {
		0% {
			opacity: 0;
			transform: translateY(8px) scale(0.92);
		}
		20% {
			opacity: 1;
			transform: translateY(-4px) scale(1);
		}
		100% {
			opacity: 0;
			transform: translateY(-28px) scale(1);
		}
	}

	.vice-xp-float {
		position: absolute;
		bottom: calc(100% + 4px);
		padding: 0.2rem 0.58rem;
		border-radius: 999px;
		background: linear-gradient(90deg, #ff3d9a, #ffb84d);
		color: #090614;
		font-family: var(--os-font-sans, 'Google Sans Flex', sans-serif);
		font-size: 0.72rem;
		font-weight: 700;
		white-space: nowrap;
		pointer-events: none;
		box-shadow: 0 6px 18px rgba(255, 61, 154, 0.45);
	}

	.vice-bubble {
		position: absolute;
		bottom: calc(100% - 8px);
		left: 55%;
		width: min(16.5rem, 64vw);
		padding: 0.56rem 0.78rem;
		border-radius: 14px;
		border: 1px solid color-mix(in srgb, var(--comp-accent) 60%, transparent);
		background: rgba(14, 9, 28, 0.95);
		color: #f5f2ff;
		box-shadow: 0 16px 34px rgba(4, 2, 12, 0.72);
		backdrop-filter: blur(16px);
		pointer-events: none;
	}

	.vice-bubble.flip-left {
		left: auto;
		right: 55%;
	}

	.vice-bubble-name {
		font-family: var(--os-font-sans, 'Google Sans Flex', sans-serif);
		font-size: 0.67rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--comp-accent);
		margin-bottom: 0.14rem;
	}

	.vice-bubble-text {
		margin: 0;
		font-size: 0.77rem;
		line-height: 1.38;
	}

	.vice-costar-tag {
		margin-top: 0.15rem;
		padding: 0.14rem 0.48rem;
		border-radius: 999px;
		background: rgba(14, 9, 28, 0.85);
		border: 1px solid rgba(255, 255, 255, 0.14);
		color: #e2d8fc;
		font-size: 0.64rem;
		font-weight: 600;
	}

	.vice-actor-controls {
		display: inline-flex;
		align-items: center;
		gap: 0.22rem;
		margin-top: 0.22rem;
		padding: 0.2rem 0.34rem;
		border-radius: 999px;
		border: 1px solid rgba(255, 61, 154, 0.35);
		background: rgba(14, 9, 28, 0.92);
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
		background: rgba(255, 255, 255, 0.09);
		color: #f5f2ff;
		border-radius: 999px;
		padding: 0.18rem 0.46rem;
		font-size: 0.7rem;
		font-weight: 600;
		cursor: pointer;
		line-height: 1.2;
		white-space: nowrap;
	}

	.vice-mini-btn:hover {
		background: rgba(255, 61, 154, 0.35);
	}

	@media (max-width: 768px) {
		.vice-sprite-frame {
			width: 84px;
			height: 132px;
		}
		.vice-actor--duo {
			display: none;
		}
		.vice-actor-controls {
			opacity: 1;
			transform: none;
		}
	}
</style>
