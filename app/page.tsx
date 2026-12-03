import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { STATUSES } from "@/lib/status";
import { toggleAssessment } from "./actions";
import { Badge, Due, Shell } from "./shell";

export default async function Home({ searchParams }: { searchParams: Promise<{ status?: string; q?: string }> }) {
  await requireUser();
  const { status, q = "" } = await searchParams;
  const sql = db();
  const counts = await sql`select status, count(*)::int as n from jobs group by status`;
  const todo = await sql`select a.*, j.company, j.title as role from assessments a join jobs j on j.id = a.job_id
    where a.done_at is null and j.status not in ('rejected', 'withdrawn') order by a.due_at nulls first`;
  const filter = STATUSES.find((s) => s === status) ?? null;
  const search = `%${String(q).replace(/[\%_]/g, "\$&")}%`;
  const jobs = await sql`select id, company, title, location, status from jobs
    where (${filter}::text is null or status = ${filter}::text) and (company ilike ${search} or title ilike ${search})
    order by status in ('rejected', 'withdrawn'), updated_at desc`;
  const total = counts.reduce((n, c) => n + c.n, 0);

  return (
    <Shell>
      {todo.length > 0 && (
        <section>
          <h2>Assessments to do</h2>
          <ul className="cards">
            {todo.map((a) => (
              <li key={a.id}>
                <div>
                  <Link href={`/jobs/${a.job_id}`}><b>{a.company}</b> · {a.title}</Link>
                  <div className="muted">{a.role}</div>
                  <Due at={a.due_at} />
                </div>
                <div className="row">
                  {a.url && <a className="button" href={a.url} target="_blank" rel="noopener noreferrer">Open</a>}
                  <form action={toggleAssessment.bind(null, a.id)}><button>Done</button></form>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section>
        <nav className="tabs" aria-label="Filter by status">
          <Link href="/" className={filter ? "" : "on"}>All {total}</Link>
          {STATUSES.map((s) => (
            <Link key={s} href={`/?status=${s}`} className={filter === s ? "on" : ""}>{s} {counts.find((c) => c.status === s)?.n ?? 0}</Link>
          ))}
        </nav>
        <form className="search">
          {filter && <input type="hidden" name="status" value={filter} />}
          <input name="q" defaultValue={q} placeholder="Search company or role" aria-label="Search" />
        </form>
        {jobs.length === 0 ? (
          <p className="empty">{total ? "Nothing matches." : <>No jobs yet. <Link href="/add">Add your first one</Link>.</>}</p>
        ) : (
          <ul className="jobs">
            {jobs.map((j) => (
              <li key={j.id}>
                <Link href={`/jobs/${j.id}`}>
                  <span><b>{j.company}</b><br />{j.title}{j.location && <span className="muted"> · {j.location}</span>}</span>
                  <span><Badge status={j.status} /></span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </Shell>
  );
}
