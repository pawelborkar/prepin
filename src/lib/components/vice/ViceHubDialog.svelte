<script lang="ts">
	import { COMPANION_ORDER, COMPANIONS } from '$lib/gamification/viceCatalog';
	import type { CompanionId, CompanionPose } from '$lib/gamification/viceTypes';
	import { roadmapStore } from '$lib/stores/roadmap.svelte';
	import { viceStore, type ViceHubTab } from '$lib/stores/vice.svelte';
	import { createSheetDialogController } from '$lib/utils/dialogSheet';
	import '$lib/styles/apple-sheet.css';

	interface Props {
		open: boolean;
		onClose: () => void;
		initialTab?: ViceHubTab;
	}

	let { open, onClose, initialTab = 'heist' }: Props = $props();

	let dialogEl = $state<HTMLDialogElement | undefined>(undefined);
	let activeTab = $state<ViceHubTab>('heist');
	let trophyFilter = $state<'all' | 'unlocked' | 'locked'>('all');
	let previewPose = $state<CompanionPose>('idle');
	let previewCompanionId = $state<CompanionId>('latina');
	const sheet = createSheetDialogController();

	const snap = $derived(viceStore.snapshot);
	const activeComp = $derived(viceStore.activeCompanion);
	const previewComp = $derived(COMPANIONS[previewCompanionId]);
	const filteredTrophies = $derived(
		snap.trophies.filter((t) => {
			if (trophyFilter === 'unlocked') return t.unlocked;
			if (trophyFilter === 'locked') return !t.unlocked;
			return true;
		})
	);

	$effect(() => {
		if (!dialogEl) return;
		if (open && !dialogEl.open) {
			activeTab = initialTab;
			previewCompanionId = viceStore.activeCompanionId;
			previewPose = 'idle';
			sheet.resetOnOpen(dialogEl);
			dialogEl.showModal();
		} else if (!open && dialogEl.open && !sheet.isClosing) {
			void sheet.close(dialogEl);
		}
	});

	function handleCloseEvent() {
		sheet.resetOnClose(dialogEl);
		onClose();
	}
</script>

<dialog
	bind:this={dialogEl}
	class="os-dialog os-apple-sheet vice-hub-dialog"
	closedby="any"
	aria-labelledby="vice-hub-title"
	data-theme={roadmapStore.resolvedTheme}
	oncancel={(e) => sheet.onCancel(e, dialogEl)}
	onpointerdown={(e) => sheet.onPointerDown(e, dialogEl)}
	onpointerup={(e) => sheet.onPointerUp(e, dialogEl)}
	onclose={handleCloseEvent}
>
	<header class="vice-hub-head">
		<div class="vice-hub-brand">
			<img
				src={activeComp.sprites.avatar}
				alt=""
				width="38"
				height="38"
				class="vice-hub-avatar"
				style="border-color: {activeComp.accentHex}"
			/>
			<div>
				<div class="vice-hub-kicker">LEONIDA SYNDICATE · {snap.weekKey}</div>
				<h2 id="vice-hub-title" class="vice-hub-title">Vice City Command Hub</h2>
			</div>
		</div>
		<button
			type="button"
			class="vice-hub-close"
			onclick={() => void sheet.close(dialogEl)}
			aria-label="Close Vice Hub"
		>
			×
		</button>
	</header>

	<nav class="vice-hub-tabs" aria-label="Vice Hub sections">
		{#each [
			{ id: 'heist', label: 'Heist & Contracts' },
			{ id: 'crew', label: 'Crew (8)' },
			{ id: 'trophies', label: `Trophies (${snap.unlockedTrophiesCount}/${snap.trophies.length})` },
			{ id: 'settings', label: 'HUD & Motion' }
		] as tab (tab.id)}
			<button
				type="button"
				class="vice-tab-btn"
				class:is-active={activeTab === tab.id}
				onclick={() => (activeTab = tab.id as ViceHubTab)}
			>
				{tab.label}
			</button>
		{/each}
	</nav>

	<div class="vice-hub-body">
		{#if activeTab === 'heist'}
			<div class="vice-stats-grid">
				<div class="vice-stat-card">
					<span class="vice-stat-label">Bankroll</span>
					<strong class="vice-stat-val vice-cash">${snap.cash.toLocaleString()}</strong>
					<span class="vice-stat-sub">Verified effort only (&ge;1.5s)</span>
				</div>
				<div class="vice-stat-card">
					<span class="vice-stat-label">{snap.rank.title}</span>
					<strong class="vice-stat-val">{snap.respect.toLocaleString()} RP</strong>
					<div class="vice-mini-bar"><span style="width: {snap.rankProgressPct}%"></span></div>
					<span class="vice-stat-sub">
						{snap.nextRank ? `${snap.nextRank.minRp - snap.respect} RP to ${snap.nextRank.title}` : 'Max Rank'}
					</span>
				</div>
				<div class="vice-stat-card">
					<span class="vice-stat-label">Flow Heat</span>
					<strong class="vice-stat-val vice-stars">
						{'★'.repeat(snap.heatStars)}{'☆'.repeat(5 - snap.heatStars)}
					</strong>
					<span class="vice-stat-sub">{snap.heatLabel} · {snap.heatHint}</span>
				</div>
				<div class="vice-stat-card">
					<span class="vice-stat-label">Bail Bonds</span>
					<strong class="vice-stat-val">{snap.bailBonds}/{snap.maxBailBonds} 🛡</strong>
					<span class="vice-stat-sub">Protects continuity on missed days</span>
				</div>
			</div>

			<h2 class="vice-sec-heading">Today's Contracts</h2>
			<div class="vice-contracts-list">
				{#each snap.dailyContracts as c (c.id)}
					<div class="vice-card-row" class:is-done={c.completed}>
						<div class="vice-card-row-main">
							<strong>{c.completed ? '✓ ' : ''}{c.title}</strong>
							<span>{c.subtitle}</span>
						</div>
						<div class="vice-card-row-side">
							<span class="vice-cash">+${c.rewardCash}</span>
							<span>+{c.rewardRp} RP</span>
						</div>
					</div>
				{/each}
			</div>

			<h2 class="vice-sec-heading">
				Weekly 5-Stage Heist ({snap.weeklyHeist.cutPct}% Cut · +${snap.weeklyHeist.payoutCash.toLocaleString()})
			</h2>
			<div class="vice-contracts-list">
				{#each snap.weeklyHeist.stages as st (st.step)}
					<div class="vice-card-row" class:is-done={st.completed}>
						<div class="vice-card-row-main">
							<strong>Stage {st.step}: {st.codename}</strong>
							<span>{st.objective}</span>
						</div>
						<div class="vice-card-row-side">
							<strong>{st.completed ? 'LOCKED' : `${st.progress}/${st.target}`}</strong>
						</div>
					</div>
				{/each}
			</div>
		{:else if activeTab === 'crew'}
			<div class="vice-crew-layout">
				<div class="vice-crew-spotlight" style="background-image: linear-gradient(96deg, rgba(14, 9, 28, 0.88), rgba(24, 14, 48, 0.78)), url('/assets/vice/vice-skyline.webp'); background-size: cover; background-position: center;">
					<div class="vice-spotlight-stage" style="--spot-glow: {previewComp.glowHex}; --spot-accent: {previewComp.accentHex};">
						<img
							src={previewComp.sprites[previewPose]}
							alt={`${previewComp.name} ${previewPose} pose`}
							class="vice-spotlight-img"
						/>
					</div>
					<div class="vice-spotlight-meta">
						<span class="vice-origin-pill" style="border-color: {previewComp.accentHex}; color: {previewComp.accentHex}">
							{previewComp.originLabel}
						</span>
						<h3>{previewComp.name}</h3>
						<p class="vice-spot-spec">{previewComp.specialty}</p>
						<p class="vice-spot-tag">"{previewComp.tagline}"</p>
						<div class="vice-pose-pills">
							{#each ['idle', 'celebrate', 'focus', 'nudge'] as p (p)}
								<button
									type="button"
									class="vice-pose-btn"
									class:is-active={previewPose === p}
									onclick={() => (previewPose = p as CompanionPose)}
								>
									{p}
								</button>
							{/each}
						</div>
						<div class="vice-crew-btn-row">
							<button
								type="button"
								class="vice-primary-btn"
								onclick={() => {
									viceStore.setActiveCompanion(previewComp.id);
									if (!viceStore.companionEnabled) viceStore.setCompanionEnabled(true);
								}}
							>
								{viceStore.activeCompanionId === previewComp.id
									? 'Active Partner ✓'
									: `Set ${previewComp.codename} Active`}
							</button>
							{#if viceStore.activeCompanionId !== previewComp.id}
								<button
									type="button"
									class="vice-pose-btn"
									onclick={() => {
										viceStore.setSecondaryCompanion(previewComp.id);
										viceStore.setSquadMode('duo');
										if (!viceStore.companionEnabled) viceStore.setCompanionEnabled(true);
									}}
								>
									{viceStore.squadMode === 'duo' && viceStore.secondaryCompanion.id === previewComp.id
										? 'Co-Star Active ✓'
										: 'Add as Duo Co-Star'}
								</button>
							{/if}
						</div>
					</div>
				</div>

				<div class="vice-crew-grid">
					{#each COMPANION_ORDER as cid (cid)}
						{@const prof = COMPANIONS[cid]}
						{@const bond = snap.companionBonds[cid]}
						<button
							type="button"
							class="vice-crew-card"
							class:is-selected={previewCompanionId === cid}
							class:is-equipped={viceStore.activeCompanionId === cid}
							onclick={() => (previewCompanionId = cid)}
						>
							<img src={prof.sprites.avatar} alt="" width="48" height="48" class="vice-crew-av" />
							<div class="vice-crew-info">
								<strong>{prof.codename}</strong>
								<span>{prof.originLabel} · Lv {bond.level}/{bond.maxLevel}</span>
								<div class="vice-mini-bar"><span style="width: {bond.progressPct}%"></span></div>
							</div>
						</button>
					{/each}
				</div>
			</div>
		{:else if activeTab === 'trophies'}
			<div class="vice-filter-row">
				{#each ['all', 'unlocked', 'locked'] as f (f)}
					<button
						type="button"
						class="vice-pose-btn"
						class:is-active={trophyFilter === f}
						onclick={() => (trophyFilter = f as 'all' | 'unlocked' | 'locked')}
					>
						{f[0].toUpperCase() + f.slice(1)}
					</button>
				{/each}
			</div>
			<div class="vice-trophies-grid">
				{#each filteredTrophies as tr (tr.id)}
					<div class="vice-trophy-card tier-{tr.tier}" class:is-unlocked={tr.unlocked}>
						<div class="vice-trophy-top">
							<span class="vice-tier-badge">{tr.tier.toUpperCase()}</span>
							<span class="vice-trophy-cat">{tr.category}</span>
						</div>
						<strong>{tr.unlocked ? '🏆 ' : ''}{tr.title}</strong>
						<p>{tr.description}</p>
						<div class="vice-mini-bar">
							<span style="width: {Math.round((tr.progress / Math.max(1, tr.target)) * 100)}%"></span>
						</div>
						<span class="vice-trophy-prog">{tr.progress}/{tr.target}</span>
					</div>
				{/each}
			</div>
		{:else}
			<div class="vice-settings-list">
				<div class="vice-setting-row">
					<div>
						<strong>Vice City ("Leonida") Theme</strong>
						<span>Switch Prepin's palette between Neon Vice and classic Light/Dark</span>
					</div>
					<button
						type="button"
						class="vice-toggle-btn"
						aria-pressed={roadmapStore.themePreference === 'vice'}
						onclick={() =>
							roadmapStore.setTheme(
								roadmapStore.themePreference === 'vice' ? 'dark' : 'vice'
							)}
					>
						{roadmapStore.themePreference === 'vice' ? 'Vice On' : 'Enable Vice'}
					</button>
				</div>

				<div class="vice-setting-row">
					<div>
						<strong>Floating HUD &amp; Leonida Radar</strong>
						<span>Top-right Cash, Heat ★, and Daily Contract tracker</span>
					</div>
					<button
						type="button"
						class="vice-toggle-btn"
						aria-pressed={viceStore.hudEnabled}
						onclick={() => viceStore.toggleHud()}
					>
						{viceStore.hudEnabled ? 'Shown' : 'Hidden'}
					</button>
				</div>

				<div class="vice-setting-row">
					<div>
						<strong>Companion Overlay (Alt+V)</strong>
						<span>Show your active crew partner moving over the UI</span>
					</div>
					<button
						type="button"
						class="vice-toggle-btn"
						aria-pressed={viceStore.companionEnabled}
						onclick={() => viceStore.toggleCompanion()}
					>
						{viceStore.companionEnabled ? 'Active' : 'Off'}
					</button>
				</div>

				<div class="vice-setting-row">
					<div>
						<strong>Squad Display Mode</strong>
						<span>Show one active partner or two co-stars patrolling together</span>
					</div>
					<div class="vice-pose-pills">
						{#each [
							{ id: 'solo', label: 'Solo' },
							{ id: 'duo', label: 'Duo Co-Stars' }
						] as s (s.id)}
							<button
								type="button"
								class="vice-pose-btn"
								class:is-active={viceStore.squadMode === s.id}
								onclick={() => viceStore.setSquadMode(s.id as 'solo' | 'duo')}
							>
								{s.label}
							</button>
						{/each}
					</div>
				</div>

				<div class="vice-setting-row">
					<div>
						<strong>Companion Movement Mode</strong>
						<span>Edge roaming, pinned corner, or reactive pop-ins only</span>
					</div>
					<div class="vice-pose-pills">
						{#each [
							{ id: 'roam', label: 'Smart Roam' },
							{ id: 'corner', label: 'Corner Pin' },
							{ id: 'reactive', label: 'Reactive' }
						] as m (m.id)}
							<button
								type="button"
								class="vice-pose-btn"
								class:is-active={viceStore.patrolMode === m.id}
								onclick={() => viceStore.setPatrolMode(m.id as 'roam' | 'corner' | 'reactive')}
							>
								{m.label}
							</button>
						{/each}
					</div>
				</div>

				<div class="vice-setting-row">
					<div>
						<strong>Auto-Tag-In Route Specialists</strong>
						<span>Automatically tags in the matching crew specialist when switching DSA, Systems, Notes, or Dashboard</span>
					</div>
					<button
						type="button"
						class="vice-toggle-btn"
						aria-pressed={viceStore.autoTagIn}
						onclick={() => viceStore.setAutoTagIn(!viceStore.autoTagIn)}
					>
						{viceStore.autoTagIn ? 'Enabled' : 'Disabled'}
					</button>
				</div>

				<div class="vice-setting-row">
					<div>
						<strong>Auto-Zen During Recall &amp; Focus</strong>
						<span>Dims companion and pauses patrol during unflipped cards or active Pomodoro</span>
					</div>
					<button
						type="button"
						class="vice-toggle-btn"
						aria-pressed={viceStore.autoZenDuringFocus}
						onclick={() => viceStore.setAutoZenDuringFocus(!viceStore.autoZenDuringFocus)}
					>
						{viceStore.autoZenDuringFocus ? 'Enabled' : 'Disabled'}
					</button>
				</div>

				<div class="vice-setting-row">
					<div>
						<strong>Vice Synth Sound Chimes</strong>
						<span>Subtle Web Audio chords on Mission Passed and Trophies</span>
					</div>
					<button
						type="button"
						class="vice-toggle-btn"
						aria-pressed={viceStore.soundEnabled}
						onclick={() => viceStore.setSoundEnabled(!viceStore.soundEnabled)}
					>
						{viceStore.soundEnabled ? 'On' : 'Muted'}
					</button>
				</div>
			</div>
		{/if}
	</div>
</dialog>

<style>
	.vice-hub-dialog {
		width: min(50rem, calc(100dvw - 1.5rem));
		display: flex;
		flex-direction: column;
	}

	.vice-hub-dialog:not([open]) {
		display: none;
	}

	.vice-hub-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 1rem 1.25rem 0.85rem;
		border-bottom: 1px solid var(--ap-border-hairline);
		background-image:
			linear-gradient(96deg, rgba(13, 8, 26, 0.92), rgba(26, 13, 46, 0.78)),
			url('/assets/vice/vice-skyline.webp');
		background-size: cover;
		background-position: center 42%;
	}

	.vice-hub-brand {
		display: flex;
		align-items: center;
		gap: 0.75rem;
	}

	.vice-hub-avatar {
		border-radius: 999px;
		object-fit: cover;
		border: 2px solid #ff3d9a;
		background: #1c1635;
	}

	.vice-hub-kicker {
		font-size: 0.68rem;
		font-weight: 800;
		letter-spacing: 0.09em;
		color: #ff69b4;
	}

	.vice-hub-title {
		margin: 0;
		font-family: 'Chakra Petch', sans-serif;
		font-size: 1.45rem;
		letter-spacing: 0.06em;
		font-weight: 700;
		color: #ffffff;
	}

	.vice-hub-close {
		width: 2rem;
		height: 2rem;
		border-radius: 999px;
		border: 1px solid var(--ap-btn-border);
		background: var(--ap-btn-bg);
		color: var(--ap-ink);
		font-size: 1.2rem;
		line-height: 1;
		cursor: pointer;
	}

	.vice-hub-tabs {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		padding: 0.65rem 1.25rem;
		border-bottom: 1px solid var(--ap-border-hairline);
	}

	.vice-tab-btn {
		border: 1px solid var(--ap-btn-border);
		background: var(--ap-btn-bg);
		color: var(--ap-ink-secondary);
		border-radius: 999px;
		padding: 0.35rem 0.8rem;
		font-size: 0.8rem;
		font-weight: 600;
		cursor: pointer;
	}

	.vice-tab-btn.is-active {
		border-color: rgba(255, 61, 154, 0.6);
		background: rgba(255, 61, 154, 0.18);
		color: var(--ap-ink);
	}

	.vice-hub-body {
		padding: 1rem 1.25rem 1.35rem;
		overflow-y: auto;
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
	}

	.vice-stats-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
		gap: 0.65rem;
	}

	.vice-stat-card {
		padding: 0.75rem;
		border-radius: 14px;
		border: 1px solid var(--ap-border-subtle);
		background: var(--ap-surface-card);
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
	}

	.vice-stat-label {
		font-size: 0.72rem;
		color: var(--ap-ink-secondary);
		font-weight: 600;
	}

	.vice-stat-val {
		font-size: 1.15rem;
		font-weight: 700;
	}

	.vice-stat-sub {
		font-size: 0.72rem;
		color: var(--ap-ink-tertiary);
	}

	.vice-cash {
		color: #00e5c3;
	}

	.vice-stars {
		color: #ffb84d;
		letter-spacing: 0.08em;
	}

	.vice-sec-heading {
		margin: 0.25rem 0 0;
		font-size: 0.84rem;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.05em;
		color: var(--ap-ink-secondary);
	}

	.vice-contracts-list {
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
	}

	.vice-card-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		padding: 0.65rem 0.8rem;
		border-radius: 12px;
		border: 1px solid var(--ap-border-subtle);
		background: var(--ap-surface-card);
	}

	.vice-card-row.is-done {
		border-color: rgba(0, 229, 195, 0.45);
		background: rgba(0, 229, 195, 0.08);
	}

	.vice-card-row-main {
		display: flex;
		flex-direction: column;
		gap: 0.12rem;
	}

	.vice-card-row-main strong {
		font-size: 0.86rem;
	}

	.vice-card-row-main span {
		font-size: 0.76rem;
		color: var(--ap-ink-secondary);
	}

	.vice-card-row-side {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		font-size: 0.76rem;
		font-weight: 600;
		white-space: nowrap;
	}

	.vice-mini-bar {
		height: 5px;
		border-radius: 999px;
		background: rgba(140, 140, 170, 0.22);
		overflow: hidden;
		margin-top: 0.2rem;
	}

	.vice-mini-bar > span {
		display: block;
		height: 100%;
		border-radius: 999px;
		background: linear-gradient(90deg, #ff3d9a, #00e5c3);
	}

	.vice-crew-layout {
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
	}

	.vice-crew-spotlight {
		display: grid;
		grid-template-columns: 165px 1fr;
		gap: 1rem;
		padding: 0.85rem;
		border-radius: 16px;
		border: 1px solid var(--ap-border-subtle);
		background: var(--ap-surface-card);
		align-items: center;
	}

	.vice-spotlight-stage {
		height: 195px;
		border-radius: 12px;
		background: radial-gradient(circle at 50% 60%, var(--spot-glow), rgba(11, 8, 22, 0.72) 74%);
		display: flex;
		align-items: flex-end;
		justify-content: center;
		overflow: hidden;
		padding: 0.4rem;
	}

	.vice-spotlight-img {
		max-height: 100%;
		max-width: 100%;
		object-fit: contain;
	}

	.vice-spotlight-meta h3 {
		margin: 0.35rem 0 0.15rem;
		font-size: 1.05rem;
	}

	.vice-origin-pill {
		display: inline-block;
		padding: 0.12rem 0.5rem;
		border-radius: 999px;
		border: 1px solid;
		font-size: 0.68rem;
		font-weight: 700;
		text-transform: uppercase;
	}

	.vice-spot-spec {
		margin: 0;
		font-size: 0.8rem;
		font-weight: 600;
		color: var(--ap-ink-secondary);
	}

	.vice-spot-tag {
		margin: 0.35rem 0 0.65rem;
		font-size: 0.78rem;
		font-style: italic;
		color: var(--ap-ink-tertiary);
	}

	.vice-pose-pills {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
		margin-bottom: 0.65rem;
	}

	.vice-pose-btn {
		border: 1px solid var(--ap-btn-border);
		background: var(--ap-btn-bg);
		color: var(--ap-ink-secondary);
		border-radius: 999px;
		padding: 0.24rem 0.62rem;
		font-size: 0.74rem;
		font-weight: 600;
		text-transform: capitalize;
		cursor: pointer;
	}

	.vice-pose-btn.is-active {
		border-color: rgba(0, 229, 195, 0.55);
		background: rgba(0, 229, 195, 0.16);
		color: var(--ap-ink);
	}

	.vice-crew-btn-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
	}

	.vice-primary-btn {
		border: 0;
		background: linear-gradient(90deg, #ff3d9a, #ff6a5b);
		color: #ffffff;
		border-radius: 999px;
		padding: 0.46rem 1rem;
		font-size: 0.82rem;
		font-weight: 700;
		cursor: pointer;
	}

	.vice-crew-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(165px, 1fr));
		gap: 0.55rem;
	}

	.vice-crew-card {
		display: flex;
		align-items: center;
		gap: 0.55rem;
		padding: 0.5rem;
		border-radius: 12px;
		border: 1px solid var(--ap-border-subtle);
		background: var(--ap-surface-card);
		color: var(--ap-ink);
		text-align: left;
		cursor: pointer;
	}

	.vice-crew-card.is-selected {
		border-color: rgba(255, 61, 154, 0.65);
	}

	.vice-crew-card.is-equipped {
		box-shadow: inset 0 0 0 1px rgba(0, 229, 195, 0.55);
	}

	.vice-crew-av {
		border-radius: 10px;
		object-fit: cover;
		flex-shrink: 0;
		background: #141026;
	}

	.vice-crew-info {
		min-width: 0;
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 0.1rem;
	}

	.vice-crew-info strong {
		font-size: 0.82rem;
	}

	.vice-crew-info span {
		font-size: 0.7rem;
		color: var(--ap-ink-secondary);
	}

	.vice-filter-row {
		display: flex;
		gap: 0.4rem;
	}

	.vice-trophies-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
		gap: 0.6rem;
	}

	.vice-trophy-card {
		padding: 0.7rem;
		border-radius: 12px;
		border: 1px solid var(--ap-border-subtle);
		background: var(--ap-surface-card);
		opacity: 0.74;
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}

	.vice-trophy-card.is-unlocked {
		opacity: 1;
		border-color: rgba(255, 184, 77, 0.5);
	}

	.vice-trophy-top {
		display: flex;
		justify-content: space-between;
		font-size: 0.66rem;
		font-weight: 700;
	}

	.vice-tier-badge {
		color: #ffb84d;
	}

	.vice-trophy-cat {
		color: var(--ap-ink-tertiary);
	}

	.vice-trophy-card strong {
		font-size: 0.85rem;
	}

	.vice-trophy-card p {
		margin: 0;
		font-size: 0.74rem;
		color: var(--ap-ink-secondary);
	}

	.vice-trophy-prog {
		font-size: 0.7rem;
		color: var(--ap-ink-tertiary);
		align-self: flex-end;
	}

	.vice-settings-list {
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
	}

	.vice-setting-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.8rem;
		padding: 0.72rem 0.85rem;
		border-radius: 12px;
		border: 1px solid var(--ap-border-subtle);
		background: var(--ap-surface-card);
	}

	.vice-setting-row > div {
		display: flex;
		flex-direction: column;
		gap: 0.12rem;
	}

	.vice-setting-row strong {
		font-size: 0.86rem;
	}

	.vice-setting-row span {
		font-size: 0.75rem;
		color: var(--ap-ink-secondary);
	}

	.vice-toggle-btn {
		border: 1px solid var(--ap-btn-border);
		background: var(--ap-btn-bg);
		color: var(--ap-ink);
		border-radius: 999px;
		padding: 0.35rem 0.85rem;
		font-size: 0.78rem;
		font-weight: 600;
		cursor: pointer;
		white-space: nowrap;
	}

	.vice-toggle-btn[aria-pressed='true'] {
		border-color: rgba(0, 229, 195, 0.6);
		background: rgba(0, 229, 195, 0.18);
		color: #8ffae8;
	}

	@media (max-width: 600px) {
		.vice-crew-spotlight {
			grid-template-columns: 1fr;
		}
		.vice-setting-row {
			flex-direction: column;
			align-items: flex-start;
		}
	}
</style>
