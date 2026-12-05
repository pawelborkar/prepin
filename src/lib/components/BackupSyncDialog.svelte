<script lang="ts">
	import type { OAuthProvider } from '$lib/sync/d1Sync';
	import { roadmapStore } from '$lib/stores/roadmap.svelte';
	import { studyStore } from '$lib/stores/study.svelte';
	import { syncStore } from '$lib/stores/sync.svelte';
	import { createSheetDialogController } from '$lib/utils/dialogSheet';
	import '$lib/styles/apple-sheet.css';

	interface Props {
		open: boolean;
		onClose: () => void;
		onRestored?: () => void;
	}

	let { open, onClose, onRestored }: Props = $props();

	let dialogEl: HTMLDialogElement | undefined = $state();
	let authMsg = $state('');
	let authIsError = $state(false);
	let seenRevision = syncStore.revision;

	const sheet = createSheetDialogController();

	$effect(() => {
		const rev = syncStore.revision;
		if (rev > seenRevision) {
			seenRevision = rev;
			onRestored?.();
		}
	});

	$effect(() => {
		if (!dialogEl) return;
		if (open && !dialogEl.open) {
			sheet.resetOnOpen(dialogEl);
			void studyStore.ensureLoaded();
			void syncStore.ensureUserLoaded();
			dialogEl.showModal();
		} else if (!open && dialogEl.open && !sheet.isClosing) {
			void sheet.close(dialogEl);
		}
	});

	function handleCloseEvent() {
		sheet.resetOnClose(dialogEl);
		onClose();
	}

	function formatSyncStatus(ts: number | null, syncing: boolean): string {
		if (syncing) return 'Syncing…';
		if (!ts) return 'Not synced yet';
		const diffSec = Math.round((Date.now() - ts) / 1000);
		if (diffSec < 45) return 'Synced just now';
		if (diffSec < 3600) return `Synced ${Math.floor(diffSec / 60)}m ago`;
		try {
			const formatted = new Intl.DateTimeFormat(undefined, {
				month: 'short',
				day: 'numeric',
				hour: 'numeric',
				minute: '2-digit'
			}).format(new Date(ts));
			return `Synced ${formatted}`;
		} catch {
			return `Synced ${new Date(ts).toLocaleString()}`;
		}
	}

	function handleOAuthLogin(provider: OAuthProvider) {
		authMsg = '';
		authIsError = false;
		try {
			syncStore.startOAuth(provider);
		} catch (err) {
			authIsError = true;
			authMsg = err instanceof Error ? err.message : 'Unable to start sign-in.';
		}
	}

	function userInitial(login: string, name?: string): string {
		const raw = (name || login || '?').trim();
		return raw.charAt(0).toUpperCase() || '?';
	}

	async function runSync(mode: 'merge' | 'push' | 'pull') {
		authMsg = '';
		authIsError = false;
		await syncStore.syncNow(mode);
	}

	async function signOutCloud() {
		authMsg = '';
		authIsError = false;
		await syncStore.disconnect();
	}

	const cloudFeedbackMsg = $derived(authMsg || syncStore.statusMessage);
</script>

<dialog
	bind:this={dialogEl}
	class="os-dialog os-apple-sheet os-cloud-card"
	data-theme={roadmapStore.resolvedTheme}
	closedby="any"
	aria-labelledby="os-backup-dialog-title"
	oncancel={(e) => sheet.onCancel(e, dialogEl)}
	onclose={handleCloseEvent}
	onpointerdown={(e) => sheet.onPointerDown(e, dialogEl)}
	onpointerup={(e) => sheet.onPointerUp(e, dialogEl)}
>
	<div class="ap-hero-stage">
		<div class="ap-hero-sky" aria-hidden="true">
			<svg class="ap-cloud-backdrop" viewBox="0 0 420 176" fill="none" preserveAspectRatio="xMidYMax slice">
				<path
					d="M-18 176c0-32 27-57 60-57 11 0 21 3 30 8 11-28 38-48 70-48 22 0 42 9 56 24 14-26 42-44 74-44 45 0 82 35 84 80 26 2 46 18 46 37H-18Z"
					fill="currentColor"
					opacity="0.34"
				/>
				<path
					d="M28 176c2-27 25-48 53-48 9 0 18 2 26 7 12-32 43-55 79-55 34 0 64 20 77 49 9-5 20-8 31-8 34 0 62 24 65 55H28Z"
					fill="currentColor"
					opacity="0.62"
				/>
			</svg>

			<div class="ap-float-tile ap-float-tile--left">
				<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
					<path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" />
					<polyline points="14 2 14 8 20 8" />
					<line x1="8" x2="16" y1="13" y2="13" />
					<line x1="8" x2="13" y1="17" y2="17" />
				</svg>
			</div>

			<div class="ap-float-tile ap-float-tile--right">
				<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
					<rect width="18" height="14" x="3" y="5" rx="2.5" />
					<path d="M7 10h10M7 14h6" />
				</svg>
			</div>

			<div class="ap-lock-cluster">
				<span class="ap-dash"></span>
				<div class="ap-lock-medallion">
					{#if syncStore.user}
						{#if syncStore.user.avatar_url}
							<img
								src={syncStore.user.avatar_url}
								alt=""
								width="46"
								height="46"
								class="ap-hero-avatar"
								referrerpolicy="no-referrer"
							/>
						{:else}
							<span class="ap-hero-initial">
								{userInitial(syncStore.user.login, syncStore.user.name)}
							</span>
						{/if}
						<span
							class="ap-medallion-dot"
							class:ap-medallion-dot--busy={syncStore.syncing}
						></span>
					{:else}
						<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
							<path d="M12 2a5 5 0 0 0-5 5v2.1A3.5 3.5 0 0 0 4.5 12.5v6A3.5 3.5 0 0 0 8 22h8a3.5 3.5 0 0 0 3.5-3.5v-6A3.5 3.5 0 0 0 17 9.1V7a5 5 0 0 0-5-5Zm-3 7V7a3 3 0 1 1 6 0v2H9Zm3 4.25a1.75 1.75 0 0 1 .9 3.25V18a.9.9 0 1 1-1.8 0v-1.5a1.75 1.75 0 0 1 .9-3.25Z" />
						</svg>
					{/if}
				</div>
				<span class="ap-dash"></span>
			</div>
		</div>
	</div>

	<div class="ap-cloud-body">
		{#if syncStore.user}
			<div class="ap-editorial-head">
				<h1 id="os-backup-dialog-title">
					{syncStore.user.name || (syncStore.user.provider === 'google' ? syncStore.user.login : `@${syncStore.user.login}`)}
				</h1>
				<p class="ap-editorial-copy">
					{syncStore.user.provider === 'google' ? 'Google' : 'GitHub'} · {formatSyncStatus(syncStore.lastSyncedAt, syncStore.syncing)}
				</p>
			</div>

			<div class="ap-signedin-actions">
				<button
					type="button"
					class="ap-btn ap-btn--primary ap-btn--action"
					disabled={syncStore.syncing}
					onclick={() => runSync('merge')}
				>
					<svg
						width="14"
						height="14"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="2.2"
						stroke-linecap="round"
						stroke-linejoin="round"
						class:ap-spin={syncStore.syncing}
						aria-hidden="true"
					>
						<path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
						<path d="M3 3v5h5" />
						<path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
						<path d="M16 16h5v5" />
					</svg>
					<span>{syncStore.syncing ? 'Syncing' : 'Sync Now'}</span>
				</button>
				<button
					type="button"
					class="ap-btn ap-btn--ghost ap-btn--action"
					disabled={syncStore.syncing}
					onclick={signOutCloud}
				>
					Sign Out
				</button>
			</div>

			<details class="ap-disclosure">
				<summary class="ap-disclosure-summary">
					<span>Sync Options</span>
					<svg class="ap-chevron" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
						<path d="m9 18 6-6-6-6" />
					</svg>
				</summary>
				<div class="ap-disclosure-body">
					<div class="ap-override-row">
						<div>
							<div class="ap-row-title">Replace Cloud Data</div>
							<div class="ap-row-sub">Use this device as your cloud copy</div>
						</div>
						<button
							type="button"
							class="ap-btn ap-btn--subtle"
							disabled={syncStore.syncing}
							onclick={() => runSync('push')}
						>
							Upload
						</button>
					</div>
					<div class="ap-override-row">
						<div>
							<div class="ap-row-title">Restore from Cloud</div>
							<div class="ap-row-sub">Replace this device with cloud data</div>
						</div>
						<button
							type="button"
							class="ap-btn ap-btn--subtle"
							disabled={syncStore.syncing}
							onclick={() => runSync('pull')}
						>
							Download
						</button>
					</div>
				</div>
			</details>
		{:else}
			<div class="ap-editorial-head">
				<h1 id="os-backup-dialog-title">Cloud Backup</h1>
				<p class="ap-editorial-copy">
					Your notes, flashcards, and progress stay automatically backed up and synced across every device.
				</p>
			</div>

			{#if syncStore.hasAnyOAuthProvider}
				<div class="ap-oauth-buttons">
					{#if syncStore.providers.google}
						<button
							type="button"
							class="ap-btn ap-btn--google ap-btn--auth"
							disabled={syncStore.syncing}
							onclick={() => handleOAuthLogin('google')}
						>
							<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
								<path fill="#4285F4" d="M23.52 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.46a5.52 5.52 0 0 1-2.39 3.62v3.01h3.87c2.26-2.08 3.58-5.15 3.58-8.84Z"/>
								<path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.94-2.91l-3.87-3.01c-1.07.72-2.45 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.27v3.11A12 12 0 0 0 12 24Z"/>
								<path fill="#FBBC05" d="M5.27 14.27A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.37-2.27V6.62H1.27A12 12 0 0 0 0 12c0 1.94.46 3.77 1.27 5.38l4-3.11Z"/>
								<path fill="#EA4335" d="M12 4.77c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.94 1.19 15.23 0 12 0A12 12 0 0 0 1.27 6.62l4 3.11C6.22 6.88 8.87 4.77 12 4.77Z"/>
							</svg>
							<span>Continue with Google</span>
						</button>
					{/if}
					{#if syncStore.providers.github}
						<button
							type="button"
							class="ap-btn ap-btn--github ap-btn--auth"
							disabled={syncStore.syncing}
							onclick={() => handleOAuthLogin('github')}
						>
							<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
								<path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56 0-.28-.01-1.02-.02-2-3.2.7-3.88-1.54-3.88-1.54-.52-1.33-1.28-1.69-1.28-1.69-1.05-.71.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.71 1.26 3.37.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11.1 11.1 0 0 1 5.79 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.84 1.19 3.1 0 4.42-2.69 5.4-5.25 5.68.41.36.78 1.06.78 2.14 0 1.55-.01 2.8-.01 3.18 0 .31.21.68.8.56A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
							</svg>
							<span>Continue with GitHub</span>
						</button>
					{/if}
				</div>
			{:else}
				<p class="ap-hint">Cloud sign-in is currently unavailable.</p>
			{/if}
		{/if}

		{#if cloudFeedbackMsg}
			<div
				class="ap-feedback"
				class:ap-feedback--error={authIsError}
				role="status"
				aria-live="polite"
			>
				{cloudFeedbackMsg}
			</div>
		{/if}
	</div>

	<button
		type="button"
		class="ap-close-btn ap-close-btn--floating"
		aria-label="Close"
		onclick={() => sheet.close(dialogEl)}
	>
		<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round">
			<path d="M18 6 6 18M6 6l12 12" />
		</svg>
	</button>
</dialog>

<style>
	dialog.os-dialog.os-cloud-card {
		width: min(25.5rem, calc(100vw - 1.5rem));
	}

	.ap-hero-stage {
		position: relative;
		height: 10.5rem;
		overflow: hidden;
		flex-shrink: 0;
	}

	.ap-hero-sky {
		position: relative;
		width: 100%;
		height: 100%;
		background: linear-gradient(180deg, var(--ap-sky-top) 0%, var(--ap-sky-mid) 62%, transparent 100%);
	}

	.ap-cloud-backdrop {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		color: var(--ap-cloud-fill);
		pointer-events: none;
	}

	.ap-float-tile {
		position: absolute;
		width: 2.35rem;
		height: 2.35rem;
		border-radius: 10px;
		background: var(--ap-tile-bg);
		border: 1px solid var(--ap-tile-border);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		box-shadow: 0 8px 20px rgba(0, 0, 0, 0.14);
	}

	.ap-float-tile--left {
		top: 3.1rem;
		left: 20%;
		color: var(--ap-tile-left);
		transform: rotate(-7deg);
	}

	.ap-float-tile--right {
		top: 2.2rem;
		right: 21%;
		color: var(--ap-tile-right);
		transform: rotate(7deg);
	}

	.ap-lock-cluster {
		position: absolute;
		left: 50%;
		top: 56%;
		transform: translate(-50%, -50%);
		display: inline-flex;
		align-items: center;
		gap: 0.65rem;
	}

	.ap-dash {
		width: 0.55rem;
		height: 1.5px;
		border-radius: 999px;
		background: var(--ap-dash);
	}

	.ap-lock-medallion {
		position: relative;
		width: 3.45rem;
		height: 3.45rem;
		border-radius: 999px;
		background: var(--ap-medallion-bg);
		border: 1px solid var(--ap-medallion-border);
		color: var(--ap-medallion-ink);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		box-shadow:
			0 12px 28px rgba(0, 0, 0, 0.22),
			0 2px 6px rgba(0, 0, 0, 0.12);
	}

	.ap-hero-avatar {
		width: calc(100% - 4px);
		height: calc(100% - 4px);
		border-radius: 999px;
		object-fit: cover;
	}

	.ap-hero-initial {
		font-size: 1.15rem;
		font-weight: 650;
	}

	.ap-medallion-dot {
		position: absolute;
		right: -1px;
		bottom: -1px;
		width: 12px;
		height: 12px;
		border-radius: 999px;
		background: #30d158;
		border: 2px solid var(--ap-avatar-ring);
	}

	.ap-medallion-dot--busy {
		background: #0a84ff;
		animation: ap-pulse 1.2s ease-in-out infinite;
	}

	@keyframes ap-pulse {
		0%, 100% { opacity: 1; }
		50% { opacity: 0.4; }
	}

	.ap-cloud-body {
		padding: 0.25rem 1.45rem 1.5rem;
		display: grid;
		gap: 0.95rem;
		overflow-y: auto;
	}

	.ap-editorial-head {
		display: grid;
		gap: 0.4rem;
	}

	.ap-editorial-head h1 {
		margin: 0;
		font-size: 1.42rem;
		font-weight: 600;
		letter-spacing: -0.025em;
		line-height: 1.18;
	}

	.ap-editorial-copy {
		margin: 0;
		font-size: 0.86rem;
		line-height: 1.48;
		color: var(--ap-ink-secondary);
	}

	.ap-oauth-buttons {
		display: grid;
		gap: 0.55rem;
		margin-top: 0.15rem;
	}

	.ap-signedin-actions {
		display: grid;
		grid-template-columns: 1fr auto;
		gap: 0.55rem;
	}

	.ap-hint {
		margin: 0;
		font-size: 0.8rem;
		color: var(--ap-ink-tertiary);
	}

	.ap-btn--primary {
		background: #0a84ff;
		color: #ffffff;
		font-weight: 600;
		box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.22);
	}

	.ap-btn--primary:hover:not(:disabled) {
		background: #1a8eff;
	}

	.ap-btn--action {
		min-block-size: 2.45rem;
		border-radius: 999px;
		font-size: 0.84rem;
	}

	.ap-btn--auth {
		width: 100%;
		min-block-size: 2.55rem;
		border-radius: 999px;
		font-size: 0.86rem;
		font-weight: 600;
		letter-spacing: -0.005em;
	}

	.ap-btn--google {
		background: #ffffff;
		border-color: rgba(0, 0, 0, 0.08);
		color: #1f2937;
		box-shadow: 0 4px 14px rgba(0, 0, 0, 0.24);
	}

	.ap-btn--google:hover:not(:disabled) {
		background: #f3f4f6;
	}

	.ap-btn--github {
		background: #238636;
		border-color: rgba(240, 246, 252, 0.1);
		color: #ffffff;
		box-shadow: 0 4px 14px rgba(35, 134, 54, 0.35);
	}

	.ap-btn--github:hover:not(:disabled) {
		background: #2ea043;
	}

	.ap-btn--ghost {
		background: transparent;
		border-color: var(--ap-border);
		color: var(--ap-ink-secondary);
	}

	.ap-btn--ghost:hover:not(:disabled) {
		background: var(--ap-btn-bg);
		color: var(--ap-ink);
	}

	.ap-spin {
		animation: ap-spin-anim 0.9s linear infinite;
	}

	@keyframes ap-spin-anim {
		to { transform: rotate(360deg); }
	}

	.ap-disclosure {
		border-top: 1px solid var(--ap-border-hairline);
		padding-top: 0.65rem;
	}

	.ap-disclosure-summary {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		font-size: 0.78rem;
		font-weight: 500;
		color: var(--ap-ink-secondary);
		cursor: pointer;
		list-style: none;
		user-select: none;
		border-radius: 8px;
		padding: 0.1rem 0;
	}

	.ap-disclosure-summary::-webkit-details-marker {
		display: none;
	}

	.ap-disclosure-summary:hover {
		color: var(--ap-ink);
	}

	.ap-disclosure-summary:focus-visible {
		outline: 2px solid #0a84ff;
		outline-offset: 2px;
	}

	.ap-chevron {
		transition: transform 0.18s ease;
	}

	.ap-disclosure[open] .ap-chevron {
		transform: rotate(90deg);
	}

	.ap-disclosure-body {
		display: grid;
		gap: 0.5rem;
		margin-top: 0.6rem;
	}

	.ap-override-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		padding: 0.6rem 0.75rem;
		border-radius: 11px;
		background: var(--ap-surface-nested);
		border: 1px solid var(--ap-border-hairline);
	}

	.ap-row-title {
		font-size: 0.84rem;
		font-weight: 550;
		letter-spacing: -0.012em;
		line-height: 1.25;
	}

	.ap-row-sub {
		font-size: 0.73rem;
		color: var(--ap-ink-secondary);
		line-height: 1.3;
	}

	@media (max-width: 600px) {
		dialog.os-dialog.os-cloud-card {
			width: calc(100vw - 0.85rem);
			max-height: 92dvh;
			border-radius: 20px;
		}
		.ap-cloud-body {
			padding: 0.2rem 1.1rem max(1.15rem, env(safe-area-inset-bottom, 0px));
		}
	}
</style>
