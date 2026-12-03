"use client";
import { useActionState, useState } from "react";
import { addJob } from "../actions";

export function AddForm() {
  const [state, action, pending] = useActionState(addJob, null);
  const [manual, setManual] = useState(false);
  return (
    <form action={action} className="stack" key={state ? `${state.url}${state.message}` : "new"}>
      <label>Job link<input name="url" type="url" placeholder="https://" defaultValue={state?.url} autoFocus /></label>
      {state && <p className="warn" role="alert">{state.message}</p>}
      {manual || state?.manual ? (
        <>
          <label>Job description<textarea name="pageText" rows={8} defaultValue={state?.pageText} placeholder="Paste the whole posting" /></label>
          <p className="muted">Or just type these:</p>
          <label>Company<input name="company" /></label>
          <label>Role<input name="title" /></label>
        </>
      ) : (
        <button type="button" className="link" onClick={() => setManual(true)}>Enter it by hand instead</button>
      )}
      <button className="primary" disabled={pending}>{pending ? "Reading the page…" : "Add job"}</button>
    </form>
  );
}
