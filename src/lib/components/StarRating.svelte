<script lang="ts">
	interface Props {
		rating: number;
		max?: number;
		prefix?: string;
		showValue?: boolean;
		size?: 'sm' | 'md';
	}

	let {
		rating,
		max = 5,
		prefix = '',
		showValue = true,
		size = 'sm'
	}: Props = $props();

	const clamped = $derived(
		Number.isFinite(rating) ? Math.max(0, Math.min(max, rating)) : 0
	);
	const formatted = $derived(clamped.toFixed(1));
	const ariaLabel = $derived(
		`${prefix ? `${prefix} ` : ''}${formatted} out of ${max} stars`
	);
	const indices = $derived(Array.from({ length: max }, (_, i) => i));
</script>

<span
	class="cr-rating"
	class:cr-rating--md={size === 'md'}
	role="img"
	aria-label={ariaLabel}
	title={ariaLabel}
>
	{#if prefix}
		<span class="cr-rating-prefix" aria-hidden="true">{prefix}</span>
	{/if}
	{#if showValue}
		<span class="cr-rating-val" aria-hidden="true">{formatted}</span>
	{/if}
	<span class="cr-rating-stars" aria-hidden="true">
		{#each indices as i}
			{@const fillPct = Math.round(Math.max(0, Math.min(1, clamped - i)) * 100)}
			<span class="cr-star-slot">
				<svg class="cr-star-svg cr-star-svg--empty" viewBox="0 0 20 20">
					<path
						d="M10 1.6l2.47 5.01 5.53.8-4 3.9.94 5.51L10 14.22l-4.94 2.6.94-5.51-4-3.9 5.53-.8L10 1.6z"
					/>
				</svg>
				{#if fillPct > 0}
					<span class="cr-star-fill" style={`width:${fillPct}%`}>
						<svg class="cr-star-svg cr-star-svg--full" viewBox="0 0 20 20">
							<path
								d="M10 1.6l2.47 5.01 5.53.8-4 3.9.94 5.51L10 14.22l-4.94 2.6.94-5.51-4-3.9 5.53-.8L10 1.6z"
							/>
						</svg>
					</span>
				{/if}
			</span>
		{/each}
	</span>
</span>

<style>
	.cr-rating {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		font-variant-numeric: tabular-nums;
		line-height: 1;
		white-space: nowrap;
		flex-shrink: 0;
	}

	.cr-rating-prefix {
		color: var(--cr-secondary);
	}

	.cr-rating-val {
		font-weight: 600;
		color: var(--cr-text);
		white-space: nowrap;
	}

	.cr-rating-stars {
		display: inline-flex;
		align-items: center;
		gap: 1.5px;
	}

	.cr-star-slot {
		position: relative;
		display: inline-block;
		width: 13px;
		height: 13px;
		flex-shrink: 0;
	}

	.cr-rating--md .cr-star-slot {
		width: 16px;
		height: 16px;
	}

	.cr-star-fill {
		position: absolute;
		inset: 0 auto 0 0;
		overflow: hidden;
	}

	.cr-star-svg {
		display: block;
		width: 13px;
		height: 13px;
	}

	.cr-rating--md .cr-star-svg {
		width: 16px;
		height: 16px;
	}

	.cr-star-svg--empty {
		fill: rgba(255, 255, 255, 0.16);
	}

	.cr-star-svg--full {
		fill: #f59e0b;
	}

	:global(.cr-app[data-theme='light']) .cr-star-svg--empty {
		fill: rgba(15, 23, 42, 0.16);
	}

	:global(.cr-app[data-theme='light']) .cr-star-svg--full {
		fill: #d97706;
	}

	:global(.cr-app[data-theme='vice']) .cr-star-svg--empty {
		fill: rgba(255, 184, 77, 0.22);
	}

	:global(.cr-app[data-theme='vice']) .cr-star-svg--full {
		fill: #ffb84d;
	}
</style>
