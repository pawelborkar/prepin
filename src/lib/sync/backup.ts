import {
	getStudyDB,
	type NoteRecord,
	type SrsCardRecord,
	type SrsRevlogRecord
} from '$lib/db/dexie';
import {
	KEY_ITEM_TIMERS,
	KEY_TIMER_PREFS,
	mergeItemTimerMaps,
	sanitizeItemTimerPrefs
} from '$lib/focus/protocol';

export const LOCAL_STORAGE_KEYS = [
	'cr-roadmap-checks-v1',
	'cr-roadmap-activity-v1',
	KEY_ITEM_TIMERS,
	KEY_TIMER_PREFS,
	'cr-roadmap-theme-v1',
	'cr-roadmap-sidebar-v1',
	'cr-roadmap-concept-queue-v1',
	'os_gamification_v1',
	'os_vice_v1',
	'pawel_roadmap_v1',
	'auth_checklist_v1',
	'roadmap-state',
	'training_log_v3'
] as const;

export interface WorkspaceSnapshot {
	version: 2;
	exportedAt: number;
	localStorage: Record<string, unknown>;
	notes: NoteRecord[];
	cards: SrsCardRecord[];
	revlogs: SrsRevlogRecord[];
}

export function readLocalStorageSnapshot(): Record<string, unknown> {
	if (typeof window === 'undefined') return {};
	const out: Record<string, unknown> = {};
	for (const key of LOCAL_STORAGE_KEYS) {
		try {
			const raw = window.localStorage.getItem(key);
			if (raw !== null) out[key] = JSON.parse(raw);
		} catch {
			// Ignore malformed entries
		}
	}
	return out;
}

export async function exportWorkspaceSnapshot(): Promise<WorkspaceSnapshot> {
	const db = getStudyDB();
	const [notes, cards, revlogs] = db
		? await Promise.all([db.notes.toArray(), db.cards.toArray(), db.revlogs.toArray()])
		: [[], [], []];

	return {
		version: 2,
		exportedAt: Date.now(),
		localStorage: readLocalStorageSnapshot(),
		notes,
		cards,
		revlogs
	};
}

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isPlainObject(value: unknown): value is Record<string, unknown> {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
	const proto = Object.getPrototypeOf(value);
	return proto === Object.prototype || proto === null;
}

function safeCopyRecord<T>(
	target: Record<string, T>,
	source: unknown,
	guard?: (val: unknown) => val is T
): Record<string, T> {
	if (!isPlainObject(source)) return target;
	for (const [k, v] of Object.entries(source)) {
		if (FORBIDDEN_KEYS.has(k)) continue;
		if (guard && !guard(v)) continue;
		Object.defineProperty(target, k, {
			value: v,
			enumerable: true,
			writable: true,
			configurable: true
		});
	}
	return target;
}

function escapeHtml(raw: string): string {
	return raw.replace(/[&<>"']/g, (ch) => {
		const map: Record<string, string> = {
			'&': '&amp;',
			'<': '&lt;',
			'>': '&gt;',
			'"': '&quot;',
			"'": '&#39;'
		};
		return map[ch] ?? ch;
	});
}

export function isValidSnapshot(data: unknown): data is WorkspaceSnapshot {
	if (!isPlainObject(data)) return false;
	const obj = data as Partial<WorkspaceSnapshot>;
	if (
		obj.version !== 2 ||
		!Array.isArray(obj.notes) ||
		!Array.isArray(obj.cards) ||
		!Array.isArray(obj.revlogs) ||
		!isPlainObject(obj.localStorage)
	) {
		return false;
	}

	const validNotes = obj.notes.every(
		(n) =>
			isPlainObject(n) &&
			typeof n.key === 'string' &&
			n.key.length > 0 &&
			typeof n.markdown === 'string' &&
			typeof n.updatedAt === 'number' &&
			Number.isFinite(n.updatedAt)
	);
	if (!validNotes) return false;

	const validCards = obj.cards.every(
		(c) =>
			isPlainObject(c) &&
			typeof c.key === 'string' &&
			c.key.length > 0 &&
			isPlainObject(c.card) &&
			typeof c.updatedAt === 'number' &&
			Number.isFinite(c.updatedAt)
	);
	if (!validCards) return false;

	const validRevlogs = obj.revlogs.every(
		(r) =>
			isPlainObject(r) &&
			typeof r.key === 'string' &&
			r.key.length > 0 &&
			typeof r.reviewAt === 'number' &&
			Number.isFinite(r.reviewAt)
	);
	return validRevlogs;
}

/**
 * Merge an incoming snapshot with local IndexedDB and localStorage state.
 * Uses updatedAt LWW for notes & cards and union merge for completion maps.
 */
export async function mergeWorkspaceSnapshot(
	incoming: WorkspaceSnapshot,
	mode: 'merge' | 'replace' = 'merge'
): Promise<{ notes: number; cards: number; revlogs: number }> {
	const db = getStudyDB();

	// 1. Merge or replace localStorage keys
	if (typeof window !== 'undefined') {
		for (const key of LOCAL_STORAGE_KEYS) {
			if (!(key in incoming.localStorage)) continue;
			const incomingVal = incoming.localStorage[key];
			if (mode === 'replace') {
				try {
					window.localStorage.setItem(key, JSON.stringify(incomingVal));
				} catch {
					// Ignore quota errors
				}
				continue;
			}
			try {
				const existingRaw = window.localStorage.getItem(key);
				const existingVal = existingRaw ? JSON.parse(existingRaw) : null;
				const merged = mergeLocalStorageKey(key, existingVal, incomingVal);
				window.localStorage.setItem(key, JSON.stringify(merged));
			} catch {
				// Ignore
			}
		}
	}

	if (!db) return { notes: 0, cards: 0, revlogs: 0 };

	if (mode === 'replace') {
		await db.transaction('rw', db.notes, db.cards, db.revlogs, async () => {
			await Promise.all([db.notes.clear(), db.cards.clear(), db.revlogs.clear()]);
			if (incoming.notes.length) await db.notes.bulkPut(incoming.notes);
			if (incoming.cards.length) await db.cards.bulkPut(incoming.cards);
			if (incoming.revlogs.length) {
				const stripped = incoming.revlogs.map(({ id: _id, ...rest }) => rest);
				await db.revlogs.bulkAdd(stripped);
			}
		});
		return {
			notes: incoming.notes.length,
			cards: incoming.cards.length,
			revlogs: incoming.revlogs.length
		};
	}

	const [localNotes, localCards, localRevlogs] = await Promise.all([
		db.notes.toArray(),
		db.cards.toArray(),
		db.revlogs.toArray()
	]);

	const noteMap = new Map(localNotes.map((n) => [n.key, n]));
	for (const n of incoming.notes) {
		const prev = noteMap.get(n.key);
		if (!prev || (n.updatedAt ?? 0) > (prev.updatedAt ?? 0)) {
			noteMap.set(n.key, n);
		}
	}

	const cardMap = new Map(localCards.map((c) => [c.key, c]));
	for (const c of incoming.cards) {
		const prev = cardMap.get(c.key);
		if (!prev || (c.updatedAt ?? 0) > (prev.updatedAt ?? 0)) {
			cardMap.set(c.key, c);
		}
	}

	const revKeys = new Set(localRevlogs.map((r) => `${r.key}:${r.reviewAt}`));
	const newRevs: Omit<SrsRevlogRecord, 'id'>[] = [];
	for (const r of incoming.revlogs) {
		const rk = `${r.key}:${r.reviewAt}`;
		if (!revKeys.has(rk)) {
			revKeys.add(rk);
			const { id: _id, ...rest } = r;
			newRevs.push(rest);
		}
	}

	const mergedNotes = [...noteMap.values()];
	const mergedCards = [...cardMap.values()];
	await db.transaction('rw', db.notes, db.cards, db.revlogs, async () => {
		if (mergedNotes.length) await db.notes.bulkPut(mergedNotes);
		if (mergedCards.length) await db.cards.bulkPut(mergedCards);
		if (newRevs.length) await db.revlogs.bulkAdd(newRevs);
	});

	return {
		notes: mergedNotes.length,
		cards: mergedCards.length,
		revlogs: localRevlogs.length + newRevs.length
	};
}

export function mergeLocalStorageKey(key: string, localVal: unknown, remoteVal: unknown): unknown {
	if (key === KEY_ITEM_TIMERS) {
		return mergeItemTimerMaps(localVal, remoteVal);
	}
	if (key === KEY_TIMER_PREFS) {
		const l = sanitizeItemTimerPrefs(localVal);
		const r = sanitizeItemTimerPrefs(remoteVal);
		return r.updatedAt >= l.updatedAt ? r : l;
	}
	if (!isPlainObject(localVal)) return remoteVal;
	if (!isPlainObject(remoteVal)) return localVal;

	if (key === 'cr-roadmap-checks-v1') {
		const out: Record<string, boolean> = {};
		safeCopyRecord(out, localVal, (v): v is boolean => typeof v === 'boolean');
		safeCopyRecord(out, remoteVal, (v): v is boolean => typeof v === 'boolean');
		return out;
	}
	if (key === 'cr-roadmap-activity-v1') {
		const out: Record<string, string[]> = {};
		safeCopyRecord(out, localVal, (v): v is string[] => Array.isArray(v));
		for (const [date, items] of Object.entries(remoteVal)) {
			if (FORBIDDEN_KEYS.has(date) || !Array.isArray(items)) continue;
			const safeItems = items.filter((item): item is string => typeof item === 'string');
			const existing = Array.isArray(out[date]) ? out[date] : [];
			Object.defineProperty(out, date, {
				value: [...new Set([...existing, ...safeItems])],
				enumerable: true,
				writable: true,
				configurable: true
			});
		}
		return out;
	}
	if (key === 'pawel_roadmap_v1' || key === 'auth_checklist_v1') {
		const l = localVal as { checked?: unknown; open?: unknown };
		const r = remoteVal as { checked?: unknown; open?: unknown };
		const checked: Record<string, boolean> = {};
		const open: Record<string, boolean> = {};
		safeCopyRecord(checked, l.checked, (v): v is boolean => typeof v === 'boolean');
		safeCopyRecord(checked, r.checked, (v): v is boolean => typeof v === 'boolean');
		safeCopyRecord(open, l.open, (v): v is boolean => typeof v === 'boolean');
		safeCopyRecord(open, r.open, (v): v is boolean => typeof v === 'boolean');
		return { checked, open };
	}
	if (key === 'roadmap-state') {
		const out: Record<string, unknown> = {};
		safeCopyRecord(out, localVal);
		safeCopyRecord(out, remoteVal);
		return out;
	}
	if (key === 'os_gamification_v1') {
		const l = localVal as Record<string, any>;
		const r = remoteVal as Record<string, any>;

		const lContract = isPlainObject(l.contract) ? l.contract : {};
		const rContract = isPlainObject(r.contract) ? r.contract : {};
		const lContractTs = Number(lContract.updatedAt ?? 0);
		const rContractTs = Number(rContract.updatedAt ?? 0);
		const mergedContract = rContractTs >= lContractTs ? rContract : lContract;

		const lStart = typeof l.startedAtDateKey === 'string' ? l.startedAtDateKey : '';
		const rStart = typeof r.startedAtDateKey === 'string' ? r.startedAtDateKey : '';
		const validDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);
		const startedAtDateKey =
			validDate(lStart) && validDate(rStart)
				? lStart < rStart
					? lStart
					: rStart
				: validDate(lStart)
					? lStart
					: validDate(rStart)
						? rStart
						: '';

		const sampleMap = new Map<string, Record<string, unknown>>();
		for (const list of [l.calibrationSamples, r.calibrationSamples]) {
			if (!Array.isArray(list)) continue;
			for (const item of list) {
				if (!isPlainObject(item)) continue;
				if (typeof item.cardKey !== 'string' || typeof item.reviewAt !== 'number') continue;
				sampleMap.set(`${item.cardKey}:${item.reviewAt}`, item);
			}
		}
		const calibrationSamples = [...sampleMap.values()]
			.sort((a, b) => Number(b.reviewAt ?? 0) - Number(a.reviewAt ?? 0))
			.slice(0, 400);

		const repairedSet = new Set<string>();
		for (const list of [l.repairedQuestKeys, r.repairedQuestKeys]) {
			if (!Array.isArray(list)) continue;
			for (const k of list) {
				if (typeof k === 'string' && k) repairedSet.add(k);
			}
		}

		return {
			version: 1,
			...(startedAtDateKey ? { startedAtDateKey } : {}),
			contract: mergedContract,
			calibrationSamples,
			repairedQuestKeys: [...repairedSet],
			updatedAt: Math.max(Number(l.updatedAt ?? 0), Number(r.updatedAt ?? 0))
		};
	}
	if (key === 'os_vice_v1') {
		const l = localVal as Record<string, any>;
		const r = remoteVal as Record<string, any>;
		const lTs = Number(l.updatedAt ?? 0);
		const rTs = Number(r.updatedAt ?? 0);
		const newer = rTs >= lTs ? r : l;

		const unionStrings = (a: unknown, b: unknown): string[] => {
			const set = new Set<string>();
			for (const list of [a, b]) {
				if (!Array.isArray(list)) continue;
				for (const item of list) {
					if (typeof item === 'string' && item.length > 0) set.add(item);
				}
			}
			return [...set];
		};

		const bondXp: Record<string, number> = {};
		for (const src of [l.companionBondXp, r.companionBondXp]) {
			if (!isPlainObject(src)) continue;
			for (const [k, v] of Object.entries(src)) {
				if (FORBIDDEN_KEYS.has(k)) continue;
				const xp = Number(v);
				if (!Number.isFinite(xp) || xp < 0) continue;
				const prev = bondXp[k] ?? 0;
				Object.defineProperty(bondXp, k, {
					value: Math.max(prev, Math.floor(xp)),
					enumerable: true,
					writable: true,
					configurable: true
				});
			}
		}

		return {
			version: 1,
			hudEnabled: Boolean(newer.hudEnabled),
			companionEnabled: Boolean(newer.companionEnabled),
			soundEnabled: Boolean(newer.soundEnabled),
			patrolMode:
				newer.patrolMode === 'roam' ||
				newer.patrolMode === 'corner' ||
				newer.patrolMode === 'reactive'
					? newer.patrolMode
					: 'roam',
			squadMode:
				newer.squadMode === 'solo' ||
				newer.squadMode === 'duo' ||
				newer.squadMode === 'rotate'
					? newer.squadMode
					: 'duo',
			autoTagIn: newer.autoTagIn !== false,
			autoZenDuringFocus: newer.autoZenDuringFocus !== false,
			activeCompanionId:
				typeof newer.activeCompanionId === 'string' && newer.activeCompanionId
					? newer.activeCompanionId
					: 'latina',
			secondaryCompanionId:
				typeof newer.secondaryCompanionId === 'string' && newer.secondaryCompanionId
					? newer.secondaryCompanionId
					: 'european',
			companionAnchor: isPlainObject(newer.companionAnchor) ? newer.companionAnchor : null,
			companionBondXp: bondXp,
			unlockedTrophyIds: unionStrings(l.unlockedTrophyIds, r.unlockedTrophyIds),
			claimedHeistWeeks: unionStrings(l.claimedHeistWeeks, r.claimedHeistWeeks),
			updatedAt: Math.max(lTs, rTs)
		};
	}
	return remoteVal;
}

export function buildNotesMarkdownExport(notes: NoteRecord[]): string {
	const lines = [
		'# os.pawel.in — Personal Engineering Notes',
		'',
		`Exported: ${new Date().toISOString()}`,
		''
	];
	const grouped = new Map<string, NoteRecord[]>();
	for (const n of notes) {
		if (!n.markdown.trim()) continue;
		const list = grouped.get(n.page) ?? [];
		list.push(n);
		grouped.set(n.page, list);
	}
	for (const [page, list] of grouped.entries()) {
		lines.push(`## ${page}`, '');
		for (const n of list.sort((a, b) => b.updatedAt - a.updatedAt)) {
			lines.push(`### ${n.title || n.key}`);
			if (n.tags.length) lines.push(`Tags: ${n.tags.map((t) => `#${t}`).join(' ')}`);
			lines.push('', n.markdown.trim(), '');
		}
	}
	return lines.join('\n');
}

export function buildAnkiTsvExport(cards: SrsCardRecord[], notesByKey: Map<string, NoteRecord>): string {
	const clean = (s: string) => s.replace(/\t/g, '  ').replace(/\r?\n/g, '<br>');
	return cards
		.map((c) => {
			const note = notesByKey.get(`item:${c.key}`)?.markdown?.trim();
			const front = [
				escapeHtml(c.title),
				escapeHtml(c.front),
				c.code ? `<pre><code>${escapeHtml(c.code)}</code></pre>` : ''
			]
				.filter(Boolean)
				.join('<br><br>');
			const back = [
				c.output ? `<pre><code>${escapeHtml(c.output)}</code></pre>` : '',
				escapeHtml(c.back),
				c.follow ? `<b>Follow-up:</b> ${escapeHtml(c.follow)}` : '',
				note ? `<b>My Notes:</b> ${escapeHtml(note)}` : ''
			]
				.filter(Boolean)
				.join('<br><br>');
			const tags = ['os-pawel', c.page, c.category, c.priority ?? '']
				.filter(Boolean)
				.map(escapeHtml)
				.join(' ');
			return `${clean(front)}\t${clean(back)}\t${clean(tags)}`;
		})
		.join('\n');
}
