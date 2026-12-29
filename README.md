# @joyful.tools/webhook

Zero-dependency Web Crypto implementation of the [Standard Webhooks](https://github.com/standard-webhooks/standard-webhooks) specification for Node.js, Cloudflare Workers, Deno, Bun, and modern browsers.

- Supports symmetric HMAC-SHA256 (`v1`) and asymmetric Ed25519 (`v1a`) signatures
- Accepts Web Standard `Headers` and plain header objects (case-insensitive)
- Accepts `string` and `Uint8Array` payloads
- Zero runtime dependencies

## Install

```bash
pnpm add @joyful.tools/webhook
```

## Quick Start

```ts
import { SymmetricWebhook } from '@joyful.tools/webhook';

const secret = await SymmetricWebhook.generateSecret();
const webhook = await SymmetricWebhook.create(secret);

const payload = JSON.stringify({ event: 'user.created', id: 'usr_123' });
const headers = await webhook.signHeaders('msg_01', payload);

const verified = await webhook.verify(payload, headers);
console.log(verified);
```

See [USAGE.md](./USAGE.md) for asymmetric Ed25519 signing, custom payload parsers, and error handling.

## License

MIT
