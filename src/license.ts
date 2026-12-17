// Lemon Squeezy license validation for Arcadia Projects.
// Only the license key is sent to api.lemonsqueezy.com; no vault data,
// note content or device details leave the machine.

import { requestUrl } from 'obsidian';

/** Lemon Squeezy product id of Arcadia Projects. Keys for other products are rejected. */
export const ARCADIA_PROJECTS_PRODUCT_ID = 941745;

/** Skip revalidation while the last check is newer than this. */
export const LICENSE_CACHE_DURATION = 24 * 60 * 60 * 1000; // 24 hours

/** A license validated within this window stays active while the server is unreachable. */
export const OFFLINE_GRACE_PERIOD = 14 * 24 * 60 * 60 * 1000; // 14 days

/** How often a running Obsidian checks whether the cached status is stale. */
export const LICENSE_RECHECK_INTERVAL_MS = 60 * 60 * 1000; // hourly

export const WRONG_PRODUCT_MESSAGE = 'This key is for a different product.';

export interface LicenseStatus {
	valid: boolean;
	/** True when the last check failed because the license server was unreachable. */
	offline?: boolean;
	/** Short human-readable detail for the last check (shown in settings). */
	message?: string;
	instanceId?: string;
	customerEmail?: string;
	expiresAt?: string;
	/** Timestamp of the last check attempt (successful or not). */
	lastChecked: number;
	/** Timestamp of the last successful validation. Used for the offline grace period. */
	lastValidated?: number;
}

/** Minimal shape of the Lemon Squeezy POST /v1/licenses/validate response. */
interface LemonSqueezyValidateResponse {
	valid?: boolean;
	error?: string | null;
	license_key?: { expires_at?: string | null };
	instance?: { id?: string } | null;
	meta?: { customer_email?: string; product_id?: number | string | null };
}

/** True when the response names no product, or names Arcadia Projects. */
export function isExpectedProduct(productId: number | string | null | undefined): boolean {
	if (productId === undefined || productId === null || productId === '') return true;
	return Number(productId) === ARCADIA_PROJECTS_PRODUCT_ID;
}

/**
 * Validates a license key against the Lemon Squeezy public API.
 * Network failures, server errors, rate limits and unparseable bodies are
 * reported as `offline: true` so callers apply the grace period instead of
 * treating the key as invalid. Only a parsed verdict revokes a license.
 */
export async function validateLicense(licenseKey: string): Promise<LicenseStatus> {
	let response;
	try {
		response = await requestUrl({
			url: 'https://api.lemonsqueezy.com/v1/licenses/validate',
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				'Accept': 'application/json',
			},
			body: JSON.stringify({ license_key: licenseKey }),
			throw: false,
		});
	} catch {
		return {
			valid: false,
			offline: true,
			message: 'Could not reach the license server.',
			lastChecked: Date.now(),
		};
	}

	let data: LemonSqueezyValidateResponse | null = null;
	try {
		data = (response.json as LemonSqueezyValidateResponse | null) ?? null;
	} catch {
		// Non-JSON body (gateway or proxy error page); treated as transient below
	}

	const transient = response.status >= 500 || response.status === 429 || data === null;

	if (!transient && data?.valid === true) {
		if (!isExpectedProduct(data.meta?.product_id)) {
			return { valid: false, message: WRONG_PRODUCT_MESSAGE, lastChecked: Date.now() };
		}
		const now = Date.now();
		return {
			valid: true,
			instanceId: data.instance?.id,
			customerEmail: data.meta?.customer_email,
			expiresAt: data.license_key?.expires_at ?? undefined,
			lastChecked: now,
			lastValidated: now,
		};
	}

	if (!transient && data?.valid === false) {
		const detail = typeof data.error === 'string' && data.error
			? data.error
			: 'The license key is invalid or expired.';
		return { valid: false, message: detail, lastChecked: Date.now() };
	}

	return {
		valid: false,
		offline: true,
		message: `The license server returned an unexpected response (HTTP ${response.status}). Will retry later.`,
		lastChecked: Date.now(),
	};
}

export function isCacheValid(status: LicenseStatus): boolean {
	return Date.now() - status.lastChecked < LICENSE_CACHE_DURATION;
}

/** True when the license carries an expiry date that has already passed. */
export function isPastExpiry(status: LicenseStatus): boolean {
	if (!status.expiresAt) return false;
	const expires = Date.parse(status.expiresAt);
	return !Number.isNaN(expires) && expires < Date.now();
}

/**
 * Returns true when premium features should be available right now.
 * A license validated within the offline grace period stays active while
 * the license server cannot be reached.
 */
export function isPremiumActive(settings: { licenseStatus: LicenseStatus | null }): boolean {
	const status = settings.licenseStatus;
	if (!status) return false;
	if (isPastExpiry(status)) return false;
	if (status.valid) return true;
	if (status.offline) {
		const lastValidated = status.lastValidated ?? 0;
		return lastValidated > 0 && Date.now() - lastValidated < OFFLINE_GRACE_PERIOD;
	}
	return false;
}

/** End of the offline grace window, or null when it does not apply. */
export function graceExpiryDate(status: LicenseStatus | null): Date | null {
	if (!status?.offline || !status.lastValidated) return null;
	return new Date(status.lastValidated + OFFLINE_GRACE_PERIOD);
}
