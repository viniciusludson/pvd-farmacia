import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ProductForm } from "../product-form";
import { BatchSection } from "../batch-section";
import type { BatchRowData, ProductFormValues } from "../types";

export const instant = false;

export default async function ProdutoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireUser(["ADMIN", "PHARMACIST"]);
  const { id } = await params;

  const product = await prisma.product.findUnique({
    where: { id },
    include: { batches: { orderBy: { expiresAt: "asc" } } },
  });
  if (!product) notFound();

  const now = new Date();
  const todayMs = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());

  const batches: BatchRowData[] = product.batches.map((b) => ({
    id: b.id,
    batchNumber: b.batchNumber,
    expiresAt: b.expiresAt.toISOString().slice(0, 10),
    quantity: b.quantity,
    costPrice: b.costPrice.toNumber(),
    daysLeft: Math.round((b.expiresAt.getTime() - todayMs) / 86_400_000),
  }));

  const initial: ProductFormValues = {
    barcode: product.barcode,
    name: product.name,
    activeIngredient: product.activeIngredient ?? "",
    manufacturer: product.manufacturer ?? "",
    anvisaRegistry: product.anvisaRegistry ?? "",
    ncm: product.ncm ?? "",
    tarja: product.tarja,
    requiresPrescription: product.requiresPrescription,
    controlled: product.controlled,
    price: product.price.toFixed(2),
    costPrice: product.costPrice.toFixed(2),
    minStock: String(product.minStock),
    active: product.active,
  };

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <Link
        href="/produtos"
        className={buttonVariants({ variant: "ghost", size: "sm" })}
      >
        ← Voltar para produtos
      </Link>

      <Card>
        <CardHeader>
          <CardTitle>{product.name}</CardTitle>
          <CardDescription>Dados do produto</CardDescription>
        </CardHeader>
        <CardContent>
          <ProductForm initial={initial} productId={product.id} />
        </CardContent>
      </Card>

      <BatchSection
        productId={product.id}
        defaultCost={product.costPrice.toFixed(2)}
        batches={batches}
      />
    </div>
  );
}
