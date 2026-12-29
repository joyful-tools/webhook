import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import ts from 'typescript';

import { publicRuntimeExports, publicTypeExports } from '../public-api.ts';

const packageRoot = path.resolve(import.meta.dirname, '..');
const packageName = '@joyful.tools/webhook';

function collectIndexExports(): Set<string> {
	const indexPath = path.join(packageRoot, 'src/index.ts');
	const sourceText = readFileSync(indexPath, 'utf8');
	const sourceFile = ts.createSourceFile(indexPath, sourceText, ts.ScriptTarget.ES2024, true);
	const exportedNames = new Set<string>();

	for (const statement of sourceFile.statements) {
		if (ts.isExportDeclaration(statement) && statement.exportClause && ts.isNamedExports(statement.exportClause)) {
			for (const element of statement.exportClause.elements) {
				exportedNames.add(element.name.text);
			}
		}
	}

	return exportedNames;
}

function verifyPublicApiManifest(): void {
	const actualExports = collectIndexExports();
	const declaredExports = new Set<string>([...publicRuntimeExports, ...publicTypeExports]);

	for (const declared of declaredExports) {
		if (!actualExports.has(declared)) {
			throw new Error(`public-api.ts declares export "${declared}" missing from src/index.ts`);
		}
	}

	for (const actual of actualExports) {
		if (!declaredExports.has(actual)) {
			throw new Error(`src/index.ts exports "${actual}" missing from public-api.ts`);
		}
	}
}

function extractTsCodeBlocks(markdown: string): string[] {
	const blocks: string[] = [];
	const fencePattern = /```ts\n([\s\S]*?)```/gu;
	for (const match of markdown.matchAll(fencePattern)) {
		const content = match[1];
		if (content !== undefined) {
			blocks.push(content);
		}
	}
	return blocks;
}

function typecheckMarkdownSnippets(relativePaths: readonly string[]): void {
	const tempDirectory = mkdtempSync(path.join(tmpdir(), 'joyful-docs-check-'));
	try {
		const snippetFiles: string[] = [];
		let snippetIndex = 0;

		for (const relativePath of relativePaths) {
			const markdown = readFileSync(path.join(packageRoot, relativePath), 'utf8');
			for (const block of extractTsCodeBlocks(markdown)) {
				snippetIndex += 1;
				const rewritten = block.replaceAll(`'${packageName}'`, `'${path.join(packageRoot, 'src/index.ts')}'`);
				const snippetPath = path.join(tempDirectory, `snippet-${snippetIndex}.ts`);
				writeFileSync(snippetPath, `${rewritten}\nexport {};\n`);
				snippetFiles.push(snippetPath);
			}
		}

		if (snippetFiles.length === 0) {
			throw new Error('Expected at least one TypeScript code snippet in documentation');
		}

		const program = ts.createProgram(snippetFiles, {
			target: ts.ScriptTarget.ES2024,
			module: ts.ModuleKind.ESNext,
			moduleResolution: ts.ModuleResolutionKind.Bundler,
			strict: true,
			noEmit: true,
			skipLibCheck: true,
			allowImportingTsExtensions: true,
			lib: ['lib.es2024.d.ts', 'lib.dom.d.ts'],
		});

		const diagnostics = ts.getPreEmitDiagnostics(program);
		if (diagnostics.length > 0) {
			const formatted = diagnostics.map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n')).join('\n');
			throw new Error(`Documentation TypeScript snippet check failed:\n${formatted}`);
		}
	} finally {
		rmSync(tempDirectory, { recursive: true, force: true });
	}
}

verifyPublicApiManifest();
typecheckMarkdownSnippets(['README.md', 'USAGE.md']);
