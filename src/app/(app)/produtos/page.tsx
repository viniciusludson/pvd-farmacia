import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export const instant = false;

const brl = (n: number) =>
  n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export default async function ProdutosPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  await requireUser(["ADMIN", "PHARMACIST"]);
  const { q = "" } = await searchParams;
  const term = q.trim();

  const products = await prisma.product.findMany({
    where: term
      ? {
          OR: [
            { name: { contains: term, mode: "insensitive" } },
            { activeIngredient: { contains: term, mode: "insensitive" } },
            { barcode: { contains: term } },
          ],
        }
      : {},
    include: {
      batches: { where: { quantity: { gt: 0 } }, orderBy: { expiresAt: "asc" } },
    },
    orderBy: { name: "asc" },
    take: 100,
  });

  const now = new Date();
  const todayMs = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const daysLeft = (d: Date) => Math.round((d.getTime() - todayMs) / 86_400_000);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Produtos e estoque</h1>
        <Link href="/produtos/novo" className={buttonVariants()}>
          Novo produto
        </Link>
      </div>

      <form action="/produtos" className="flex gap-2">
        <Input
          name="q"
          defaultValue={term}
          placeholder="Buscar por nome, princípio ativo ou código de barras"
          className="max-w-md bg-background"
        />
        <Button type="submit" variant="outline">
          Buscar
        </Button>
      </form>

      <Card className="py-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Produto</TableHead>
              <TableHead>Código</TableHead>
              <TableHead>Preço</TableHead>
              <TableHead>Estoque válido</TableHead>
              <TableHead>Próx. validade</TableHead>
              <TableHead>Situação</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {products.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={6}
                  className="py-10 text-center text-muted-foreground"
                >
                  Nenhum produto encontrado.
                </TableCell>
              </TableRow>
            )}

            {products.map((p) => {
              const valid = p.batches.filter((b) => daysLeft(b.expiresAt) >= 0);
              const expired = p.batches.filter((b) => daysLeft(b.expiresAt) < 0);
              const stock = valid.reduce((acc, b) => acc + b.quantity, 0);
              const next = valid[0];
              const nextDays = next ? daysLeft(next.expiresAt) : null;

              return (
                <TableRow key={p.id}>
                  <TableCell>
                    <Link
                      href={`/produtos/${p.id}`}
                      className="font-medium hover:underline"
                    >
                      {p.name}
                    </Link>
                    {p.controlled && <Badge className="ml-2">controlado</Badge>}
                    {!p.controlled && p.requiresPrescription && (
                      <Badge variant="destructive" className="ml-2">
                        receita
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-muted-foreground">{p.barcode}</TableCell>
                  <TableCell>{brl(p.price.toNumber())}</TableCell>
                  <TableCell>{stock}</TableCell>
                  <TableCell>
                    {next ? (
                      <span>
                        {next.expiresAt.toLocaleDateString("pt-BR", { timeZone: "UTC" })}
                        {nextDays !== null && nextDays <= 90 && (
                          <Badge
                            variant="secondary"
                            className="ml-2 bg-amber-100 text-amber-900"
                          >
                            {nextDays}d
                          </Badge>
                        )}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell className="space-x-1">
                    {!p.active && <Badge variant="outline">Inativo</Badge>}
                    {p.active && stock === 0 && (
                      <Badge variant="destructive">Sem estoque</Badge>
                    )}
                    {p.active && stock > 0 && stock <= p.minStock && (
                      <Badge variant="secondary">Estoque baixo</Badge>
                    )}
                    {expired.length > 0 && (
                      <Badge variant="destructive">Lote vencido</Badge>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
