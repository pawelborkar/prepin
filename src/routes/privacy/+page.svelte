<script lang="ts">
	import AppShell from '$lib/components/AppShell.svelte';
	import SeoHead from '$lib/components/SeoHead.svelte';

	const lastUpdated = 'December 10, 2026';
</script>

<SeoHead
	title="Privacy Policy | Prepin"
	description="Privacy Policy for Prepin — how local study storage, Google and GitHub sign-in, Cloudflare D1 cloud sync, and optional Notion sync handle your data."
	path="/privacy"
/>

<AppShell activePath="/privacy">
	{#snippet breadcrumb()}
		<nav class="cr-breadcrumb" aria-label="Breadcrumb">
			<a href="/">Home</a>
			<span aria-hidden="true">/</span>
			<span aria-current="page">Privacy Policy</span>
		</nav>
	{/snippet}

	{#snippet children()}
		<article class="cr-legal-doc cr-glass">
			<header class="cr-legal-head">
				<h1 class="cr-h1" id="cr-title" tabindex="-1">Privacy Policy</h1>
				<p class="cr-legal-meta">
					Last updated: {lastUpdated} · Applies to <a href="https://prepin.pawel.in">prepin.pawel.in</a> and the Prepin desktop/mobile apps.
				</p>
			</header>

			<section>
				<h2>1. Overview &amp; Local-First Design</h2>
				<p>
					Prepin is a local-first technical interview preparation workbench. You can browse all
					questions, take Markdown notes, study FSRS flashcards, and track roadmap progress without
					creating an account. By default, your study data stays in your browser or app storage
					(<code>IndexedDB</code> and <code>localStorage</code>) on your own device.
				</p>
			</section>

			<section>
				<h2>2. Information We Collect When You Sign In</h2>
				<p>
					If you choose to enable Cloud Backup &amp; Sync using <strong>Google Sign-In</strong> or
					<strong>GitHub OAuth</strong>, Prepin requests only basic identity scopes:
				</p>
				<ul>
					<li>
						<strong>Google Sign-In</strong> (<code>openid</code>, <code>email</code>,
						<code>profile</code>): your unique Google account subject ID (<code>sub</code>),
						verified email address, display name, and profile avatar URL. We do not request access to
						Gmail, Google Drive, Calendar, Contacts, or any other Google user data.
					</li>
					<li>
						<strong>GitHub OAuth</strong> (<code>read:user</code>, <code>user:email</code>): your
						GitHub user ID, username, display name, and avatar URL.
					</li>
				</ul>
				<p>
					When signed in, we also store the study data you explicitly sync to your cloud backup in
					Cloudflare D1: Markdown notes, FSRS flashcard schedules and review logs, checklist progress,
					and app preferences.
				</p>
			</section>

			<section>
				<h2>3. Optional Integrations &amp; Social Features</h2>
				<ul>
					<li>
						<strong>Notion Two-Way Sync (optional):</strong> Only if you explicitly connect a
						Notion workspace, Prepin stores an encrypted OAuth token and page/database sync
						mappings to synchronize your study notes with your chosen Notion database.
					</li>
					<li>
						<strong>Study Pacts &amp; Anonymized Benchmarks (optional):</strong> Opting into Study
						Pacts stores your chosen display alias and weekly goal metrics so pact members can track
						shared consistency. Cohort percentiles are computed only when at least 5 users are opted
						in.
					</li>
				</ul>
			</section>

			<section>
				<h2>4. How We Use Information &amp; Google Limited Use Policy</h2>
				<p>We use your account and synced study data strictly to:</p>
				<ul>
					<li>Authenticate your session via an encrypted, <code>HttpOnly</code> cookie (<code>os_session</code>).</li>
					<li>Synchronize your notes, flashcards, and progress across your devices.</li>
					<li>Operate optional Study Pacts and Notion note synchronization when you enable them.</li>
				</ul>
				<p>
					<strong>Google API Services User Data Policy:</strong> Prepin&apos;s use and transfer to
					any other app of information received from Google APIs adheres to the{' '}
					<a
						href="https://developers.google.com/terms/api-data-user-data-policy"
						target="_blank"
						rel="noopener noreferrer"
					>
						Google API Services User Data Policy
					</a>
					, including the Limited Use requirements. We never sell your personal data, never share it
					with advertisers or data brokers, and never use Google user data to train AI or machine
					learning models.
				</p>
			</section>

			<section>
				<h2>5. Infrastructure, Cookies, Analytics &amp; Security</h2>
				<p>
					Prepin runs on Cloudflare Pages, Cloudflare Workers/Functions, and Cloudflare D1.
					Authentication relies on a single strictly necessary <code>HttpOnly</code>,{' '}
					<code>SameSite=Lax</code>, <code>Secure</code> session cookie (<code>os_session</code>)
					and a short-lived OAuth state cookie (<code>os_oauth_state</code>) used solely to prevent
					CSRF during sign-in. We do not set third-party advertising cookies.
				</p>
				<p>
					<strong>First-Party Product Analytics (PostHog):</strong> Prepin uses PostHog routed
					through our own <code>/ingest</code> proxy with cookieless <code>localStorage</code>{' '}
					persistence to measure study flows, reliability, and performance. Person Profiles are
					created only when you sign in to sync your account; unauthenticated visitors remain
					anonymous. Session replay masks all inputs and private note previews (<code>.os-note-preview</code>,{' '}
					<code>.ph-mask</code>), and sensitive OAuth query parameters are redacted before leaving
					your browser. You can pause or resume analytics on this device at any time using the{' '}
					<strong>Usage Analytics</strong> toggle at the bottom of the sidebar.
				</p>
			</section>

			<section>
				<h2>6. Data Retention &amp; Account Deletion</h2>
				<p>
					Your synced data is retained while your account remains active. You can remove your data
					or disconnect at any time:
				</p>
				<ul>
					<li>
						<strong>Self-serve cloud deletion:</strong> Open <strong>Cloud Backup → Sync Options</strong>{' '}
						and click <strong>Delete Cloud Account</strong> to immediately and permanently delete
						your user record, synced notes, flashcards, review logs, Study Pact memberships, and
						Notion link records from Cloudflare D1.
					</li>
					<li>
						<strong>Revoke Google permissions:</strong> You can revoke Prepin&apos;s access at any
						time from your{' '}
						<a
							href="https://myaccount.google.com/permissions"
							target="_blank"
							rel="noopener noreferrer"
						>
							Google Account Permissions
						</a>{' '}
						page.
					</li>
					<li>
						<strong>Email request:</strong> You can also request deletion or ask privacy questions
						by emailing <a href="mailto:hi@pawel.in">hi@pawel.in</a>.
					</li>
				</ul>
			</section>

			<section>
				<h2>7. Changes &amp; Contact</h2>
				<p>
					We may update this Privacy Policy as features evolve and will update the date at the top of
					this page. Questions or privacy requests can be sent to{' '}
					<a href="mailto:hi@pawel.in">hi@pawel.in</a>. See also our{' '}
					<a href="/terms">Terms of Service</a>.
				</p>
			</section>
		</article>
	{/snippet}
</AppShell>

<style>
	.cr-legal-doc {
		max-width: 780px;
		margin: 12px 0 8px;
		padding: 28px 30px;
		border-radius: 16px;
		display: grid;
		gap: 20px;
		line-height: 1.65;
	}

	.cr-legal-head {
		border-bottom: 1px solid var(--cr-border);
		padding-bottom: 14px;
	}

	.cr-legal-meta {
		margin: 8px 0 0;
		font-size: 0.86rem;
		color: var(--cr-secondary);
	}

	.cr-legal-doc section {
		display: grid;
		gap: 8px;
	}

	.cr-legal-doc h2 {
		margin: 0;
		font-size: 1.05rem;
		font-weight: 650;
		color: var(--cr-text);
	}

	.cr-legal-doc p,
	.cr-legal-doc ul {
		margin: 0;
		font-size: 0.92rem;
		color: var(--cr-secondary);
	}

	.cr-legal-doc ul {
		padding-left: 1.25rem;
		display: grid;
		gap: 6px;
	}

	.cr-legal-doc strong {
		color: var(--cr-text);
	}

	.cr-legal-doc a {
		color: var(--cr-accent);
		text-decoration: underline;
		text-underline-offset: 2px;
	}

	.cr-legal-doc code {
		font-size: 0.84em;
		padding: 0.1em 0.35em;
		border-radius: 5px;
		background: var(--cr-elevated);
		border: 1px solid var(--cr-border);
		color: var(--cr-text);
	}

	@media (max-width: 640px) {
		.cr-legal-doc {
			padding: 20px 18px;
		}
	}
</style>
