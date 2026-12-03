import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

const COOKIE = "session";
const DAYS = 30;

function required(name: string, min: number) {
  const v = process.env[name] ?? "";
  if (v.length < min) throw new Error(`${name} must be at least ${min} characters`);
  return v;
}

function safeEqual(a: string, b: string) {
  const h = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(h(a), h(b));
}

// Keyed on the password too, so changing it signs out every device.
const sign = (expires: string) =>
  createHmac("sha256", required("SESSION_SECRET", 32) + required("APP_PASSWORD", 12)).update(expires).digest("base64url");

export const checkPassword = (p: string) => safeEqual(p, required("APP_PASSWORD", 12));

export const checkIngestToken = (header: string | null) =>
  safeEqual(header ?? "", `Bearer ${required("INGEST_SECRET", 32)}`);

export async function startSession() {
  const expires = String(Date.now() + DAYS * 86_400_000);
  (await cookies()).set(COOKIE, `${expires}.${sign(expires)}`, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: DAYS * 86_400,
  });
}

export async function endSession() {
  (await cookies()).delete(COOKIE);
}

export async function isSignedIn() {
  const [expires, mac] = ((await cookies()).get(COOKIE)?.value ?? "").split(".");
  return Boolean(expires && mac && safeEqual(mac, sign(expires)) && Number(expires) > Date.now());
}

/** Must be the first call in every page and server action. */
export async function requireUser() {
  if (!(await isSignedIn())) redirect("/login");
}
