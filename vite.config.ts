import { defineConfig } from 'vite-plus';

export default defineConfig({
	pack: {
		entry: ['src/index.ts'],
		format: ['esm', 'cjs'],
		dts: true,
		clean: true,
		sourcemap: true,
		platform: 'neutral',
		fixedExtension: false,
		exports: false,
	},
	staged: {
		'*.ts': ['vp run typecheck', 'vp fmt --check', 'vp lint'],
		'*.{json,jsonc,md,yml,yaml}': 'vp fmt --check',
	},
	lint: {
		plugins: ['oxc', 'typescript', 'unicorn', 'import'],
		jsPlugins: [
			{
				name: 'vite-plus',
				specifier: 'vite-plus/oxlint-plugin',
			},
		],
		categories: {
			correctness: 'error',
		},
		env: {
			builtin: true,
			es2026: true,
		},
		ignorePatterns: ['dist/**', 'coverage/**', '.tmp/**'],
		rules: {
			'no-console': 'error',
			'no-var': 'error',
			'prefer-const': 'error',
			'typescript/ban-ts-comment': 'error',
			'typescript/consistent-type-assertions': ['error', { assertionStyle: 'never' }],
			'typescript/no-explicit-any': 'error',
			'typescript/no-floating-promises': 'error',
			'unicorn/filename-case': ['error', { case: 'kebabCase' }],
			'unicorn/no-array-for-each': 'error',
			'unicorn/no-array-reduce': 'error',
			'unicorn/no-null': 'error',
			'unicorn/numeric-separators-style': 'error',
			'unicorn/prefer-node-protocol': 'error',
			'vite-plus/prefer-vite-plus-imports': 'error',
		},
		overrides: [
			{
				files: ['scripts/**/*.ts'],
				rules: {
					'no-console': 'off',
				},
			},
		],
		options: {
			typeAware: true,
			typeCheck: true,
		},
	},
	fmt: {
		printWidth: 140,
		singleQuote: true,
		semi: true,
		useTabs: true,
		trailingComma: 'all',
		sortPackageJson: false,
		sortImports: {
			groups: ['builtin', 'external', 'internal', ['parent', 'sibling', 'index'], 'type', 'unknown'],
		},
		overrides: [
			{
				files: ['*.md', '*.yml', '*.yaml'],
				options: {
					useTabs: false,
				},
			},
		],
		ignorePatterns: ['dist', 'coverage', '.tmp', 'node_modules', 'pnpm-lock.yaml', 'CHANGELOG.md', '.vite-hooks/_/**'],
	},
	test: {
		environment: 'node',
		include: ['src/**/*.test.ts'],
		coverage: {
			provider: 'v8',
			reporter: ['text', 'lcov', 'json-summary'],
			include: ['src/**/*.ts'],
			exclude: ['src/**/*.test.ts'],
		},
	},
});
