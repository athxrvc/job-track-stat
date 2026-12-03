import { expect, test } from "vitest";
import { candidateJobs } from "../lib/email";
import { cleanUrl, htmlToText, isPrivateIp, workdayApi } from "../lib/jobpage";
import { toLocalInput, zonedToUtc } from "../lib/time";

test("time zones", () => {
  expect(zonedToUtc("2026-07-01T17:00", "Europe/London")?.toISOString()).toBe("2026-07-01T16:00:00.000Z");
  expect(zonedToUtc("2026-12-05", "Europe/London")?.toISOString()).toBe("2026-12-05T23:59:00.000Z");
  expect(zonedToUtc("2026-02-30", "UTC")).toBeNull();
  expect(zonedToUtc("5 December", "UTC")).toBeNull();
  expect(toLocalInput(new Date("2026-07-01T16:00:00Z"), "Europe/London")).toBe("2026-07-01T17:00");
});

test("links", () => {
  expect(cleanUrl("javascript:alert(1)")).toBeNull();
  expect(cleanUrl("https://a.com/j?id=1&utm_source=x")).toBe("https://a.com/j?id=1");
  expect(workdayApi("https://acme.wd3.myworkdayjobs.com/en-US/Careers/job/London/Grad_R1?x=1"))
    .toBe("https://acme.wd3.myworkdayjobs.com/wday/cxs/acme/Careers/job/London/Grad_R1");
  expect(["127.0.0.1", "169.254.169.254", "10.1.1.1", "::1"].every(isPrivateIp)).toBe(true);
  expect(isPrivateIp("8.8.8.8")).toBe(false);
});

test("page text keeps structured data and drops scripts", () => {
  const t = htmlToText('<title>T</title><script>bad()</script><script type="application/ld+json">{"@type":"JobPosting","title":"Grad"}</script><p>Hello</p>');
  expect(t).toContain("JobPosting");
  expect(t).toContain("Hello");
  expect(t).not.toContain("bad()");
});

test("candidates match whole company names, sender domains and aliases", () => {
  const j = (company: string, aliases: string[] = []) => ({ id: company, company, title: "", aliases });
  const jobs = [j("Arm"), j("JPMorgan Chase", ["J.P. Morgan"]), j("Goldman Sachs")];
  const find = (from: string, body = "") => candidateJobs({ from, subject: "", body }, jobs).map((x) => x.id);
  expect(find("x@y.com", "a harmless alarm")).toEqual([]);
  expect(find("x@y.com", "Your J.P. Morgan application")).toEqual(["JPMorgan Chase"]);
  expect(find("careers@goldmansachs.com")).toEqual(["Goldman Sachs"]);
  expect(find("Tests <a@mail.hirevue.com>")).toHaveLength(3);
});
