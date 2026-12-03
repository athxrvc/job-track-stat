import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { nextStatus, processEmail, resolveReview, type Classification } from "../lib/email";

let server: PGLiteSocketServer, pg: PGlite, sql: postgres.Sql;
let reply: object | number;

beforeAll(async () => {
  pg = await PGlite.create();
  await pg.exec(readFileSync("db/schema.sql", "utf8"));
  server = new PGLiteSocketServer({ db: pg, port: 54399, host: "127.0.0.1" });
  await server.start();
  sql = postgres("postgres://postgres@127.0.0.1:54399/postgres", { max: 1, prepare: false, onnotice: () => {} });
}, 60_000);
afterAll(async () => { await sql?.end(); await server?.stop(); await pg?.close(); });

beforeEach(async () => {
  process.env.LLM_API_KEY = "test";
  process.env.APP_TIMEZONE = "Europe/London";
  await sql`truncate jobs, emails, assessments, events cascade`;
  vi.stubGlobal("fetch", vi.fn(async () => typeof reply === "number"
    ? new Response("busy", { status: reply })
    : Response.json({ choices: [{ message: { content: JSON.stringify(reply) } }] })));
});
afterEach(() => { vi.unstubAllGlobals(); });

const answer = (c: Partial<Classification>) => {
  reply = { kind: "other", job_number: 1, confident: true, summary: "Summary.", assessment_title: null, assessment_url: null,
    due_local: null, due_timezone: null, due_in_hours: null, due_text: null, ...c };
};
const mail = (id: string, o = {}) => ({ id, threadId: "t", from: "Acme <jobs@acme.com>", subject: "Your application",
  body: "Hello, start at https://test.example/x?a=1 now", receivedAt: new Date().toISOString(), ...o });
const job = async (company = "Acme", title = "Graduate Engineer") =>
  (await sql`insert into jobs (company, title) values (${company}, ${title}) returning id`)[0].id as string;
const status = async (id: string) => (await sql`select status from jobs where id = ${id}`)[0].status;

test("assessment email moves the job, stores the deadline, and is handled once", async () => {
  const id = await job();
  answer({ kind: "assessment", assessment_title: "Numerical", assessment_url: "https://test.example/x?a=1", due_in_hours: 120, due_text: "within 5 days" });
  const m = mail("m1");
  expect(await processEmail(sql, m)).toBe("applied");
  expect(await processEmail(sql, m)).toBe("duplicate");
  expect(await status(id)).toBe("assessment");
  const rows = await sql`select * from assessments`;
  expect(rows).toHaveLength(1);
  expect(rows[0].due_at.getTime()).toBe(new Date(m.receivedAt).getTime() + 120 * 3_600_000);
  expect(rows[0].url).toBe("https://test.example/x?a=1");
});

test("reminder updates the open assessment, completion closes it", async () => {
  await job();
  answer({ kind: "assessment", assessment_title: "Coding test" });
  await processEmail(sql, mail("m1"));
  answer({ kind: "assessment_reminder", assessment_title: "HackerRank reminder", due_local: "2030-07-01T17:00" });
  await processEmail(sql, mail("m2"));
  let rows = await sql`select * from assessments`;
  expect(rows).toHaveLength(1);
  expect(rows[0].due_at.toISOString()).toBe("2030-07-01T16:00:00.000Z");
  answer({ kind: "assessment_completed" });
  await processEmail(sql, mail("m3"));
  rows = await sql`select * from assessments`;
  expect(rows[0].done_at).not.toBeNull();
});

test("links not in the email are dropped", async () => {
  await job();
  answer({ kind: "assessment", assessment_url: "https://evil.example" });
  await processEmail(sql, mail("m1"));
  expect((await sql`select url from assessments`)[0].url).toBeNull();
});

test("unclear email waits for review and changes nothing until confirmed", async () => {
  const a = await job("Acme", "Analyst");
  const b = await job("Acme", "Engineer");
  answer({ kind: "rejection", job_number: null });
  expect(await processEmail(sql, mail("m1"))).toBe("review");
  expect([await status(a), await status(b)]).toEqual(["applied", "applied"]);
  await resolveReview(sql, "m1", a, "rejection");
  await resolveReview(sql, "m1", b, "rejection");
  expect([await status(a), await status(b)]).toEqual(["rejected", "applied"]);
});

test("a job number outside the list goes to review", async () => {
  await job();
  answer({ kind: "offer", job_number: 99 });
  expect(await processEmail(sql, mail("m1"))).toBe("review");
});

test("past applications and unrelated mail never reach the LLM", async () => {
  await job();
  answer({});
  expect(await processEmail(sql, mail("m1", { receivedAt: "2020-01-01T00:00:00.000Z" }))).toBe("ignored");
  expect(await processEmail(sql, mail("m2", { from: "x@friend.com", subject: "role", body: "hi" }))).toBe("ignored");
  expect(fetch).not.toHaveBeenCalled();
});

test("irrelevant mail keeps no content, and is rechecked when its job is added later", async () => {
  await job("Other Co");
  const m = mail("m1", { from: "Beta <no-reply@greenhouse.io>", body: "Thanks for applying to Beta" });
  answer({ kind: "irrelevant", job_number: null });
  expect(await processEmail(sql, m)).toBe("ignored");
  expect((await sql`select subject, from_addr, summary from emails`)[0]).toEqual({ subject: null, from_addr: null, summary: null });
  expect(await processEmail(sql, m)).toBe("duplicate");
  await job("Beta");
  answer({ kind: "applied" });
  expect(await processEmail(sql, m)).toBe("applied");
});

test("LLM outage leaves the email for retry; bad output goes to review", async () => {
  await job();
  reply = 429;
  await expect(processEmail(sql, mail("m1"))).rejects.toThrow("429");
  expect(await sql`select 1 from emails`).toHaveLength(0);
  reply = { nonsense: true };
  expect(await processEmail(sql, mail("m1"))).toBe("review");
});

test("status only moves forward automatically", () => {
  expect(nextStatus("interview", "applied")).toBe("interview");
  expect(nextStatus("applied", "interview")).toBe("interview");
  expect(nextStatus("rejected", "assessment")).toBe("rejected");
  expect(nextStatus("withdrawn", "rejection")).toBe("withdrawn");
});
