import { decodeBase64, encodeBase64, tryDecodeBase64 } from './base64.ts';
import { Webhook } from './webhook.ts';

import type { AsymmetricKeyPair, AsymmetricWebhookKeys, WebhookOptions } from './types.ts';

const SIGNATURE_VERSION = 'v1a';
const PRIVATE_KEY_PREFIX = 'whsk_';
const PUBLIC_KEY_PREFIX = 'whpk_';

export class AsymmetricWebhook extends Webhook {
	private readonly privateKey: CryptoKey | undefined;
	private readonly publicKey: CryptoKey | undefined;

	private constructor(privateKey: CryptoKey | undefined, publicKey: CryptoKey | undefined, options?: WebhookOptions) {
		super(options);
		this.privateKey = privateKey;
		this.publicKey = publicKey;
	}

	public static async create(keys: AsymmetricWebhookKeys, options?: WebhookOptions): Promise<AsymmetricWebhook> {
		if (keys.privateKey === undefined && keys.publicKey === undefined) {
			throw new Error('At least one of privateKey or publicKey must be provided');
		}

		const [importedPrivateKey, importedPublicKey] = await Promise.all([
			keys.privateKey === undefined ? undefined : importEd25519Key(keys.privateKey, 'sign'),
			keys.publicKey === undefined ? undefined : importEd25519Key(keys.publicKey, 'verify'),
		]);

		return new AsymmetricWebhook(importedPrivateKey, importedPublicKey, options);
	}

	public static async generateKeyPair(): Promise<AsymmetricKeyPair> {
		const generated = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
		if (!isCryptoKeyPair(generated)) {
			throw new Error('Ed25519 key generation did not produce a CryptoKeyPair');
		}

		const [privateJwk, publicJwk] = await Promise.all([
			crypto.subtle.exportKey('jwk', generated.privateKey),
			crypto.subtle.exportKey('jwk', generated.publicKey),
		]);

		const encoder = new TextEncoder();
		const privateKeyBase64 = encodeBase64(encoder.encode(JSON.stringify(privateJwk)));
		const publicKeyBase64 = encodeBase64(encoder.encode(JSON.stringify(publicJwk)));

		return {
			privateKey: `${PRIVATE_KEY_PREFIX}${privateKeyBase64}`,
			publicKey: `${PUBLIC_KEY_PREFIX}${publicKeyBase64}`,
		};
	}

	protected async signBytes(data: Uint8Array<ArrayBuffer>): Promise<string> {
		if (this.privateKey === undefined) {
			throw new Error('Cannot sign webhook without a private key');
		}

		const signatureBuffer = await crypto.subtle.sign({ name: 'Ed25519' }, this.privateKey, data);
		const signatureBase64 = encodeBase64(new Uint8Array(signatureBuffer));
		return `${SIGNATURE_VERSION},${signatureBase64}`;
	}

	protected async verifyBytes(data: Uint8Array<ArrayBuffer>, versionedSignatures: readonly string[]): Promise<boolean> {
		if (this.publicKey === undefined) {
			throw new Error('Cannot verify webhook without a public key');
		}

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

		const { publicKey } = this;
		const results = await Promise.all(
			candidateSignatures.map((signatureBytes) => crypto.subtle.verify('Ed25519', publicKey, signatureBytes, data)),
		);
		return results.some(Boolean);
	}
}

async function importEd25519Key(encodedKey: string, usage: 'sign' | 'verify'): Promise<CryptoKey> {
	if (typeof encodedKey !== 'string' || encodedKey.trim().length === 0) {
		throw new Error(`Invalid Ed25519 ${usage} key`);
	}

	const stripped = stripKeyPrefix(encodedKey);
	const decodedJson = new TextDecoder().decode(decodeBase64(stripped));
	const parsed: unknown = JSON.parse(decodedJson);

	if (!isEd25519Jwk(parsed)) {
		throw new Error(`Encoded key is not a valid Ed25519 JWK`);
	}

	return crypto.subtle.importKey('jwk', parsed, 'Ed25519', false, [usage]);
}

function stripKeyPrefix(encodedKey: string): string {
	// Accept both standard `whsk_` / `whpk_` prefixes and legacy `whpk_`-prefixed private keys.
	if (encodedKey.startsWith(PRIVATE_KEY_PREFIX)) {
		return encodedKey.slice(PRIVATE_KEY_PREFIX.length);
	}
	if (encodedKey.startsWith(PUBLIC_KEY_PREFIX)) {
		return encodedKey.slice(PUBLIC_KEY_PREFIX.length);
	}
	return encodedKey;
}

function isCryptoKeyPair(value: CryptoKey | CryptoKeyPair): value is CryptoKeyPair {
	return 'privateKey' in value && 'publicKey' in value;
}

function isEd25519Jwk(value: unknown): value is JsonWebKey {
	if (typeof value !== 'object' || !value) {
		return false;
	}
	return 'kty' in value && value.kty === 'OKP' && 'crv' in value && value.crv === 'Ed25519';
}
