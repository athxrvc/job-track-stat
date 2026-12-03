import { readFileSync } from "node:fs";
import vm from "node:vm";
import { expect, test } from "vitest";

function setup(opts: { status?: (n: number) => number } = {}) {
  const props: Record<string, string> = { APP_URL: "https://app.test/", INGEST_SECRET: "s" };
  const posts: any[] = [];
  const config = { terms: ["Acme"], domains: ["hirevue.com"], version: "v1", since: Date.now() - 9 * 864e5, lookbackDays: 3 };
  const messages: any[] = [];
  const add = (id: string, o: any = {}) => messages.push({
    getId: () => id, getDate: () => new Date(o.at ?? Date.now() - 1000), isDraft: () => false, getFrom: () => o.from ?? "jobs@acme.com",
    getSubject: () => "Your application", getPlainBody: () => o.body ?? "", getThread: () => ({ getId: () => "t" + id }),
  });
  const ctx = vm.createContext({
    console: { warn() {} }, Date, JSON,
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => props[k] ?? null, setProperty: (k: string, v: string) => { props[k] = v; } }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    Session: { getEffectiveUser: () => ({ getEmail: () => "me@x.com" }) },
    Utilities: { sleep() {} },
    GmailApp: { search: () => messages.map((m) => ({ getId: () => "t" + m.getId(), getLastMessageDate: () => m.getDate(), getMessages: () => [m] })) },
    UrlFetchApp: { fetch: (_: string, o: any) => {
      let code = 200, body: any = config;
      if (o.method === "post") {
        const p = JSON.parse(o.payload);
        code = opts.status?.(posts.length) ?? 200;
        posts.push(p);
        body = { result: p.id.startsWith("i") ? "ignored" : "applied" };
      }
      return { getResponseCode: () => code, getContentText: () => JSON.stringify(body) };
    } },
  });
  vm.runInContext(readFileSync("gmail/Code.gs", "utf8"), ctx);
  return { run: () => vm.runInContext("sync()", ctx), posts, add, config };
}

test("sends each message once, oldest first, skipping own and old mail", () => {
  const g = setup();
  g.add("a2"); g.add("a1", { at: Date.now() - 9000 }); g.add("old", { at: Date.now() - 5 * 864e5 }); g.add("mine", { from: "me@x.com" });
  g.run(); g.run();
  expect(g.posts.map((p) => p.id)).toEqual(["a1", "a2"]);
});

test("ignored mail is retried when the job list changes", () => {
  const g = setup();
  g.add("i1"); g.add("a1");
  g.run(); g.config.version = "v2"; g.run();
  expect(g.posts.map((p) => p.id).sort()).toEqual(["a1", "i1", "i1"]);
});

test("stops on 503 and retries next run", () => {
  const g = setup({ status: (n) => (n === 0 ? 503 : 200) });
  g.add("a1"); g.add("a2");
  g.run();
  expect(g.posts).toHaveLength(1);
  g.run();
  expect(g.posts.map((p) => p.id)).toEqual(["a1", "a1", "a2"]);
});
