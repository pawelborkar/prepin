<script lang="ts">
	import AppShell from '$lib/components/AppShell.svelte';
	import SeoHead from '$lib/components/SeoHead.svelte';

	const lastUpdated = 'December 10, 2026';
</script>

<SeoHead
	title="Terms of Service | Prepin"
	description="Terms of Service for Prepin — technical interview preparation, spaced-repetition flashcards, Markdown notes, and optional cloud sync."
	path="/terms"
/>

<AppShell activePath="/terms">
	{#snippet breadcrumb()}
		<nav class="cr-breadcrumb" aria-label="Breadcrumb">
			<a href="/">Home</a>
			<span aria-hidden="true">/</span>
			<span aria-current="page">Terms of Service</span>
		</nav>
	{/snippet}

	{#snippet children()}
		<article class="cr-legal-doc cr-glass">
			<header class="cr-legal-head">
				<h1 class="cr-h1" id="cr-title" tabindex="-1">Terms of Service</h1>
				<p class="cr-legal-meta">
					Last updated: {lastUpdated} · Applies to <a href="https://prepin.pawel.in">prepin.pawel.in</a> and the Prepin desktop/mobile apps.
				</p>
			</header>

			<section>
				<h2>1. Acceptance of Terms</h2>
				<p>
					By accessing or using Prepin, you agree to these Terms of Service and our{' '}
					<a href="/privacy">Privacy Policy</a>. If you do not agree, please discontinue use of the
					site and cloud sync services.
				</p>
			</section>

			<section>
				<h2>2. Description of Service</h2>
				<p>
					Prepin provides interactive interview preparation tracks, spaced-repetition flashcards,
					local Markdown note-taking, and optional cloud synchronization across devices using Google
					or GitHub sign-in, plus optional Notion integration and Study Pacts.
				</p>
			</section>

			<section>
				<h2>3. Accounts &amp; Acceptable Use</h2>
				<ul>
					<li>
						You are responsible for keeping your third-party OAuth accounts (Google, GitHub, Notion)
						secure and for any activity synced under your account.
					</li>
					<li>
						You agree not to abuse API rate limits, attempt unauthorized access to other users&apos;
						data, upload malicious payloads, or disrupt service availability.
					</li>
					<li>
						You retain ownership of the personal notes and flashcards you create in Prepin.
					</li>
				</ul>
			</section>

			<section>
				<h2>4. Termination &amp; Data Deletion</h2>
				<p>
					You may stop using Prepin or permanently delete your cloud account and synced data at any
					time from <strong>Cloud Backup → Sync Options → Delete Cloud Account</strong>. We recommend
					exporting a local backup (Markdown or JSON) before deleting your cloud data. We may
					suspend accounts that violate these terms or compromise service integrity.
				</p>
			</section>

			<section>
				<h2>5. Disclaimers &amp; Limitation of Liability</h2>
				<p>
					Prepin and its educational content are provided on an &ldquo;as is&rdquo; and &ldquo;as
					available&rdquo; basis without warranties of any kind. While we take care to keep cloud
					sync reliable, you should maintain periodic local backups of important notes. To the
					maximum extent permitted by law, Prepin and its maintainer are not liable for indirect,
					incidental, or consequential damages arising from your use of the service.
				</p>
			</section>

			<section>
				<h2>6. Contact</h2>
				<p>
					Questions about these Terms can be sent to{' '}
					<a href="mailto:hi@pawel.in">hi@pawel.in</a>.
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

	@media (max-width: 640px) {
		.cr-legal-doc {
			padding: 20px 18px;
		}
	}
</style>
