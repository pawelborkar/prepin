import { identifyUser, resetAnalyticsUser, trackEvent } from '$lib/analytics/posthog';
import { studyStore } from '$lib/stores/study.svelte';
import {
	buildOAuthStartUrl,
	clearLegacyGistStorage,
	consumeAuthCallbackQuery,
	deleteD1Account,
	exchangeTauriAuthTicket,
	fetchAuthSession,
	getD1LastSyncAt,
	getD1SyncSeq,
	hasPendingD1Changes,
	logoutD1Session,
	markKvChanged,
	parseDeepLinkAuthUrl,
	readLegacyGitHubToken,
	signInWithGitHubToken,
	SyncAuthError,
	syncWithD1,
	type OAuthProvider,
	type OAuthProvidersStatus,
	type SyncUser
} from '$lib/sync/d1Sync';
import { isTauriRuntime } from '$lib/sync/http';

const DEBOUNCE_SYNC_MS = 1_500;
const FOCUS_PULL_COOLDOWN_MS = 4_000;

class SyncStore {
	user = $state<SyncUser | null>(null);
	providers = $state<OAuthProvidersStatus>({ google: false, github: false });
	serverSeq = $state(0);
	lastSyncedAt = $state<number | null>(null);
	syncing = $state(false);
	statusMessage = $state('');
	toastMessage = $state<string | null>(null);
	toastError = $state(false);
	revision = $state(0);

	private initialized = false;
	private dirty = false;
	private lastFocusPullAt = 0;
	private handledTickets = new Set<string>();
	private debounceTimer: ReturnType<typeof setTimeout> | null = null;
	private toastTimer: ReturnType<typeof setTimeout> | null = null;
	private inFlightPromise: Promise<{
		serverSeq: number;
		counts: { notes: number; cards: number; revlogs: number };
	} | null> | null = null;

	private signOutListeners = new Set<() => void>();

	onSignOut(listener: () => void): () => void {
		this.signOutListeners.add(listener);
		return () => this.signOutListeners.delete(listener);
	}

	get hasAnyOAuthProvider(): boolean {
		return this.providers.google || this.providers.github;
	}

	showToast(message: string, isError = false): void {
		this.toastMessage = message;
		this.toastError = isError;
		if (this.toastTimer) clearTimeout(this.toastTimer);
		this.toastTimer = setTimeout(() => {
			this.toastMessage = null;
			this.toastError = false;
		}, 6000);
	}

	dismissToast(): void {
		if (this.toastTimer) clearTimeout(this.toastTimer);
		this.toastMessage = null;
		this.toastError = false;
	}

	private emitRestoredEvent(): void {
		if (typeof window === 'undefined') return;
		window.dispatchEvent(new CustomEvent('os:sync-restored'));
	}

	private syncUserIdentity(user: SyncUser | null): void {
		if (!user) return;
		identifyUser(user.id, {
			auth_provider: user.provider,
			runtime: isTauriRuntime() ? 'tauri' : 'web',
			enrolled_cards_count: studyStore.enrolledCount,
			due_cards_count: studyStore.dueCount,
			notes_count: studyStore.noteCount
		});
	}

	async init(): Promise<void> {
		if (typeof window === 'undefined' || this.initialized) return;
		this.initialized = true;

		studyStore.onMutation(() => this.scheduleSync());

		const authNotice = consumeAuthCallbackQuery();
		if (authNotice?.status === 'error') {
			this.statusMessage = authNotice.message;
			this.showToast(authNotice.message, true);
			trackEvent('auth_login_failed', {
				provider: 'unknown',
				runtime: 'web',
				error: authNotice.message
			});
		}

		if (isTauriRuntime()) {
			void this.setupTauriDeepLinks();
		}

		let session = await fetchAuthSession();
		if (session.providers) {
			this.providers = session.providers;
		}

		// Seamless upgrade for browsers that previously held a GitHub token in localStorage
		if (!session.authenticated) {
			const legacyToken = readLegacyGitHubToken();
			if (legacyToken) {
				try {
					const upgraded = await signInWithGitHubToken(legacyToken);
					clearLegacyGistStorage();
					session = {
						...session,
						authenticated: true,
						user: upgraded.user,
						syncSeq: upgraded.syncSeq
					};
				} catch {
					// Ignore if legacy token is invalid/revoked
				}
			}
		}

		if (!session.authenticated || !session.user) {
			this.user = null;
			return;
		}

		this.user = session.user;
		this.syncUserIdentity(session.user);
		this.lastSyncedAt = getD1LastSyncAt();
		const localSeq = getD1SyncSeq();
		this.serverSeq = Math.max(localSeq, session.syncSeq);

		const needsSync =
			authNotice?.status === 'ok' ||
			localSeq === 0 ||
			session.syncSeq > localSeq ||
			hasPendingD1Changes();

		let syncCounts: { notes: number; cards: number; revlogs: number } | null = null;
		if (needsSync && navigator.onLine !== false) {
			this.lastFocusPullAt = Date.now();
			const res = await this.syncNow('merge', { quiet: true, trigger: 'init' });
			if (res) syncCounts = res.counts;
		}

		if (authNotice?.status === 'ok') {
			const label =
				session.user.name ||
				(session.user.provider === 'google' ? session.user.login : `@${session.user.login}`);
			const providerLabel = authNotice.provider === 'google' ? 'Google' : 'GitHub';
			const summary = syncCounts
				? ` · Synced ${syncCounts.notes} notes and ${syncCounts.cards} flashcards.`
				: '.';
			const msg = `Signed in with ${providerLabel} as ${label}${summary}`;
			this.statusMessage = msg;
			this.showToast(msg, false);
			trackEvent('auth_login_completed', {
				provider: authNotice.provider ?? session.user.provider,
				runtime: 'web',
				notes_count: syncCounts?.notes ?? studyStore.noteCount,
				cards_count: syncCounts?.cards ?? studyStore.enrolledCount
			});
		}
	}

	private async setupTauriDeepLinks(): Promise<void> {
		try {
			const { getCurrent, onOpenUrl } = await import('@tauri-apps/plugin-deep-link');
			const initialUrls = await getCurrent().catch(() => null);
			if (initialUrls) {
				for (const url of initialUrls) {
					await this.handleDeepLinkUrl(url);
				}
			}
			await onOpenUrl((urls) => {
				for (const url of urls) {
					void this.handleDeepLinkUrl(url);
				}
			});
		} catch {
			// Ignore when deep-link plugin is unavailable
		}
	}

	private async handleDeepLinkUrl(rawUrl: string): Promise<void> {
		const parsed = parseDeepLinkAuthUrl(rawUrl);
		if (!parsed) return;

		if (parsed.status === 'error') {
			this.statusMessage = parsed.message;
			this.showToast(parsed.message, true);
			trackEvent('auth_login_failed', {
				provider: 'unknown',
				runtime: 'tauri',
				error: parsed.message
			});
			return;
		}

		if (this.handledTickets.has(parsed.ticket)) return;
		this.handledTickets.add(parsed.ticket);

		this.syncing = true;
		this.statusMessage = 'Completing sign-in…';
		try {
			const res = await exchangeTauriAuthTicket(parsed.ticket);
			this.user = res.user;
			this.syncUserIdentity(res.user);
			this.serverSeq = Math.max(getD1SyncSeq(), res.syncSeq);
			const syncRes = await this.runSyncInternal('merge', true);
			const label =
				res.user.name ||
				(parsed.provider === 'google' ? res.user.login : `@${res.user.login}`);
			const providerLabel = parsed.provider === 'google' ? 'Google' : 'GitHub';
			const summary = syncRes
				? ` · Synced ${syncRes.counts.notes} notes and ${syncRes.counts.cards} flashcards.`
				: '.';
			const msg = `Signed in with ${providerLabel} as ${label}${summary}`;
			this.statusMessage = msg;
			this.showToast(msg, false);
			trackEvent('auth_login_completed', {
				provider: parsed.provider ?? res.user.provider,
				runtime: 'tauri',
				notes_count: syncRes?.counts.notes ?? studyStore.noteCount,
				cards_count: syncRes?.counts.cards ?? studyStore.enrolledCount
			});
		} catch (err) {
			const msg = err instanceof Error ? err.message : 'Sign-in failed.';
			this.statusMessage = msg;
			this.showToast(msg, true);
			trackEvent('auth_login_failed', {
				provider: parsed.provider ?? 'unknown',
				runtime: 'tauri',
				error: msg
			});
		} finally {
			this.syncing = false;
		}
	}

	startOAuth(provider: OAuthProvider): void {
		if (typeof window === 'undefined') return;
		const returnTo = `${window.location.pathname}${window.location.search}${window.location.hash}`;
		const runtime = isTauriRuntime() ? 'tauri' : 'web';
		trackEvent('auth_login_started', { provider, runtime });
		if (isTauriRuntime()) {
			void (async () => {
				try {
					const authUrl = buildOAuthStartUrl(provider, returnTo, { platform: 'tauri' });
					const { openUrl } = await import('@tauri-apps/plugin-opener');
					await openUrl(authUrl);
				} catch (err) {
					const msg = err instanceof Error ? err.message : 'Unable to open browser for sign-in.';
					this.statusMessage = msg;
					this.showToast(msg, true);
					trackEvent('auth_login_failed', { provider, runtime: 'tauri', error: msg });
				}
			})();
			return;
		}
		window.location.assign(buildOAuthStartUrl(provider, returnTo));
	}

	async connectWithToken(rawToken: string): Promise<void> {
		const trimmed = rawToken.trim();
		if (!trimmed) {
			this.statusMessage = 'Paste a GitHub Personal Access Token to verify your account.';
			return;
		}
		this.syncing = true;
		this.statusMessage = 'Verifying GitHub account…';
		try {
			const res = await signInWithGitHubToken(trimmed);
			clearLegacyGistStorage();
			this.user = res.user;
			this.syncUserIdentity(res.user);
			this.serverSeq = Math.max(getD1SyncSeq(), res.syncSeq);
			this.statusMessage = `Signed in as @${res.user.login}. Syncing…`;
			await this.runSyncInternal('merge', false, 'init');
			trackEvent('auth_login_completed', {
				provider: 'github',
				runtime: isTauriRuntime() ? 'tauri' : 'web',
				method: 'pat'
			});
		} catch (err) {
			const msg = err instanceof Error ? err.message : 'GitHub auth failed.';
			this.statusMessage = msg;
			trackEvent('auth_login_failed', {
				provider: 'github',
				runtime: isTauriRuntime() ? 'tauri' : 'web',
				method: 'pat',
				error: msg
			});
		} finally {
			this.syncing = false;
		}
	}

	async ensureUserLoaded(): Promise<void> {
		this.lastSyncedAt = getD1LastSyncAt();
		this.serverSeq = getD1SyncSeq();
		const session = await fetchAuthSession();
		if (session.providers) {
			this.providers = session.providers;
		}
		if (session.authenticated && session.user) {
			this.user = session.user;
			this.syncUserIdentity(session.user);
			this.serverSeq = Math.max(this.serverSeq, session.syncSeq);
		} else {
			this.user = null;
		}
	}

	markChecklistChanged(storageKey: string): void {
		if (typeof window === 'undefined') return;
		markKvChanged(storageKey);
		this.scheduleSync();
	}

	scheduleSync(): void {
		if (typeof window === 'undefined' || !this.user) return;
		this.dirty = true;
		if (this.debounceTimer) clearTimeout(this.debounceTimer);
		this.debounceTimer = setTimeout(() => {
			this.debounceTimer = null;
			if (navigator.onLine !== false) {
				void this.syncNow('merge', { quiet: true, trigger: 'auto' });
			}
		}, DEBOUNCE_SYNC_MS);
	}

	flushIfDirty(): void {
		if ((!this.dirty && !hasPendingD1Changes()) || typeof window === 'undefined') return;
		if (!this.user || navigator.onLine === false) return;
		void this.syncNow('merge', { quiet: true, trigger: 'flush' });
	}

	pullOnFocus(): void {
		if (typeof window === 'undefined' || !this.user || navigator.onLine === false) return;
		if (this.syncing || this.inFlightPromise) return;
		const now = Date.now();
		if (now - this.lastFocusPullAt < FOCUS_PULL_COOLDOWN_MS) return;
		this.lastFocusPullAt = now;
		void this.syncNow('merge', { quiet: true, trigger: 'focus' });
	}

	async syncNow(
		mode: 'merge' | 'push' | 'pull' = 'merge',
		options: { quiet?: boolean; trigger?: 'manual' | 'auto' | 'init' | 'focus' | 'flush' } = {}
	): Promise<{
		serverSeq: number;
		counts: { notes: number; cards: number; revlogs: number };
	} | null> {
		if (this.inFlightPromise) {
			if (options.quiet) return this.inFlightPromise;
			await this.inFlightPromise;
		}

		if (!this.user) {
			const session = await fetchAuthSession();
			if (session.providers) this.providers = session.providers;
			if (session.authenticated && session.user) {
				this.user = session.user;
				this.syncUserIdentity(session.user);
			} else {
				if (!options.quiet) this.statusMessage = 'Sign in with Google or GitHub first.';
				return null;
			}
		}

		if (this.debounceTimer) {
			clearTimeout(this.debounceTimer);
			this.debounceTimer = null;
		}

		this.syncing = true;
		if (!options.quiet) {
			this.statusMessage =
				mode === 'push'
					? 'Uploading to cloud…'
					: mode === 'pull'
						? 'Restoring from cloud…'
						: 'Syncing…';
		}

		const trigger = options.trigger ?? (options.quiet ? 'auto' : 'manual');
		this.inFlightPromise = this.runSyncInternal(mode, Boolean(options.quiet), trigger).finally(() => {
			this.syncing = false;
			this.inFlightPromise = null;
		});

		return this.inFlightPromise;
	}

	private async runSyncInternal(
		mode: 'merge' | 'push' | 'pull',
		quiet: boolean,
		trigger: 'manual' | 'auto' | 'init' | 'focus' | 'flush' = quiet ? 'auto' : 'manual'
	): Promise<{
		serverSeq: number;
		counts: { notes: number; cards: number; revlogs: number };
	} | null> {
		try {
			const res = await syncWithD1({ mode });
			this.serverSeq = res.serverSeq;
			this.lastSyncedAt = res.syncedAt;
			this.dirty = false;
			if (res.changed || mode === 'pull') {
				await studyStore.reload();
				this.revision += 1;
				this.emitRestoredEvent();
			}
			if (!quiet) {
				const verb = mode === 'push' ? 'Uploaded' : mode === 'pull' ? 'Restored' : 'Synced';
				this.statusMessage = `${verb} ${res.counts.notes} notes and ${res.counts.cards} flashcards.`;
			}
			if (res.changed || trigger === 'manual' || mode !== 'merge') {
				trackEvent('cloud_sync_completed', {
					mode,
					trigger,
					changed: res.changed,
					notes_count: res.counts.notes,
					cards_count: res.counts.cards,
					revlogs_count: res.counts.revlogs,
					server_seq: res.serverSeq
				});
			}
			return { serverSeq: res.serverSeq, counts: res.counts };
		} catch (err) {
			if (err instanceof SyncAuthError) {
				trackEvent('cloud_sync_failed', {
					mode,
					trigger,
					reason: 'auth_expired'
				});
				await this.disconnect(err.message, 'session_expired');
				this.showToast(err.message, true);
			} else {
				const reason = err instanceof Error ? err.message : 'Sync failed.';
				trackEvent('cloud_sync_failed', { mode, trigger, reason });
				if (!quiet) {
					this.statusMessage = reason;
				}
			}
			return null;
		}
	}

	async disconnect(
		message = 'Signed out.',
		reason: 'user_action' | 'session_expired' = 'user_action'
	): Promise<void> {
		if (this.debounceTimer) {
			clearTimeout(this.debounceTimer);
			this.debounceTimer = null;
		}
		this.dirty = false;
		if (this.user) {
			trackEvent('auth_signed_out', {
				provider: this.user.provider,
				reason
			});
		}
		clearLegacyGistStorage();
		await logoutD1Session();
		resetAnalyticsUser();
		this.user = null;
		this.serverSeq = 0;
		this.lastSyncedAt = null;
		this.statusMessage = message;
		for (const listener of this.signOutListeners) {
			try {
				listener();
			} catch {
				// Ignore listener errors
			}
		}
	}

	async deleteCloudAccount(): Promise<boolean> {
		if (this.debounceTimer) {
			clearTimeout(this.debounceTimer);
			this.debounceTimer = null;
		}
		this.syncing = true;
		this.statusMessage = 'Deleting cloud account…';
		try {
			await deleteD1Account();
			this.dirty = false;
			clearLegacyGistStorage();
			this.user = null;
			this.serverSeq = 0;
			this.lastSyncedAt = null;
			const msg = 'Cloud account and synced data deleted. Local device data kept.';
			this.statusMessage = msg;
			this.showToast(msg, false);
			for (const listener of this.signOutListeners) {
				try {
					listener();
				} catch {
					// Ignore listener errors
				}
			}
			return true;
		} catch (err) {
			const msg = err instanceof Error ? err.message : 'Unable to delete cloud account.';
			this.statusMessage = msg;
			this.showToast(msg, true);
			return false;
		} finally {
			this.syncing = false;
		}
	}
}

export const syncStore = new SyncStore();
