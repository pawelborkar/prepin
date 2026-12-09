import type {
	CompanionId,
	CompanionProfile,
	CrewRank,
	TrophyDefinition
} from './viceTypes';

function makeSprites(id: CompanionId): CompanionProfile['sprites'] {
	const base = `/assets/companions/${id}`;
	return {
		avatar: `${base}/avatar.webp`,
		idle: `${base}/idle.webp`,
		celebrate: `${base}/celebrate.webp`,
		focus: `${base}/focus.webp`,
		nudge: `${base}/nudge.webp`
	};
}

export const COMPANION_ORDER: readonly CompanionId[] = [
	'latina',
	'european',
	'indian',
	'chinese',
	'asian',
	'japanese',
	'arabic',
	'american'
];

export const COMPANIONS: Record<CompanionId, CompanionProfile> = {
	latina: {
		id: 'latina',
		codename: 'Sol',
		name: 'Lucia "Sol" Morales',
		originLabel: 'Latina',
		specialty: 'Daily Momentum & Heist Captain',
		tagline: 'Sunset pace, sharp execution — never let the crew lose a week.',
		accentHex: '#ff3d9a',
		glowHex: 'rgba(255, 61, 154, 0.38)',
		audioNotes: [440, 554.37, 659.25],
		duoReplies: [
			'Copy that — bankroll’s climbing and the night is still ours.',
			'Smooth execution. Keep the heat steady, not frantic.'
		],
		tagInLine: 'Sol on point — let’s keep the daily momentum rolling.',
		sprites: makeSprites('latina'),
		dialogue: {
			greeting: [
				'Ocean Drive is quiet. Let’s clear the Opener before the heat cools off.',
				'Back on deck, jefe. Three cards and we own the morning.'
			],
			opener_done: [
				'Opener cleared — ★1 Heat locked. Keep that rhythm rolling.',
				'Clean entry. Cash is moving and the board is warming up.'
			],
			daily_mvp: [
				'Daily MVP locked in. Nobody in Leonida outworks this streak.',
				'Main Score secured. Take a breath or push for the Weekly Cut.'
			],
			focus_start: [
				'Clock’s running. I’ll watch the perimeter while you lock in.',
				'Deep work mode — radio silence until the bell rings.'
			],
			focus_complete: [
				'Full block banked! That’s real sweat equity on the ledger.',
				'Time’s up and you delivered. Clean payout hitting the stash.'
			],
			calibration_sniper: [
				'Dead-on confidence call. You know what you actually know.',
				'Sniper Brier score — zero ego, pure signal.'
			],
			suspect_speed: [
				'Whoa, speed-runner — <1.5s clicks pay $0. Slow down and actually recall.',
				'Nice try, slick. Real cash only drops when you think first.'
			],
			shield_saved: [
				'Bail Bond covered your missed day — streak stays intact.',
				'Recovered with a Bail Bond. Let’s earn the next shield back today.'
			],
			heist_finale: [
				'HEIST COMPLETE! Full weekly cut wired straight to your bankroll.',
				'Five setups, zero excuses. Leonida remembers weeks like this.'
			],
			note_saved: [
				'Solid invariant note. Future-you just got an edge.',
				'Logged in the vault — clean notes make repairs effortless.'
			],
			idle_tip: [
				'Tip: Bet Q/W/E before flipping cards to sharpen your calibration bonus.',
				'Need a quick win? Knock out one P0 card or a 15-minute focus sprint.'
			]
		}
	},
	european: {
		id: 'european',
		codename: 'Valkyrie',
		name: 'Elena "Valkyrie" Volkov',
		originLabel: 'European',
		specialty: 'Systems & Architecture Strategist',
		tagline: 'Cold precision under neon lights — every trade-off mapped.',
		accentHex: '#00e5c3',
		glowHex: 'rgba(0, 229, 195, 0.36)',
		audioNotes: [392, 493.88, 587.33],
		duoReplies: [
			'Confirmed on telemetry. Architecture holds clean under load.',
			'Solid trade-off. Keep the latency low and the invariants sharp.'
		],
		tagInLine: 'Systems floor active — Valkyrie taking point.',
		sprites: makeSprites('european'),
		dialogue: {
			greeting: [
				'Systems check complete. Pick one bottleneck and dismantle it cleanly.',
				'Ready when you are. Consistent reps beat heroic cramming.'
			],
			opener_done: [
				'First checkpoint cleared. Latency down, momentum up.',
				'Opener complete. Now build toward your daily floor.'
			],
			daily_mvp: [
				'Daily SLA met. Your future interview self sends regards.',
				'Contract fulfilled — clean telemetry across the board.'
			],
			focus_start: [
				'Locking distractions out. Execute the block without context switches.',
				'Focus timer armed. Stay with the hard invariant.'
			],
			focus_complete: [
				'Zero-drift session complete. Respectable focus discipline.',
				'Block verified. That’s how senior intuition gets forged.'
			],
			calibration_sniper: [
				'Your confidence matches reality. Rare and deadly.',
				'Exact Brier calibration. No blind spots left hiding.'
			],
			suspect_speed: [
				'Sub-1.5s click rejected by telemetry. Give recall a real second.',
				'Fast click, zero credit. Precision beats button mashing.'
			],
			shield_saved: [
				'Failover engaged — Bail Bond preserved your continuity.',
				'Redundancy worked as designed. Back on schedule today.'
			],
			heist_finale: [
				'Weekly architecture heist cleared. Flawless execution.',
				'All five stages green. Payout authorized.'
			],
			note_saved: [
				'Good invariant captured. Compression is half of mastery.',
				'Clean spec logged. That won’t slip next review.'
			],
			idle_tip: [
				'Tip: Write a 20+ char invariant on leech cards to unlock Repair Quests.',
				'Keep session pass rate near 85% for maximum Flow Heat.'
			]
		}
	},
	indian: {
		id: 'indian',
		codename: 'Nova',
		name: 'Aanya "Nova" Kapoor',
		originLabel: 'Indian',
		specialty: 'DSA & Algorithmic Precision',
		tagline: 'Sharp patterns, zero brute-force panic — every edge case covered.',
		accentHex: '#ffb84d',
		glowHex: 'rgba(255, 184, 77, 0.38)',
		audioNotes: [523.25, 659.25, 783.99],
		duoReplies: [
			'Clean O(1) synergy — edge cases didn’t stand a chance.',
			'Pattern locked in! Now watch how fast the next one falls.'
		],
		tagInLine: 'DSA & Patterns up — Nova tagging in to spot the invariant.',
		sprites: makeSprites('indian'),
		dialogue: {
			greeting: [
				'Spot the invariant, ignore the noise. Ready for today’s run?',
				'New day in Vice City — let’s turn one pattern into muscle memory.'
			],
			opener_done: [
				'Warmup locked! Now the real pattern recognition kicks in.',
				'Opener done — clean O(1) start to the session.'
			],
			daily_mvp: [
				'Daily floor smashed! That compounding edge is real.',
				'MVP complete. Consistency beats talent every single week.'
			],
			focus_start: [
				'Timer’s rolling. Trace the dry run on paper before coding.',
				'Head down for this sprint — I’ll keep watch on the edge.'
			],
			focus_complete: [
				'Sprint cleared! Another block of pure algorithmic intuition.',
				'Verified focus block banked — nicely paced.'
			],
			calibration_sniper: [
				'Bullseye prediction! Your mental model is razor sharp.',
				'High-Brier hit. You knew that cold before flipping.'
			],
			suspect_speed: [
				'Too quick! Under 1.5 seconds won’t count for Cash or RP.',
				'Hold up — trace the edge case before tapping Good.'
			],
			shield_saved: [
				'Bail Bond caught the gap. Back to clean reps today!',
				'Streak shielded — keep the weekly cadence alive.'
			],
			heist_finale: [
				'Weekly Heist cleared! Five setups, maximum cut unlocked.',
				'Top-tier weekly run — enjoy the payout!'
			],
			note_saved: [
				'Great note — capturing the "why" locks the pattern in.',
				'Stored cleanly! You’ll breeze through this next time it’s due.'
			],
			idle_tip: [
				'Tip: Check Repair Quests whenever a card lapses twice.',
				'Solving 1 tagged problem + 5 FSRS cards hits your Daily MVP fast.'
			]
		}
	},
	chinese: {
		id: 'chinese',
		codename: 'Jade',
		name: 'Mei "Jade" Lin',
		originLabel: 'Chinese',
		specialty: 'Brier Calibration & Accuracy Sniper',
		tagline: 'Truthful odds, icy composure — never bluff your own recall.',
		accentHex: '#34d399',
		glowHex: 'rgba(52, 211, 153, 0.36)',
		audioNotes: [493.88, 622.25, 739.99],
		duoReplies: [
			'Zero bluff, pure signal. That Brier curve is looking lethal.',
			'Measured and accurate — that’s how mastery compounds.'
		],
		tagInLine: 'Jade on comms — keep your confidence calls honest.',
		sprites: makeSprites('chinese'),
		dialogue: {
			greeting: [
				'Honest probabilities build unshakable confidence. Let’s test your recall.',
				'Ready to deal. Call Q, W, or E before you peek.'
			],
			opener_done: [
				'Opener cleared cleanly. Signal verified.',
				'First ★1 Heat lit. Keep your calibration honest.'
			],
			daily_mvp: [
				'Daily contract closed. Discipline looks effortless from the outside.',
				'Target hit — steady calibration builds real mastery.'
			],
			focus_start: [
				'Quiet mode engaged. One problem, full depth.',
				'Clock started. Stay locked until the timer clears.'
			],
			focus_complete: [
				'Focus sprint verified. Cash and Respect added cleanly.',
				'Solid concentration. Take a short break, then strike again.'
			],
			calibration_sniper: [
				'Sniper accuracy — your Brier curve is surgical.',
				'Honest bet, clean recall. That’s peak calibration.'
			],
			suspect_speed: [
				'Under 1.5s? The ledger flags speed-clicks as $0.',
				'Slow down — bluffing the timer only cheats your own memory.'
			],
			shield_saved: [
				'Bail Bond deployed automatically. No spiral, just resume.',
				'Shield absorbed the miss. Stay calm and continue.'
			],
			heist_finale: [
				'Five-stage Weekly Heist finished. Precision pays.',
				'Weekly cut secured — remarkable composure all week.'
			],
			note_saved: [
				'Crisp note saved. Clarity is your best multiplier.',
				'Logged! Short, exact notes age best.'
			],
			idle_tip: [
				'Tip: Hover near 75%–88% pass rate to trigger ★4 Flow Zone Heat.',
				'Use "Unsure (35%)" honestly when guessing — Brier rewards truth.'
			]
		}
	},
	asian: {
		id: 'asian',
		codename: 'Kitsune',
		name: 'Sora "Kitsune" Park',
		originLabel: 'Asian',
		specialty: 'Focus Sprints & Flow Tempo',
		tagline: 'Neon tempo, deep focus — turn 25-minute blocks into momentum.',
		accentHex: '#a78bfa',
		glowHex: 'rgba(167, 139, 250, 0.38)',
		audioNotes: [466.16, 587.33, 698.46],
		duoReplies: [
			'Flow tempo locked! Catch that wave straight into the next sprint.',
			'Synth’s synced — nobody breaks this focus groove.'
		],
		tagInLine: 'Kitsune dropping into the sprint — timer’s primed.',
		sprites: makeSprites('asian'),
		dialogue: {
			greeting: [
				'Synth’s humming and the night’s young. Ready for a clean sprint?',
				'Let’s catch the Flow Zone early today.'
			],
			opener_done: [
				'Spark ignited — ★1 Heat on the board!',
				'Quick opener! You’re already past the hardest friction.'
			],
			daily_mvp: [
				'Daily MVP cleared! Groove stays unbroken.',
				'That’s how you stack wins without burning out.'
			],
			focus_start: [
				'Dropping into Auto-Zen while your Pomodoro runs. You’ve got this.',
				'Beat dropped — stay inside this sprint until the end.'
			],
			focus_complete: [
				'Sprint complete! Feel how smooth that focus block was?',
				'Payout hit! Earned every dollar of that block.'
			],
			calibration_sniper: [
				'Locked-in read! You felt that answer immediately.',
				'Clean Brier hit — total flow state.'
			],
			suspect_speed: [
				'Whoa, too fast! Take a beat to recall so it counts.',
				'<1.5s click skipped — give your brain a real reps check.'
			],
			shield_saved: [
				'Bail Bond saved the run! Shake it off and catch today’s flow.',
				'Zero guilt — rest days and Bail Bonds exist for real life.'
			],
			heist_finale: [
				'Weekly Heist wrapped! Full neon celebration across Leonida.',
				'Five stages down — massive Respect boost!'
			],
			note_saved: [
				'Note locked in! Clean mental offload.',
				'Nice capture — keeps cognitive load low during review.'
			],
			idle_tip: [
				'Tip: Drag me to any edge or switch to Reactive mode anytime in Crew Hub.',
				'A single 15m+ Focus block ticks your Precision Hit contract!'
			]
		}
	},
	japanese: {
		id: 'japanese',
		codename: 'Shogun',
		name: 'Yuki "Shogun" Takahashi',
		originLabel: 'Japanese',
		specialty: 'Invariant Notes & Leech Repair',
		tagline: 'Quiet craft, relentless refinement — turn weak spots into blades.',
		accentHex: '#38bdf8',
		glowHex: 'rgba(56, 189, 248, 0.36)',
		audioNotes: [349.23, 440, 523.25],
		duoReplies: [
			'Quiet precision. One strong note saves ten future lapses.',
			'Craft over speed — that’s how leeches stay repaired.'
		],
		tagInLine: 'Notes & Repair desk — Shogun tagging in.',
		sprites: makeSprites('japanese'),
		dialogue: {
			greeting: [
				'One repaired leech is worth ten easy cards. Ready to refine?',
				'Welcome back. Let’s sharpen what slipped yesterday.'
			],
			opener_done: [
				'First strike landed. Keep your stance steady.',
				'Opener complete — calm start, strong finish.'
			],
			daily_mvp: [
				'Daily discipline fulfilled. Craft grows in quiet reps.',
				'MVP complete. Respect earned the honest way.'
			],
			focus_start: [
				'Entering stillness. Give this task your undivided attention.',
				'Timer active — I’ll stay quiet on the sidelines.'
			],
			focus_complete: [
				'Deep work honored. Clean payout added to your ledger.',
				'Focus block complete. Notice how much clearer the problem feels.'
			],
			calibration_sniper: [
				'True self-knowledge — neither arrogant nor hesitant.',
				'Exact calibration. Mastery shows in restraint.'
			],
			suspect_speed: [
				'Haste leaves cracks. Slow past 1.5s for genuine recall.',
				'Speed-click ignored. Real polish cannot be rushed.'
			],
			shield_saved: [
				'Bail Bond preserved your path. Resume with steady focus.',
				'Protected by a Bail Bond — earn another through calibrated reps.'
			],
			heist_finale: [
				'Weekly campaign complete. Five trials overcome.',
				'Heist Finale cleared — disciplined work rewarded.'
			],
			note_saved: [
				'Invariant etched cleanly. That leech won’t trouble you long.',
				'Thoughtful note recorded — craft over clutter.'
			],
			idle_tip: [
				'Tip: Repair Quests reward +$250 and +90 RP when you tame stubborn cards.',
				'Write the core invariant in 1–2 sentences — not a textbook.'
			]
		}
	},
	arabic: {
		id: 'arabic',
		codename: 'Mirage',
		name: 'Layla "Mirage" Al-Mansoor',
		originLabel: 'Arabic',
		specialty: 'Weekly Cadence & Long-Term Mastery',
		tagline: 'Strategic patience — play the 90-day game and own the skyline.',
		accentHex: '#f59e0b',
		glowHex: 'rgba(245, 158, 11, 0.38)',
		audioNotes: [415.3, 523.25, 622.25],
		duoReplies: [
			'Long-game cadence stays golden. Another solid step on the skyline.',
			'Calm, steady, unstoppable across the whole week.'
		],
		tagInLine: 'Mirage scanning the long-term dashboard telemetry.',
		sprites: makeSprites('arabic'),
		dialogue: {
			greeting: [
				'The skyline belongs to those who show up all week. Ready?',
				'Grace under pressure. Let’s build today’s stake.'
			],
			opener_done: [
				'Opener secured. Every empire starts with one decisive move.',
				'First star lit — steady pace from here.'
			],
			daily_mvp: [
				'Daily MVP complete. Long-term cadence stays golden.',
				'Another brick in the vault — clean work today.'
			],
			focus_start: [
				'Timer set. Guard your attention like gold.',
				'Deep focus engaged — I’ll hold the corner until you’re done.'
			],
			focus_complete: [
				'Block completed in style. That’s how high-value skills compound.',
				'Verified session banked — poised and consistent.'
			],
			calibration_sniper: [
				'Sharp judgment. You read the question before it read you.',
				'High-calibration strike — pure confidence backed by proof.'
			],
			suspect_speed: [
				'Too hurried — <1.5s clicks earn nothing in this syndicate.',
				'Pause and actually retrieve the answer first.'
			],
			shield_saved: [
				'Bail Bond covered your absence. Long games allow real life.',
				'Streak protected — let’s lock in today’s cadence.'
			],
			heist_finale: [
				'Weekly Heist Finale claimed! Royal payout delivered.',
				'Five stages mastered across the week — unmatched consistency.'
			],
			note_saved: [
				'Valuable note archived. Knowledge compounds when written.',
				'Saved to your vault — sharp synthesis.'
			],
			idle_tip: [
				'Tip: Set 5 active days/week in Contract & Pacts so rest days stay guilt-free.',
				'Consistency across 4+ weeks unlocks Gold and Platinum Trophies.'
			]
		}
	},
	american: {
		id: 'american',
		codename: 'Starlight',
		name: 'Chloe "Starlight" Vance',
		originLabel: 'American',
		specialty: 'Streak Comebacks & Full-Stack Hustle',
		tagline: 'Vice Beach energy — hype every comeback and stack clean wins.',
		accentHex: '#fb7185',
		glowHex: 'rgba(251, 113, 133, 0.38)',
		audioNotes: [587.33, 739.99, 880],
		duoReplies: [
			'Heck yes! Vice Beach crew stays undefeated today!',
			'Big energy! Keep stacking those clean wins!'
		],
		tagInLine: 'Starlight jumping in — let’s crush this frontend & JS run!',
		sprites: makeSprites('american'),
		dialogue: {
			greeting: [
				'Sunset’s glowing over Vice Beach — let’s knock out a quick Opener!',
				'Good to see you! Ready to stack some Cash and Respect?'
			],
			opener_done: [
				'Boom — Opener done! Feels way easier once you start, right?',
				'★1 Heat on the board! Keep that energy going!'
			],
			daily_mvp: [
				'DAILY MVP! You crushed today’s floor — big win!',
				'Locked and loaded — another day on the streak!'
			],
			focus_start: [
				'Timer’s rolling! You crush this sprint, I’ll hype the finish.',
				'Going quiet for focus mode — see you on the other side!'
			],
			focus_complete: [
				'YES! Full focus block cleared — Cash and RP incoming!',
				'That’s how you lock in! Huge work.'
			],
			calibration_sniper: [
				'Called it! Nail-on-the-head confidence bet!',
				'Zero guesswork — straight sniper accuracy!'
			],
			suspect_speed: [
				'Haha, busted! <1.5s clicks don’t pay out — take a real second!',
				'Slow down speedster, give your memory a fair shot first!'
			],
			shield_saved: [
				'Clutch Bail Bond save! Streak’s still breathing — let’s roll!',
				'Saved by the Bail Bond! Today’s a fresh comeback.'
			],
			heist_finale: [
				'JACKPOT! Weekly Heist Finale complete — massive payout!',
				'All 5 stages crushed! You’re running Vice City this week!'
			],
			note_saved: [
				'Awesome note! Your future self is gonna thank you big time.',
				'Saved! Clean notes = unstoppable review sessions.'
			],
			idle_tip: [
				'Tip: Press Alt+V anytime to toggle me on or off while studying!',
				'Try switching crew members in the Vice Hub whenever you want a fresh vibe.'
			]
		}
	}
};

export function resolveSpecialistForRoute(pathname: string): CompanionId | null {
	const p = pathname.toLowerCase();
	if (
		p.startsWith('/dsa') ||
		p.startsWith('/blind-75') ||
		p.startsWith('/neetcode-150') ||
		p.startsWith('/patterns') ||
		p.startsWith('/data-structures')
	) {
		return 'indian';
	}
	if (
		p.startsWith('/system-design') ||
		p.startsWith('/systems') ||
		p.startsWith('/postgresql-redis') ||
		p.startsWith('/backend')
	) {
		return 'european';
	}
	if (p.startsWith('/notes')) {
		return 'japanese';
	}
	if (p.startsWith('/dashboard')) {
		return 'arabic';
	}
	if (p.startsWith('/javascript') || p.startsWith('/react') || p.startsWith('/machine-coding')) {
		return 'american';
	}
	if (p.startsWith('/python') || p.startsWith('/applied-ai') || p.startsWith('/ai')) {
		return 'latina';
	}
	return null;
}

export const CREW_RANKS: readonly CrewRank[] = [
	{ level: 1, title: 'Street Coder', minRp: 0, badge: 'Lv 1' },
	{ level: 2, title: 'Vice Rookie', minRp: 250, badge: 'Lv 2' },
	{ level: 3, title: 'Ocean Runner', minRp: 700, badge: 'Lv 3' },
	{ level: 4, title: 'Neon Tactician', minRp: 1500, badge: 'Lv 4' },
	{ level: 5, title: 'Heist Specialist', minRp: 3000, badge: 'Lv 5' },
	{ level: 6, title: 'Leonida Enforcer', minRp: 5500, badge: 'Lv 6' },
	{ level: 7, title: 'Vice Captain', minRp: 9500, badge: 'Lv 7' },
	{ level: 8, title: 'Syndicate Architect', minRp: 16000, badge: 'Lv 8' },
	{ level: 9, title: 'Skyline Kingpin', minRp: 28000, badge: 'Lv 9' },
	{ level: 10, title: 'Leonida Legend', minRp: 50000, badge: 'Lv 10' }
];

export const TROPHY_CATALOG: readonly TrophyDefinition[] = [
	// Consistency
	{
		id: 'opener-spark',
		title: 'First Ignition',
		description: 'Log at least 3 verified reviews or 1 solved question.',
		tier: 'bronze',
		category: 'Consistency',
		target: 1
	},
	{
		id: 'streak-3',
		title: 'Three-Night Run',
		description: 'Reach a 3-day active continuity streak.',
		tier: 'bronze',
		category: 'Consistency',
		target: 3
	},
	{
		id: 'streak-7',
		title: 'Seven Nights in Vice',
		description: 'Maintain a 7-day continuity streak.',
		tier: 'silver',
		category: 'Consistency',
		target: 7
	},
	{
		id: 'streak-21',
		title: 'Habit Architect',
		description: 'Maintain a 21-day continuity streak.',
		tier: 'gold',
		category: 'Consistency',
		target: 21
	},
	{
		id: 'streak-60',
		title: 'Untouchable Cadence',
		description: 'Maintain a 60-day continuity streak.',
		tier: 'platinum',
		category: 'Consistency',
		target: 60
	},
	{
		id: 'heist-1',
		title: 'First Score',
		description: 'Complete all 5 stages of a Weekly Heist.',
		tier: 'silver',
		category: 'Consistency',
		target: 1
	},
	{
		id: 'heist-4',
		title: 'Heist Syndicate',
		description: 'Complete 4 Weekly Heist campaigns.',
		tier: 'gold',
		category: 'Consistency',
		target: 4
	},

	// Calibration
	{
		id: 'cal-10',
		title: 'Honest Odds',
		description: 'Record 10 non-suspect Q/W/E confidence bets.',
		tier: 'bronze',
		category: 'Calibration',
		target: 10
	},
	{
		id: 'cal-50',
		title: 'Signal Reader',
		description: 'Record 50 non-suspect Q/W/E confidence bets.',
		tier: 'silver',
		category: 'Calibration',
		target: 50
	},
	{
		id: 'cal-sniper-80',
		title: 'Calibration Sniper',
		description: 'Hold an 80+ Brier score across at least 15 valid samples.',
		tier: 'gold',
		category: 'Calibration',
		target: 80
	},
	{
		id: 'cal-high-hits-25',
		title: 'Zero Bluff',
		description: 'Land 25 high-calibration (75+ Brier) recall hits.',
		tier: 'silver',
		category: 'Calibration',
		target: 25
	},
	{
		id: 'cal-master-200',
		title: 'Ice-Cold Oracle',
		description: 'Record 200 non-suspect confidence bets.',
		tier: 'platinum',
		category: 'Calibration',
		target: 200
	},

	// Focus
	{
		id: 'focus-1',
		title: 'First Lock-In',
		description: 'Complete 1 qualified focus block (10+ minutes).',
		tier: 'bronze',
		category: 'Focus',
		target: 1
	},
	{
		id: 'focus-10',
		title: 'Neon Tunnel Vision',
		description: 'Complete 10 qualified focus blocks (10+ minutes).',
		tier: 'silver',
		category: 'Focus',
		target: 10
	},
	{
		id: 'focus-600m',
		title: 'Ten-Hour Grind',
		description: 'Accumulate 600 minutes (10 hours) of tracked focus.',
		tier: 'gold',
		category: 'Focus',
		target: 600
	},
	{
		id: 'focus-2400m',
		title: 'Deep Work Kingpin',
		description: 'Accumulate 2,400 minutes (40 hours) of tracked focus.',
		tier: 'platinum',
		category: 'Focus',
		target: 2400
	},

	// Mastery
	{
		id: 'reviews-25',
		title: 'Card Shark',
		description: 'Complete 25 verified FSRS flashcard reviews.',
		tier: 'bronze',
		category: 'Mastery',
		target: 25
	},
	{
		id: 'reviews-250',
		title: 'Memory Bank',
		description: 'Complete 250 verified FSRS flashcard reviews.',
		tier: 'silver',
		category: 'Mastery',
		target: 250
	},
	{
		id: 'solves-15',
		title: 'Street Sweeper',
		description: 'Mark 15 roadmap questions as solved.',
		tier: 'bronze',
		category: 'Mastery',
		target: 15
	},
	{
		id: 'solves-75',
		title: 'Blind 75 Cleaner',
		description: 'Mark 75 roadmap questions as solved.',
		tier: 'gold',
		category: 'Mastery',
		target: 75
	},
	{
		id: 'notes-10',
		title: 'Vault Keeper',
		description: 'Write 10 substantial invariant notes (20+ characters).',
		tier: 'bronze',
		category: 'Mastery',
		target: 10
	},
	{
		id: 'repair-3',
		title: 'Leech Hunter',
		description: 'Complete 3 Weak-Spot Repair Quests.',
		tier: 'gold',
		category: 'Mastery',
		target: 3
	},

	// Crew
	{
		id: 'crew-bond-5',
		title: 'Trusted Partner',
		description: 'Reach Bond Level 5 with any companion.',
		tier: 'silver',
		category: 'Crew',
		target: 5
	},
	{
		id: 'crew-bond-10',
		title: 'Ride or Die',
		description: 'Reach maximum Bond Level 10 with any companion.',
		tier: 'platinum',
		category: 'Crew',
		target: 10
	}
];
