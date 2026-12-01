"use server";

import { serverBackend, UserFacingError } from "@/lib/backend/server";
import { attempt } from "./result";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function sendCode(email: string) {
  return attempt(async () => {
    if (!EMAIL.test(email.trim())) throw new UserFacingError("Enter a valid email address");
    await serverBackend.sendCode(email.trim().toLowerCase());
  });
}

export async function verifyCode(email: string, code: string) {
  return attempt(() => serverBackend.verifyCode(email.trim().toLowerCase(), code.trim()));
}

export async function signOut() {
  return attempt(() => serverBackend.signOut());
}
