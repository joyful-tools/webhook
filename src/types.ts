export interface WebhookInstantLike {
	readonly epochMilliseconds: number;
}

/**
 * Timestamp accepted by signing helpers: a `Date`, epoch milliseconds (`number`),
 * or any object exposing `epochMilliseconds` (such as `Temporal.Instant`).
 */
export type WebhookTimestamp = Date | number | WebhookInstantLike;

export interface WebhookOptions {
	/** Maximum allowed clock skew in seconds (defaults to 300 seconds per Standard Webhooks). */
	readonly toleranceInSeconds?: number;
	/** Optional clock override returning current epoch milliseconds for deterministic testing. */
	readonly now?: () => number;
}

export type WebhookHeadersInput = Headers | Readonly<Record<string, string | readonly string[] | undefined>>;

export type WebhookSignatureHeaders = {
	readonly 'webhook-id': string;
	readonly 'webhook-timestamp': string;
	readonly 'webhook-signature': string;
};

export interface AsymmetricWebhookKeys {
	readonly privateKey?: string;
	readonly publicKey?: string;
}

export interface AsymmetricKeyPair {
	readonly privateKey: string;
	readonly publicKey: string;
}
