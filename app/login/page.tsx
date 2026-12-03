import { redirect } from "next/navigation";
import { isSignedIn } from "@/lib/auth";
import { LoginForm } from "./form";

export default async function Login() {
  if (await isSignedIn()) redirect("/");
  return <main className="login"><h1>job track stat</h1><LoginForm /></main>;
}
