<script lang="ts">
	import AppShell from '$lib/components/AppShell.svelte';
	import SeoHead from '$lib/components/SeoHead.svelte';

	const lastUpdated = 'December 13, 2026';
</script>

<SeoHead
	title="Privacy Policy | Prepin"
	description="Privacy Policy for Prepin — how device storage, optional Google or GitHub sign-in, cloud backup, workspace sync, and analytics handle your information."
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
					Last updated: {lastUpdated} · Applies to <a href="https://prepin.pawel.in">prepin.pawel.in</a> and the Prepin web, desktop, and mobile applications.
				</p>
			</header>

			<section>
				<h2>1. Introduction &amp; Scope</h2>
				<p>
					Prepin (&ldquo;Prepin,&rdquo; &ldquo;we,&rdquo; &ldquo;us,&rdquo; or &ldquo;our&rdquo;) is operated by Pawel Borkar. This Privacy Policy explains how we collect, use, store, share, and protect information when you visit <a href="https://prepin.pawel.in">prepin.pawel.in</a> or use our web, desktop, and mobile applications (collectively, the &ldquo;Service&rdquo;).
				</p>
				<p>
					By accessing or using the Service, you acknowledge that you have read and understood this Privacy Policy. If you do not agree with our practices, please discontinue use of the Service and delete any synced cloud account you have created.
				</p>
			</section>

			<section>
				<h2>2. Information We Collect</h2>
				<p>
					You can browse study guides, take notes, use study timers, and review flashcards without creating an account. Depending on how you use the Service, we handle the following categories of information:
				</p>
				<ul>
					<li>
						<strong>Information Stored Only on Your Device:</strong> By default, your study progress, personal notes, flashcards, timer history, and settings are saved locally on your own device and are not sent to our servers unless you choose to enable Cloud Backup &amp; Sync.
					</li>
					<li>
						<strong>Account &amp; Sign-In Information:</strong> If you choose to sign in with a third-party provider such as <strong>Google</strong> or <strong>GitHub</strong>, we receive only basic identity information needed to create and recognize your account—specifically a unique account identifier from that provider, your email address, display name, and profile picture. We never request access to your private emails, files, calendars, contacts, or code repositories.
					</li>
					<li>
						<strong>Cloud-Synced Study Content:</strong> When you sign in and enable cloud synchronization, we store the study materials you choose to back up, including your personal notes, flashcards, review history, checklist progress, study timer records, and app preferences.
					</li>
					<li>
						<strong>Optional Connected Workspaces (such as Notion):</strong> Only if you choose to connect an external workspace such as Notion, we store an encrypted access credential and links to the workspace pages you select so your study notes can stay synchronized.
					</li>
					<li>
						<strong>Optional Study Pacts &amp; Group Benchmarks:</strong> If you opt into Study Pacts or community benchmarks, we store the display name you choose and your weekly study goals so pact members can track shared progress. Group statistics are shown only when enough participants have opted in to protect individual privacy.
					</li>
					<li>
						<strong>Usage, Diagnostic &amp; Device Information:</strong> We collect basic interaction and diagnostic data—such as pages viewed, features used, error logs, general performance measurements, and device or browser type—to keep the Service reliable and diagnose issues.
					</li>
				</ul>
			</section>

			<section>
				<h2>3. How We Use Information</h2>
				<p>We use the information we collect strictly for legitimate operational purposes, including to:</p>
				<ul>
					<li>Authenticate your identity, keep you signed in securely, and protect against unauthorized access.</li>
					<li>Provide, maintain, and synchronize your notes, flashcards, timers, and progress across your devices.</li>
					<li>Operate optional features you explicitly enable, such as Notion workspace sync and Study Pacts.</li>
					<li>Monitor uptime, prevent abuse or automated attacks, troubleshoot bugs, and improve the Service.</li>
					<li>Respond to your support, deletion, or legal inquiries and comply with applicable legal obligations.</li>
				</ul>
				<p>
					<strong>No Sale of Personal Data &amp; No AI Training:</strong> We do not sell, rent, or trade your personal information. We do not share your personal information with advertisers or data brokers, and we do not use your private study notes or account data from Google or GitHub to train artificial intelligence or machine learning models.
				</p>
			</section>

			<section>
				<h2>4. Google API Services User Data Policy</h2>
				<p>
					If you sign in using Google, Prepin&apos;s use and transfer to any other application of information received from Google APIs strictly adheres to the{' '}
					<a
						href="https://developers.google.com/terms/api-data-user-data-policy"
						target="_blank"
						rel="noopener noreferrer"
					>
						Google API Services User Data Policy
					</a>
					, including the Limited Use requirements. Google user data is used solely to authenticate your Prepin account and provide user-facing cloud sync features you request.
				</p>
			</section>

			<section>
				<h2>5. Cookies, Device Storage &amp; Analytics Controls</h2>
				<ul>
					<li>
						<strong>Essential Session &amp; Security Cookies:</strong> When you sign in, we use strictly necessary security cookies solely to keep your session authenticated and protect the sign-in process against unauthorized requests. We do not use third-party advertising or cross-site tracking cookies.
					</li>
					<li>
						<strong>Product Analytics &amp; Diagnostics:</strong> We use privacy-focused analytics to understand feature usage and resolve technical errors. If you have not signed in, your usage data is not tied to a personal profile. Automated diagnostics mask typed inputs and private study notes, and sensitive sign-in details are removed before analytics data is transmitted.
					</li>
					<li>
						<strong>Your Analytics Choice:</strong> You may pause or resume usage analytics on your device at any time using the <strong>Usage Analytics</strong> switch in the app sidebar.
					</li>
				</ul>
			</section>

			<section>
				<h2>6. How We Share Information</h2>
				<p>We share information only in the limited situations described below:</p>
				<ul>
					<li>
						<strong>Service Providers:</strong> With trusted third-party cloud hosting, database, security, and analytics providers that process data on our behalf solely to operate and protect the Service, subject to confidentiality and security obligations.
					</li>
					<li>
						<strong>User-Authorized Integrations:</strong> With third-party services you choose to connect (such as Google, GitHub, or Notion) as required to complete sign-in or synchronize your notes.
					</li>
					<li>
						<strong>Study Pact Participants:</strong> If you join a Study Pact, your chosen display name and weekly consistency metrics are visible to the other members of that pact.
					</li>
					<li>
						<strong>Legal &amp; Safety Compliance:</strong> When we believe disclosure is reasonably necessary to comply with applicable law, regulation, legal process, or enforceable governmental request, or to protect the rights, safety, and security of Prepin, our users, or the public.
					</li>
					<li>
						<strong>Business Transfers:</strong> In connection with a merger, acquisition, reorganization, or sale of all or part of our assets, in which case notice will be provided on this page if your information becomes subject to a different privacy policy.
					</li>
				</ul>
			</section>

			<section>
				<h2>7. Data Security</h2>
				<p>
					We implement reasonable administrative, technical, and organizational safeguards—such as encrypted connections, restricted database access, and encrypted storage for connected workspace credentials—designed to protect your information against unauthorized access, loss, or alteration.
				</p>
				<p>
					However, no internet transmission or electronic storage system is completely secure. We cannot guarantee absolute security, and you use cloud synchronization at your own discretion. We strongly encourage you to keep periodic offline backups of important notes using the app&apos;s export feature.
				</p>
			</section>

			<section>
				<h2>8. Data Retention, Deletion &amp; Your Privacy Rights</h2>
				<p>
					We retain your cloud-synced information only for as long as your account remains active or as reasonably needed to comply with legal obligations, resolve disputes, and enforce our agreements. You can control or delete your information at any time:
				</p>
				<ul>
					<li>
						<strong>Export Your Data:</strong> You can export your notes and study data from the app at any time using the <strong>Export &amp; Restore</strong> option in the sidebar.
					</li>
					<li>
						<strong>Instant Self-Serve Account Deletion:</strong> Open <strong>Cloud Backup → Sync Options</strong> and select <strong>Delete Cloud Account</strong> to permanently erase your cloud account, synced notes, flashcards, review history, Study Pact memberships, and Notion connection records from our servers.
					</li>
					<li>
						<strong>Disconnect Third-Party Access:</strong> You may revoke Prepin&apos;s access at any time from your{' '}
						<a
							href="https://myaccount.google.com/permissions"
							target="_blank"
							rel="noopener noreferrer"
						>
							Google Account Permissions
						</a>
						, GitHub Authorized Applications, or Notion workspace settings.
					</li>
					<li>
						<strong>Privacy Requests:</strong> Depending on where you live, you may have rights to access, correct, export, or delete your personal data, or object to or restrict certain processing. You can submit any privacy request by emailing <a href="mailto:hi@pawel.in">hi@pawel.in</a>. We will verify and respond to requests in accordance with applicable law.
					</li>
				</ul>
				<p>
					Note that deleting your cloud account does not automatically erase data stored locally on your own device; you can clear local data through the app or your browser/device settings.
				</p>
			</section>

			<section>
				<h2>9. International Data Transfers</h2>
				<p>
					Prepin operates globally using distributed cloud infrastructure. As a result, your information may be transferred to, stored, and processed in countries outside your country of residence, including India, the United States, and other jurisdictions where our infrastructure or analytics providers operate. Where required by law, we rely on appropriate contractual or legal safeguards for cross-border transfers.
				</p>
			</section>

			<section>
				<h2>10. Children&apos;s Privacy</h2>
				<p>
					The Service is intended for general educational and professional interview preparation and is not directed to children under the age of 13 (or the applicable minimum age of digital consent in your jurisdiction). We do not knowingly collect personal information from children. If you believe a child has provided us with personal information, please contact <a href="mailto:hi@pawel.in">hi@pawel.in</a> so we can promptly delete it.
				</p>
			</section>

			<section>
				<h2>11. Changes &amp; Contact</h2>
				<p>
					We may update this Privacy Policy from time to time as our features or legal requirements evolve. Any changes will be posted on this page with an updated &ldquo;Last updated&rdquo; date, and your continued use of the Service after changes take effect constitutes your acceptance of the revised policy.
				</p>
				<p>
					If you have questions, concerns, or requests regarding this Privacy Policy or your personal information, please contact us at <a href="mailto:hi@pawel.in">hi@pawel.in</a>. Please also review our <a href="/terms">Terms of Service</a>.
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
