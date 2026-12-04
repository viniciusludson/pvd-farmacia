import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { OpenCashForm } from "./open-cash-form";
import { PdvScreen } from "./pdv-screen";

export const instant = false;

export default async function CaixaPage() {
  const user = await requireUser();

  const session = await prisma.cashSession.findFirst({
    where: { userId: user.id, status: "OPEN" },
  });

  if (!session) return <OpenCashForm />;

  return <PdvScreen openingAmount={session.openingAmount.toNumber()} />;
}
