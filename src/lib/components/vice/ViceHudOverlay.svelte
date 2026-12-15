<script lang="ts">
	import { onMount } from 'svelte';
	import { COMPANION_ORDER, COMPANIONS } from '$lib/gamification/viceCatalog';
	import { roadmapStore } from '$lib/stores/roadmap.svelte';
	import { viceStore } from '$lib/stores/vice.svelte';

	const snap = $derived(viceStore.snapshot);
	const companion = $derived(viceStore.activeCompanion);
	const banner = $derived(viceStore.currentBanner);
	const isViceTheme = $derived(roadmapStore.resolvedTheme === 'vice');
	const showHud = $derived(isViceTheme && viceStore.hudEnabled);
	const previewStack = $derived(
		[
			viceStore.activeCompanionId,
			...COMPANION_ORDER.filter((id) => id !== viceStore.activeCompanionId)
		].slice(0, 3)
	);
	const mvpPct = $derived(
		Math.min(
			100,
			Math.round(
				(snap.dailyContracts[1].progress / Math.max(1, snap.dailyContracts[1].target)) * 100
			)
		)
	);
	const bondPct = $derived(
		Math.min(100, Math.round((snap.bailBonds / Math.max(1, snap.maxBailBonds)) * 100))
	);
	const flowPct = $derived(Math.min(100, Math.round((snap.heatStars / 5) * 100)));

	let hudWrapEl = $state<HTMLDivElement | undefined>(undefined);

	onMount(() => {
		const onKeyDown = (e: KeyboardEvent) => {
			if (e.key === 'Escape' && viceStore.radarOpen) {
				viceStore.radarOpen = false;
			}
		};
		const onPointerDown = (e: PointerEvent) => {
			if (viceStore.radarOpen && hudWrapEl && !hudWrapEl.contains(e.target as Node)) {
				viceStore.radarOpen = false;
			}
		};
		window.addEventListener('keydown', onKeyDown);
		window.addEventListener('pointerdown', onPointerDown);
		return () => {
			window.removeEventListener('keydown', onKeyDown);
			window.removeEventListener('pointerdown', onPointerDown);
		};
	});
</script>

{#if isViceTheme && banner}
	<div class="vice-banner-wrap" aria-live="polite" role="status">
		<div class="vice-banner vice-banner--{banner.tone}">
			<div class="vice-banner-text">
				<span class="vice-banner-kicker">{banner.kicker}</span>
				<strong class="vice-banner-title">{banner.title}</strong>
				<span class="vice-banner-sub">{banner.subtitle}</span>
			</div>
			<button
				type="button"
				class="vice-banner-close"
				onclick={() => viceStore.dismissBanner()}
				aria-label="Dismiss announcement"
			>
				×
			</button>
		</div>
	</div>
{/if}

{#if showHud}
	<div class="vice-hud-wrap" class:is-vice-theme={isViceTheme} bind:this={hudWrapEl}>
		<button
			type="button"
			class="vice-hud-pill"
			onclick={() => viceStore.toggleRadar()}
			aria-expanded={viceStore.radarOpen}
			aria-label={`Leonida HUD: $${snap.cash.toLocaleString()}, ${snap.heatStars} heat stars, ${snap.rank.title}`}
		>
			<span class="vice-hud-stack" aria-hidden="true">
				{#each previewStack as cid, idx (cid)}
					<img
						src={COMPANIONS[cid].sprites.avatar}
						alt=""
						width="24"
						height="24"
						class="vice-hud-avatar"
						style="border-color: {COMPANIONS[cid].accentHex}; z-index: {3 - idx}"
					/>
				{/each}
			</span>
			<span class="vice-hud-cash">${snap.cash.toLocaleString()}</span>
			<span class="vice-hud-stars" aria-hidden="true">
				{#each [1, 2, 3, 4, 5] as star}
					<svg class="vice-star-svg" class:lit={star <= snap.heatStars} viewBox="0 0 24 24">
						<path d="M12 2.4l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.2l-5.8 3.1 1.1-6.5L2.6 9.2l6.5-.9L12 2.4z" />
					</svg>
				{/each}
			</span>
			<span class="vice-hud-rank">{snap.rank.badge}</span>
		</button>

		{#if viceStore.radarOpen}
			<section class="vice-radar-card" aria-label="Leonida GPS Radar">
				<header class="vice-radar-head">
					<div>
						<div class="vice-radar-kicker">LEONIDA GPS · {snap.heatLabel.toUpperCase()}</div>
						<div class="vice-radar-title">{snap.rank.title} · {snap.respect.toLocaleString()} RP</div>
					</div>
					<button
						type="button"
						class="vice-radar-hub-btn"
						onclick={() => viceStore.openHub('heist')}
					>
						Command Hub
					</button>
				</header>

				<!-- Stylized Vice City Street-Grid Minimap + GTA Stat Bars -->
				<div class="vice-minimap-frame">
					<svg class="vice-minimap-svg" viewBox="0 0 300 104" aria-hidden="true">
						<rect width="300" height="104" fill="#0d1122" />
						<!-- Ocean Beach water -->
						<path d="M210 0 L300 0 L300 104 L182 104 C194 74 205 42 210 0 Z" fill="#0f2b3d" />
						<!-- Starfish Island -->
						<ellipse cx="222" cy="54" rx="22" ry="11" fill="#171b33" stroke="#2f3a5c" stroke-width="1.5" />
						<!-- Vice City boulevard grid -->
						<g stroke="#293052" stroke-width="2" fill="none">
							<path d="M12 18 H195 M12 42 H198 M12 68 H190 M12 90 H182" />
							<path d="M36 0 V104 M78 0 V104 M124 0 V104 M168 0 V104" />
							<path d="M180 0 C186 35 178 72 168 104" stroke="#36426d" stroke-width="3" />
						</g>
						<!-- Neon GPS Heist Route -->
						<path
							d="M36 68 L124 68 L124 42 L175 42 L220 54"
							fill="none"
							stroke="#ff3d9a"
							stroke-width="3"
							stroke-linecap="round"
							stroke-linejoin="round"
						/>
						<!-- Waypoint Target -->
						<circle cx="220" cy="54" r="5" fill="#ffb84d" />
						<!-- Player Blip -->
						<polygon points="36,61 43,72 36,69 29,72" fill="#00e5c3" stroke="#090614" stroke-width="1" />
					</svg>
					<div class="vice-minimap-bars">
						<div class="vice-bar-seg" title="Daily MVP">
							<span class="vice-bar-fill vice-bar--hp" style="width: {mvpPct}%"></span>
						</div>
						<div class="vice-bar-seg" title="Bail Bonds">
							<span class="vice-bar-fill vice-bar--armor" style="width: {bondPct}%"></span>
						</div>
						<div class="vice-bar-seg" title="Flow Heat">
							<span class="vice-bar-fill vice-bar--flow" style="width: {flowPct}%"></span>
						</div>
					</div>
				</div>

				<!-- All 8 Regional Crew Avatars Quick-Switcher -->
				<div class="vice-radar-crew-head">
					<span>CREW PARTNER ({companion.codename} · {companion.originLabel})</span>
					<button
						type="button"
						class="vice-radar-duo-btn"
						onclick={() =>
							viceStore.setSquadMode(viceStore.squadMode === 'duo' ? 'solo' : 'duo')}
					>
						{viceStore.squadMode === 'duo' ? 'Duo On' : 'Solo'}
					</button>
				</div>
				<div class="vice-radar-crew-strip">
					{#each COMPANION_ORDER as cid (cid)}
						{@const prof = COMPANIONS[cid]}
						<button
							type="button"
							class="vice-radar-av-btn"
							class:is-active={viceStore.activeCompanionId === cid}
							onclick={() => {
								viceStore.setActiveCompanion(cid);
								if (!viceStore.companionEnabled) viceStore.setCompanionEnabled(true);
							}}
							title={`${prof.name} (${prof.originLabel})`}
							aria-label={`Switch to ${prof.name}`}
						>
							<img src={prof.sprites.avatar} alt={prof.codename} width="32" height="32" />
						</button>
					{/each}
				</div>

				<div class="vice-radar-meta">
					<span>Heist Cut: <strong>{snap.weeklyHeist.cutPct}%</strong> ({snap.weeklyHeist.completedStages}/5)</span>
					<span>Bail Bonds: <strong>{snap.bailBonds}/{snap.maxBailBonds}</strong></span>
					<span>Trophies: <strong>{snap.unlockedTrophiesCount}/{snap.trophies.length}</strong></span>
				</div>

				<div class="vice-radar-contracts">
					{#each snap.dailyContracts as c (c.id)}
						<div class="vice-radar-contract" class:is-done={c.completed}>
							<div class="vice-radar-contract-row">
								<span class="vice-radar-contract-name">
									{c.completed ? '✓ ' : ''}{c.title}
								</span>
								<span class="vice-radar-contract-reward">+${c.rewardCash}</span>
							</div>
							<div class="vice-radar-contract-sub">{c.subtitle}</div>
							<div class="vice-radar-bar">
								<span style="width: {Math.round((c.progress / Math.max(1, c.target)) * 100)}%"></span>
							</div>
						</div>
					{/each}
				</div>
			</section>
		{/if}
	</div>
{/if}

<style>
	.vice-banner-wrap {
		position: fixed;
		top: 4.35rem;
		left: 50%;
		transform: translateX(-50%);
		z-index: 95;
		pointer-events: none;
		width: min(30rem, calc(100vw - 2rem));
	}

	.vice-banner {
		pointer-events: auto;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		padding: 0.78rem 1.1rem;
		border-radius: 14px;
		border: 1px solid rgba(255, 184, 77, 0.7);
		background: linear-gradient(135deg, rgba(12, 8, 24, 0.96), rgba(34, 15, 52, 0.96));
		color: #f5f2ff;
		box-shadow:
			0 20px 50px rgba(4, 2, 12, 0.8),
			0 0 34px rgba(255, 61, 154, 0.3);
		backdrop-filter: blur(18px);
	}

	.vice-banner--trophy {
		border-color: rgba(255, 184, 77, 0.85);
	}

	.vice-banner--heist {
		border-color: rgba(0, 229, 195, 0.82);
	}

	@media (prefers-reduced-motion: no-preference) {
		.vice-banner {
			animation: vice-banner-in 0.28s cubic-bezier(0.22, 1, 0.36, 1);
		}
	}

	@keyframes vice-banner-in {
		from {
			opacity: 0;
			transform: translateY(-10px) scale(0.96);
		}
		to {
			opacity: 1;
			transform: translateY(0) scale(1);
		}
	}

	.vice-banner-text {
		display: flex;
		flex-direction: column;
		gap: 0.08rem;
		min-width: 0;
	}

	.vice-banner-kicker {
		font-family: var(--os-font-sans, 'Google Sans Flex', sans-serif);
		font-size: 0.95rem;
		letter-spacing: 0.14em;
		color: #ffb84d;
		text-shadow: 0 2px 0 #000;
	}

	.vice-banner-title {
		font-family: 'Chakra Petch', sans-serif;
		font-size: 1.3rem;
		letter-spacing: 0.05em;
		color: #ffffff;
		text-shadow: 0 2px 0 #000;
	}

	.vice-banner-sub {
		font-size: 0.78rem;
		color: #d7cef5;
	}

	.vice-banner-close {
		border: 0;
		background: rgba(255, 255, 255, 0.1);
		color: #e6dffb;
		width: 1.75rem;
		height: 1.75rem;
		border-radius: 999px;
		font-size: 1.1rem;
		line-height: 1;
		cursor: pointer;
		flex-shrink: 0;
	}

	.vice-hud-wrap {
		position: fixed;
		top: 4.15rem;
		right: 1rem;
		z-index: 55;
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 0.5rem;
	}

	.vice-hud-pill {
		display: inline-flex;
		align-items: center;
		gap: 0.52rem;
		padding: 0.28rem 0.72rem 0.28rem 0.35rem;
		border-radius: 999px;
		border: 1px solid rgba(255, 61, 154, 0.55);
		background: linear-gradient(135deg, rgba(13, 8, 26, 0.92), rgba(28, 15, 48, 0.92));
		color: #f5f2ff;
		font-size: 0.8rem;
		font-weight: 700;
		cursor: pointer;
		backdrop-filter: blur(16px);
		box-shadow:
			0 12px 30px rgba(4, 2, 12, 0.6),
			0 0 18px rgba(255, 61, 154, 0.2);
		transition: border-color 0.15s ease, transform 0.15s ease;
	}

	.vice-hud-pill:hover {
		border-color: rgba(0, 229, 195, 0.75);
		transform: translateY(-1px);
	}

	.vice-hud-stack {
		display: inline-flex;
		align-items: center;
	}

	.vice-hud-avatar {
		width: 24px;
		height: 24px;
		border-radius: 999px;
		object-fit: cover;
		border: 1.5px solid #ff3d9a;
		background: #1c1635;
	}

	.vice-hud-avatar + .vice-hud-avatar {
		margin-left: -8px;
	}

	.vice-hud-cash {
		font-family: var(--os-font-sans, 'Google Sans Flex', sans-serif);
		color: #2ee88a;
		font-variant-numeric: tabular-nums;
		font-weight: 700;
		text-shadow: 0 1px 0 #000, 0 0 10px rgba(46, 232, 138, 0.35);
	}

	.vice-hud-stars {
		display: inline-flex;
		gap: 2px;
		align-items: center;
	}

	.vice-star-svg {
		width: 13px;
		height: 13px;
		fill: rgba(255, 255, 255, 0.18);
		stroke: #090614;
		stroke-width: 1.5;
	}

	.vice-star-svg.lit {
		fill: #ffb84d;
		filter: drop-shadow(0 0 5px rgba(255, 184, 77, 0.75));
	}

	.vice-hud-rank {
		font-family: var(--os-font-sans, 'Google Sans Flex', sans-serif);
		letter-spacing: 0.08em;
		padding: 0.08rem 0.48rem;
		border-radius: 999px;
		background: linear-gradient(90deg, rgba(255, 61, 154, 0.3), rgba(255, 184, 77, 0.24));
		color: #ffd6eb;
		font-size: 0.82rem;
	}

	.vice-radar-card {
		width: min(22.5rem, calc(100vw - 2rem));
		max-height: calc(100dvh - 8rem);
		overflow-y: auto;
		padding: 0.85rem;
		border-radius: 16px;
		border: 1px solid rgba(255, 61, 154, 0.45);
		background: rgba(14, 9, 28, 0.96);
		color: #f5f2ff;
		backdrop-filter: blur(20px);
		box-shadow: 0 22px 54px rgba(4, 2, 12, 0.78);
	}

	.vice-radar-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		margin-bottom: 0.6rem;
	}

	.vice-radar-kicker {
		font-family: var(--os-font-sans, 'Google Sans Flex', sans-serif);
		font-size: 0.67rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		color: #ff7ab8;
	}

	.vice-radar-title {
		font-size: 0.9rem;
		font-weight: 700;
	}

	.vice-radar-hub-btn {
		border: 1px solid rgba(0, 229, 195, 0.55);
		background: rgba(0, 229, 195, 0.16);
		color: #9effef;
		border-radius: 999px;
		padding: 0.28rem 0.7rem;
		font-size: 0.74rem;
		font-weight: 600;
		cursor: pointer;
	}

	.vice-minimap-frame {
		border-radius: 10px;
		overflow: hidden;
		border: 2px solid rgba(255, 255, 255, 0.16);
		margin-bottom: 0.65rem;
		background: #0d1122;
	}

	.vice-minimap-svg {
		display: block;
		width: 100%;
		height: 86px;
	}

	.vice-minimap-bars {
		display: grid;
		grid-template-columns: 2fr 1fr 1fr;
		gap: 3px;
		padding: 3px;
		background: #070914;
	}

	.vice-bar-seg {
		height: 5px;
		background: rgba(255, 255, 255, 0.14);
		overflow: hidden;
	}

	.vice-bar-fill {
		display: block;
		height: 100%;
	}

	.vice-bar--hp {
		background: #2ee88a;
	}

	.vice-bar--armor {
		background: #38bdf8;
	}

	.vice-bar--flow {
		background: #ffb84d;
	}

	.vice-radar-crew-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		font-size: 0.66rem;
		font-weight: 700;
		letter-spacing: 0.06em;
		color: #cbbfe8;
		margin-bottom: 0.35rem;
	}

	.vice-radar-duo-btn {
		border: 1px solid rgba(255, 184, 77, 0.45);
		background: rgba(255, 184, 77, 0.14);
		color: #ffd992;
		border-radius: 999px;
		padding: 0.1rem 0.48rem;
		font-size: 0.66rem;
		font-weight: 700;
		cursor: pointer;
	}

	.vice-radar-crew-strip {
		display: grid;
		grid-template-columns: repeat(8, 1fr);
		gap: 0.25rem;
		margin-bottom: 0.65rem;
	}

	.vice-radar-av-btn {
		padding: 0;
		border-radius: 8px;
		border: 1.5px solid rgba(255, 255, 255, 0.14);
		background: #1b1434;
		overflow: hidden;
		cursor: pointer;
		aspect-ratio: 1;
	}

	.vice-radar-av-btn.is-active {
		border-color: #ff3d9a;
		box-shadow: 0 0 10px rgba(255, 61, 154, 0.55);
	}

	.vice-radar-av-btn img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		display: block;
	}

	.vice-radar-meta {
		display: flex;
		flex-wrap: wrap;
		gap: 0.6rem;
		padding: 0.45rem 0.6rem;
		border-radius: 10px;
		background: rgba(255, 255, 255, 0.04);
		font-size: 0.73rem;
		color: #c2b8e6;
		margin-bottom: 0.6rem;
	}

	.vice-radar-meta strong {
		color: #ffffff;
	}

	.vice-radar-contracts {
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
	}

	.vice-radar-contract {
		padding: 0.48rem 0.6rem;
		border-radius: 10px;
		border: 1px solid rgba(188, 168, 255, 0.16);
		background: rgba(255, 255, 255, 0.03);
	}

	.vice-radar-contract.is-done {
		border-color: rgba(0, 229, 195, 0.4);
		background: rgba(0, 229, 195, 0.08);
	}

	.vice-radar-contract-row {
		display: flex;
		justify-content: space-between;
		font-size: 0.78rem;
		font-weight: 600;
	}

	.vice-radar-contract-reward {
		color: #2ee88a;
		font-weight: 700;
	}

	.vice-radar-contract-sub {
		font-size: 0.71rem;
		color: #a89ec9;
		margin: 0.15rem 0 0.35rem;
	}

	.vice-radar-bar {
		height: 4px;
		border-radius: 999px;
		background: rgba(255, 255, 255, 0.1);
		overflow: hidden;
	}

	.vice-radar-bar > span {
		display: block;
		height: 100%;
		border-radius: 999px;
		background: linear-gradient(90deg, #ff3d9a, #ffb84d, #00e5c3);
		transition: width 0.25s ease;
	}

	@media (max-width: 768px) {
		.vice-hud-wrap {
			top: auto;
			bottom: 4.5rem;
			right: 0.75rem;
		}
	}
</style>
