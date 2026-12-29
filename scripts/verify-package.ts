import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { publicRuntimeExports } from '../public-api.ts';

const packageRoot = path.resolve(import.meta.dirname, '..');
const distDirectory = path.join(packageRoot, 'dist');
const cjsRequire = createRequire(import.meta.url);

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && Boolean(value);
}

async function verifyPackage(): Promise<void> {
	for (const filename of ['index.js', 'index.cjs', 'index.d.ts', 'index.d.cts']) {
		const outputPath = path.join(distDirectory, filename);
		if (!existsSync(outputPath)) {
			throw new Error(`Missing built artifact: ${outputPath}`);
		}
	}

	const esmModule: unknown = await import(pathToFileURL(path.join(distDirectory, 'index.js')).href);
	const cjsModule: unknown = cjsRequire(path.join(distDirectory, 'index.cjs'));

	if (!isRecord(esmModule) || !isRecord(cjsModule)) {
		throw new Error('Built module did not resolve to an export object');
	}

	for (const exportName of publicRuntimeExports) {
		if (!(exportName in esmModule)) {
			throw new Error(`Missing ESM export: ${exportName}`);
		}
		if (!(exportName in cjsModule)) {
			throw new Error(`Missing CJS export: ${exportName}`);
		}
	}

	const tempDirectory = mkdtempSync(path.join(tmpdir(), 'joyful-webhook-verify-'));
	try {
		const archivePath = path.join(tempDirectory, 'package.tgz');
		execFileSync('pnpm', ['pack', '--out', archivePath], { cwd: packageRoot, stdio: 'pipe' });

		const unpackedDirectory = path.join(tempDirectory, 'unpacked');
		mkdirSync(unpackedDirectory, { recursive: true });
		execFileSync('tar', ['-xzf', archivePath, '--strip-components=1', '-C', unpackedDirectory], { stdio: 'pipe' });

		const requiredPackFiles = ['package.json', 'README.md', 'USAGE.md', 'LICENSE', 'dist/index.js', 'dist/index.cjs', 'dist/index.d.ts'];
		for (const file of requiredPackFiles) {
			if (!existsSync(path.join(unpackedDirectory, file))) {
				throw new Error(`Published tarball is missing required file: ${file}`);
			}
		}

		const packedJson: unknown = JSON.parse(readFileSync(path.join(unpackedDirectory, 'package.json'), 'utf8'));
		if (!isRecord(packedJson) || packedJson.name !== '@joyful.tools/webhook') {
			throw new Error('Unexpected package name in packed tarball');
		}
	} finally {
		rmSync(tempDirectory, { recursive: true, force: true });
	}
}

await verifyPackage();
