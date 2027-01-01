export const privacyPath = "/privacy-policy";
export const termsPath = "/terms-and-conditions";
export const brandStoryPath = "/brand-story";
export const legalRevision = "2026-12-02";
export const termsVersionHeader = "x-lv-terms-version";
export const privacyVersionHeader = "x-lv-privacy-version";
export const termsAcceptedHeader = "x-lv-terms-accepted";
export const privacyAcknowledgedHeader = "x-lv-privacy-acknowledged";
export const analyticsConsentHeader = "x-lv-analytics-consent";
export const authIntentHeader = "x-lv-auth-intent";

export type PolicyConsentVersions = {
  terms: string;
  privacy: string;
};

export function policyConsentHeaders(
  versions: PolicyConsentVersions,
  options: {
    intent: "signup" | "signin";
    privacyAcknowledged?: boolean;
    analyticsConsent?: boolean;
  },
) {
  return {
    [termsVersionHeader]: versions.terms,
    [privacyVersionHeader]: versions.privacy,
    [termsAcceptedHeader]: "true",
    [authIntentHeader]: options.intent,
    [privacyAcknowledgedHeader]: String(options.privacyAcknowledged ?? true),
    ...(options.analyticsConsent === undefined
      ? {}
      : { [analyticsConsentHeader]: String(options.analyticsConsent) }),
  };
}
