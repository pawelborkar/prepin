import { resolveNoteTitle } from '$lib/analytics/dashboard';
import { trackEvent } from '$lib/analytics/posthog';
import { safeExternalUrl } from '$lib/markdown/render';
import { studyStore } from '$lib/stores/study.svelte';
import { syncStore } from '$lib/stores/sync.svelte';
import { isTauriRuntime } from '$lib/sync/http';
import {
	applyNotionNotesToLocalDb,
	consumeNotionCallbackQuery,
	disconnectNotionAccount,
	fetchNotionStatus,
	fetchNotionTargets,
	parseDeepLinkNotionUrl,
	requestNotionConnectUrl,
	runNotionSyncPass,
	selectNotionTarget,
	type NotionConnectionSummary,
	type NotionTargetItem
} from '$lib/sync/notion';

class NotionStore {
	configured = $state(false);
	connected = $state(false);
	connection = $state<NotionConnectionSummary | null>(null);
	linksCount = $state(0);
	linksByKey = $state<Record<string, string>>({});

	loadingStatus = $state(false);
	loadingTargets = $state(false);
	syncing = $state(false);
	savingTarget = $state(false);
	statusMessage = $state('');
	errorMessage = $state('');
	needsTargetSetup = $state(false);

	databases = $state<NotionTargetItem[]>([]);
	pages = $state<NotionTargetItem[]>([]);

	private initialized = false;

	async init(): Promise<void> {
		if (typeof window === 'undefined' || this.initialized) return;
		this.initialized = true;

		syncStore.onSignOut(() => {
			this.resetState();
		});

		const notice = consumeNotionCallbackQuery();
		if (isTauriRuntime()) {
			void this.setupTauriDeepLinks();
		}

		await this.refreshStatus();

		if (notice?.status === 'ok') {
			if (!this.connection?.targetDatabaseId) {
				this.needsTargetSetup = true;
			}
			const msg = this.connection
				? `Connected Notion workspace "${this.connection.workspaceName}".`
				: 'Connected to Notion.';
			this.statusMessage = msg;
			this.errorMessage = '';
			syncStore.showToast(msg, false);
			trackEvent('notion_connected', {
				runtime: 'web',
				has_target_database: Boolean(this.connection?.targetDatabaseId)
			});
		} else if (notice?.status === 'error') {
			this.errorMessage = notice.message;
			this.statusMessage = '';
			syncStore.showToast(notice.message, true);
			trackEvent('notion_connect_failed', {
				runtime: 'web',
				error: notice.message
			});
		}
	}

	private resetState(): void {
		this.connected = false;
		this.connection = null;
		this.linksCount = 0;
		this.linksByKey = {};
		this.databases = [];
		this.pages = [];
		this.needsTargetSetup = false;
		this.statusMessage = '';
		this.errorMessage = '';
	}

	private async setupTauriDeepLinks(): Promise<void> {
		try {
			const { getCurrent, onOpenUrl } = await import('@tauri-apps/plugin-deep-link');
			const initialUrls = await getCurrent().catch(() => null);
			if (initialUrls) {
				for (const url of initialUrls) {
					await this.handleDeepLink(url);
				}
			}
			await onOpenUrl((urls) => {
				for (const url of urls) {
					void this.handleDeepLink(url);
				}
			});
		} catch {
			// Ignore when deep-link plugin is unavailable
		}
	}

	private async handleDeepLink(rawUrl: string): Promise<void> {
		const notice = parseDeepLinkNotionUrl(rawUrl);
		if (!notice) return;
		if (notice.status === 'error') {
			this.errorMessage = notice.message;
			this.statusMessage = '';
			syncStore.showToast(notice.message, true);
			trackEvent('notion_connect_failed', {
				runtime: 'tauri',
				error: notice.message
			});
			return;
		}
		await this.refreshStatus();
		if (!this.connection?.targetDatabaseId) {
			this.needsTargetSetup = true;
		}
		const msg = this.connection
			? `Connected Notion workspace "${this.connection.workspaceName}".`
			: 'Connected to Notion.';
		this.statusMessage = msg;
		this.errorMessage = '';
		syncStore.showToast(msg, false);
		trackEvent('notion_connected', {
			runtime: 'tauri',
			has_target_database: Boolean(this.connection?.targetDatabaseId)
		});
	}

	async refreshStatus(): Promise<void> {
		this.loadingStatus = true;
		try {
			const res = await fetchNotionStatus();
			this.configured = res.configured;
			this.connected = res.connected;
			this.connection = res.connection;
			this.linksCount = res.linksCount;
			this.linksByKey = res.linksByKey || {};
		} finally {
			this.loadingStatus = false;
		}
	}

	async connect(): Promise<void> {
		if (typeof window === 'undefined') return;
		this.errorMessage = '';
		this.statusMessage = '';
		if (!syncStore.user) {
			this.errorMessage = 'Sign in to Prepin first before connecting Notion.';
			return;
		}
		const returnTo = `${window.location.pathname}${window.location.search}${window.location.hash}`;
		const runtime = isTauriRuntime() ? 'tauri' : 'web';
		trackEvent('notion_connect_started', { runtime });
		try {
			const url = await requestNotionConnectUrl(returnTo);
			if (isTauriRuntime()) {
				const { openUrl } = await import('@tauri-apps/plugin-opener');
				await openUrl(url);
				return;
			}
			window.location.assign(url);
		} catch (err) {
			const message = err instanceof Error ? err.message : 'Unable to connect Notion.';
			this.errorMessage = message;
			trackEvent('notion_connect_failed', { runtime, error: message });
		}
	}

	async loadTargets(): Promise<void> {
		if (!this.connected) return;
		this.loadingTargets = true;
		this.errorMessage = '';
		try {
			const res = await fetchNotionTargets();
			this.databases = res.databases;
			this.pages = res.pages;
		} catch (err) {
			this.errorMessage = err instanceof Error ? err.message : 'Unable to load Notion pages.';
		} finally {
			this.loadingTargets = false;
		}
	}

	async setTarget(params: {
		mode: 'create_in_page' | 'existing_database';
		id: string;
		title?: string;
	}): Promise<boolean> {
		this.savingTarget = true;
		this.errorMessage = '';
		this.statusMessage = '';
		try {
			const res = await selectNotionTarget(params);
			if (this.connection) {
				this.connection = {
					...this.connection,
					targetDatabaseId: res.targetDatabaseId,
					targetDatabaseTitle: res.targetDatabaseTitle,
					targetParentPageId: res.targetParentPageId
				};
			}
			this.needsTargetSetup = false;
			this.statusMessage = `Linked Notion database "${res.targetDatabaseTitle}".`;
			trackEvent('notion_target_selected', {
				mode: params.mode
			});
			return true;
		} catch (err) {
			this.errorMessage = err instanceof Error ? err.message : 'Failed to configure Notion target.';
			return false;
		} finally {
			this.savingTarget = false;
		}
	}

	async syncNow(): Promise<{
		pushed: number;
		pulled: number;
		archivedInNotion: number;
		deletedInPrepin: number;
		errors: number;
	} | null> {
		if (this.syncing) return null;
		if (!syncStore.user) {
			this.errorMessage = 'Sign in to Prepin to sync with Notion.';
			return null;
		}
		if (!this.connected || !this.connection?.targetDatabaseId) {
			this.errorMessage = 'Connect Notion and select a target database first.';
			return null;
		}

		this.syncing = true;
		this.errorMessage = '';
		this.statusMessage = 'Syncing notes with Notion…';

		try {
			// Ensure local Dexie edits are pushed to D1 before running server-side Notion sync
			await syncStore.syncNow('merge', { quiet: true });
			await studyStore.ensureLoaded();

			const titlesByKey: Record<string, string> = {};
			for (const note of studyStore.notesByKey.values()) {
				if (!note.title?.trim()) {
					titlesByKey[note.key] = resolveNoteTitle(note);
				}
			}

			let pushed = 0;
			let pulled = 0;
			let archivedInNotion = 0;
			let deletedInPrepin = 0;
			const allErrors: Array<{ key: string; message: string }> = [];
			let localChanged = false;

			for (let pass = 0; pass < 20; pass += 1) {
				const res = await runNotionSyncPass({ titlesByKey, maxOps: 10 });
				pushed += res.pushed;
				pulled += res.pulled;
				archivedInNotion += res.archivedInNotion;
				deletedInPrepin += res.deletedInPrepin;
				allErrors.push(...res.errors);

				const applied = await applyNotionNotesToLocalDb(
					res.pulledNotes,
					res.deletedKeys,
					res.serverSeq
				);
				if (applied) localChanged = true;

				if (res.linksByKey) this.linksByKey = res.linksByKey;
				if (typeof res.linksCount === 'number') this.linksCount = res.linksCount;
				if (res.lastSyncAt && this.connection) {
					this.connection = { ...this.connection, lastSyncAt: res.lastSyncAt };
				}

				if (res.hasMore) {
					const doneSoFar = pushed + pulled + archivedInNotion + deletedInPrepin;
					this.statusMessage = `Syncing with Notion… (${doneSoFar} synced, ${res.remaining} remaining)`;
				} else {
					break;
				}

				const passOps =
					res.pushed + res.pulled + res.archivedInNotion + res.deletedInPrepin + res.skipped;
				if (passOps === 0) break;
			}

			if (localChanged) {
				await studyStore.reload();
				syncStore.revision += 1;
			}

			const parts: string[] = [];
			if (pushed > 0) parts.push(`↑${pushed} pushed`);
			if (pulled > 0) parts.push(`↓${pulled} pulled`);
			if (archivedInNotion > 0) parts.push(`${archivedInNotion} archived`);
			if (deletedInPrepin > 0) parts.push(`${deletedInPrepin} removed`);
			const summary = parts.length > 0 ? parts.join(' · ') : 'Already up to date';

			if (allErrors.length > 0) {
				this.statusMessage = `Notion sync finished (${summary}) with ${allErrors.length} error(s).`;
				this.errorMessage = allErrors[0].message;
			} else {
				this.statusMessage = `Synced with Notion · ${summary}`;
			}

			trackEvent('notion_sync_completed', {
				pushed,
				pulled,
				archived_in_notion: archivedInNotion,
				deleted_in_prepin: deletedInPrepin,
				errors_count: allErrors.length,
				links_count: this.linksCount,
				local_changed: localChanged
			});

			return {
				pushed,
				pulled,
				archivedInNotion,
				deletedInPrepin,
				errors: allErrors.length
			};
		} catch (err) {
			const message = err instanceof Error ? err.message : 'Notion sync failed.';
			this.errorMessage = message;
			this.statusMessage = '';
			trackEvent('notion_sync_failed', { error: message });
			return null;
		} finally {
			this.syncing = false;
		}
	}

	async disconnect(): Promise<void> {
		this.errorMessage = '';
		this.statusMessage = '';
		try {
			await disconnectNotionAccount();
			this.connected = false;
			this.connection = null;
			this.linksCount = 0;
			this.linksByKey = {};
			this.databases = [];
			this.pages = [];
			this.needsTargetSetup = false;
			this.statusMessage = 'Disconnected from Notion.';
			trackEvent('notion_disconnected');
		} catch (err) {
			this.errorMessage = err instanceof Error ? err.message : 'Unable to disconnect Notion.';
		}
	}

	getNotionUrlForNote(noteKey: string): string | null {
		return safeExternalUrl(this.linksByKey[noteKey]);
	}
}

export const notionStore = new NotionStore();
