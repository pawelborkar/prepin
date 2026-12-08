<script lang="ts">
	import { onMount } from 'svelte';
	import { roadmapStore } from '$lib/stores/roadmap.svelte';
	import { viceStore } from '$lib/stores/vice.svelte';

	const snap = $derived(viceStore.snapshot);
	const companion = $derived(viceStore.activeCompanion);
	const banner = $derived(viceStore.currentBanner);
	const showHud = $derived(viceStore.hudEnabled);
	const isViceTheme = $derived(roadmapStore.resolvedTheme === 'vice');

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

{#if banner}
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
			<img
				src={companion.sprites.avatar}
				alt=""
				width="24"
				height="24"
				class="vice-hud-avatar"
				style="border-color: {companion.accentHex}"
			/>
			<span class="vice-hud-cash">${snap.cash.toLocaleString()}</span>
			<span class="vice-hud-stars" aria-hidden="true">
				{#each [1, 2, 3, 4, 5] as star}
					<span class:lit={star <= snap.heatStars}>★</span>
				{/each}
			</span>
			<span class="vice-hud-rank">{snap.rank.badge}</span>
		</button>

		{#if viceStore.radarOpen}
			<section class="vice-radar-card" aria-label="Leonida Radar">
				<header class="vice-radar-head">
					<div>
						<div class="vice-radar-kicker">LEONIDA RADAR · {snap.heatLabel.toUpperCase()}</div>
						<div class="vice-radar-title">{snap.rank.title} · {snap.respect.toLocaleString()} RP</div>
					</div>
					<button
						type="button"
						class="vice-radar-hub-btn"
						onclick={() => viceStore.openHub('heist')}
					>
						Open Hub
					</button>
				</header>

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
		width: min(28rem, calc(100vw - 2rem));
	}

	.vice-banner {
		pointer-events: auto;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		padding: 0.7rem 1rem;
		border-radius: 14px;
		border: 1px solid rgba(255, 61, 154, 0.55);
		background: linear-gradient(135deg, rgba(16, 12, 30, 0.96), rgba(32, 18, 52, 0.96));
		color: #f5f2ff;
		box-shadow:
			0 18px 44px rgba(4, 2, 12, 0.68),
			0 0 28px rgba(255, 61, 154, 0.22);
		backdrop-filter: blur(16px);
	}

	.vice-banner--trophy {
		border-color: rgba(255, 184, 77, 0.65);
		box-shadow:
			0 18px 44px rgba(4, 2, 12, 0.68),
			0 0 28px rgba(255, 184, 77, 0.22);
	}

	.vice-banner--heist {
		border-color: rgba(0, 229, 195, 0.65);
		box-shadow:
			0 18px 44px rgba(4, 2, 12, 0.68),
			0 0 28px rgba(0, 229, 195, 0.25);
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
		gap: 0.1rem;
		min-width: 0;
	}

	.vice-banner-kicker {
		font-size: 0.68rem;
		font-weight: 800;
		letter-spacing: 0.1em;
		color: #ffb84d;
	}

	.vice-banner-title {
		font-size: 0.95rem;
		font-weight: 700;
		color: #ffffff;
	}

	.vice-banner-sub {
		font-size: 0.78rem;
		color: #c9bfe8;
	}

	.vice-banner-close {
		border: 0;
		background: rgba(255, 255, 255, 0.08);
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
		top: 4.1rem;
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
		gap: 0.5rem;
		padding: 0.28rem 0.65rem 0.28rem 0.32rem;
		border-radius: 999px;
		border: 1px solid rgba(255, 61, 154, 0.42);
		background: rgba(16, 12, 30, 0.9);
		color: #f5f2ff;
		font-size: 0.78rem;
		font-weight: 600;
		cursor: pointer;
		backdrop-filter: blur(14px);
		box-shadow: 0 10px 26px rgba(4, 2, 12, 0.48);
		transition: border-color 0.15s ease, transform 0.15s ease;
	}

	.vice-hud-pill:hover {
		border-color: rgba(0, 229, 195, 0.65);
		transform: translateY(-1px);
	}

	.vice-hud-avatar {
		width: 24px;
		height: 24px;
		border-radius: 999px;
		object-fit: cover;
		border: 1.5px solid #ff3d9a;
		background: #1c1635;
	}

	.vice-hud-cash {
		color: #00e5c3;
		font-variant-numeric: tabular-nums;
		font-weight: 700;
	}

	.vice-hud-stars {
		display: inline-flex;
		gap: 1px;
		font-size: 0.74rem;
		color: rgba(255, 255, 255, 0.22);
	}

	.vice-hud-stars .lit {
		color: #ffb84d;
		text-shadow: 0 0 8px rgba(255, 184, 77, 0.55);
	}

	.vice-hud-rank {
		padding: 0.1rem 0.42rem;
		border-radius: 999px;
		background: rgba(255, 61, 154, 0.2);
		color: #ff9fd0;
		font-size: 0.7rem;
		font-weight: 700;
	}

	.vice-radar-card {
		width: min(21.5rem, calc(100vw - 2rem));
		padding: 0.85rem;
		border-radius: 16px;
		border: 1px solid rgba(255, 61, 154, 0.36);
		background: rgba(16, 12, 30, 0.96);
		color: #f5f2ff;
		backdrop-filter: blur(18px);
		box-shadow: 0 20px 50px rgba(4, 2, 12, 0.7);
	}

	.vice-radar-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		margin-bottom: 0.65rem;
	}

	.vice-radar-kicker {
		font-size: 0.66rem;
		font-weight: 800;
		letter-spacing: 0.08em;
		color: #ff7ab8;
	}

	.vice-radar-title {
		font-size: 0.88rem;
		font-weight: 700;
	}

	.vice-radar-hub-btn {
		border: 1px solid rgba(0, 229, 195, 0.45);
		background: rgba(0, 229, 195, 0.14);
		color: #8ffae8;
		border-radius: 999px;
		padding: 0.3rem 0.68rem;
		font-size: 0.74rem;
		font-weight: 600;
		cursor: pointer;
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
		margin-bottom: 0.65rem;
	}

	.vice-radar-meta strong {
		color: #ffffff;
	}

	.vice-radar-contracts {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	.vice-radar-contract {
		padding: 0.48rem 0.6rem;
		border-radius: 10px;
		border: 1px solid rgba(188, 168, 255, 0.14);
		background: rgba(255, 255, 255, 0.03);
	}

	.vice-radar-contract.is-done {
		border-color: rgba(0, 229, 195, 0.36);
		background: rgba(0, 229, 195, 0.07);
	}

	.vice-radar-contract-row {
		display: flex;
		justify-content: space-between;
		font-size: 0.78rem;
		font-weight: 600;
	}

	.vice-radar-contract-reward {
		color: #00e5c3;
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
		background: linear-gradient(90deg, #ff3d9a, #00e5c3);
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
