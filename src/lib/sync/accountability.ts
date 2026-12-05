import type { AccountabilitySummary } from '$lib/gamification/types';
import { apiFetch } from '$lib/sync/http';

async function parseAccResponse(res: Response): Promise<AccountabilitySummary> {
	const data = (await res.json().catch(() => ({}))) as AccountabilitySummary & { error?: string };
	if (!res.ok) {
		throw new Error(data.error || `Accountability request failed (${res.status}).`);
	}
	return data;
}

export async function fetchAccountabilitySummary(): Promise<AccountabilitySummary> {
	const res = await apiFetch('/api/accountability/summary', {
		cache: 'no-store'
	});
	return parseAccResponse(res);
}

export async function updateAccountabilityOptIn(payload: {
	optedIn: boolean;
	displayAlias: string;
	weeklyGoalDays: number;
	dailyReviewTarget: number;
	consistency7d: number;
	retention30d: number;
	calibrationScore: number;
	weeklyDaysHit: number;
}): Promise<AccountabilitySummary> {
	const res = await apiFetch('/api/accountability/opt-in', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(payload)
	});
	return parseAccResponse(res);
}

export async function createStudyPact(payload: {
	title: string;
	displayAlias: string;
	weeklyGoalDays: number;
	weeklyDaysHit: number;
	calibrationScore: number;
}): Promise<AccountabilitySummary> {
	const res = await apiFetch('/api/accountability/pacts', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(payload)
	});
	return parseAccResponse(res);
}

export async function joinStudyPact(payload: {
	inviteCode: string;
	displayAlias: string;
	weeklyGoalDays: number;
	weeklyDaysHit: number;
	calibrationScore: number;
}): Promise<AccountabilitySummary> {
	const res = await apiFetch('/api/accountability/pacts/join', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(payload)
	});
	return parseAccResponse(res);
}

export async function leaveStudyPact(pactId: string): Promise<AccountabilitySummary> {
	const res = await apiFetch('/api/accountability/pacts/leave', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ pactId })
	});
	return parseAccResponse(res);
}
