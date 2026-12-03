import { requireUser } from "@/lib/auth";
import { Shell } from "../shell";
import { AddForm } from "./form";

export const maxDuration = 60;

export default async function Add() {
  await requireUser();
  return <Shell><h1>Add a job</h1><AddForm /></Shell>;
}
