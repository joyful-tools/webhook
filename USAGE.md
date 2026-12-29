# Usage Guide

## Symmetric Webhooks (HMAC-SHA256, `v1`)

```ts
import { SymmetricWebhook, WebhookVerificationError } from '@joyful.tools/webhook';

export async function handleRequest(request: Request, secret: string): Promise<unknown> {
  const webhook = await SymmetricWebhook.create(secret, { toleranceInSeconds: 300 });
  const rawBody = await request.text();

  try {
    return await webhook.verify(rawBody, request.headers);
  } catch (error) {
    if (error instanceof WebhookVerificationError) {
      throw new Error(`Webhook rejected (${error.code}): ${error.message}`);
    }
    throw error;
  }
}
```

## Typed Payload Parsing

Pass a parser callback to `verify` (or use `verifyRaw` directly) to validate the verified payload without unsafe casts:

```ts
import { SymmetricWebhook } from '@joyful.tools/webhook';

interface DeploymentEvent {
  readonly id: string;
}

export async function verifyDeployment(secret: string, rawBody: string, headers: Headers): Promise<DeploymentEvent> {
  const webhook = await SymmetricWebhook.create(secret);
  return webhook.verify(rawBody, headers, (raw) => {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || !parsed || !('id' in parsed) || typeof parsed.id !== 'string') {
      throw new Error('Invalid deployment payload');
    }
    return { id: parsed.id };
  });
}
```

## Asymmetric Webhooks (Ed25519, `v1a`)

Senders only need `privateKey`, and receivers only need `publicKey`:

```ts
import { AsymmetricWebhook } from '@joyful.tools/webhook';

export async function signAndVerifyAsymmetric(): Promise<string> {
  const { privateKey, publicKey } = await AsymmetricWebhook.generateKeyPair();

  const signer = await AsymmetricWebhook.create({ privateKey });
  const verifier = await AsymmetricWebhook.create({ publicKey });

  const payload = JSON.stringify({ ok: true });
  const headers = await signer.signHeaders('msg_ed25519', payload);
  return verifier.verifyRaw(payload, headers);
}
```
