"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { createSale, createSaleSchema, SaleError } from "@/lib/sales";
import type { FinalizeInput, ProductDTO } from "./types";

type Fail = { ok: false; error: string };

const round2 = (n: number) => Math.round(n * 100) / 100;

function getOpenSession(userId: string) {
  return prisma.cashSession.findFirst({ where: { userId, status: "OPEN" } });
}

// ───────── Caixa ─────────

export async function openCashSession(
  openingAmount: number,
): Promise<{ ok: true } | Fail> {
  const user = await requireUser();

  const parsed = z.number().min(0).safeParse(openingAmount);
  if (!parsed.success) return { ok: false, error: "Valor inicial inválido." };

  if (await getOpenSession(user.id)) {
    return { ok: false, error: "Você já tem um caixa aberto." };
  }

  await prisma.cashSession.create({
    data: { userId: user.id, openingAmount: parsed.data },
  });
  return { ok: true };
}

export async function registerCashMovement(input: {
  type: "SANGRIA" | "SUPRIMENTO";
  amount: number;
  reason?: string;
}): Promise<{ ok: true } | Fail> {
  const user = await requireUser();

  const parsed = z
    .object({
      type: z.enum(["SANGRIA", "SUPRIMENTO"]),
      amount: z.number().positive(),
      reason: z.string().max(200).optional(),
    })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: "Dados inválidos." };

  const session = await getOpenSession(user.id);
  if (!session) return { ok: false, error: "Nenhum caixa aberto." };

  await prisma.cashMovement.create({
    data: {
      cashSessionId: session.id,
      type: parsed.data.type,
      amount: parsed.data.amount,
      reason: parsed.data.reason || null,
    },
  });
  return { ok: true };
}

export async function closeCashSession(
  counted: number,
): Promise<
  { ok: true; expected: number; counted: number; difference: number } | Fail
> {
  const user = await requireUser();

  const parsed = z.number().min(0).safeParse(counted);
  if (!parsed.success) return { ok: false, error: "Valor contado inválido." };

  const session = await getOpenSession(user.id);
  if (!session) return { ok: false, error: "Nenhum caixa aberto." };

  // Dinheiro esperado = abertura + vendas em dinheiro (já sem troco) + suprimentos - sangrias
  const [cash, moves] = await Promise.all([
    prisma.payment.aggregate({
      _sum: { amount: true },
      where: {
        method: "DINHEIRO",
        sale: { cashSessionId: session.id, status: "COMPLETED" },
      },
    }),
    prisma.cashMovement.groupBy({
      by: ["type"],
      where: { cashSessionId: session.id },
      _sum: { amount: true },
    }),
  ]);

  const moved = (type: "SANGRIA" | "SUPRIMENTO") =>
    moves.find((m) => m.type === type)?._sum.amount?.toNumber() ?? 0;

  const expected = round2(
    session.openingAmount.toNumber() +
      (cash._sum.amount?.toNumber() ?? 0) +
      moved("SUPRIMENTO") -
      moved("SANGRIA"),
  );

  await prisma.cashSession.update({
    where: { id: session.id },
    data: { status: "CLOSED", closingAmount: parsed.data, closedAt: new Date() },
  });

  return {
    ok: true,
    expected,
    counted: parsed.data,
    difference: round2(parsed.data - expected),
  };
}

// ───────── Produtos ─────────

export async function lookupProducts(
  query: string,
): Promise<{ exact: boolean; products: ProductDTO[] }> {
  await requireUser();

  const q = query.trim();
  if (!q) return { exact: false, products: [] };

  const byBarcode = await prisma.product.findUnique({ where: { barcode: q } });
  const exact = Boolean(byBarcode?.active);

  const found =
    byBarcode && byBarcode.active
      ? [byBarcode]
      : await prisma.product.findMany({
          where: { active: true, name: { contains: q, mode: "insensitive" } },
          orderBy: { name: "asc" },
          take: 8,
        });

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const stock = await prisma.batch.groupBy({
    by: ["productId"],
    where: {
      productId: { in: found.map((p) => p.id) },
      quantity: { gt: 0 },
      expiresAt: { gte: today },
    },
    _sum: { quantity: true },
  });
  const available = new Map(stock.map((s) => [s.productId, s._sum.quantity ?? 0]));

  return {
    exact,
    products: found.map((p) => ({
      id: p.id,
      barcode: p.barcode,
      name: p.name,
      price: p.price.toNumber(),
      controlled: p.controlled,
      requiresPrescription: p.requiresPrescription,
      available: available.get(p.id) ?? 0,
    })),
  };
}

// ───────── Venda ─────────

const finalizeSchema = createSaleSchema.omit({
  userId: true,
  cashSessionId: true,
  customerId: true,
});

export async function finalizeSale(
  raw: FinalizeInput,
): Promise<{ ok: true; number: number; total: number; change: number } | Fail> {
  const user = await requireUser();

  const parsed = finalizeSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Dados da venda inválidos." };

  // O caixa vem do servidor, nunca do cliente
  const session = await getOpenSession(user.id);
  if (!session) return { ok: false, error: "Abra o caixa antes de vender." };

  // Controlado só com farmacêutico (ou admin)
  const controlled = await prisma.product.count({
    where: {
      id: { in: parsed.data.items.map((i) => i.productId) },
      controlled: true,
    },
  });
  if (controlled > 0 && user.role === "CASHIER") {
    return {
      ok: false,
      error: "Venda de medicamento controlado exige um farmacêutico logado.",
    };
  }

  try {
    const { sale, change } = await createSale({
      ...parsed.data,
      userId: user.id,
      cashSessionId: session.id,
    });
    return {
      ok: true,
      number: sale.number,
      total: sale.total.toNumber(),
      change: change.toNumber(),
    };
  } catch (e) {
    if (e instanceof SaleError) return { ok: false, error: e.message };
    console.error(e);
    return { ok: false, error: "Erro inesperado ao finalizar a venda." };
  }
}
