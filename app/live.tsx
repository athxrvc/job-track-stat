"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Keeps an open page current: every 20 seconds while visible, and on returning to it. */
export function Live() {
  const router = useRouter();
  useEffect(() => {
    const refresh = () => {
      const editing = document.activeElement?.matches("input, select, textarea") || document.querySelector("details[open] form");
      if (document.visibilityState === "visible" && !editing) router.refresh();
    };
    const timer = setInterval(refresh, 20_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [router]);
  return null;
}
