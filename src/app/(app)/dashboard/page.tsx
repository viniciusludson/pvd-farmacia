import Link from "next/link";
import { requireUser } from "@/lib/session";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const instant = false;

export default async function DashboardPage() {
  const user = await requireUser();
  const role = user.role ?? "CASHIER";
  const canManageStock = role === "ADMIN" || role === "PHARMACIST";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Olá, {user.name}!</h1>
        <p className="text-muted-foreground">O que vamos fazer agora?</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Caixa</CardTitle>
            <CardDescription>
              Abrir o caixa, registrar vendas e fechar o turno.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link href="/caixa" className={buttonVariants()}>
              Ir para o caixa
            </Link>
          </CardContent>
        </Card>

        {canManageStock && (
          <Card>
            <CardHeader>
              <CardTitle>Produtos e estoque</CardTitle>
              <CardDescription>
                Cadastrar produtos, receber lotes e ajustar o estoque.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Link href="/produtos" className={buttonVariants()}>
                Gerenciar produtos
              </Link>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
