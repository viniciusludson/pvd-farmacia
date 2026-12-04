import Link from "next/link";
import { requireUser } from "@/lib/session";
import { LogoutButton } from "@/components/logout-button";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Toaster } from "@/components/ui/sonner";

export const instant = false;

const ROLE_LABEL: Record<string, string> = {
  ADMIN: "Administrador",
  PHARMACIST: "Farmacêutico",
  CASHIER: "Caixa",
};

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireUser();
  const role = user.role ?? "CASHIER";
  const canManageStock = role === "ADMIN" || role === "PHARMACIST";

  return (
    <div className="min-h-screen bg-muted/40">
      <header className="sticky top-0 z-10 border-b bg-background">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3">
          <nav className="flex items-center gap-1">
            <span className="mr-3 font-semibold">PDV Farmácia</span>
            <Link
              href="/dashboard"
              className={buttonVariants({ variant: "ghost", size: "sm" })}
            >
              Início
            </Link>
            <Link
              href="/caixa"
              className={buttonVariants({ variant: "ghost", size: "sm" })}
            >
              Caixa
            </Link>
            {canManageStock && (
              <Link
                href="/produtos"
                className={buttonVariants({ variant: "ghost", size: "sm" })}
              >
                Produtos
              </Link>
            )}
          </nav>

          <div className="flex items-center gap-3 text-sm">
            <span className="hidden sm:inline">{user.name}</span>
            <Badge variant="secondary">{ROLE_LABEL[role] ?? role}</Badge>
            <LogoutButton />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl p-4">{children}</main>
      <Toaster richColors position="top-right" />
    </div>
  );
}
