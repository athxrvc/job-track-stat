import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { STATUSES } from "@/lib/status";
import { formatDateTime, toLocalInput } from "@/lib/time";
import { deleteAssessment, deleteJob, saveAssessment, toggleAssessment, updateJob } from "../../actions";
import { Badge, Due, Shell } from "../../shell";

export default async function Job({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { id } = await params;
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) notFound();
  const sql = db();
  const [job] = await sql`select *, closes_on::text as closes_on from jobs where id = ${id}`;
  if (!job) notFound();
  const assessments = await sql`select * from assessments where job_id = ${id} order by done_at is not null, due_at nulls first`;
  const events = await sql`select * from events where job_id = ${id} order by at desc, id desc`;

  return (
    <Shell>
      <div className="title">
        <div>
          <h1>{job.company}</h1>
          <p>{job.title} {job.url && <>· <a href={job.url} target="_blank" rel="noopener noreferrer">Posting</a></>}</p>
        </div>
        <Badge status={job.status} />
      </div>

      <section>
        <h2>Assessments</h2>
        {assessments.map((a) => (
          <div key={a.id} className="panel">
            <div className="title">
              <div>
                <b>{a.title}</b><br /><Due at={a.due_at} done={a.done_at} />
                {a.due_text && <div className="muted">Email says: “{a.due_text}”</div>}
              </div>
              <div className="row">
                {a.url && <a className="button" href={a.url} target="_blank" rel="noopener noreferrer">Open</a>}
                <form action={toggleAssessment.bind(null, a.id)}><button>{a.done_at ? "Undo" : "Done"}</button></form>
              </div>
            </div>
            <details>
              <summary>Edit</summary>
              <form action={saveAssessment.bind(null, id, a.id)} className="stack">
                <label>Title<input name="title" defaultValue={a.title} required /></label>
                <label>Due<input name="due" type="datetime-local" defaultValue={toLocalInput(a.due_at)} /></label>
                <label>Link<input name="url" type="url" defaultValue={a.url ?? ""} /></label>
                <button className="primary">Save</button>
              </form>
              <form action={deleteAssessment.bind(null, a.id)}><button className="link danger">Delete assessment</button></form>
            </details>
          </div>
        ))}
        <details>
          <summary>Add an assessment</summary>
          <form action={saveAssessment.bind(null, id, null)} className="stack">
            <label>Title<input name="title" required /></label>
            <label>Due<input name="due" type="datetime-local" /></label>
            <label>Link<input name="url" type="url" /></label>
            <button className="primary">Add</button>
          </form>
        </details>
      </section>

      <section>
        <h2>History</h2>
        <ol className="timeline">
          {events.map((e) => (
            <li key={e.id}>
              <span className="muted">{formatDateTime(e.at)}</span> {e.detail}{" "}
              {e.email_id && <a href={`https://mail.google.com/mail/u/0/#all/${e.email_id}`} target="_blank" rel="noopener noreferrer">Email</a>}
            </li>
          ))}
        </ol>
      </section>

      <section>
        <h2>Details</h2>
        <p className="muted">{[job.location, job.salary, job.closes_on && `Closes ${job.closes_on}`].filter(Boolean).join(" · ")}</p>
        {job.notes && <pre>{job.notes}</pre>}
        <details>
        <summary>Edit</summary>
        <form action={updateJob.bind(null, id)} className="stack" key={job.updated_at.getTime()}>
          <div className="grid">
            <label>Company<input name="company" defaultValue={job.company} required /></label>
            <label>Role<input name="title" defaultValue={job.title} required /></label>
            <label>Status<select name="status" defaultValue={job.status}>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select></label>
            <label>Closing date<input name="closes_on" type="date" defaultValue={job.closes_on ?? ""} /></label>
            <label>Location<input name="location" defaultValue={job.location ?? ""} /></label>
            <label>Salary<input name="salary" defaultValue={job.salary ?? ""} /></label>
          </div>
          <label>Other names used in emails (comma separated)<input name="aliases" defaultValue={job.aliases.join(", ")} /></label>
          <label>Notes<textarea name="notes" rows={4} defaultValue={job.notes} /></label>
          <button className="primary">Save</button>
        </form>
        </details>
        {job.description && <details><summary>Saved posting</summary><pre>{job.description}</pre></details>}
        <details>
          <summary>Delete job</summary>
          <form action={deleteJob.bind(null, id)} className="stack">
            <label className="check"><input type="checkbox" name="sure" required /> Permanently delete this job and its history</label>
            <button className="danger">Delete</button>
          </form>
        </details>
      </section>
    </Shell>
  );
}
