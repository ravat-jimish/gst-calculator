function parseTrustedOrigins(value: string) {
  const origins = new Set<string>();
  for (const entry of value.split(",")) {
    const candidate = entry.trim();
    if (!candidate || candidate.includes("*")) continue;
    const url = URL.parse(candidate);
    if (
      url &&
      (url.protocol === "https:" || url.protocol === "http:") &&
      url.pathname === "/" &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash
    ) {
      origins.add(url.origin);
    }
  }
  return [...origins];
}

export const trustedAuthOrigins = parseTrustedOrigins(
  process.env.BETTER_AUTH_TRUSTED_ORIGINS ?? "",
);
