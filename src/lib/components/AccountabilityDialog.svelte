<script lang="ts">
	import { trackEvent } from '$lib/analytics/posthog';
	import type { AccountabilitySummary } from '$lib/gamification/types';
	import { gamificationStore } from '$lib/stores/gamification.svelte';
	import { roadmapStore } from '$lib/stores/roadmap.svelte';
	import { studyStore } from '$lib/stores/study.svelte';
	import { syncStore } from '$lib/stores/sync.svelte';
	import {
		createStudyPact,
		fetchAccountabilitySummary,
		joinStudyPact,
		leaveStudyPact,
		updateAccountabilityOptIn
	} from '$lib/sync/accountability';
	import { createSheetDialogController } from '$lib/utils/dialogSheet';
	import '$lib/styles/apple-sheet.css';

	type AccTab = 'contract' | 'peers';

	interface Props {
		open: boolean;
		onClose: () => void;
		initialTab?: AccTab;
		onOpenSync?: () => void;
	}

	let { open, onClose, initialTab = 'contract', onOpenSync }: Props = $props();

	let dialogEl: HTMLDialogElement | undefined = $state();
	let activeTab = $state<AccTab>('contract');
	const sheet = createSheetDialogController();

	// Contract form state
	let dailyReviewFloor = $state(5);
	let dailySolveFloor = $state(1);
	let weeklyActiveDaysTarget = $state(5);
	let strictCalibrationMode = $state(false);
	let cue = $state('');
	let place = $state('');
	let contractSavedMsg = $state('');

	// Peer accountability state
	let loadingPeers = $state(false);
	let savingPeers = $state(false);
	let peerError = $state('');
	let peerFeedback = $state('');
	let summary = $state<AccountabilitySummary | null>(null);
	let optedIn = $state(false);
	let displayAlias = $state('');
	let newPactTitle = $state('');
	let joinCode = $state('');
	let copiedCode = $state('');

	const ledger = $derived(gamificationStore.ledger);
	const calSummary = $derived(gamificationStore.calibrationSummary);
	const stats = $derived(studyStore.reviewStats);

	function syncContractFieldsFromStore() {
		const c = gamificationStore.contract;
		dailyReviewFloor = c.dailyReviewFloor;
		dailySolveFloor = c.dailySolveFloor;
		weeklyActiveDaysTarget = c.weeklyActiveDaysTarget;
		strictCalibrationMode = c.strictCalibrationMode;
		cue = c.implementationIntention.cue;
		place = c.implementationIntention.place;
		contractSavedMsg = '';
	}

	$effect(() => {
		if (!dialogEl) return;
		if (open && !dialogEl.open) {
			activeTab = initialTab;
			syncContractFieldsFromStore();
			peerError = '';
			peerFeedback = '';
			sheet.resetOnOpen(dialogEl);
			dialogEl.showModal();
			if (syncStore.user) {
				void loadPeerSummary();
			}
		} else if (!open && dialogEl.open && !sheet.isClosing) {
			void sheet.close(dialogEl);
		}
	});

	function handleCloseEvent() {
		sheet.resetOnClose(dialogEl);
		onClose();
	}

	function saveContract() {
		gamificationStore.updateContract({
			dailyReviewFloor,
			dailySolveFloor,
			weeklyActiveDaysTarget,
			strictCalibrationMode,
			implementationIntention: {
				cue: cue.trim(),
				place: place.trim()
			}
		});
		contractSavedMsg = 'Commitment contract updated.';
	}

	async function loadPeerSummary() {
		if (!syncStore.user) return;
		loadingPeers = true;
		peerError = '';
		try {
			const res = await fetchAccountabilitySummary();
			summary = res;
			optedIn = res.profile.optedIn;
			displayAlias = res.profile.displayAlias;
		} catch (err) {
			peerError = err instanceof Error ? err.message : 'Unable to load accountability summary.';
		} finally {
			loadingPeers = false;
		}
	}

	function switchTab(tab: AccTab) {
		if (activeTab !== tab) {
			trackEvent('accountability_tab_switched', { tab });
		}
		activeTab = tab;
		if (tab === 'peers' && syncStore.user && !summary && !loadingPeers) {
			void loadPeerSummary();
		}
	}

	function compute7dConsistency(): number {
		return ledger.recentDays.slice(-7).filter((d) => d.status === 'hit').length;
	}

	async function savePeerSettings(nextOptedIn = optedIn) {
		if (!syncStore.user) return;
		savingPeers = true;
		peerError = '';
		peerFeedback = '';
		try {
			const consistency7d = compute7dConsistency();
			const calibrationScore = calSummary.sampleCount > 0 ? calSummary.brierScore : 0;
			const res = await updateAccountabilityOptIn({
				optedIn: nextOptedIn,
				displayAlias: displayAlias.trim() || syncStore.user.login,
				weeklyGoalDays: gamificationStore.contract.weeklyActiveDaysTarget,
				dailyReviewTarget: gamificationStore.contract.dailyReviewFloor,
				consistency7d,
				retention30d: stats.retention30dPct,
				calibrationScore,
				weeklyDaysHit: ledger.weeklyHits
			});
			summary = res;
			optedIn = res.profile.optedIn;
			displayAlias = res.profile.displayAlias;
			peerFeedback = res.profile.optedIn
				? 'Synced anonymized metrics & Study Pact check-in.'
				: 'Opted out of cohort benchmarks.';
			trackEvent('cohort_opt_in_updated', {
				opted_in: res.profile.optedIn,
				consistency_7d: consistency7d,
				retention_30d: stats.retention30dPct,
				calibration_score: calibrationScore,
				pacts_count: res.pacts.length
			});
		} catch (err) {
			peerError = err instanceof Error ? err.message : 'Failed to save accountability settings.';
		} finally {
			savingPeers = false;
		}
	}

	async function handleCreatePact() {
		if (!syncStore.user) return;
		savingPeers = true;
		peerError = '';
		peerFeedback = '';
		try {
			const res = await createStudyPact({
				title: newPactTitle.trim() || 'Weekly Prep Pact',
				displayAlias: displayAlias.trim() || syncStore.user.login,
				weeklyGoalDays: gamificationStore.contract.weeklyActiveDaysTarget,
				weeklyDaysHit: ledger.weeklyHits,
				calibrationScore: calSummary.sampleCount > 0 ? calSummary.brierScore : 0
			});
			summary = res;
			newPactTitle = '';
			peerFeedback = 'Created Study Pact. Share its invite code with up to 3 peers.';
			trackEvent('study_pact_created', { pacts_count: res.pacts.length });
		} catch (err) {
			peerError = err instanceof Error ? err.message : 'Unable to create Study Pact.';
		} finally {
			savingPeers = false;
		}
	}

	async function handleJoinPact() {
		if (!syncStore.user || !joinCode.trim()) return;
		savingPeers = true;
		peerError = '';
		peerFeedback = '';
		try {
			const res = await joinStudyPact({
				inviteCode: joinCode.trim(),
				displayAlias: displayAlias.trim() || syncStore.user.login,
				weeklyGoalDays: gamificationStore.contract.weeklyActiveDaysTarget,
				weeklyDaysHit: ledger.weeklyHits,
				calibrationScore: calSummary.sampleCount > 0 ? calSummary.brierScore : 0
			});
			summary = res;
			joinCode = '';
			peerFeedback = 'Joined Study Pact!';
			trackEvent('study_pact_joined', { pacts_count: res.pacts.length });
		} catch (err) {
			const msg = err instanceof Error ? err.message : 'Unable to join Study Pact.';
			peerError = msg;
			trackEvent('study_pact_join_failed', { error: msg });
		} finally {
			savingPeers = false;
		}
	}

	async function handleLeavePact(pactId: string) {
		if (!syncStore.user) return;
		savingPeers = true;
		peerError = '';
		peerFeedback = '';
		try {
			summary = await leaveStudyPact(pactId);
			peerFeedback = 'Left Study Pact.';
			trackEvent('study_pact_left', { pacts_count: summary.pacts.length });
		} catch (err) {
			peerError = err instanceof Error ? err.message : 'Unable to leave Study Pact.';
		} finally {
			savingPeers = false;
		}
	}

	async function copyInvite(code: string) {
		try {
			await navigator.clipboard.writeText(code);
			copiedCode = code;
			trackEvent('study_pact_invite_copied');
			setTimeout(() => {
				if (copiedCode === code) copiedCode = '';
			}, 1800);
		} catch {
			// Ignore clipboard failures
		}
	}
</script>

<dialog
	bind:this={dialogEl}
	class="os-dialog os-apple-sheet os-sheet-card os-acc-dialog"
	data-theme={roadmapStore.resolvedTheme}
	closedby="any"
	aria-labelledby="os-acc-title"
	oncancel={(e) => sheet.onCancel(e, dialogEl)}
	onclose={handleCloseEvent}
	onpointerdown={(e) => sheet.onPointerDown(e, dialogEl)}
	onpointerup={(e) => sheet.onPointerUp(e, dialogEl)}
>
	<div class="os-acc-head">
		<div>
			<h2 id="os-acc-title">Habit Contract &amp; Peers</h2>
			<p class="ap-row-sub">Autonomy-preserving commitments, earned shields &amp; cooperative pacts</p>
		</div>
		<button
			type="button"
			class="ap-close-btn"
			aria-label="Close dialog"
			onclick={() => sheet.close(dialogEl)}
		>
			<svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
				<path d="M2 2l8 8M10 2L2 10" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
			</svg>
		</button>
	</div>

	<div class="os-acc-tabs" role="tablist" aria-label="Habit and Peer views">
		<button
			type="button"
			role="tab"
			class="os-acc-tab"
			aria-selected={activeTab === 'contract'}
			onclick={() => switchTab('contract')}
		>
			Commitment Contract
		</button>
		<button
			type="button"
			role="tab"
			class="os-acc-tab"
			aria-selected={activeTab === 'peers'}
			onclick={() => switchTab('peers')}
		>
			Peers &amp; Study Pacts
		</button>
	</div>

	<div class="ap-sheet-card-body os-acc-body">
		{#if activeTab === 'contract'}
			<div class="os-acc-shield-card">
				<div class="os-acc-shield-head">
					<div>
						<strong>Recovery Shields ({ledger.shields}/{ledger.maxShields})</strong>
						<div class="ap-row-sub">
							Earned via weekly cadence (+60), repair quests (+40), or 75+ Brier sessions (+25)
						</div>
					</div>
					<div class="os-acc-shield-pips" aria-hidden="true">
						{#each Array.from({ length: ledger.maxShields }) as _, idx}
							<span class="os-acc-pip" class:is-active={idx < ledger.shields}>🛡</span>
						{/each}
					</div>
				</div>
				<div class="os-acc-progress-track">
					<span style={`width:${ledger.shields >= ledger.maxShields ? 100 : ledger.shieldProgress}%`}></span>
				</div>
				<div class="ap-row-sub">
					{ledger.shields >= ledger.maxShields
						? 'Max shields held — overflow prevented to keep stakes meaningful.'
						: `${ledger.shieldProgress}/100 progress toward next Recovery Shield`}
				</div>
			</div>

			<div class="os-acc-form">
				<label class="os-acc-field">
					<span>Daily review floor (Minimum Viable Prep)</span>
					<div class="os-acc-stepper">
						<input type="range" min="1" max="30" bind:value={dailyReviewFloor} />
						<strong>{dailyReviewFloor} cards/day</strong>
					</div>
				</label>

				<label class="os-acc-field">
					<span>Alternative daily solve goal (+2 companion reviews)</span>
					<div class="os-acc-stepper">
						<input type="range" min="0" max="5" bind:value={dailySolveFloor} />
						<strong>{dailySolveFloor === 0 ? 'Disabled' : `${dailySolveFloor} problem${dailySolveFloor === 1 ? '' : 's'}`}</strong>
					</div>
				</label>

				<label class="os-acc-field">
					<span>Weekly active-day cadence ({7 - weeklyActiveDaysTarget} guilt-free rest day{7 - weeklyActiveDaysTarget === 1 ? '' : 's'}/wk)</span>
					<div class="os-acc-stepper">
						<input type="range" min="3" max="7" bind:value={weeklyActiveDaysTarget} />
						<strong>{weeklyActiveDaysTarget}/7 days</strong>
					</div>
				</label>

				<label class="os-acc-toggle">
					<input type="checkbox" bind:checked={strictCalibrationMode} />
					<div>
						<strong>Strict Calibration Mode</strong>
						<div class="ap-row-sub">Require Q/W/E recall confidence bet before revealing flashcards</div>
					</div>
				</label>

				<div class="os-acc-intention">
					<strong>Implementation Intention (If-Then Trigger)</strong>
					<div class="os-acc-intention-grid">
						<input
							type="text"
							class="os-acc-input"
							maxlength="80"
							bind:value={cue}
							placeholder="When: e.g. After morning coffee"
						/>
						<input
							type="text"
							class="os-acc-input"
							maxlength="60"
							bind:value={place}
							placeholder="Where: e.g. Study desk, 15m"
						/>
					</div>
				</div>

				{#if contractSavedMsg}
					<div class="ap-feedback" role="status">{contractSavedMsg}</div>
				{/if}

				<button type="button" class="ap-btn ap-btn--primary ap-btn--action" onclick={saveContract}>
					Save Commitment Contract
				</button>
			</div>
		{:else}
			{#if !syncStore.user}
				<div class="os-acc-auth-prompt">
					<strong>Sign in to join cooperative Study Pacts</strong>
					<p class="ap-row-sub">
						Create or join 2–4 person Study Pacts via invite code and see anonymized cohort
						calibration percentiles without toxic grind leaderboards.
					</p>
					<button
						type="button"
						class="ap-btn ap-btn--primary ap-btn--action"
						onclick={() => {
							void sheet.close(dialogEl);
							onOpenSync?.();
						}}
					>
						Sign in with Google or GitHub
					</button>
				</div>
			{:else}
				{#if peerError}
					<div class="ap-feedback ap-feedback--error" role="alert">{peerError}</div>
				{/if}
				{#if peerFeedback}
					<div class="ap-feedback" role="status">{peerFeedback}</div>
				{/if}

				<section class="os-acc-section">
					<div class="os-acc-row-between">
						<div>
							<strong>Anonymized Cohort Benchmarks</strong>
							<div class="ap-row-sub">Compare calibration &amp; retention, never raw grind hours</div>
						</div>
						<label class="os-acc-switch">
							<input
								type="checkbox"
								bind:checked={optedIn}
								disabled={savingPeers || loadingPeers}
								onchange={() => void savePeerSettings(optedIn)}
							/>
							<span>{optedIn ? 'Opted in' : 'Off'}</span>
						</label>
					</div>

					<div class="os-acc-alias-row">
						<input
							type="text"
							class="os-acc-input"
							maxlength="24"
							bind:value={displayAlias}
							placeholder="Display alias for pacts"
						/>
						<button
							type="button"
							class="ap-btn ap-btn--subtle"
							disabled={savingPeers || loadingPeers}
							onclick={() => void savePeerSettings(optedIn)}
						>
							{savingPeers ? 'Syncing…' : 'Sync Stats'}
						</button>
					</div>

					{#if loadingPeers && !summary}
						<p class="ap-row-sub">Loading cohort summary…</p>
					{:else if summary}
						{#if !summary.profile.optedIn}
							<p class="ap-row-sub">
								Toggle opt-in above to share anonymized 7d consistency, 30d retention, and Brier
								calibration scores.
							</p>
						{:else if summary.cohort.percentiles === null}
							<p class="ap-row-sub">
								Building anonymized baseline: {summary.cohort.cohortSize}/{summary.cohort.minCohortSize} opted-in peers.
							</p>
						{:else}
							<div class="os-acc-percentiles">
								<div class="os-acc-pct-item">
									<span>Calibration</span>
									<strong>Top {Math.max(1, 100 - summary.cohort.percentiles.calibrationPct)}%</strong>
								</div>
								<div class="os-acc-pct-item">
									<span>30d Retention</span>
									<strong>Top {Math.max(1, 100 - summary.cohort.percentiles.retentionPct)}%</strong>
								</div>
								<div class="os-acc-pct-item">
									<span>7d Consistency</span>
									<strong>Top {Math.max(1, 100 - summary.cohort.percentiles.consistencyPct)}%</strong>
								</div>
							</div>
						{/if}
					{/if}
				</section>

				<section class="os-acc-section">
					<div class="os-acc-row-between">
						<div>
							<strong>Cooperative Study Pacts (2–4 peers)</strong>
							<div class="ap-row-sub">Symmetric threshold game: everyone hitting their own goal grows the Pact Streak</div>
						</div>
					</div>

					<div class="os-acc-pact-forms">
						<div class="os-acc-alias-row">
							<input
								type="text"
								class="os-acc-input"
								maxlength="40"
								bind:value={newPactTitle}
								placeholder="New pact name (e.g. Fall Loop)"
							/>
							<button
								type="button"
								class="ap-btn ap-btn--subtle"
								disabled={savingPeers}
								onclick={() => void handleCreatePact()}
							>
								Create
							</button>
						</div>
						<div class="os-acc-alias-row">
							<input
								type="text"
								class="os-acc-input"
								maxlength="16"
								bind:value={joinCode}
								placeholder="Enter 8-char invite code"
							/>
							<button
								type="button"
								class="ap-btn ap-btn--subtle"
								disabled={savingPeers || !joinCode.trim()}
								onclick={() => void handleJoinPact()}
							>
								Join
							</button>
						</div>
					</div>

					{#if summary?.pacts.length}
						<div class="os-acc-pact-list">
							{#each summary.pacts as pact (pact.id)}
								<article class="os-acc-pact-card">
									<div class="os-acc-row-between">
										<div>
											<strong>{pact.title}</strong>
											<span class="ap-row-sub"> · {pact.weekKey} · Streak {pact.pactStreak}w</span>
										</div>
										<div class="os-acc-pact-actions">
											<button
												type="button"
												class="ap-btn ap-btn--subtle"
												onclick={() => void copyInvite(pact.inviteCode)}
											>
												{copiedCode === pact.inviteCode ? 'Copied' : pact.inviteCode}
											</button>
											<button
												type="button"
												class="ap-btn ap-btn--ghost"
												disabled={savingPeers}
												onclick={() => void handleLeavePact(pact.id)}
											>
												Leave
											</button>
										</div>
									</div>

									<div class="os-acc-member-list">
										{#each pact.members as member}
											{@const pct = Math.min(100, Math.round((member.weeklyDaysHit / Math.max(1, member.goalDays)) * 100))}
											<div class="os-acc-member-row">
												<div class="os-acc-member-head">
													<span>{member.alias}{member.isSelf ? ' (you)' : ''}</span>
													<span>{member.weeklyDaysHit}/{member.goalDays}d · {member.calibrationScore} cal</span>
												</div>
												<div class="os-acc-progress-track">
													<span style={`width:${pct}%`}></span>
												</div>
											</div>
										{/each}
									</div>
								</article>
							{/each}
						</div>
					{:else if summary}
						<p class="ap-row-sub">No active Study Pacts yet. Create one or join with a friend's code.</p>
					{/if}
				</section>
			{/if}
		{/if}
	</div>
</dialog>

<style>
	dialog.os-dialog.os-apple-sheet.os-acc-dialog {
		width: min(31rem, calc(100dvw - 1.5rem));
		max-width: calc(100dvw - 1.5rem);
	}

	.os-acc-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 0.75rem;
		padding: 1.15rem 1.45rem 0.65rem;
	}

	.os-acc-head h2 {
		margin: 0 0 0.2rem;
		font-size: 1.15rem;
		font-weight: 600;
		letter-spacing: -0.02em;
	}

	.os-acc-tabs {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.25rem;
		margin: 0 1.45rem 0.75rem;
		padding: 0.2rem;
		border-radius: 999px;
		background: var(--ap-seg-track);
	}

	.os-acc-tab {
		border: 0;
		border-radius: 999px;
		padding: 0.38rem 0.75rem;
		font: inherit;
		font-size: 0.8rem;
		font-weight: 550;
		background: transparent;
		color: var(--ap-ink-secondary);
		cursor: pointer;
	}

	.os-acc-tab[aria-selected='true'] {
		background: var(--ap-seg-active);
		color: var(--ap-ink);
		box-shadow: var(--ap-seg-shadow);
	}

	.os-acc-body {
		padding-top: 0.1rem;
	}

	.os-acc-shield-card,
	.os-acc-section,
	.os-acc-pact-card,
	.os-acc-auth-prompt {
		display: grid;
		gap: 0.6rem;
		padding: 0.8rem 0.9rem;
		border-radius: 14px;
		background: var(--ap-surface-card);
		border: 1px solid var(--ap-border-subtle);
	}

	.os-acc-shield-head,
	.os-acc-row-between {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.65rem;
	}

	.os-acc-shield-pips {
		display: flex;
		gap: 0.25rem;
	}

	.os-acc-pip {
		opacity: 0.28;
		font-size: 1rem;
	}

	.os-acc-pip.is-active {
		opacity: 1;
	}

	.os-acc-progress-track {
		height: 6px;
		border-radius: 999px;
		background: var(--ap-seg-track);
		overflow: hidden;
	}

	.os-acc-progress-track span {
		display: block;
		height: 100%;
		border-radius: 999px;
		background: linear-gradient(90deg, var(--ap-accent, #0a84ff), var(--cr-good, #34d399));
	}

	.os-acc-form {
		display: grid;
		gap: 0.85rem;
	}

	.os-acc-field {
		display: grid;
		gap: 0.3rem;
		font-size: 0.8rem;
		font-weight: 500;
	}

	.os-acc-stepper {
		display: flex;
		align-items: center;
		gap: 0.75rem;
	}

	.os-acc-stepper input[type='range'] {
		flex: 1 1 auto;
		accent-color: var(--ap-accent, #0a84ff);
	}

	.os-acc-stepper strong {
		min-width: 6.5rem;
		text-align: right;
		font-size: 0.78rem;
		font-variant-numeric: tabular-nums;
	}

	.os-acc-toggle {
		display: flex;
		align-items: flex-start;
		gap: 0.6rem;
		padding: 0.65rem 0.75rem;
		border-radius: 12px;
		background: var(--ap-surface-nested);
		border: 1px solid var(--ap-border-hairline);
		cursor: pointer;
		font-size: 0.82rem;
	}

	.os-acc-intention {
		display: grid;
		gap: 0.4rem;
		font-size: 0.8rem;
	}

	.os-acc-intention-grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.45rem;
	}

	.os-acc-input {
		width: 100%;
		min-width: 0;
		padding: 0.44rem 0.65rem;
		border-radius: 10px;
		border: 1px solid var(--ap-border);
		background: var(--ap-surface-nested);
		color: var(--ap-ink);
		font: inherit;
		font-size: 0.8rem;
	}

	.os-acc-alias-row {
		display: flex;
		gap: 0.45rem;
		align-items: center;
	}

	.os-acc-switch {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		font-size: 0.78rem;
		font-weight: 550;
		cursor: pointer;
	}

	.os-acc-percentiles {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 0.45rem;
	}

	.os-acc-pct-item {
		padding: 0.5rem 0.6rem;
		border-radius: 10px;
		background: var(--ap-surface-nested);
		border: 1px solid var(--ap-border-hairline);
		display: grid;
		gap: 0.15rem;
		font-size: 0.74rem;
	}

	.os-acc-pct-item span {
		color: var(--ap-ink-secondary);
	}

	.os-acc-pact-forms,
	.os-acc-pact-list,
	.os-acc-member-list {
		display: grid;
		gap: 0.5rem;
	}

	.os-acc-pact-actions {
		display: flex;
		gap: 0.35rem;
	}

	.os-acc-member-row {
		display: grid;
		gap: 0.2rem;
	}

	.os-acc-member-head {
		display: flex;
		justify-content: space-between;
		font-size: 0.74rem;
		color: var(--ap-ink-secondary);
	}

	@media (max-width: 600px) {
		.os-acc-intention-grid,
		.os-acc-percentiles {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
