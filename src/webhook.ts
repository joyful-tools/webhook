import { WebhookVerificationError } from './errors.ts';
import { decodePayload, extractRequiredHeaders, parseVerifiedTimestamp, resolveTimestampSeconds } from './headers.ts';

import type { WebhookHeadersInput, WebhookOptions, WebhookSignatureHeaders, WebhookTimestamp } from './types.ts';

const DEFAULT_TOLERANCE_SECONDS = 300;
const MAX_SIGNATURE_ENTRIES = 5;

export abstract class Webhook {
	protected readonly toleranceInSeconds: number;
	protected readonly now: () => number;

	constructor(options?: WebhookOptions) {
		const tolerance = options?.toleranceInSeconds ?? DEFAULT_TOLERANCE_SECONDS;
		if (!Number.isFinite(tolerance) || tolerance < 0) {
			throw new RangeError('toleranceInSeconds must be a non-negative finite number');
		}
		this.toleranceInSeconds = tolerance;
		this.now = options?.now ?? (() => Date.now());
	}

	public sign(messageId: string, payload: string | Uint8Array, timestamp?: WebhookTimestamp): Promise<string> {
		const timestampSeconds = resolveTimestampSeconds(timestamp, this.now);
		const payloadString = decodePayload(payload);
		const data = encodeSignedContent(messageId, timestampSeconds, payloadString);
		return this.signBytes(data);
	}

	public async signHeaders(
		messageId: string,
		payload: string | Uint8Array,
		timestamp?: WebhookTimestamp,
	): Promise<WebhookSignatureHeaders> {
		const timestampSeconds = resolveTimestampSeconds(timestamp, this.now);
		const payloadString = decodePayload(payload);
		const data = encodeSignedContent(messageId, timestampSeconds, payloadString);
		const signature = await this.signBytes(data);

		return {
			'webhook-id': messageId,
			'webhook-timestamp': timestampSeconds.toString(),
			'webhook-signature': signature,
		};
	}

	public async verifyRaw(payload: string | Uint8Array, headers: WebhookHeadersInput): Promise<string> {
		const requiredHeaders = extractRequiredHeaders(headers);
		const timestampSeconds = parseVerifiedTimestamp(requiredHeaders['webhook-timestamp'], this.now, this.toleranceInSeconds);

		const versionedSignatures = requiredHeaders['webhook-signature'].split(' ').filter((entry) => entry.length > 0);

		if (versionedSignatures.length === 0) {
			throw new WebhookVerificationError('No signatures found', 'NO_SIGNATURES');
		}
		if (versionedSignatures.length > MAX_SIGNATURE_ENTRIES) {
			throw new WebhookVerificationError('Too many signatures found', 'TOO_MANY_SIGNATURES');
		}

		const payloadString = decodePayload(payload);
		const data = encodeSignedContent(requiredHeaders['webhook-id'], timestampSeconds, payloadString);

		const isValid = await this.verifyBytes(data, versionedSignatures);
		if (!isValid) {
			throw new WebhookVerificationError('No matching signature found', 'INVALID_SIGNATURE');
		}

		return payloadString;
	}

	public async verify(payload: string | Uint8Array, headers: WebhookHeadersInput): Promise<unknown>;
	public async verify<T>(payload: string | Uint8Array, headers: WebhookHeadersInput, parse: (rawPayload: string) => T): Promise<T>;
	public async verify<T>(payload: string | Uint8Array, headers: WebhookHeadersInput, parse?: (rawPayload: string) => T): Promise<unknown> {
		const verifiedPayload = await this.verifyRaw(payload, headers);
		if (parse !== undefined) {
			return parse(verifiedPayload);
		}
		try {
			return JSON.parse(verifiedPayload);
		} catch (error) {
			throw new WebhookVerificationError('Verified webhook payload is not valid JSON', 'INVALID_PAYLOAD', {
				cause: error,
			});
		}
	}

	protected abstract signBytes(data: Uint8Array<ArrayBuffer>): Promise<string>;

	protected abstract verifyBytes(data: Uint8Array<ArrayBuffer>, versionedSignatures: readonly string[]): Promise<boolean>;
}

function encodeSignedContent(messageId: string, timestampSeconds: number, payloadString: string): Uint8Array<ArrayBuffer> {
	const encoded = new TextEncoder().encode(`${messageId}.${timestampSeconds}.${payloadString}`);
	const buffer = new ArrayBuffer(encoded.byteLength);
	const bytes = new Uint8Array(buffer);
	bytes.set(encoded);
	return bytes;
}
