import {
	allQuestions,
	buildStarterDeckCandidates,
	questionToCardSeed
} from '$lib/data/interviewQuestions';
import type { FlattenedQuestion } from '$lib/data/types';
import type { CardSeedInput } from './fsrs';

export interface StudyPack {
	id: string;
	title: string;
	subtitle: string;
	page: string;
	candidates: CardSeedInput[];
}

function dedupQuestionSeeds(predicate: (q: FlattenedQuestion) => boolean): CardSeedInput[] {
	const seen = new Set<string>();
	const out: CardSeedInput[] = [];
	for (const q of allQuestions) {
		if (!predicate(q) || seen.has(q.pKey)) continue;
		seen.add(q.pKey);
		out.push(questionToCardSeed(q));
	}
	return out;
}

export const ALL_STARTER_CANDIDATES: CardSeedInput[] = buildStarterDeckCandidates();

export const CURATED_PACKS: StudyPack[] = [
	{
		id: 'starter-8020',
		title: '80/20 Starter Mix',
		subtitle: 'Highest-yield theory, output drills & backend essentials',
		page: 'interview-questions',
		candidates: ALL_STARTER_CANDIDATES
	},
	{
		id: 'js-react-p0',
		title: 'JS & React Essentials',
		subtitle: 'Core P0 closures, event loop, hooks & reconciliation',
		page: 'interview-questions',
		candidates: dedupQuestionSeeds(
			(q) =>
				q.track === 'short' &&
				(q.category === 'javascript' || q.category === 'react') &&
				q.priority === 'P0'
		)
	},
	{
		id: 'machine-coding',
		title: 'Frontend Machine Coding',
		subtitle: 'Timed UI components, state architecture & DOM drills',
		page: 'interview-questions',
		candidates: dedupQuestionSeeds((q) => q.track === 'short' && q.category === 'machine')
	},
	{
		id: 'python-fastapi',
		title: 'Python & FastAPI',
		subtitle: 'GIL, asyncio, Pydantic v2, DI & production patterns',
		page: 'interview-questions',
		candidates: dedupQuestionSeeds((q) => q.track === 'long' && q.category === 'python')
	},
	{
		id: 'postgres-redis',
		title: 'PostgreSQL & Redis',
		subtitle: 'Indexes, EXPLAIN ANALYZE, MVCC & caching patterns',
		page: 'interview-questions',
		candidates: dedupQuestionSeeds((q) => q.track === 'long' && q.category === 'database')
	},
	{
		id: 'applied-ai',
		title: 'Applied AI & RAG',
		subtitle: 'Retrieval, chunking, reranking, evals & tool calling',
		page: 'interview-questions',
		candidates: dedupQuestionSeeds((q) => q.track === 'long' && q.category === 'ai')
	},
	{
		id: 'system-design',
		title: 'System Design & Scale',
		subtitle: 'Queues, rate limiting, consistency & SLO architecture',
		page: 'interview-questions',
		candidates: dedupQuestionSeeds((q) => q.track === 'long' && q.category === 'systems')
	},
	{
		id: 'top-dsa',
		title: 'Top DSA Patterns (4–5★)',
		subtitle: 'Highest-frequency Blind 75, NeetCode & FG 300 problems',
		page: 'interview-questions',
		candidates: dedupQuestionSeeds((q) => Boolean(q.slug) && (q.stars ?? 0) >= 4)
	}
];
