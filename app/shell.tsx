import Link from "next/link";
import type { ReactNode } from "react";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/time";
import { logout } from "./actions";
import { Live } from "./live";

export async function Shell({ children }: { children: ReactNode }) {
  const [s] = await db()`select (select count(*)::int from emails where needs_review) as review, last_sync_at from sync_state`;
  const stale = s.last_sync_at && Date.now() - s.last_sync_at.getTime() > 2 * 3_600_000;
  return (
    <>
      <Live />
      <header>
        <Link href="/" className="brand">job track stat</Link>
        <nav>
          <Link href="/">Jobs</Link>
          <Link href="/review">Review{s.review > 0 && <b className="count">{s.review}</b>}</Link>
          <Link href="/add">Add job</Link>
          <form action={logout}><button className="link">Sign out</button></form>
        </nav>
      </header>
      <main>
        {stale && <p className="warn">Gmail has not synced since {formatDateTime(s.last_sync_at)}. Check the Apps Script.</p>}
        {children}
      </main>
      <footer>{s.last_sync_at ? `Gmail last synced ${formatDateTime(s.last_sync_at)}` : "Gmail is not connected yet"}</footer>
    </>
  );
}

export const Badge = ({ status }: { status: string }) => <span className={`badge ${status}`}>{status}</span>;

export function Due({ at, done }: { at: Date | null; done?: Date | null }) {
  if (done) return <span className="muted">Done</span>;
  if (!at) return <span className="due soon">No deadline found: set one</span>;
  const hours = (at.getTime() - Date.now()) / 3_600_000;
  const left = hours < 0 ? "overdue" : hours < 48 ? `${Math.floor(hours)}h left` : `${Math.floor(hours / 24)} days left`;
  return <span className={`due ${hours < 0 ? "late" : hours < 72 ? "soon" : ""}`}>{formatDateTime(at)} · {left}</span>;
}
