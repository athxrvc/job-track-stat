import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { KINDS } from "@/lib/email";
import { formatDateTime } from "@/lib/time";
import { reviewEmail } from "../actions";
import { Shell } from "../shell";

export default async function Review() {
  await requireUser();
  const sql = db();
  const emails = await sql`select * from emails where needs_review order by received_at`;
  const jobs = await sql`select id, company, title from jobs order by company, title`;
  return (
    <Shell>
      <h1>Needs review</h1>
      <p className="muted">Emails that could not be matched with confidence. Nothing changes until you confirm.</p>
      {emails.length === 0 && <p className="empty">All clear.</p>}
      {emails.map((e) => (
        <form key={e.gmail_id} action={reviewEmail.bind(null, e.gmail_id)} className="panel stack">
          <div>
            <b>{e.subject || "(no subject)"}</b>
            <div className="muted">{e.from_addr} · {formatDateTime(e.received_at)} · <a href={`https://mail.google.com/mail/u/0/#all/${e.gmail_id}`} target="_blank" rel="noopener noreferrer">Open email</a></div>
            <p>{e.summary}</p>
          </div>
          <div className="grid">
            <label>Job
              <select name="job" defaultValue={e.job_id ?? ""}>
                <option value="">Choose…</option>
                {jobs.map((j) => <option key={j.id} value={j.id}>{j.company}: {j.title}</option>)}
              </select>
            </label>
            <label>Type
              <select name="kind" defaultValue={e.kind}>
                {KINDS.filter((k) => k !== "irrelevant").map((k) => <option key={k} value={k}>{k.replace("_", " ")}</option>)}
              </select>
            </label>
          </div>
          <div className="row">
            <button className="primary" name="action" value="apply">Confirm</button>
            <button name="action" value="dismiss">Not relevant</button>
          </div>
        </form>
      ))}
    </Shell>
  );
}
