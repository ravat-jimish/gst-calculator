import { auth } from "./auth";

export async function getCustomerIdentity(options: { headers: Headers }) {
  const session = await auth.api.getSession(options);
  return session?.user.suspendedAt ? null : session;
}

export async function getCustomerSession(options: { headers: Headers }) {
  const session = await getCustomerIdentity(options);
  return session?.user.onboardingStep === "complete" ? session : null;
}
