# AGENTS.md

Operational guide for working on `@joyful.tools/webhook`.

## Where to Look

| Area                                            | Path                                                 |
| :---------------------------------------------- | :--------------------------------------------------- |
| Public entrypoint                               | `src/index.ts`                                       |
| Public API manifest                             | `public-api.ts`                                      |
| Base verification/signing flow                  | `src/webhook.ts`                                     |
| Symmetric HMAC-SHA256 (`v1`)                    | `src/symmetric-webhook.ts`                           |
| Asymmetric Ed25519 (`v1a`)                      | `src/asymmetric-webhook.ts`                          |
| Header & timestamp parsing                      | `src/headers.ts`                                     |
| Error taxonomy                                  | `src/errors.ts`                                      |
| Base64 codec (zero-dep)                         | `src/base64.ts`                                      |
| Unit tests                                      | `src/webhook.test.ts`                                |
| Toolchain config (pack, lint, fmt, test, hooks) | `vite.config.ts`                                     |
| Docs & package verification                     | `scripts/check-docs.ts`, `scripts/verify-package.ts` |

## Non-Negotiable Conventions

- Keep `@joyful.tools/webhook` **zero runtime dependencies** and pure Web Standards (`crypto.subtle`, `Headers`, `TextEncoder`/`TextDecoder`).
- Never use `as` type assertions, `any`, `null`, `@ts-ignore`, `@ts-expect-error`, `Array.prototype.reduce`, or `forEach`.
- Import test helpers from `'vite-plus/test'` and config helpers from `'vite-plus'`.
- Keep `src/index.ts`, `public-api.ts`, `README.md`, and `USAGE.md` synchronized.

## Commands

```bash
vp run check          # Full gate: docs:check, vp check, knip, test:coverage, build + verify
vp run test           # Run unit tests
vp run typecheck      # Docs check and TypeScript check
vp run lint           # Format check and Oxlint
vp run format         # Format and autofix
vp run build          # Typecheck, vp pack, and tarball verification
vp run knip           # Unused files and dependencies check
```

## Changesets

- Always create changesets with `vp exec changeset`; never hand-craft `.changeset/` files.
- Leave versioning and publishing to `.github/workflows/release.yml`.

## Definition of Done

A previous passing run is never evidence for a later edit. Before finishing, run `vp run check` and confirm zero errors.
