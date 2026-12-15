<script lang="ts">
	import type { OAuthProvider } from '$lib/sync/d1Sync';
	import { notionStore } from '$lib/stores/notion.svelte';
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
	let confirmDeleteOpen = $state(false);
	let seenRevision = syncStore.revision;
	let notionPickerOpen = $state(false);
	let notionTargetMode = $state<'create_in_page' | 'existing_database'>('create_in_page');
	let notionSelectedId = $state('');
	let notionNewDbTitle = $state('Prepin Study Notes');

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
			confirmDeleteOpen = false;
			sheet.resetOnOpen(dialogEl);
			void studyStore.ensureLoaded();
			void syncStore.ensureUserLoaded().then(() => notionStore.refreshStatus());
			if (notionStore.needsTargetSetup) {
				notionPickerOpen = true;
				void notionStore.loadTargets();
			}
			dialogEl.showModal();
		} else if (!open && dialogEl.open && !sheet.isClosing) {
			void sheet.close(dialogEl);
		}
	});

	$effect(() => {
		if (!notionPickerOpen) return;
		const list = notionTargetMode === 'create_in_page' ? notionStore.pages : notionStore.databases;
		if (list.length > 0 && !list.some((item) => item.id === notionSelectedId)) {
			notionSelectedId = list[0].id;
		} else if (list.length === 0) {
			notionSelectedId = '';
		}
	});

	async function openNotionTargetPicker() {
		notionPickerOpen = !notionPickerOpen;
		if (notionPickerOpen) {
			await notionStore.loadTargets();
		}
	}

	async function saveNotionDestination() {
		if (!notionSelectedId) return;
		const ok = await notionStore.setTarget({
			mode: notionTargetMode,
			id: notionSelectedId,
			title: notionTargetMode === 'create_in_page' ? notionNewDbTitle.trim() || 'Prepin Study Notes' : undefined
		});
		if (ok) {
			notionPickerOpen = false;
		}
	}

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
		confirmDeleteOpen = false;
		await syncStore.disconnect();
	}

	async function deleteCloudAccount() {
		authMsg = '';
		authIsError = false;
		const ok = await syncStore.deleteCloudAccount();
		if (ok) {
			confirmDeleteOpen = false;
		} else {
			authIsError = true;
		}
	}

	const cloudFeedbackMsg = $derived(authMsg || syncStore.statusMessage);
</script>

<dialog
	bind:this={dialogEl}
	class="os-dialog os-apple-sheet os-sheet-card os-cloud-card"
	data-theme={roadmapStore.resolvedTheme}
	closedby="any"
	aria-labelledby="os-backup-dialog-title"
	oncancel={(e) => sheet.onCancel(e, dialogEl)}
	onclose={handleCloseEvent}
	onpointerdown={(e) => sheet.onPointerDown(e, dialogEl)}
	onpointerup={(e) => sheet.onPointerUp(e, dialogEl)}
>
	<div class="ap-hero-stage">
		<div
			class="ap-hero-sky"
			class:ap-hero-sky--signedin={Boolean(syncStore.user)}
			aria-hidden="true"
		>
			{#if syncStore.user}
				<div class="ap-lock-medallion">
					{#if syncStore.user.avatar_url}
						<img
							src={syncStore.user.avatar_url}
							alt=""
							width="60"
							height="60"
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
				</div>
			{/if}
		</div>
	</div>

	<div class="ap-sheet-card-body">
		{#if syncStore.user}
			<div class="ap-editorial-head">
				<h2 id="os-backup-dialog-title">
					{syncStore.user.name || (syncStore.user.provider === 'google' ? syncStore.user.login : `@${syncStore.user.login}`)}
				</h2>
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
					<div class="ap-override-row">
						<div>
							<div class="ap-row-title">Delete Cloud Account</div>
							<div class="ap-row-sub">Permanently erase cloud sync &amp; account data</div>
						</div>
						{#if confirmDeleteOpen}
							<div class="ap-delete-confirm">
								<button
									type="button"
									class="ap-btn ap-btn--subtle"
									disabled={syncStore.syncing}
									onclick={() => (confirmDeleteOpen = false)}
								>
									Cancel
								</button>
								<button
									type="button"
									class="ap-btn ap-btn--danger"
									disabled={syncStore.syncing}
									onclick={deleteCloudAccount}
								>
									Confirm
								</button>
							</div>
						{:else}
							<button
								type="button"
								class="ap-btn ap-btn--danger-ghost"
								disabled={syncStore.syncing}
								onclick={() => (confirmDeleteOpen = true)}
							>
								Delete
							</button>
						{/if}
					</div>
				</div>
			</details>

			{#if notionStore.configured || notionStore.connected}
				<div class="ap-notion-section">
					<div class="ap-notion-head">
						<div class="ap-notion-brand">
							<span class="ap-notion-mark" aria-hidden="true">N</span>
							<div>
								<div class="ap-row-title">
									{notionStore.connected
										? `Notion · ${notionStore.connection?.workspaceName || 'Connected'}`
										: 'Notion Notes Sync'}
								</div>
								<div class="ap-row-sub">
									{#if notionStore.connected}
										{#if notionStore.connection?.targetDatabaseId}
											{notionStore.connection.targetDatabaseTitle || 'Prepin Study Notes'}
											· {formatSyncStatus(notionStore.connection.lastSyncAt, notionStore.syncing)}
										{:else}
											Choose a page or database to start two-way sync
										{/if}
									{:else}
										Two-way Markdown sync between Prepin Notes and Notion
									{/if}
								</div>
							</div>
						</div>
						{#if !notionStore.connected}
							<button
								type="button"
								class="ap-btn ap-btn--subtle"
								disabled={notionStore.loadingStatus}
								onclick={() => notionStore.connect()}
							>
								Connect
							</button>
						{/if}
					</div>

					{#if notionStore.connected}
						<div class="ap-notion-actions">
							{#if notionStore.connection?.targetDatabaseId}
								<button
									type="button"
									class="ap-btn ap-btn--primary"
									disabled={notionStore.syncing || syncStore.syncing}
									onclick={() => notionStore.syncNow()}
								>
									{notionStore.syncing ? 'Syncing…' : 'Sync Notion'}
								</button>
							{/if}
							<button
								type="button"
								class="ap-btn ap-btn--subtle"
								disabled={notionStore.syncing}
								onclick={openNotionTargetPicker}
							>
								{notionStore.connection?.targetDatabaseId ? 'Destination' : 'Choose Destination'}
							</button>
							<button
								type="button"
								class="ap-btn ap-btn--ghost"
								disabled={notionStore.syncing}
								onclick={() => notionStore.disconnect()}
							>
								Disconnect
							</button>
						</div>

						{#if notionPickerOpen}
							<div class="ap-notion-picker">
								<div class="ap-notion-mode-tabs" role="tablist" aria-label="Notion target type">
									<button
										type="button"
										role="tab"
										aria-selected={notionTargetMode === 'create_in_page'}
										class="ap-notion-tab"
										class:is-active={notionTargetMode === 'create_in_page'}
										onclick={() => (notionTargetMode = 'create_in_page')}
									>
										Create in Page
									</button>
									<button
										type="button"
										role="tab"
										aria-selected={notionTargetMode === 'existing_database'}
										class="ap-notion-tab"
										class:is-active={notionTargetMode === 'existing_database'}
										onclick={() => (notionTargetMode = 'existing_database')}
									>
										Existing Database
									</button>
								</div>

								{#if notionStore.loadingTargets}
									<p class="ap-row-sub">Loading shared Notion pages & databases…</p>
								{:else}
									{@const options =
										notionTargetMode === 'create_in_page'
											? notionStore.pages
											: notionStore.databases}
									{#if options.length === 0}
										<p class="ap-row-sub">
											No shared {notionTargetMode === 'create_in_page' ? 'pages' : 'databases'} found.
											In Notion, open a page → <strong>•••</strong> → <strong>Connections</strong> → add Prepin, then refresh.
										</p>
									{:else}
										<label class="ap-notion-field">
											<span>
												{notionTargetMode === 'create_in_page'
													? 'Parent Notion Page'
													: 'Notion Database'}
											</span>
											<select bind:value={notionSelectedId} class="ap-notion-select">
												{#each options as item (item.id)}
													<option value={item.id}>
														{item.icon ? `${item.icon} ` : ''}{item.title}
													</option>
												{/each}
											</select>
										</label>

										{#if notionTargetMode === 'create_in_page'}
											<label class="ap-notion-field">
												<span>New Database Name</span>
												<input
													type="text"
													maxlength="100"
													class="ap-notion-input"
													bind:value={notionNewDbTitle}
													placeholder="Prepin Study Notes"
												/>
											</label>
										{/if}
									{/if}

									<div class="ap-notion-picker-foot">
										<button
											type="button"
											class="ap-btn ap-btn--subtle"
											disabled={notionStore.loadingTargets}
											onclick={() => notionStore.loadTargets()}
										>
											Refresh
										</button>
										<button
											type="button"
											class="ap-btn ap-btn--primary"
											disabled={!notionSelectedId || notionStore.savingTarget}
											onclick={saveNotionDestination}
										>
											{notionStore.savingTarget
												? 'Saving…'
												: notionTargetMode === 'create_in_page'
													? 'Create & Link DB'
													: 'Use Database'}
										</button>
									</div>
								{/if}
							</div>
						{/if}
					{/if}

					{#if notionStore.errorMessage || notionStore.statusMessage}
						<div
							class="ap-feedback"
							class:ap-feedback--error={Boolean(notionStore.errorMessage)}
							role="status"
							aria-live="polite"
						>
							{notionStore.errorMessage || notionStore.statusMessage}
						</div>
					{/if}
				</div>
			{/if}
		{:else}
			<div class="ap-editorial-head">
				<h2 id="os-backup-dialog-title">Cloud Backup</h2>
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

			<p class="ap-legal-note">
				By continuing, you agree to our <a href="/terms">Terms of Service</a> and{' '}
				<a href="/privacy">Privacy Policy</a>.
			</p>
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
	.ap-hero-sky {
		background-image: url('/assets/cloud-hero/cloud-hero-dark-2x.jpg');
		background-image: image-set(
			url('/assets/cloud-hero/cloud-hero-dark-1x.webp') type('image/webp') 1x,
			url('/assets/cloud-hero/cloud-hero-dark-2x.webp') type('image/webp') 2x,
			url('/assets/cloud-hero/cloud-hero-dark-1x.jpg') type('image/jpeg') 1x,
			url('/assets/cloud-hero/cloud-hero-dark-2x.jpg') type('image/jpeg') 2x
		);
	}

	.ap-hero-sky--signedin {
		background-image: url('/assets/cloud-hero/cloud-hero-dark-signedin-2x.jpg');
		background-image: image-set(
			url('/assets/cloud-hero/cloud-hero-dark-signedin-1x.webp') type('image/webp') 1x,
			url('/assets/cloud-hero/cloud-hero-dark-signedin-2x.webp') type('image/webp') 2x,
			url('/assets/cloud-hero/cloud-hero-dark-signedin-1x.jpg') type('image/jpeg') 1x,
			url('/assets/cloud-hero/cloud-hero-dark-signedin-2x.jpg') type('image/jpeg') 2x
		);
	}

	dialog.os-cloud-card[data-theme='light'] .ap-hero-sky {
		background-image: url('/assets/cloud-hero/cloud-hero-light-2x.jpg');
		background-image: image-set(
			url('/assets/cloud-hero/cloud-hero-light-1x.webp') type('image/webp') 1x,
			url('/assets/cloud-hero/cloud-hero-light-2x.webp') type('image/webp') 2x,
			url('/assets/cloud-hero/cloud-hero-light-1x.jpg') type('image/jpeg') 1x,
			url('/assets/cloud-hero/cloud-hero-light-2x.jpg') type('image/jpeg') 2x
		);
	}

	dialog.os-cloud-card[data-theme='light'] .ap-hero-sky--signedin {
		background-image: url('/assets/cloud-hero/cloud-hero-light-signedin-2x.jpg');
		background-image: image-set(
			url('/assets/cloud-hero/cloud-hero-light-signedin-1x.webp') type('image/webp') 1x,
			url('/assets/cloud-hero/cloud-hero-light-signedin-2x.webp') type('image/webp') 2x,
			url('/assets/cloud-hero/cloud-hero-light-signedin-1x.jpg') type('image/jpeg') 1x,
			url('/assets/cloud-hero/cloud-hero-light-signedin-2x.jpg') type('image/jpeg') 2x
		);
	}

	.ap-lock-medallion {
		position: absolute;
		left: 50%;
		top: 50%;
		transform: translate(-50%, -50%);
		width: 4rem;
		height: 4rem;
		border-radius: 999px;
		background: var(--ap-medallion-bg);
		border: 1.5px solid var(--ap-medallion-border);
		color: var(--ap-medallion-ink);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		box-shadow:
			0 8px 22px rgba(0, 0, 0, 0.28),
			inset 0 1px 0 rgba(255, 255, 255, 0.16);
	}

	.ap-hero-avatar {
		width: calc(100% - 4px);
		height: calc(100% - 4px);
		border-radius: 999px;
		object-fit: cover;
	}

	.ap-hero-initial {
		font-size: 1.35rem;
		font-weight: 650;
	}

	.ap-medallion-dot {
		position: absolute;
		right: 1px;
		bottom: 1px;
		width: 13px;
		height: 13px;
		border-radius: 999px;
		background: #30d158;
		border: 2px solid var(--ap-avatar-ring);
	}

	.ap-medallion-dot--busy {
		background: var(--ap-accent, #0a84ff);
		animation: ap-pulse 1.2s ease-in-out infinite;
	}

	@keyframes ap-pulse {
		0%, 100% { opacity: 1; }
		50% { opacity: 0.4; }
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

	.ap-legal-note {
		margin: 0;
		font-size: 0.74rem;
		line-height: 1.45;
		text-align: center;
		color: var(--ap-ink-tertiary);
	}

	.ap-legal-note a {
		color: var(--ap-ink-secondary);
		text-decoration: underline;
		text-underline-offset: 2px;
	}

	.ap-delete-confirm {
		display: flex;
		gap: 0.35rem;
		align-items: center;
	}

	.ap-btn--danger-ghost {
		background: transparent;
		border-color: var(--ap-error-border);
		color: var(--ap-error-ink);
	}

	.ap-btn--danger-ghost:hover:not(:disabled) {
		background: var(--ap-error-bg);
	}

	.ap-btn--danger {
		background: #cf222e;
		border-color: rgba(248, 81, 73, 0.45);
		color: #ffffff;
		font-weight: 600;
	}

	.ap-btn--danger:hover:not(:disabled) {
		background: #e5484d;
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

	.ap-spin {
		animation: ap-spin-anim 0.9s linear infinite;
	}

	.ap-notion-section {
		border-top: 1px solid var(--ap-border-hairline);
		padding-top: 0.75rem;
		display: grid;
		gap: 0.6rem;
	}

	.ap-notion-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.65rem;
	}

	.ap-notion-brand {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		min-width: 0;
	}

	.ap-notion-mark {
		width: 1.85rem;
		height: 1.85rem;
		border-radius: 8px;
		background: var(--ap-surface-nested);
		border: 1px solid var(--ap-border);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		font-weight: 750;
		font-size: 0.85rem;
		flex-shrink: 0;
	}

	.ap-notion-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.45rem;
	}

	.ap-notion-picker {
		display: grid;
		gap: 0.6rem;
		padding: 0.7rem 0.75rem;
		border-radius: 12px;
		background: var(--ap-surface-nested);
		border: 1px solid var(--ap-border-hairline);
	}

	.ap-notion-mode-tabs {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.25rem;
		padding: 0.2rem;
		border-radius: 9px;
		background: var(--ap-seg-track);
	}

	.ap-notion-tab {
		border: 0;
		background: transparent;
		color: var(--ap-ink-secondary);
		font: inherit;
		font-size: 0.74rem;
		font-weight: 550;
		padding: 0.34rem 0.5rem;
		border-radius: 7px;
		cursor: pointer;
	}

	.ap-notion-tab.is-active {
		background: var(--ap-seg-active);
		color: var(--ap-ink);
		box-shadow: var(--ap-seg-shadow);
	}

	.ap-notion-field {
		display: grid;
		gap: 0.3rem;
		font-size: 0.73rem;
		color: var(--ap-ink-secondary);
	}

	.ap-notion-select,
	.ap-notion-input {
		width: 100%;
		padding: 0.42rem 0.58rem;
		border-radius: 8px;
		border: 1px solid var(--ap-border);
		background: var(--ap-surface);
		color: var(--ap-ink);
		font: inherit;
		font-size: 0.8rem;
		box-sizing: border-box;
	}

	.ap-notion-picker-foot {
		display: flex;
		justify-content: flex-end;
		gap: 0.45rem;
	}

	@keyframes ap-spin-anim {
		to { transform: rotate(360deg); }
	}
</style>
