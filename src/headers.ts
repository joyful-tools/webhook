import { WebhookVerificationError } from './errors.ts';

import type { WebhookHeadersInput, WebhookSignatureHeaders, WebhookTimestamp } from './types.ts';

const DECIMAL_INTEGER_PATTERN = /^\d+$/u;

export function extractRequiredHeaders(headers: WebhookHeadersInput): WebhookSignatureHeaders {
	const webhookId = readHeader(headers, 'webhook-id');
	const webhookTimestamp = readHeader(headers, 'webhook-timestamp');
	const webhookSignature = readHeader(headers, 'webhook-signature');

	if (!webhookId || !webhookTimestamp || !webhookSignature) {
		throw new WebhookVerificationError('Missing required webhook headers', 'MISSING_HEADERS');
	}

	return {
		'webhook-id': webhookId,
		'webhook-timestamp': webhookTimestamp,
		'webhook-signature': webhookSignature,
	};
}

export function resolveTimestampSeconds(timestamp: WebhookTimestamp | undefined, now: () => number): number {
	const epochMilliseconds = resolveEpochMilliseconds(timestamp, now);
	if (!Number.isFinite(epochMilliseconds)) {
		throw new RangeError('Webhook timestamp must be a finite number');
	}
	return Math.floor(epochMilliseconds / 1000);
}

export function parseVerifiedTimestamp(timestampHeader: string, now: () => number, toleranceInSeconds: number): number {
	const trimmed = timestampHeader.trim();
	if (!DECIMAL_INTEGER_PATTERN.test(trimmed)) {
		throw new WebhookVerificationError('Invalid webhook-timestamp header', 'INVALID_TIMESTAMP');
	}

	const timestampSeconds = Number(trimmed);
	if (!Number.isSafeInteger(timestampSeconds)) {
		throw new WebhookVerificationError('Invalid webhook-timestamp header', 'INVALID_TIMESTAMP');
	}

	const nowSeconds = Math.floor(now() / 1000);
	if (nowSeconds - timestampSeconds > toleranceInSeconds) {
		throw new WebhookVerificationError('Message timestamp too old', 'TIMESTAMP_TOO_OLD');
	}
	if (timestampSeconds > nowSeconds + toleranceInSeconds) {
		throw new WebhookVerificationError('Message timestamp too new', 'TIMESTAMP_TOO_NEW');
	}

	return timestampSeconds;
}

export function decodePayload(payload: string | Uint8Array): string {
	return typeof payload === 'string' ? payload : new TextDecoder().decode(payload);
}

function resolveEpochMilliseconds(timestamp: WebhookTimestamp | undefined, now: () => number): number {
	if (timestamp === undefined) {
		return now();
	}
	if (typeof timestamp === 'number') {
		return timestamp;
	}
	if (timestamp instanceof Date) {
		return timestamp.getTime();
	}
	return timestamp.epochMilliseconds;
}

function readHeader(headers: WebhookHeadersInput, name: string): string | undefined {
	if (headers instanceof Headers) {
		const value = headers.get(name);
		return value ?? undefined;
	}

	const direct = normalizeHeaderValue(headers[name]);
	if (direct !== undefined) {
		return direct;
	}

	const targetLower = name.toLowerCase();
	for (const [key, value] of Object.entries(headers)) {
		if (key.toLowerCase() === targetLower) {
			return normalizeHeaderValue(value);
		}
	}
	return undefined;
}

function normalizeHeaderValue(value: string | readonly string[] | undefined): string | undefined {
	if (value === undefined) {
		return undefined;
	}
	if (typeof value === 'string') {
		return value;
	}
	return value.length > 0 ? value.join(', ') : undefined;
}
