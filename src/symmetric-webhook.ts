import { decodeBase64, encodeBase64, tryDecodeBase64 } from './base64.ts';
import { Webhook } from './webhook.ts';

import type { WebhookOptions } from './types.ts';

const SIGNATURE_VERSION = 'v1';
const SECRET_PREFIX = 'whsec_';
const MIN_SECRET_BYTES = 24;
const MAX_SECRET_BYTES = 64;
const DEFAULT_SECRET_BYTES = 32;

export class SymmetricWebhook extends Webhook {
	private readonly key: CryptoKey;

	private constructor(key: CryptoKey, options?: WebhookOptions) {
		super(options);
		this.key = key;
	}

	public static async create(secret: string, options?: WebhookOptions): Promise<SymmetricWebhook> {
		if (typeof secret !== 'string' || secret.trim().length === 0) {
			throw new Error('Webhook secret must be a non-empty string');
		}

		const rawSecret = secret.startsWith(SECRET_PREFIX) ? secret.slice(SECRET_PREFIX.length) : secret;
		const secretBytes = decodeBase64(rawSecret);

		if (secretBytes.length < MIN_SECRET_BYTES || secretBytes.length > MAX_SECRET_BYTES) {
			throw new Error(`Invalid webhook secret length: expected ${MIN_SECRET_BYTES} to ${MAX_SECRET_BYTES} bytes`);
		}

		const key = await crypto.subtle.importKey(
			'raw',
			secretBytes,
			{
				name: 'HMAC',
				hash: 'SHA-256',
			} satisfies HmacImportParams,
			false,
			['sign', 'verify'],
		);

		return new SymmetricWebhook(key, options);
	}

	public static async generateSecret(byteLength: number = DEFAULT_SECRET_BYTES): Promise<string> {
		if (!Number.isInteger(byteLength) || byteLength < MIN_SECRET_BYTES || byteLength > MAX_SECRET_BYTES) {
			throw new RangeError(`Secret length must be an integer between ${MIN_SECRET_BYTES} and ${MAX_SECRET_BYTES} bytes`);
		}

		const randomBytes = new Uint8Array(byteLength);
		crypto.getRandomValues(randomBytes);
		return `${SECRET_PREFIX}${encodeBase64(randomBytes)}`;
	}

	protected async signBytes(data: Uint8Array<ArrayBuffer>): Promise<string> {
		const signatureBuffer = await crypto.subtle.sign({ name: 'HMAC' }, this.key, data);
		const signatureBase64 = encodeBase64(new Uint8Array(signatureBuffer));
		return `${SIGNATURE_VERSION},${signatureBase64}`;
	}

	protected async verifyBytes(data: Uint8Array<ArrayBuffer>, versionedSignatures: readonly string[]): Promise<boolean> {
		const candidateSignatures: Uint8Array<ArrayBuffer>[] = [];
		for (const entry of versionedSignatures) {
			const separatorIndex = entry.indexOf(',');
			if (separatorIndex === -1) {
				continue;
			}
			const version = entry.slice(0, separatorIndex);
			const encodedSignature = entry.slice(separatorIndex + 1);
			if (version !== SIGNATURE_VERSION || encodedSignature.length === 0) {
				continue;
			}
			const decoded = tryDecodeBase64(encodedSignature);
			if (decoded !== undefined && decoded.length > 0) {
				candidateSignatures.push(decoded);
			}
		}

		if (candidateSignatures.length === 0) {
			return false;
		}

		const results = await Promise.all(
			candidateSignatures.map((signatureBytes) => crypto.subtle.verify('HMAC', this.key, signatureBytes, data)),
		);
		return results.some(Boolean);
	}
}
