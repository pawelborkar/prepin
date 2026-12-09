import adapter from '@sveltejs/adapter-static';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

/** @type {import('@sveltejs/kit').Config} */
const config = {
	preprocess: vitePreprocess(),
	kit: {
		adapter: adapter({
			pages: 'build',
			assets: 'build',
			fallback: '404.html',
			precompress: false,
			strict: true
		}),
		inlineStyleThreshold: 20480,
		csp: {
			mode: 'hash',
			directives: {
				'default-src': ['self'],
				'frame-src': ['self', 'https://pomodoro.in'],
				'script-src': ['self'],
				'style-src': ['self', 'unsafe-inline', 'https://fonts.googleapis.com'],
				'font-src': ['self', 'https://fonts.gstatic.com'],
				'img-src': ['self', 'data:', 'https:'],
				'connect-src': [
					'self',
					'ipc:',
					'http://ipc.localhost',
					'https://ipc.localhost',
					'https://prepin.pawel.in',
					'https://prepin.pages.dev',
					'https://us.i.posthog.com',
					'https://eu.i.posthog.com',
					'https://us-assets.i.posthog.com',
					'https://eu-assets.i.posthog.com'
				],
				'worker-src': ['self', 'blob:', 'data:'],
				'object-src': ['none'],
				'base-uri': ['self'],
				'form-action': ['self', 'https://accounts.google.com', 'https://github.com']
			}
		}
	}
};

export default config;
