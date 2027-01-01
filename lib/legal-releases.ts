import { todayInIndia } from "./period";

export const policyPaths = {
  terms: "/legal/terms",
  privacy: "/legal/privacy",
  disclaimer: "/legal/disclaimer",
  refund: "/legal/refund",
  "acceptable-use": "/legal/acceptable-use",
  cookies: "/legal/cookies",
  dpa: "/legal/dpa",
  "data-retention": "/legal/data-retention",
  "availability-ip": "/trust",
} as const;

export type PolicyKey = keyof typeof policyPaths;

export function isPolicyKey(key: string): key is PolicyKey {
  return Object.hasOwn(policyPaths, key);
}

export function policyVersionPath(key: PolicyKey, revision: number) {
  return policyPaths[key] + "/v/" + revision;
}

export function todayForPolicies() {
  return new Date(todayInIndia() + "T00:00:00Z");
}

export function releaseIssue(date: string, latestDate?: string) {
  if (date < todayInIndia())
    return "Choose an effective date of today or later in India.";
  if (latestDate && date <= latestDate)
    return "Choose a date after the last published version’s effective date.";
  return null;
}

export function acceptanceNoticeIssue(date: string) {
  const earliest = todayForPolicies();
  earliest.setUTCDate(earliest.getUTCDate() + 30);
  if (date < earliest.toISOString().slice(0, 10))
    return "Choose an effective date at least 30 days from today in India for policies requiring acceptance.";
  return null;
}

export function policyDate(date: Date) {
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}
