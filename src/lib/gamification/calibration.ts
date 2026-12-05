import { Rating } from 'ts-fsrs';
import type {
	CalibrationBucketSummary,
	CalibrationSample,
	CalibrationSummary,
	ConfidenceProb,
	FlowZoneStatus,
	TopicCalibrationBias
} from './types';

export const CONFIDENCE_OPTIONS: ReadonlyArray<{
	prob: ConfidenceProb;
	key: 'q' | 'w' | 'e';
	label: string;
	pctLabel: string;
}> = [
	{ prob: 0.35, key: 'q', label: 'Unsure', pctLabel: '35%' },
	{ prob: 0.7, key: 'w', label: 'Think so', pctLabel: '70%' },
	{ prob: 0.95, key: 'e', label: 'Locked in', pctLabel: '95%' }
];

const MIN_RECALL_SECONDS = 1.5;

/**
 * Strictly proper Brier loss in [0, 1].
 * Expected loss is minimized iff reported confidence equals true subjective recall probability.
 */
export function computeBrierScore(predicted: number, recalled: boolean): number {
	const clamped = Math.max(0, Math.min(1, predicted));
	const y = recalled ? 1 : 0;
	return Number(((clamped - y) ** 2).toFixed(4));
}

export function brierToCalibrationPoints(brierLoss: number): number {
	const clamped = Math.max(0, Math.min(1, brierLoss));
	return Math.round((1 - clamped) * 100);
}

/**
 * Guards against fast Good/Easy spam (< 1.5s) from inflating calibration or habit credit.
 */
export function isSuspectSpeedClick(elapsedSec: number, rating: Rating): boolean {
	return Number.isFinite(elapsedSec) && elapsedSec < MIN_RECALL_SECONDS && rating >= Rating.Good;
}

export function createCalibrationSample(params: {
	cardKey: string;
	category: string;
	predicted: ConfidenceProb;
	rating: Rating;
	elapsedSec: number;
	reviewAt: number;
}): CalibrationSample {
	const recalled = params.rating !== Rating.Again;
	const suspectSpeed = isSuspectSpeedClick(params.elapsedSec, params.rating);
	return {
		cardKey: params.cardKey,
		category: params.category || 'general',
		predicted: params.predicted,
		recalled,
		rating: params.rating,
		elapsedSec: Math.max(0, Math.round(params.elapsedSec * 10) / 10),
		brierScore: computeBrierScore(params.predicted, recalled),
		suspectSpeed,
		reviewAt: params.reviewAt
	};
}

export function summarizeCalibration(
	samples: CalibrationSample[],
	nowMs = Date.now(),
	windowDays = 30
): CalibrationSummary {
	const cutoff = nowMs - windowDays * 24 * 60 * 60 * 1000;
	const inWindow = samples.filter((s) => s.reviewAt >= cutoff);
	const suspectCount = inWindow.filter((s) => s.suspectSpeed).length;
	const valid = inWindow.filter((s) => !s.suspectSpeed);

	const buckets: CalibrationBucketSummary[] = CONFIDENCE_OPTIONS.map((opt) => {
		const matching = valid.filter((s) => Math.abs(s.predicted - opt.prob) < 0.01);
		const count = matching.length;
		const actualPct =
			count > 0
				? Math.round((matching.filter((s) => s.recalled).length / count) * 100)
				: 0;
		const expectedPct = Math.round(opt.prob * 100);
		return {
			predicted: opt.prob,
			label: opt.label,
			expectedPct,
			count,
			actualPct,
			deltaPct: count > 0 ? actualPct - expectedPct : 0
		};
	});

	if (valid.length === 0) {
		return {
			sampleCount: 0,
			suspectCount,
			brierScore: 0,
			meanBiasPct: 0,
			biasLabel: 'No data',
			buckets,
			byTopic: []
		};
	}

	let brierSum = 0;
	let biasSum = 0;
	const topicMap = new Map<
		string,
		{ count: number; brierSum: number; predSum: number; passCount: number }
	>();

	for (const s of valid) {
		const y = s.recalled ? 1 : 0;
		brierSum += s.brierScore;
		biasSum += s.predicted - y;

		const entry = topicMap.get(s.category) ?? {
			count: 0,
			brierSum: 0,
			predSum: 0,
			passCount: 0
		};
		entry.count += 1;
		entry.brierSum += s.brierScore;
		entry.predSum += s.predicted;
		entry.passCount += y;
		topicMap.set(s.category, entry);
	}

	const meanBrier = brierSum / valid.length;
	const meanBias = biasSum / valid.length;
	const meanBiasPct = Math.round(meanBias * 100);

	const biasLabel: CalibrationSummary['biasLabel'] =
		meanBias > 0.08 ? 'Overconfident' : meanBias < -0.08 ? 'Underconfident' : 'Calibrated';

	const byTopic: TopicCalibrationBias[] = [...topicMap.entries()]
		.filter(([, entry]) => entry.count >= 3)
		.map(([category, entry]) => {
			const predictedPct = Math.round((entry.predSum / entry.count) * 100);
			const actualPct = Math.round((entry.passCount / entry.count) * 100);
			return {
				category,
				count: entry.count,
				brierScore: Math.round((1 - entry.brierSum / entry.count) * 100),
				predictedPct,
				actualPct,
				biasPct: predictedPct - actualPct,
				reliable: entry.count >= 5
			};
		})
		.sort((a, b) => Math.abs(b.biasPct) - Math.abs(a.biasPct) || b.count - a.count);

	return {
		sampleCount: valid.length,
		suspectCount,
		brierScore: Math.round((1 - meanBrier) * 100),
		meanBiasPct,
		biasLabel,
		buckets,
		byTopic
	};
}

/**
 * Evaluates session difficulty against Wilson et al.'s ~85% optimal learning zone (75%–88%).
 */
export function evaluateFlowZone(sessionReviewed: number, passCount: number): FlowZoneStatus {
	const passRatePct =
		sessionReviewed > 0 ? Math.round((passCount / sessionReviewed) * 100) : 100;
	if (sessionReviewed < 3) {
		return {
			passRatePct,
			zone: 'warming_up',
			label: 'Warming up',
			hint: 'Complete 3+ cards to calibrate your session flow zone'
		};
	}
	if (passRatePct > 88) {
		return {
			passRatePct,
			zone: 'underchallenged',
			label: 'High comfort',
			hint: 'Above 88% pass rate — enroll harder or P0 stretch cards for desirable difficulty'
		};
	}
	if (passRatePct >= 75) {
		return {
			passRatePct,
			zone: 'optimal_flow',
			label: '85% Flow Zone',
			hint: 'Optimal challenge band (75%–88%) for long-term retention'
		};
	}
	return {
		passRatePct,
		zone: 'overloaded',
		label: 'Heavy load',
		hint: 'Below 75% pass rate — slow down, jot invariant notes, or pause leeches'
	};
}
