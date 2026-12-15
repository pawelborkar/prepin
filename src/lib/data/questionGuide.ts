import type { QuestionItem } from '$lib/data/types';

export interface PatternPlaybook {
	name: string;
	recognition: string;
	mentalModel: string;
	complexityHint: string;
	pitfall: string;
	patternHubSlug?: string;
}

export interface CustomQuestionGuide {
	patternPlaybook: PatternPlaybook;
	questionFocus: string;
	strategySteps: string[];
	edgeCases: string[];
	isNonDsa: boolean;
}

const PATTERN_PLAYBOOKS: Record<string, PatternPlaybook> = {
	'Arrays & Hashing': {
		name: 'Arrays & Hashing',
		recognition:
			'Lookups by value/complement, frequency counting, duplicate checks, or grouping items by canonical keys.',
		mentalModel:
			'Trade O(n) hash map/set space to drop O(n^2) nested pair scans down to O(n), or sort in O(n log n) for O(1) space.',
		complexityHint: 'Time O(n) / Space O(n) with Hash Map, or O(n log n) / O(1) via sort.',
		pitfall: 'Mutating map keys in place or forgetting negative numbers / zero counts / hash key collisions.',
		patternHubSlug: 'hashing'
	},
	'Two Pointers': {
		name: 'Two Pointers',
		recognition:
			'Sorted arrays, pair/triplet target sums, palindrome checks, or partitioning/shrinking boundaries in-place.',
		mentalModel:
			'Maintain left/right invariants so each pointer advances monotonically based on comparison against the target.',
		complexityHint: 'Time O(n) (or O(n log n) if sorting first) · Space O(1) auxiliary.',
		pitfall: 'Skipping duplicate-skip loops after finding a valid triplet/pair, or crossing pointers (`l <= r` vs `l < r`).',
		patternHubSlug: 'two-pointers'
	},
	'Sliding Window': {
		name: 'Sliding Window',
		recognition:
			'Contiguous subarray or substring problems asking for longest/shortest/count meeting a monotonic window property.',
		mentalModel:
			'Expand right pointer to add state; while the window violates the constraint (or stays valid for min-length), shrink left.',
		complexityHint: 'Time O(n) amortized (each element enters/leaves once) · Space O(k) for window state.',
		pitfall: 'Resetting window state instead of decrementing counts incrementally, or updating the answer before restoring validity.',
		patternHubSlug: 'sliding-window'
	},
	Stack: {
		name: 'Stack',
		recognition:
			'Nested scopes/brackets, expression evaluation, undo history, or next-greater / previous-smaller element queries.',
		mentalModel:
			'Store unresolved elements (or indices for monotonic stacks) so each pop finalizes a resolved interval or boundary.',
		complexityHint: 'Time O(n) (each item pushed and popped at most once) · Space O(n).',
		pitfall: 'Pushing values when indices are needed for width calculation, or forgetting sentinel flush at the end.',
		patternHubSlug: 'monotonic-stack'
	},
	'Binary Search': {
		name: 'Binary Search',
		recognition:
			'Sorted/rotated arrays, O(log n) target bounds, or optimizing min/max capacity across a monotonic feasibility predicate.',
		mentalModel:
			'Define exact inclusive/exclusive loop invariant (`l <= r` vs `l < r`) and prove half the search space can never hold the answer.',
		complexityHint: 'Time O(log n) or O(n log R) for binary search on answer · Space O(1).',
		pitfall: 'Infinite loop when setting `l = mid` on a 2-element range (`mid` floors left), or mis-identifying the sorted half.',
		patternHubSlug: 'binary-search'
	},
	'Linked List': {
		name: 'Linked List',
		recognition:
			'In-place pointer rewiring, cycle detection, splitting halves, merging sorted lists, or O(1) LRU cache eviction.',
		mentalModel:
			'Attach a dummy sentinel before head, track `prev`/`curr`/`next` explicitly before breaking links, or pair fast/slow pointers.',
		complexityHint: 'Time O(n) single pass · Space O(1) in-place pointers.',
		pitfall: 'Losing `curr.next` before advancing, null-dereferencing `fast.next.next`, or leaving stale cycles on split tails.',
		patternHubSlug: 'two-pointers'
	},
	Trees: {
		name: 'Trees',
		recognition:
			'Hierarchical recursion, subtree aggregation, LCA queries, BST ordering, or level-by-level breadth traversal.',
		mentalModel:
			'Decide post-order (bottom-up return value vs global best), pre-order (top-down bounds/path), or BFS queue by level size.',
		complexityHint: 'Time O(n) visiting every node once · Space O(h) recursion stack (O(n) skewed, O(log n) balanced).',
		pitfall: 'Conflating path-through-parent return values with local downward path length in diameter/max-path problems.',
		patternHubSlug: 'dfs'
	},
	Tries: {
		name: 'Tries',
		recognition:
			'Prefix autocomplete, multi-word board search, wildcard matching, or shared string prefix compression.',
		mentalModel:
			'Walk character children arrays/maps per step and store terminal `isEnd` markers (optionally pruning dead branches).',
		complexityHint: 'Time O(L) per word lookup/insert · Space O(total characters in trie).',
		pitfall: 'Matching a prefix without checking `node.isEnd`, or failing to backtrack wildcard branches cleanly.',
		patternHubSlug: 'dfs'
	},
	'Heap / Priority Queue': {
		name: 'Heap / Priority Queue',
		recognition:
			'Top-K elements, streaming median, k-way sorted merge, task scheduling, or repeated min/max extraction.',
		mentalModel:
			'Use a min-heap of size K to keep the K largest elements (evict smallest), or dual max/min heaps balanced around the median.',
		complexityHint: 'Time O(n log k) or O(n log n) · Space O(k) heap size.',
		pitfall: 'Choosing max-heap instead of size-K min-heap, or forgetting stale lazy-deletion entries/tie-breakers.',
		patternHubSlug: 'greedy'
	},
	Backtracking: {
		name: 'Backtracking',
		recognition:
			'Exhaustive subsets, permutations, combinations, word search grids, or constraint-satisfaction boards.',
		mentalModel:
			'Draw the decision tree (choose / explore / undo); sort first so duplicate siblings `i > start && nums[i] === nums[i-1]` are pruned.',
		complexityHint: 'Exponential O(b^d) / O(n!) pruned early by constraints · Space O(d) call stack.',
		pitfall: 'Pushing a mutable array reference (`res.push(path)`) instead of a copy (`[...path]`), or skipping undo on grid visited marks.',
		patternHubSlug: 'backtracking'
	},
	Graphs: {
		name: 'Graphs',
		recognition:
			'Connected components, unweighted shortest steps, grid flood-fill, cycle checks, or prerequisite ordering.',
		mentalModel:
			'Model entities as adjacency lists; use BFS queue for shortest hop count and DFS + 3-color states for cycles / components.',
		complexityHint: 'Time O(V + E) · Space O(V + E) for adjacency + visited state.',
		pitfall: 'Marking visited on pop instead of push in BFS (exponential re-queuing), or confusing directed vs undirected cycle logic.',
		patternHubSlug: 'bfs'
	},
	'Advanced Graphs': {
		name: 'Advanced Graphs',
		recognition:
			'Weighted shortest paths, minimum spanning trees, Eulerian itinerary reconstruction, or alien lexicographic DAGs.',
		mentalModel:
			'Pick Dijkstra (`pq` non-negative weights), Bellman-Ford/SPFA (`K` hops/negative edges), Kruskal+Union-Find (MST), or Kahn DAG.',
		complexityHint: 'Dijkstra O((V + E) log V), Kruskal O(E log E), Bellman-Ford O(V · E).',
		pitfall: 'Updating shortest paths after popping an outdated heap entry without checking `dist > best[u]`, or disconnected graph counts.',
		patternHubSlug: 'shortest-path'
	},
	'1-D Dynamic Programming': {
		name: '1-D Dynamic Programming',
		recognition:
			'Overlapping prefix/suffix subproblems along one index: ways to climb, max non-adjacent sum, coin change, LIS.',
		mentalModel:
			'Define `dp[i]` unambiguously (ending at `i` vs prefix `[0..i]`), establish base cases, and optimize rolling variables when only `i-1, i-2` matter.',
		complexityHint: 'Time O(n) to O(n^2) depending on transitions · Space O(1)–O(n).',
		pitfall: 'Swapping permutation vs combination loop nesting (coins inner vs outer loop), or uninitialized `Infinity` sentinel overflows.',
		patternHubSlug: 'dynamic-programming'
	},
	'2-D Dynamic Programming': {
		name: '2-D Dynamic Programming',
		recognition:
			'Two strings matching/editing (LCS, edit distance), 2D grid paths, bounded knapsack (`index, capacity`), or interval/buy-sell states.',
		mentalModel:
			'Anchor state `(i, j)` as prefixes `s1[0..i]` & `s2[0..j]` (or cell `(r, c)`); derive match vs mismatch transitions and compress rows if possible.',
		complexityHint: 'Time O(m · n) · Space O(min(m, n)) rolling array or O(m · n) table.',
		pitfall: 'Off-by-one 0-index base row/col initialization (empty string prefix `i = 0`), or overwriting `dp[j-1]` before reading it.',
		patternHubSlug: 'dynamic-programming'
	},
	Greedy: {
		name: 'Greedy',
		recognition:
			'Local best choice stays globally optimal (jump reachability, sorting by deadline/end time, net gas reset, partition labels).',
		mentalModel:
			'Identify the exchange argument: prove why picking earliest end / furthest reach / highest gain never hurts remaining subproblems.',
		complexityHint: 'Time O(n) or O(n log n) if sorting · Space O(1).',
		pitfall: 'Assuming greedy works without testing counterexamples where coin/weight DP is actually required.',
		patternHubSlug: 'greedy'
	},
	Intervals: {
		name: 'Intervals',
		recognition:
			'Overlapping meetings, merging ranges, minimum rooms needed, or arrow/removal minimization across `[start, end]`.',
		mentalModel:
			'Sort by `start` to merge intervals; sort by `end` (or track min-heap of active end times) for non-overlapping / room count queries.',
		complexityHint: 'Time O(n log n) due to sort · Space O(n) output / O(1) extra.',
		pitfall: 'Treating touching endpoints `[1, 4]` and `[4, 5]` inconsistently between merge (`<=`) vs meeting-room overlap (`<`).',
		patternHubSlug: 'sorting'
	},
	'Math & Geometry': {
		name: 'Math & Geometry',
		recognition:
			'In-place matrix layer rotations, spiral boundaries, fast modular exponentiation, or digit/overflow cycle math.',
		mentalModel:
			'Track four shrinking wall boundaries (`top, bottom, left, right`), transpose + reverse for 90deg rotate, or binary exponentiation halving.',
		complexityHint: 'Time O(m · n) or O(log k) · Space O(1) in-place.',
		pitfall: 'Missing `top <= bottom && left <= right` guards inside spiral loops, or integer overflow / `x^-n` under `INT_MIN`.',
		patternHubSlug: 'math'
	},
	'Bit Manipulation': {
		name: 'Bit Manipulation',
		recognition:
			'Finding unique single numbers, parity/popcount, power-of-two checks, O(1) space missing index, or bitwise addition without `+`.',
		mentalModel:
			'XOR cancels pairs (`a ^ a = 0`), `n & (n - 1)` strips lowest set bit, and carry propagation splits `sum = a ^ b`, `carry = (a & b) << 1`.',
		complexityHint: 'Time O(n) or O(number of bits = 32) · Space O(1).',
		pitfall: 'Signed shift arithmetic vs unsigned zero-fill right shift (`>>>`) on negative 32-bit integers.',
		patternHubSlug: 'bit-manipulation'
	}
};

const TECH_FALLBACK_PLAYBOOKS: Record<string, PatternPlaybook> = {
	Hashing: PATTERN_PLAYBOOKS['Arrays & Hashing'],
	'Prefix Sum': {
		name: 'Prefix Sum',
		recognition: 'Repeated range sums or exact subarray sum equals target `k` queries.',
		mentalModel:
			'Track cumulative sum `pref` and map prior prefix sums so any subarray sum equals `pref - prior = k`.',
		complexityHint: 'Time O(n) · Space O(n) with prefix frequency map.',
		pitfall: 'Forgetting to seed `map.set(0, 1)` for subarrays starting at index 0.',
		patternHubSlug: 'prefix-sum'
	},
	'Two Pointers': PATTERN_PLAYBOOKS['Two Pointers'],
	'Sliding Window': PATTERN_PLAYBOOKS['Sliding Window'],
	'Monotonic Stack': PATTERN_PLAYBOOKS['Stack'],
	'Stack Matching': PATTERN_PLAYBOOKS['Stack'],
	'Binary Search': PATTERN_PLAYBOOKS['Binary Search'],
	'Union Find': {
		name: 'Union Find (DSU)',
		recognition: 'Dynamic connectivity, cycle detection in undirected graphs, or merging equivalence groups.',
		mentalModel:
			'Combine path compression in `find()` with union by rank/size so each component check runs in nearly O(1).',
		complexityHint: 'Time O(alpha(n)) amortized per union/find · Space O(n).',
		pitfall: 'Mutating parents directly without calling `find()` to collapse roots.',
		patternHubSlug: 'union-find'
	},
	'Topological Sort': PATTERN_PLAYBOOKS['Graphs'],
	'Shortest Path': PATTERN_PLAYBOOKS['Advanced Graphs'],
	'Minimum Spanning Tree': PATTERN_PLAYBOOKS['Advanced Graphs'],
	Backtracking: PATTERN_PLAYBOOKS['Backtracking'],
	'Dynamic Programming': PATTERN_PLAYBOOKS['1-D Dynamic Programming'],
	Greedy: PATTERN_PLAYBOOKS['Greedy'],
	'Bit Manipulation': PATTERN_PLAYBOOKS['Bit Manipulation'],
	Math: PATTERN_PLAYBOOKS['Math & Geometry'],
	Sorting: {
		name: 'Sorting & Partitioning',
		recognition: 'Custom ordering, Kth largest/smallest queries, or grouping overlapping records.',
		mentalModel:
			'Sort lexicographically or by boundary keys to expose monotonicity, or use Hoare/Lomuto partition for Quickselect.',
		complexityHint: 'Time O(n log n) sort or O(n) avg Quickselect · Space O(1)–O(n).',
		pitfall: 'Worst-case O(n^2) Quickselect on sorted input without randomized pivot choice.',
		patternHubSlug: 'sorting'
	},
	Quickselect: {
		name: 'Quickselect',
		recognition: 'Kth largest/smallest element or top-K partition without full ordering.',
		mentalModel: 'Partition around a randomized pivot and recurse only into the half containing target index `k`.',
		complexityHint: 'Time O(n) expected · Space O(1) iterative.',
		pitfall: 'Confusing 0-indexed target index `n - k` with 1-indexed `k`, or deterministic bad pivots.',
		patternHubSlug: 'quickselect'
	},
	Design: {
		name: 'Data Structure Design',
		recognition: 'Building stateful APIs (`get`/`put`, iterators, caches, rate limiters) under strict Big-O constraints.',
		mentalModel:
			'Pair a hash map for O(1) key lookup with an ordered structure (doubly linked list, min-heap, or bucket array).',
		complexityHint: 'Target O(1) or O(log n) per API call.',
		pitfall: 'Detaching linked nodes in wrong order on capacity eviction or missing duplicate key updates.',
		patternHubSlug: 'design'
	},
	BFS: PATTERN_PLAYBOOKS['Graphs'],
	DFS: PATTERN_PLAYBOOKS['Trees'],
	Simulation: PATTERN_PLAYBOOKS['Math & Geometry'],
	'String Matching': {
		name: 'String Pattern & Parsing',
		recognition: 'Substring matching, rolling hashes, state-machine parsing, or palindrome/anagram checks.',
		mentalModel:
			'Maintain frequency vectors, expand-around-center indices, or deterministic prefix/KMP transitions.',
		complexityHint: 'Time O(n) to O(n^2) · Space O(1) for fixed alphabet counts.',
		pitfall: 'Missing whitespace, sign, or unicode/case boundaries during character classification.'
	}
};

function resolvePatternPlaybook(item: QuestionItem, patternLabel: string): PatternPlaybook {
	if (item.pattern && PATTERN_PLAYBOOKS[item.pattern]) {
		return PATTERN_PLAYBOOKS[item.pattern];
	}
	if (PATTERN_PLAYBOOKS[patternLabel]) {
		return PATTERN_PLAYBOOKS[patternLabel];
	}
	for (const tech of item.tech ?? []) {
		if (TECH_FALLBACK_PLAYBOOKS[tech]) {
			return TECH_FALLBACK_PLAYBOOKS[tech];
		}
	}
	return {
		name: patternLabel || item.tech?.[0] || 'Core Problem Solving',
		recognition: 'Identify the primary constraint bottleneck first (time complexity vs memory limit).',
		mentalModel:
			'State a clean brute-force baseline, identify repeated work, then eliminate it with the optimal data structure.',
		complexityHint:
			item.difficulty === 'Easy'
				? 'Target O(n) single pass · Space O(1)–O(n).'
				: item.difficulty === 'Hard'
					? 'Look for multi-structure composition (O(n log n) or O(V + E)).'
					: 'Target O(n) or O(n log n) with clear invariant.',
		pitfall: 'Coding before validating constraints (`n` bounds) and boundary inputs.'
	};
}

function buildQuestionStrategySteps(
	item: QuestionItem,
	playbook: PatternPlaybook
): string[] {
	const techs = item.tech?.length ? item.tech : [];
	const dsList = item.ds?.length ? item.ds : [];
	const techSummary = techs.join(' + ');
	const dsSummary = dsList.join(' / ');

	const steps: string[] = [];

	// Step 1: Problem-specific baseline vs optimal trade-off
	if (techs.length >= 2) {
		steps.push(
			`Contrast a baseline ${techs[0]} scan against optimal ${techs[techs.length - 1]}${dsSummary ? ` backed by ${dsSummary}` : ''} for "${item.title}".`
		);
	} else if (techSummary && dsSummary) {
		steps.push(
			`Apply ${techSummary} over ${dsSummary} so each step on "${item.title}" maintains a monotonic or O(1) lookup invariant.`
		);
	} else {
		steps.push(
			`Clarify input constraints for "${item.title}" (${item.difficulty}) first, then lock in the ${playbook.name} invariant.`
		);
	}

	// Step 2: Data-structure / algorithm specific invariant tailored to tags
	if (techs.includes('Hashing') && dsList.includes('Hash Table')) {
		steps.push(
			'Compute the complement/signature on each iteration and store seen state in a Hash Map/Set to short-circuit on hit.'
		);
	} else if (techs.includes('Sliding Window')) {
		steps.push(
			'Maintain window validity counters as right advances; shrink left just enough when the invariant breaks and record best.'
		);
	} else if (techs.includes('Monotonic Stack') || dsList.includes('Monotonic Stack')) {
		steps.push(
			'Push indices onto a monotonic stack; whenever incoming values break monotonicity, pop and resolve that boundary.'
		);
	} else if (techs.includes('Binary Search')) {
		steps.push(
			'Verify exact search bounds and decide `mid` update (`l = mid + 1` vs `r = mid`) before coding loop termination.'
		);
	} else if (dsList.includes('Heap / Priority Queue') || dsList.includes('Heap')) {
		steps.push(
			'Keep only relevant candidates in a bounded min/max heap so every push/pop stays within O(log k).'
		);
	} else if (techs.includes('Dynamic Programming')) {
		steps.push(
			'Write the exact state meaning `dp[...]` and recurrence transition out loud before filling base cases.'
		);
	} else if (techs.includes('Backtracking')) {
		steps.push(
			'Structure recursion around choose -> recurse -> un-choose, skipping duplicate siblings after sorting if needed.'
		);
	} else if (dsList.includes('Tree') || dsList.includes('Binary Tree')) {
		steps.push(
			'Separate what a recursive call returns upward to its parent from any candidate answer updated globally.'
		);
	} else if (dsList.includes('Graph') || techs.includes('BFS') || techs.includes('DFS')) {
		steps.push(
			'Build adjacency/neighbor transitions cleanly and mark visited immediately on enqueue (BFS) or entry (DFS).'
		);
	} else if (dsList.includes('Linked List')) {
		steps.push(
			'Use a dummy head sentinel and cache `next = curr.next` before reassigning any pointer links.'
		);
	} else {
		steps.push(
			`Trace "${item.title}" on a small 3-4 element example to verify every pointer or index update before writing code.`
		);
	}

	// Step 3: Verification & complexity summary tailored to item
	steps.push(
		`Dry-run termination + ${techSummary || playbook.name} complexity aloud (${playbook.complexityHint}).`
	);

	return steps;
}

function buildQuestionEdgeCases(item: QuestionItem): string[] {
	const edges = new Set<string>();
	const ds = item.ds ?? [];
	const techs = item.tech ?? [];
	const topics = item.csvTopics ?? [];
	const allTags = new Set([...ds, ...techs, ...topics]);

	if (allTags.has('Array') || allTags.has('String')) {
		edges.add('Empty input, single element (`n = 1`), all identical values, or strictly reverse-sorted order.');
	}
	if (allTags.has('Hash Table') || allTags.has('Hashing')) {
		edges.add('Duplicate values / self-pairing (`i !== j` check) and negative numbers or zero values.');
	}
	if (allTags.has('Linked List')) {
		edges.add('Empty list (`null`), single-node list, removing/modifying the head node, and 2-node cycle or parity.');
	}
	if (allTags.has('Tree') || allTags.has('Binary Tree') || allTags.has('Binary Search Tree')) {
		edges.add('Null root, single-node tree, completely skewed chain (depth = `n`), and negative node values.');
	}
	if (allTags.has('Graph') || allTags.has('Matrix')) {
		edges.add('Disconnected components, cycles, self-loops, and grid out-of-bounds checks `(r < 0 || c < 0)`.');
	}
	if (allTags.has('Binary Search')) {
		edges.add('Target absent, target smaller than min / larger than max, duplicates at boundaries, and `2`-element intervals.');
	}
	if (allTags.has('Stack') || allTags.has('Monotonic Stack')) {
		edges.add('Stack empty before `pop()`/`peek()`, strictly increasing input leaving items unpopped until end.');
	}
	if (allTags.has('Bit Manipulation') || allTags.has('Math')) {
		edges.add('Zero (`0`), negative inputs / `INT_MIN` overflow, and parity edge cases.');
	}
	if (allTags.has('Dynamic Programming')) {
		edges.add('Zero capacity/amount (`target = 0`), unreachable target (`Infinity` sentinel), and base row/col initialization.');
	}

	if (edges.size === 0) {
		edges.add('Minimal input size (`0` or `1`), duplicate entries, and extreme bound values.');
	}

	if (item.difficulty === 'Hard') {
		edges.add('Stress constraints (`n >= 10^5` / tight TLE threshold) to rule out hidden O(n^2) passes.');
	}

	return [...edges].slice(0, 3);
}

/**
 * Builds a custom per-question & per-pattern accordion guide used across Exercise Queue rows.
 */
export function buildCustomQuestionGuide(
	item: QuestionItem,
	patternLabel: string
): CustomQuestionGuide {
	const isNonDsa = !item.slug && Boolean(item.answer || item.code || item.points?.length);
	const patternPlaybook = resolvePatternPlaybook(item, patternLabel);

	const focusParts: string[] = [];
	if (item.freqSummary) {
		focusParts.push(item.freqSummary);
	}
	if (item.lists?.length) {
		focusParts.push(`In ${item.lists.join(' · ')}`);
	}
	if (item.ds?.length && !focusParts.length) {
		focusParts.push(`Core structures: ${item.ds.join(', ')}`);
	}

	return {
		patternPlaybook,
		questionFocus:
			focusParts.join(' — ') ||
			`${item.title} (${item.difficulty}) · Master the ${patternPlaybook.name} invariant and edge cases.`,
		strategySteps: buildQuestionStrategySteps(item, patternPlaybook),
		edgeCases: buildQuestionEdgeCases(item),
		isNonDsa
	};
}
