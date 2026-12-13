<script lang="ts">
	import AppShell from '$lib/components/AppShell.svelte';
	import SeoHead from '$lib/components/SeoHead.svelte';

	const lastUpdated = 'December 13, 2026';
</script>

<SeoHead
	title="Terms of Service | Prepin"
	description="Terms of Service for Prepin — rules, user responsibilities, disclaimers, limitation of liability, and governing terms for using Prepin."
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
					Last updated: {lastUpdated} · Applies to <a href="https://prepin.pawel.in">prepin.pawel.in</a> and the Prepin web, desktop, and mobile applications.
				</p>
			</header>

			<section>
				<h2>1. Acceptance of Terms &amp; Eligibility</h2>
				<p>
					These Terms of Service (&ldquo;Terms&rdquo;) form a legally binding agreement between you and Pawel Borkar, operator of Prepin (&ldquo;Prepin,&rdquo; &ldquo;we,&rdquo; &ldquo;us,&rdquo; or &ldquo;our&rdquo;), governing your access to and use of <a href="https://prepin.pawel.in">prepin.pawel.in</a>, our web, desktop, and mobile applications, and any related cloud sync or integration features (collectively, the &ldquo;Service&rdquo;).
				</p>
				<p>
					By accessing or using the Service, you agree to be bound by these Terms and our{' '}
					<a href="/privacy">Privacy Policy</a>. You represent that you are at least 13 years old (or the minimum age of digital consent in your jurisdiction), have the legal capacity to enter into these Terms, and, if you are under the age of majority, have obtained parent or legal guardian consent where required by law. If you do not agree to these Terms, do not use the Service.
				</p>
			</section>

			<section>
				<h2>2. Description of Service &amp; Educational Purpose Only</h2>
				<p>
					Prepin provides technical interview study roadmaps, practice questions, spaced-repetition flashcards, study timers, personal note-taking tools, optional cloud backup and synchronization, optional external workspace synchronization (such as Notion), and optional peer accountability groups (Study Pacts).
				</p>
				<p>
					<strong>No Guarantee of Outcomes or Accuracy:</strong> The Service is provided solely as a self-directed educational study aid. We do not guarantee that using Prepin will result in passing any interview, receiving any job offer, or achieving any career outcome. Practice prompts, sample answers, frequency ratings, and study guides may contain errors, omissions, or outdated information, and we assume no obligation to verify, update, or correct any content.
				</p>
			</section>

			<section>
				<h2>3. Accounts &amp; Account Security</h2>
				<p>
					You may use local study features without registering. If you choose to create or access a cloud-synced account using a third-party sign-in provider (such as Google or GitHub), you agree that:
				</p>
				<ul>
					<li>You are solely responsible for maintaining the security and confidentiality of your sign-in accounts and connected third-party workspaces.</li>
					<li>You are responsible for all activity, notes, and sync operations performed under your account.</li>
					<li>You will notify us promptly at <a href="mailto:hi@pawel.in">hi@pawel.in</a> if you suspect any unauthorized access to or misuse of your account.</li>
				</ul>
			</section>

			<section>
				<h2>4. Free Service &amp; Future Paid Plans</h2>
				<p>
					Prepin&apos;s current core features and optional cloud synchronization are offered free of charge. We reserve the right, at our sole discretion, to introduce paid subscription plans, premium features, or usage limits in the future. If we introduce any paid plans or fees, the applicable pricing, billing terms, renewal rules, and refund terms will be clearly presented to you before you choose to purchase or subscribe. You will never be charged without your prior affirmative consent.
				</p>
			</section>

			<section>
				<h2>5. Your Content &amp; Intellectual Property</h2>
				<ul>
					<li>
						<strong>Your Study Content:</strong> You retain full ownership of the personal notes, custom flashcards, and other materials you create or upload to Prepin (&ldquo;User Content&rdquo;). By using cloud backup or external workspace sync, you grant Prepin a limited, worldwide, non-exclusive, royalty-free license to host, store, copy, process, back up, and transmit your User Content solely as needed to provide and maintain the Service for you.
					</li>
					<li>
						<strong>Your Responsibility for Content:</strong> You represent and warrant that you have all rights necessary to submit or sync your User Content and that your User Content does not infringe any third party&apos;s intellectual property, privacy, or other legal rights, or violate applicable law.
					</li>
					<li>
						<strong>Prepin Intellectual Property:</strong> Except for User Content and third-party materials, the Service, its curated structure, design, visual assets, branding, trademarks, and original materials are owned by Prepin and its licensors and are protected by applicable intellectual property laws. Where underlying software source code is published under an open-source license in our repository, that open-source license governs your rights to the source code itself, while these Terms govern your use of the hosted Service, cloud infrastructure, and Prepin branding.
					</li>
				</ul>
			</section>

			<section>
				<h2>6. Acceptable Use</h2>
				<p>You agree not to misuse the Service. Specifically, you must not:</p>
				<ul>
					<li>Attempt to gain unauthorized access to the Service, other users&apos; accounts or data, or our servers and databases.</li>
					<li>Circumvent security controls, authentication checks, or usage and rate limits, or use automated tools to scrape, overload, or disrupt the Service.</li>
					<li>Upload, transmit, or store malicious software, harmful payloads, unlawful material, or content that infringes third-party rights.</li>
					<li>Use Study Pacts or any shared feature to harass, impersonate, spam, or harm other users.</li>
					<li>Use the Service in violation of any applicable local, national, or international law or regulation.</li>
				</ul>
			</section>

			<section>
				<h2>7. Third-Party Services &amp; External Links</h2>
				<p>
					The Service integrates with or links to third-party platforms and websites (such as Google, GitHub, Notion, coding practice platforms, and reference articles). Those third-party services are governed solely by their own terms and privacy policies. Prepin does not endorse, control, or assume any responsibility or liability for the availability, security, accuracy, or practices of any third-party service or external website.
				</p>
			</section>

			<section>
				<h2>8. Backups, Service Changes &amp; Termination</h2>
				<p>
					<strong>Your Backup Responsibility:</strong> While we take reasonable care to operate cloud synchronization reliably, we do not guarantee that cloud backups will never experience loss, corruption, or downtime. You are solely responsible for maintaining independent offline backups of important notes and study records using the app&apos;s <strong>Export &amp; Restore</strong> feature.
				</p>
				<p>
					<strong>Changes &amp; Availability:</strong> We may modify, update, suspend, or discontinue any part of the Service (including features, content, or storage limits) at any time, with or without notice, without any liability to you.
				</p>
				<p>
					<strong>Termination:</strong> You may stop using Prepin or permanently delete your cloud account at any time from <strong>Cloud Backup → Sync Options → Delete Cloud Account</strong>. We reserve the right to suspend or terminate your access immediately, with or without notice, if we believe you have violated these Terms, abused the Service, or created legal, security, or operational risk, without any liability to you.
				</p>
			</section>

			<section>
				<h2>9. Disclaimer of Warranties</h2>
				<p>
					TO THE MAXIMUM EXTENT PERMITTED BY APPLICABLE LAW, THE SERVICE AND ALL CONTENT, FEATURES, AND SYNC INTEGRATIONS ARE PROVIDED ON AN &ldquo;AS IS&rdquo; AND &ldquo;AS AVAILABLE&rdquo; BASIS, WITH ALL FAULTS AND WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, WHETHER EXPRESS, IMPLIED, OR STATUTORY. WE EXPRESSLY DISCLAIM ALL IMPLIED WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, TITLE, NON-INFRINGEMENT, ACCURACY, COMPLETENESS, RELIABILITY, QUIET ENJOYMENT, AND UNINTERRUPTED OR ERROR-FREE OPERATION.
				</p>
			</section>

			<section>
				<h2>10. Limitation of Liability</h2>
				<p>
					TO THE MAXIMUM EXTENT PERMITTED BY APPLICABLE LAW, IN NO EVENT SHALL PREPIN, ITS OPERATOR (PAWEL BORKAR), CONTRIBUTORS, AFFILIATES, OR SERVICE PROVIDERS BE LIABLE TO YOU OR ANY THIRD PARTY FOR ANY INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL, EXEMPLARY, OR PUNITIVE DAMAGES, OR FOR ANY LOSS OF DATA, NOTES, STUDY PROGRESS, PROFITS, REVENUE, BUSINESS, GOODWILL, OR EMPLOYMENT OR INTERVIEW OPPORTUNITIES, ARISING OUT OF OR IN CONNECTION WITH YOUR ACCESS TO, USE OF, OR INABILITY TO USE THE SERVICE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGES AND REGARDLESS OF THE LEGAL THEORY (CONTRACT, TORT, NEGLIGENCE, STRICT LIABILITY, OR OTHERWISE).
				</p>
				<p>
					TO THE MAXIMUM EXTENT PERMITTED BY APPLICABLE LAW, OUR TOTAL AGGREGATE LIABILITY FOR ANY AND ALL CLAIMS ARISING OUT OF OR RELATING TO THE SERVICE OR THESE TERMS SHALL NOT EXCEED THE TOTAL AMOUNT YOU ACTUALLY PAID TO US FOR THE SERVICE IN THE TWELVE (12) MONTHS IMMEDIATELY PRECEDING THE EVENT GIVING RISE TO LIABILITY (WHICH IS ZERO FOR FREE USERS), OR, ONLY IF APPLICABLE LAW PROHIBITS A ZERO-LIABILITY CAP, THE MINIMUM AMOUNT PERMITTED BY SUCH LAW.
				</p>
			</section>

			<section>
				<h2>11. Indemnification</h2>
				<p>
					To the maximum extent permitted by applicable law, you agree to defend, indemnify, and hold harmless Prepin, its operator (Pawel Borkar), and its service providers from and against any and all claims, demands, damages, losses, liabilities, costs, and reasonable legal fees arising out of or relating to: (a) your User Content; (b) your use or misuse of the Service; (c) your violation of these Terms or our Privacy Policy; or (d) your violation of any applicable law or third-party right.
				</p>
			</section>

			<section>
				<h2>12. Governing Law &amp; Dispute Resolution</h2>
				<p>
					These Terms and any dispute or claim arising out of or relating to them or the Service are governed by and construed in accordance with the laws of India, without regard to conflict-of-law principles.
				</p>
				<p>
					Before initiating any formal legal proceeding, you agree to first contact us at <a href="mailto:hi@pawel.in">hi@pawel.in</a> with a brief written description of the dispute and allow at least thirty (30) days to attempt to resolve it informally in good faith.
				</p>
				<p>
					If a dispute is not resolved informally, it shall be resolved exclusively through binding arbitration under the Arbitration and Conciliation Act, 1996 (conducted in English), or, for claims that cannot legally be arbitrated, in the competent courts in India, to whose exclusive jurisdiction you irrevocably submit. To the fullest extent permitted by law, all claims must be brought strictly in your individual capacity and not as a plaintiff or class member in any purported class, collective, or representative proceeding.
				</p>
			</section>

			<section>
				<h2>13. General Provisions &amp; Contact</h2>
				<ul>
					<li>
						<strong>Force Majeure:</strong> We are not liable for any delay or failure in performance resulting from causes beyond our reasonable control, including internet or cloud infrastructure outages, third-party platform failures, natural disasters, war, or governmental actions.
					</li>
					<li>
						<strong>Entire Agreement &amp; Severability:</strong> These Terms and our Privacy Policy constitute the entire agreement between you and Prepin regarding the Service. If any provision is held invalid or unenforceable, that provision will be enforced to the maximum extent permissible and the remaining provisions will remain in full force and effect.
					</li>
					<li>
						<strong>No Waiver &amp; Assignment:</strong> Our failure to enforce any right or provision does not constitute a waiver of that right. You may not assign these Terms without our prior written consent; we may freely assign or transfer our rights and obligations under these Terms.
					</li>
					<li>
						<strong>Updates to Terms:</strong> We may update these Terms from time to time by posting the revised version on this page with an updated &ldquo;Last updated&rdquo; date. Your continued use of the Service after any update takes effect constitutes acceptance of the revised Terms.
					</li>
					<li>
						<strong>Contact:</strong> Questions, notices, or legal inquiries regarding these Terms may be sent to <a href="mailto:hi@pawel.in">hi@pawel.in</a>.
					</li>
				</ul>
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
