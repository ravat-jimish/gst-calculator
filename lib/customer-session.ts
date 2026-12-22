import { auth } from "./auth";

export async function getCustomerSession(options: { headers: Headers }) {
  const session = await auth.api.getSession(options);
  return session?.user.suspendedAt ? null : session;
}
