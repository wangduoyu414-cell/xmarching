import type { FeatureKey } from './policy.catalog';

export type ExternalProvider = 'IM' | 'COMPANION' | 'PAYMENT';
export type ProviderConnection = Record<ExternalProvider, boolean>;
export type FeatureUnavailableReason = 'FLAG_OFF' | 'PROVIDER_OFF';

export interface FeatureAvailability {
  available: boolean;
  unavailableReason?: FeatureUnavailableReason;
  missingProviders?: ExternalProvider[];
}

interface FeatureDependency {
  hard: readonly ExternalProvider[];
  soft: readonly ExternalProvider[];
}

/**
 * Feature -> external provider dependencies.
 * `hard`: the feature is unavailable until the provider is connected.
 * `soft`: the feature still works (browsing / free content) but the
 * provider-dependent part (payment) is unavailable; only reported via
 * `missingProviders`. Features not listed have no provider dependency
 * (`live` included: it is a synchronous classroom, not TRTC-dependent).
 */
export const FEATURE_PROVIDER_DEPENDENCIES: Partial<Record<FeatureKey, FeatureDependency>> = {
  im: { hard: ['IM'], soft: [] },
  companion: { hard: ['COMPANION'], soft: [] },
  commercial: { hard: [], soft: ['PAYMENT'] },
  learning: { hard: [], soft: ['PAYMENT'] },
  market: { hard: [], soft: ['PAYMENT'] },
};

export function featureAvailability(
  key: FeatureKey,
  enabled: boolean,
  connected: ProviderConnection,
): FeatureAvailability {
  const dependency = FEATURE_PROVIDER_DEPENDENCIES[key];
  const missingProviders = dependency
    ? [...dependency.hard, ...dependency.soft].filter((provider) => !connected[provider])
    : [];
  const hardMissing = dependency?.hard.some((provider) => !connected[provider]) ?? false;
  const available = enabled && !hardMissing;
  const result: FeatureAvailability = { available };
  if (!available) result.unavailableReason = enabled ? 'PROVIDER_OFF' : 'FLAG_OFF';
  if (missingProviders.length > 0) result.missingProviders = missingProviders;
  return result;
}
