import { checkIngestToken } from "@/lib/auth";
import { db } from "@/lib/db";
import { IncomingEmail, LOOKBACK_DAYS, PLATFORM_DOMAINS, processEmail } from "@/lib/email";
import { LlmUnavailable } from "@/lib/llm";

export const maxDuration = 60;

const denied = () => Response.json({ error: "Unauthorized" }, { status: 401 });

/** Tells the Gmail script what to search for, so unrelated mail never leaves Gmail. */
export async function GET(req: Request) {
  if (!checkIngestToken(req.headers.get("authorization"))) return denied();
  const jobs = await db()`select id, company, aliases, created_at from jobs where status <> 'withdrawn' order by created_at`;
  await db()`update sync_state set last_sync_at = now()`;
  return Response.json({
    terms: [...new Set(jobs.flatMap((j) => [j.company, ...j.aliases]))],
    domains: PLATFORM_DOMAINS,
    // Changes when jobs or their names change, so skipped mail gets another look.
    version: jobs.map((j) => `${j.id}${j.aliases.length}${j.company}`).reduce((h, s) => {
      for (const ch of s) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
      return h;
    }, 7).toString(36),
    since: jobs.length ? jobs[0].created_at.getTime() - LOOKBACK_DAYS * 86_400_000 : 0,
    lookbackDays: LOOKBACK_DAYS,
  });
}

export async function POST(req: Request) {
  if (!checkIngestToken(req.headers.get("authorization"))) return denied();
  const parsed = IncomingEmail.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Bad email" }, { status: 400 });
  try {
    return Response.json({ result: await processEmail(db(), parsed.data) });
  } catch (e) {
    console.error("ingest failed:", e instanceof Error ? e.message : e);
    return Response.json({ error: "Try again later" }, { status: e instanceof LlmUnavailable ? 503 : 500 });
  }
}
