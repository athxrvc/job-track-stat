"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { checkPassword, endSession, requireUser, startSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { KINDS, resolveReview, type Kind } from "@/lib/email";
import { cleanUrl, extractJob, readJobPage, type JobInfo } from "@/lib/jobpage";
import { STATUSES } from "@/lib/status";
import { appTimeZone, zonedToUtc } from "@/lib/time";

const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const orNull = (f: FormData, k: string) => text(f, k) || null;
const dateOrNull = (s: string | null) => (s && zonedToUtc(s.slice(0, 10), "UTC") ? s.slice(0, 10) : null);
const names = (list: string[]) => [...new Set(list.map((s) => s.trim()).filter((s) => s.length > 1 && s.length < 80))].slice(0, 8);

export async function login(_: string | null, form: FormData): Promise<string | null> {
  const sql = db();
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0].trim() || "local";
  await sql`delete from login_failures where at < now() - interval '15 minutes'`;
  const [{ n }] = await sql`select count(*)::int as n from login_failures where ip = ${ip}`;
  if (n >= 10) return "Too many attempts. Try again in 15 minutes.";
  if (!checkPassword(String(form.get("password") ?? ""))) {
    await sql`insert into login_failures (ip) values (${ip})`;
    return "Wrong password.";
  }
  await startSession();
  redirect("/");
}

export async function logout() {
  await endSession();
  redirect("/login");
}

export type AddState = { message: string; url: string; pageText: string; manual: boolean } | null;

export async function addJob(_: AddState, form: FormData): Promise<AddState> {
  await requireUser();
  const sql = db();
  const rawUrl = text(form, "url");
  const pasted = text(form, "pageText");
  const company = text(form, "company");
  const title = text(form, "title");
  const fail = (message: string): AddState => ({ message, url: rawUrl, pageText: pasted, manual: true });

  const url = rawUrl ? cleanUrl(rawUrl) : null;
  if (rawUrl && !url) return { message: "That is not a valid web link.", url: rawUrl, pageText: pasted, manual: false };
  if (!url && !pasted && !(company && title)) return fail("Enter a link, or fill in the details.");
  if (url) {
    const [existing] = await sql`select id from jobs where url = ${url}`;
    if (existing) redirect(`/jobs/${existing.id}`);
  }

  let page = pasted;
  if (!page && url) {
    try {
      page = await readJobPage(url);
    } catch (e) {
      console.warn("job page:", e instanceof Error ? e.message : e);
    }
  }
  let info: JobInfo | null = null;
  if (page.length > 80) {
    try {
      info = await extractJob(url ?? "", page);
    } catch (e) {
      console.warn("job extract:", e instanceof Error ? e.message : e);
    }
  }
  if (info && !info.is_job_posting && !pasted) info = null;

  const job = { company: company || info?.company.trim() || "", title: title || info?.title.trim() || "" };
  if (!job.company || !job.title) {
    return fail("That page could not be read automatically. Paste the job description, or type the company and role.");
  }
  const rows = await sql`
    insert into jobs (url, company, title, aliases, location, salary, closes_on, description)
    values (${url}, ${job.company}, ${job.title}, ${names(info?.company_aliases ?? [])}, ${info?.location ?? null},
      ${info?.salary ?? null}, ${dateOrNull(info?.closes_on ?? null)}, ${info ? page.slice(0, 30_000) : null})
    on conflict (url) do update set url = excluded.url returning id, (xmax = 0) as created`;
  if (rows[0].created) await sql`insert into events (job_id, detail) values (${rows[0].id}, 'Added to tracker')`;
  revalidatePath("/");
  redirect(`/jobs/${rows[0].id}`);
}

export async function updateJob(id: string, form: FormData) {
  await requireUser();
  const status = text(form, "status");
  const company = text(form, "company");
  const title = text(form, "title");
  if (!STATUSES.includes(status as never) || !company || !title) return;
  await db().begin(async (tx) => {
    const [old] = await tx`select status from jobs where id = ${id} for update`;
    if (!old) return;
    await tx`update jobs set company = ${company}, title = ${title}, status = ${status},
      aliases = ${names(text(form, "aliases").split(","))}, location = ${orNull(form, "location")},
      salary = ${orNull(form, "salary")}, closes_on = ${dateOrNull(orNull(form, "closes_on"))},
      notes = ${text(form, "notes")}, updated_at = now() where id = ${id}`;
    if (old.status !== status) {
      await tx`insert into events (job_id, detail) values (${id}, ${`Changed by you (${old.status} → ${status})`})`;
    }
  });
  revalidatePath("/", "layout");
}

export async function deleteJob(id: string, form: FormData) {
  await requireUser();
  if (form.get("sure") !== "on") return;
  await db()`delete from jobs where id = ${id}`;
  revalidatePath("/", "layout");
  redirect("/");
}

export async function saveAssessment(jobId: string, id: string | null, form: FormData) {
  await requireUser();
  const title = text(form, "title");
  if (!title) return;
  const due = zonedToUtc(text(form, "due"), appTimeZone());
  const url = cleanUrl(text(form, "url"));
  if (id) await db()`update assessments set title = ${title}, due_at = ${due}, url = ${url} where id = ${id} and job_id = ${jobId}`;
  else await db()`insert into assessments (job_id, title, due_at, url) values (${jobId}, ${title}, ${due}, ${url})`;
  revalidatePath("/", "layout");
}

export async function toggleAssessment(id: string) {
  await requireUser();
  await db()`update assessments set done_at = case when done_at is null then now() end where id = ${id}`;
  revalidatePath("/", "layout");
}

export async function deleteAssessment(id: string) {
  await requireUser();
  await db()`delete from assessments where id = ${id}`;
  revalidatePath("/", "layout");
}

export async function reviewEmail(gmailId: string, form: FormData) {
  await requireUser();
  const kind = text(form, "kind") as Kind;
  const jobId = form.get("action") === "dismiss" ? null : orNull(form, "job");
  if (form.get("action") !== "dismiss" && (!jobId || !KINDS.includes(kind))) return;
  await resolveReview(db(), gmailId, jobId, jobId ? kind : "irrelevant");
  revalidatePath("/", "layout");
}
