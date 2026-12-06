import type { NoteRecord } from '$lib/db/dexie';
import { getStudyDB } from '$lib/db/dexie';
import {
	getD1SyncSeq,
	loadTombstones,
	saveD1SyncSeq
} from './d1Sync';
import { apiFetch, isTauriRuntime, resolveApiUrl } from './http';

export interface NotionConnectionSummary {
	workspaceId: string;
	workspaceName: string;
	workspaceIcon: string;
	targetDatabaseId: string | null;
	targetDatabaseTitle: string | null;
	targetParentPageId: string | null;
	lastSyncAt: number | null;
}

export interface NotionStatusResponse {
	configured: boolean;
	connected: boolean;
	connection: NotionConnectionSummary | null;
	linksCount: number;
	linksByKey: Record<string, string>;
	migrationNeeded?: boolean;
}

export interface NotionTargetItem {
	id: string;
	title: string;
	icon: string;
	url: string;
	lastEditedTime: string;
}

export interface NotionTargetsResponse {
	databases: NotionTargetItem[];
	pages: NotionTargetItem[];
}

export interface NotionSyncPassResponse {
	pushed: number;
	pulled: number;
	archivedInNotion: number;
	deletedInPrepin: number;
	skipped: number;
	errors: Array<{ key: string; message: string }>;
	hasMore: boolean;
	remaining: number;
	totalPending: number;
	lastSyncAt: number | null;
	serverSeq: number | null;
	pulledNotes: NoteRecord[];
	deletedKeys: Array<{ key: string; deletedAt: number }>;
	linksByKey?: Record<string, string>;
	linksCount?: number;
}

export type NotionCallbackNotice =
	| { status: 'ok' }
	| { status: 'error'; message: string };

export function parseNotionCallbackUrl(href: string): {
	notice: NotionCallbackNotice | null;
	cleanedRelativeUrl: string;
} {
	const url = new URL(href);
	const ok = url.searchParams.get('notion_ok');
	const err = url.searchParams.get('notion_error');

	if (!ok && !err) {
		return {
			notice: null,
			cleanedRelativeUrl: `${url.pathname}${url.search}${url.hash}`
		};
	}

	url.searchParams.delete('notion_ok');
	url.searchParams.delete('notion_error');
	const cleanedRelativeUrl = `${url.pathname}${url.search}${url.hash}`;

	if (err) {
		return {
			notice: { status: 'error', message: err },
			cleanedRelativeUrl
		};
	}

	return {
		notice: { status: 'ok' },
		cleanedRelativeUrl
	};
}

export function consumeNotionCallbackQuery(): NotionCallbackNotice | null {
	if (typeof window === 'undefined') return null;
	const { notice, cleanedRelativeUrl } = parseNotionCallbackUrl(window.location.href);
	if (notice) {
		window.history.replaceState(window.history.state, '', cleanedRelativeUrl);
	}
	return notice;
}

export function parseDeepLinkNotionUrl(rawUrl: string): NotionCallbackNotice | null {
	let parsed: URL;
	try {
		parsed = new URL(rawUrl);
	} catch {
		return null;
	}
	if (
		parsed.protocol !== 'preppo:' ||
		parsed.hostname !== 'notion' ||
		parsed.pathname !== '/callback'
	) {
		return null;
	}
	const err = parsed.searchParams.get('notion_error');
	if (err) return { status: 'error', message: err };
	if (parsed.searchParams.get('notion_ok')) return { status: 'ok' };
	return null;
}

export async function fetchNotionStatus(): Promise<NotionStatusResponse> {
	const fallback: NotionStatusResponse = {
		configured: false,
		connected: false,
		connection: null,
		linksCount: 0,
		linksByKey: {}
	};
	try {
		const res = await apiFetch('/api/notion/status', { cache: 'no-store' });
		if (!res.ok) return fallback;
		const ct = res.headers.get('content-type') || '';
		if (!ct.includes('application/json')) return fallback;
		return (await res.json()) as NotionStatusResponse;
	} catch {
		return fallback;
	}
}

export async function requestNotionConnectUrl(returnTo: string): Promise<string> {
	if (!isTauriRuntime()) {
		const params = new URLSearchParams({ returnTo: returnTo || '/' });
		return `/api/notion/connect?${params.toString()}`;
	}

	const res = await apiFetch('/api/notion/connect-intent', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ returnTo: returnTo || '/', platform: 'tauri' })
	});
	const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
	if (!res.ok || !data.url) {
		throw new Error(data.error || `Unable to start Notion connection (${res.status}).`);
	}
	return resolveApiUrl(data.url, true);
}

export async function fetchNotionTargets(): Promise<NotionTargetsResponse> {
	const res = await apiFetch('/api/notion/targets', { cache: 'no-store' });
	const data = (await res.json().catch(() => ({}))) as Partial<NotionTargetsResponse> & {
		error?: string;
	};
	if (!res.ok) {
		throw new Error(data.error || `Failed to load Notion pages (${res.status}).`);
	}
	return {
		databases: Array.isArray(data.databases) ? data.databases : [],
		pages: Array.isArray(data.pages) ? data.pages : []
	};
}

export async function selectNotionTarget(params: {
	mode: 'create_in_page' | 'existing_database';
	id: string;
	title?: string;
}): Promise<{
	targetDatabaseId: string;
	targetDatabaseTitle: string;
	targetParentPageId: string | null;
	targetDatabaseUrl?: string;
}> {
	const res = await apiFetch('/api/notion/target', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(params)
	});
	const data = (await res.json().catch(() => ({}))) as {
		targetDatabaseId?: string;
		targetDatabaseTitle?: string;
		targetParentPageId?: string | null;
		targetDatabaseUrl?: string;
		error?: string;
	};
	if (!res.ok || !data.targetDatabaseId) {
		throw new Error(data.error || `Unable to set Notion target (${res.status}).`);
	}
	return {
		targetDatabaseId: data.targetDatabaseId,
		targetDatabaseTitle: data.targetDatabaseTitle || 'Prepin Study Notes',
		targetParentPageId: data.targetParentPageId ?? null,
		targetDatabaseUrl: data.targetDatabaseUrl
	};
}

export async function runNotionSyncPass(params: {
	titlesByKey: Record<string, string>;
	maxOps?: number;
}): Promise<NotionSyncPassResponse> {
	const res = await apiFetch('/api/notion/sync', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({
			titlesByKey: params.titlesByKey,
			maxOps: params.maxOps ?? 10
		})
	});
	const data = (await res.json().catch(() => ({}))) as Partial<NotionSyncPassResponse> & {
		error?: string;
	};
	if (!res.ok) {
		throw new Error(data.error || `Notion sync failed (${res.status}).`);
	}
	return {
		pushed: Number(data.pushed ?? 0),
		pulled: Number(data.pulled ?? 0),
		archivedInNotion: Number(data.archivedInNotion ?? 0),
		deletedInPrepin: Number(data.deletedInPrepin ?? 0),
		skipped: Number(data.skipped ?? 0),
		errors: Array.isArray(data.errors) ? data.errors : [],
		hasMore: Boolean(data.hasMore),
		remaining: Number(data.remaining ?? 0),
		totalPending: Number(data.totalPending ?? 0),
		lastSyncAt: data.lastSyncAt ?? null,
		serverSeq: data.serverSeq ?? null,
		pulledNotes: Array.isArray(data.pulledNotes) ? data.pulledNotes : [],
		deletedKeys: Array.isArray(data.deletedKeys) ? data.deletedKeys : [],
		linksByKey: data.linksByKey,
		linksCount: data.linksCount
	};
}

export async function disconnectNotionAccount(): Promise<void> {
	const res = await apiFetch('/api/notion/disconnect', { method: 'POST' });
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as { error?: string };
		throw new Error(data.error || `Unable to disconnect Notion (${res.status}).`);
	}
}

/**
 * Applies pulled/deleted notes returned from Notion sync directly into local Dexie
 * and updates the D1 sync sequence watermark so local state stays consistent.
 */
export async function applyNotionNotesToLocalDb(
	pulledNotes: NoteRecord[],
	deletedKeys: Array<{ key: string; deletedAt: number }>,
	serverSeq: number | null
): Promise<boolean> {
	let changed = false;
	const db = getStudyDB();
	if (db && (pulledNotes.length > 0 || deletedKeys.length > 0)) {
		const tombstones = loadTombstones();
		const keysToDelete: string[] = [];

		for (const n of pulledNotes) {
			delete tombstones.notes[n.key];
		}
		for (const d of deletedKeys) {
			keysToDelete.push(d.key);
			tombstones.notes[d.key] = d.deletedAt;
		}

		await db.transaction('rw', db.notes, async () => {
			if (pulledNotes.length > 0) await db.notes.bulkPut(pulledNotes);
			if (keysToDelete.length > 0) await db.notes.bulkDelete(keysToDelete);
		});

		if (typeof window !== 'undefined') {
			try {
				window.localStorage.setItem('os_d1_tombstones_v1', JSON.stringify(tombstones));
			} catch {
				// Ignore storage errors
			}
		}
		changed = true;
	}

	if (typeof serverSeq === 'number' && serverSeq > getD1SyncSeq()) {
		saveD1SyncSeq(serverSeq);
	}
	return changed;
}
