export type WebhookVerificationErrorCode =
	| 'MISSING_HEADERS'
	| 'INVALID_TIMESTAMP'
	| 'TIMESTAMP_TOO_OLD'
	| 'TIMESTAMP_TOO_NEW'
	| 'NO_SIGNATURES'
	| 'TOO_MANY_SIGNATURES'
	| 'INVALID_SIGNATURE'
	| 'INVALID_PAYLOAD';

export class WebhookVerificationError extends Error {
	public readonly code: WebhookVerificationErrorCode;

	constructor(message: string, code: WebhookVerificationErrorCode, options?: ErrorOptions) {
		super(message, options);
		this.name = 'WebhookVerificationError';
		this.code = code;
	}
}
