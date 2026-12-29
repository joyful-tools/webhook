const BASE64_PATTERN = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/u;
const CHUNK_SIZE = 32_768;

export function encodeBase64(bytes: Uint8Array): string {
	let binary = '';
	for (let offset = 0; offset < bytes.length; offset += CHUNK_SIZE) {
		const chunk = bytes.subarray(offset, offset + CHUNK_SIZE);
		binary += String.fromCharCode(...chunk);
	}
	return btoa(binary);
}

export function decodeBase64(encoded: string): Uint8Array<ArrayBuffer> {
	const trimmed = encoded.trim();
	if (trimmed.length === 0) {
		return new Uint8Array(new ArrayBuffer(0));
	}

	const normalized = normalizePadding(trimmed);
	if (!BASE64_PATTERN.test(normalized)) {
		throw new Error('Invalid base64 input');
	}

	const binary = atob(normalized);
	const buffer = new ArrayBuffer(binary.length);
	const bytes = new Uint8Array(buffer);
	for (let index = 0; index < binary.length; index += 1) {
		bytes[index] = binary.charCodeAt(index);
	}
	return bytes;
}

export function tryDecodeBase64(encoded: string): Uint8Array<ArrayBuffer> | undefined {
	try {
		return decodeBase64(encoded);
	} catch {
		return undefined;
	}
}

function normalizePadding(value: string): string {
	const remainder = value.length % 4;
	if (remainder === 0) {
		return value;
	}
	if (remainder === 1) {
		throw new Error('Invalid base64 length');
	}
	return `${value}${'='.repeat(4 - remainder)}`;
}
