import { MiniMoth, MiniMothError } from "@minimoth/sdk-node";
import { APIError } from "better-auth/api";

export function phoneSandboxEnabled() {
  return (
    process.env.NODE_ENV === "development" &&
    process.env.MINIMOTH_API_KEY?.startsWith("mm_test_") === true
  );
}

function miniMoth(request?: Request) {
  const apiKey = process.env.MINIMOTH_API_KEY;
  if (apiKey?.startsWith("mm_live_")) {
    const client = new MiniMoth({ apiKey });
    client.setLogLevel("silent");
    return client;
  }
  if (
    apiKey &&
    phoneSandboxEnabled() &&
    request &&
    ["localhost", "127.0.0.1", "[::1]"].includes(new URL(request.url).hostname)
  ) {
    const client = new MiniMoth({ apiKey });
    client.setLogLevel("silent");
    return client;
  }
  throw new APIError("SERVICE_UNAVAILABLE", {
    message: "Phone verification is unavailable. Try email sign-in.",
  });
}

export async function sendPhoneCode(phone: string, request?: Request) {
  const client = miniMoth(request);
  try {
    await client.otp.send({ phone });
  } catch (error) {
    if (error instanceof MiniMothError && error.statusCode === 429) {
      throw new APIError("TOO_MANY_REQUESTS", {
        message: "Too many code requests. Wait before trying again.",
      });
    }
    throw new APIError("SERVICE_UNAVAILABLE", {
      message: "Could not send a code. Try again or use email.",
    });
  }
}

export async function verifyPhoneCode(
  phone: string,
  otp: string,
  request?: Request,
) {
  if (!/^\+91[6-9]\d{9}$/.test(phone) || !/^\d{6}$/.test(otp)) return false;
  const result = await miniMoth(request).otp.verify({ phone, otp });
  if (!result.valid && result.code === "VERIFY_RATE_LIMITED") {
    throw new APIError("TOO_MANY_REQUESTS", {
      message: "Too many attempts. Request a new code.",
    });
  }
  return result.valid;
}
