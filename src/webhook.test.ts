import { describe, expect, test } from 'vite-plus/test';

import { AsymmetricWebhook, SymmetricWebhook, WebhookVerificationError } from './index.ts';

const DEFAULT_MESSAGE_ID = 'msg_p5jXN8AQM9LWM0D4loKWxJek';
const DEFAULT_PAYLOAD = { test: 2_432_232_314 };
const DEFAULT_PAYLOAD_STRING = JSON.stringify(DEFAULT_PAYLOAD);
const DEFAULT_SECRET = 'IB0dSY0LEzPWHbDNUrYyx97PRfGkRRE1gE7xTKGEgZTCvfGXB7yKjgJ99Tc9hAMdOlUPSG9wAgD0WhWcbGLnzQ==';
const FIXED_NOW_MS = 1_700_000_000_000;

const TEST_ED25519_PRIVATE_KEY =
	'whpk_eyJrdHkiOiJPS1AiLCJrZXlfb3BzIjpbInNpZ24iXSwiYWxnIjoiRWREU0EiLCJleHQiOnRydWUsImNydiI6IkVkMjU1MTkiLCJ4IjoiYlpXVXFDWmFNcTl1SXdCOE5CWVVFYlc1OW1OZ2hSMFZUMlpxMTBRR2ZVdyIsImQiOiJOXzlSenNla09lVWpzVDVNT3Q5QzFPWkNnUmxaLXlJZjkwT1JKbWxiOXVnIn0';
const TEST_ED25519_PUBLIC_KEY =
	'whpk_eyJrdHkiOiJPS1AiLCJrZXlfb3BzIjpbInZlcmlmeSJdLCJhbGciOiJFZERTQSIsImV4dCI6dHJ1ZSwiY3J2IjoiRWQyNTUxOSIsIngiOiJiWldVcUNaYU1xOXVJd0I4TkJZVUViVzU5bU5naFIwVlQyWnExMFFHZlV3In0=';

describe('SymmetricWebhook', () => {
	test('rejects invalid secrets', async () => {
		await expect(SymmetricWebhook.create('')).rejects.toThrowError(Error);
		await expect(SymmetricWebhook.create('whsec_c2hvcnQ=')).rejects.toThrowError(/Invalid webhook secret length/u);
		await expect(SymmetricWebhook.create('!!!invalid-base64!!!')).rejects.toThrowError(/Invalid base64/u);
	});

	test('generates valid prefixed secrets', async () => {
		const secret = await SymmetricWebhook.generateSecret();
		expect(secret.startsWith('whsec_')).toBe(true);

		const webhook = await SymmetricWebhook.create(secret, { now: () => FIXED_NOW_MS });
		const headers = await webhook.signHeaders(DEFAULT_MESSAGE_ID, DEFAULT_PAYLOAD_STRING);
		await expect(webhook.verify(DEFAULT_PAYLOAD_STRING, headers)).resolves.toEqual(DEFAULT_PAYLOAD);
	});

	test('matches Standard Webhooks reference HMAC-SHA256 vector', async () => {
		const webhook = await SymmetricWebhook.create('whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw');
		const signature = await webhook.sign(DEFAULT_MESSAGE_ID, '{"test": 2432232314}', { epochMilliseconds: 1_614_265_330 * 1000 });
		expect(signature).toBe('v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=');
	});

	test('signs and verifies both string and Uint8Array payloads', async () => {
		const webhook = await SymmetricWebhook.create(DEFAULT_SECRET, { now: () => FIXED_NOW_MS });
		const payloadBytes = new TextEncoder().encode(DEFAULT_PAYLOAD_STRING);
		const headers = await webhook.signHeaders(DEFAULT_MESSAGE_ID, payloadBytes);

		await expect(webhook.verify(payloadBytes, headers)).resolves.toEqual(DEFAULT_PAYLOAD);
		await expect(webhook.verifyRaw(payloadBytes, headers)).resolves.toBe(DEFAULT_PAYLOAD_STRING);
	});

	test('supports Web Standard Headers and case-insensitive header keys', async () => {
		const webhook = await SymmetricWebhook.create(`whsec_${DEFAULT_SECRET}`, { now: () => FIXED_NOW_MS });
		const signed = await webhook.signHeaders(DEFAULT_MESSAGE_ID, DEFAULT_PAYLOAD_STRING);

		const webHeaders = new Headers({
			'Webhook-Id': signed['webhook-id'],
			'Webhook-Timestamp': signed['webhook-timestamp'],
			'Webhook-Signature': signed['webhook-signature'],
		});
		await expect(webhook.verify(DEFAULT_PAYLOAD_STRING, webHeaders)).resolves.toEqual(DEFAULT_PAYLOAD);

		const mixedRecord = {
			'WEBHOOK-ID': signed['webhook-id'],
			'Webhook-Timestamp': signed['webhook-timestamp'],
			'webhook-signature': [signed['webhook-signature']],
		};
		await expect(webhook.verify(DEFAULT_PAYLOAD_STRING, mixedRecord)).resolves.toEqual(DEFAULT_PAYLOAD);
	});

	test('supports custom typed payload parser', async () => {
		const webhook = await SymmetricWebhook.create(DEFAULT_SECRET, { now: () => FIXED_NOW_MS });
		const headers = await webhook.signHeaders(DEFAULT_MESSAGE_ID, 'event=deployed');

		const parsed = await webhook.verify('event=deployed', headers, (raw) => {
			const [key, value] = raw.split('=');
			return { key, value };
		});
		expect(parsed).toEqual({ key: 'event', value: 'deployed' });
	});

	test('verifies multi-signature headers even when other entries are malformed or wrong version', async () => {
		const webhook = await SymmetricWebhook.create(DEFAULT_SECRET, { now: () => FIXED_NOW_MS });
		const headers = await webhook.signHeaders(DEFAULT_MESSAGE_ID, DEFAULT_PAYLOAD_STRING);
		const combinedSignature = [
			'v1,!!!not-base64!!!',
			'v2,Ceo5qEr07ixe2NLpvHk3FH9bwy/WavXrAFQ/9tdO6mc=',
			headers['webhook-signature'],
			'v1,Ceo5qEr07ixe2NLpvHk3FH9bwy/WavXrAFQ/9tdO6mc=',
		].join(' ');

		await expect(
			webhook.verify(DEFAULT_PAYLOAD_STRING, {
				...headers,
				'webhook-signature': combinedSignature,
			}),
		).resolves.toEqual(DEFAULT_PAYLOAD);
	});

	test('rejects missing, invalid, or expired headers with specific error codes', async () => {
		const webhook = await SymmetricWebhook.create(DEFAULT_SECRET, {
			now: () => FIXED_NOW_MS,
			toleranceInSeconds: 300,
		});
		const validHeaders = await webhook.signHeaders(DEFAULT_MESSAGE_ID, DEFAULT_PAYLOAD_STRING);

		await expect(
			webhook.verify(DEFAULT_PAYLOAD_STRING, {
				'webhook-timestamp': validHeaders['webhook-timestamp'],
				'webhook-signature': validHeaders['webhook-signature'],
			}),
		).rejects.toMatchObject({ code: 'MISSING_HEADERS' });

		await expect(
			webhook.verify(DEFAULT_PAYLOAD_STRING, {
				...validHeaders,
				'webhook-timestamp': '12345abc',
			}),
		).rejects.toMatchObject({ code: 'INVALID_TIMESTAMP' });

		const tooOldHeaders = await webhook.signHeaders(DEFAULT_MESSAGE_ID, DEFAULT_PAYLOAD_STRING, FIXED_NOW_MS - 301_000);
		await expect(webhook.verify(DEFAULT_PAYLOAD_STRING, tooOldHeaders)).rejects.toMatchObject({
			code: 'TIMESTAMP_TOO_OLD',
		});

		const tooNewHeaders = await webhook.signHeaders(DEFAULT_MESSAGE_ID, DEFAULT_PAYLOAD_STRING, FIXED_NOW_MS + 301_000);
		await expect(webhook.verify(DEFAULT_PAYLOAD_STRING, tooNewHeaders)).rejects.toMatchObject({
			code: 'TIMESTAMP_TOO_NEW',
		});

		await expect(
			webhook.verify(DEFAULT_PAYLOAD_STRING, {
				...validHeaders,
				'webhook-signature': 'v1,invalid',
			}),
		).rejects.toMatchObject({ code: 'INVALID_SIGNATURE' });

		await expect(
			webhook.verify(DEFAULT_PAYLOAD_STRING, {
				...validHeaders,
				'webhook-signature': 'v1,a v1,b v1,c v1,d v1,e v1,f',
			}),
		).rejects.toMatchObject({ code: 'TOO_MANY_SIGNATURES' });

		const nonJsonHeaders = await webhook.signHeaders(DEFAULT_MESSAGE_ID, 'not-json');
		await expect(webhook.verify('not-json', nonJsonHeaders)).rejects.toThrowError(WebhookVerificationError);
		await expect(webhook.verify('not-json', nonJsonHeaders)).rejects.toMatchObject({
			code: 'INVALID_PAYLOAD',
		});

		await expect(
			webhook.verify(DEFAULT_PAYLOAD_STRING, {
				...validHeaders,
				'webhook-signature': '   ',
			}),
		).rejects.toMatchObject({ code: 'NO_SIGNATURES' });
	});

	test('validates constructor options, secret length bounds, and timestamp finiteness', async () => {
		await expect(SymmetricWebhook.create(DEFAULT_SECRET, { toleranceInSeconds: -1 })).rejects.toThrowError(RangeError);
		await expect(SymmetricWebhook.create(DEFAULT_SECRET, { toleranceInSeconds: Number.NaN })).rejects.toThrowError(RangeError);
		await expect(SymmetricWebhook.generateSecret(16)).rejects.toThrowError(RangeError);
		await expect(SymmetricWebhook.generateSecret(65)).rejects.toThrowError(RangeError);

		const webhook = await SymmetricWebhook.create(DEFAULT_SECRET, { now: () => FIXED_NOW_MS });
		expect(() => webhook.sign(DEFAULT_MESSAGE_ID, DEFAULT_PAYLOAD_STRING, Number.NaN)).toThrowError(RangeError);
	});
});

describe('AsymmetricWebhook', () => {
	test('matches reference Ed25519 signing vector', async () => {
		const webhook = await AsymmetricWebhook.create({
			privateKey: TEST_ED25519_PRIVATE_KEY,
			publicKey: TEST_ED25519_PUBLIC_KEY,
		});

		const signature = await webhook.sign(DEFAULT_MESSAGE_ID, '{"test": 2432232314}', new Date(1_614_265_330 * 1000));
		expect(signature).toBe('v1a,7yyds253corqKWe3+vkWeADrlouL15sUUAHY3L9DSv7J467Lacv3MHg0KPbFlIbjUQiI/lrgRrTg3QMg/eaWAA==');
	});

	test('generates key pair and supports separate signer and verifier instances', async () => {
		const keyPair = await AsymmetricWebhook.generateKeyPair();
		expect(keyPair.privateKey.startsWith('whsk_')).toBe(true);
		expect(keyPair.publicKey.startsWith('whpk_')).toBe(true);

		const signer = await AsymmetricWebhook.create({ privateKey: keyPair.privateKey }, { now: () => FIXED_NOW_MS });
		const verifier = await AsymmetricWebhook.create({ publicKey: keyPair.publicKey }, { now: () => FIXED_NOW_MS });

		const headers = await signer.signHeaders(DEFAULT_MESSAGE_ID, DEFAULT_PAYLOAD_STRING);
		await expect(verifier.verify(DEFAULT_PAYLOAD_STRING, headers)).resolves.toEqual(DEFAULT_PAYLOAD);

		await expect(verifier.sign(DEFAULT_MESSAGE_ID, DEFAULT_PAYLOAD_STRING)).rejects.toThrowError(/private key/u);
		await expect(signer.verify(DEFAULT_PAYLOAD_STRING, headers)).rejects.toThrowError(/public key/u);
	});

	test('rejects missing keys, malformed keys, and wrong-version or invalid signatures', async () => {
		await expect(AsymmetricWebhook.create({})).rejects.toThrowError(/At least one of privateKey or publicKey/u);
		await expect(AsymmetricWebhook.create({ publicKey: '' })).rejects.toThrowError(/Invalid Ed25519/u);
		await expect(AsymmetricWebhook.create({ publicKey: 'whpk_e30=' })).rejects.toThrowError(/not a valid Ed25519 JWK/u);

		const keyPair = await AsymmetricWebhook.generateKeyPair();
		const verifier = await AsymmetricWebhook.create({ publicKey: keyPair.publicKey }, { now: () => FIXED_NOW_MS });
		const timestamp = Math.floor(FIXED_NOW_MS / 1000).toString();

		await expect(
			verifier.verify(DEFAULT_PAYLOAD_STRING, {
				'webhook-id': DEFAULT_MESSAGE_ID,
				'webhook-timestamp': timestamp,
				'webhook-signature': 'v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE= invalid-entry v1a,!!!',
			}),
		).rejects.toMatchObject({ code: 'INVALID_SIGNATURE' });
	});
});
