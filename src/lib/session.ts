import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";

export type Role = "ADMIN" | "PHARMACIST" | "CASHIER";

export async function getSession() {
  return auth.api.getSession({ headers: await headers() });
}

/**
 * Use em TODA página, server action e rota que mexe em dados.
 * Ex.: const user = await requireUser(["ADMIN", "PHARMACIST"]);
 */
export async function requireUser(roles?: Role[]) {
  const session = await getSession();

  if (!session || !session.user.active) redirect("/login");

  if (roles && !roles.includes(session.user.role as Role)) {
    redirect("/dashboard");
  }

  return session.user;
}
