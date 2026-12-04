// src/lib/sales.ts
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";

export class SaleError extends Error {}

const money = z.number().nonnegative();

export const createSaleSchema = z.object({
  userId: z.string(),
  cashSessionId: z.string(),
  customerId: z.string().optional(),
  discount: money.default(0), // desconto geral da venda (R$)
  items: z
    .array(
      z.object({
        productId: z.string(),
        quantity: z.number().int().positive(),
        discount: money.default(0), // desconto no item (R$)
      }),
    )
    .min(1),
  payments: z
    .array(
      z.object({
        method: z.enum(["DINHEIRO", "PIX", "CARTAO_DEBITO", "CARTAO_CREDITO"]),
        amount: z.number().positive(),
      }),
    )
    .min(1),
  // Obrigatório se a venda tiver algum produto controlado
  prescription: z
    .object({
      patientName: z.string().min(1),
      patientDocument: z.string().min(1),
      prescriberName: z.string().min(1),
      prescriberCouncil: z.string().min(1), // ex.: CRM
      prescriberNumber: z.string().min(1),
      prescriberUf: z.string().length(2),
      prescriptionNumber: z.string().optional(),
      prescriptionDate: z.coerce.date(),
    })
    .optional(),
});

export type CreateSaleInput = z.input<typeof createSaleSchema>;

export async function createSale(raw: CreateSaleInput) {
  const input = createSaleSchema.parse(raw);

  // Junta linhas repetidas do mesmo produto
  const lines = new Map<string, { quantity: number; discount: number }>();
  for (const item of input.items) {
    const current = lines.get(item.productId) ?? { quantity: 0, discount: 0 };
    current.quantity += item.quantity;
    current.discount += item.discount;
    lines.set(item.productId, current);
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // Tudo ou nada: se qualquer passo falhar, nada é gravado
  return prisma.$transaction(async (tx) => {
    // 1. Caixa precisa estar aberto
    const session = await tx.cashSession.findUnique({
      where: { id: input.cashSessionId },
    });
    if (!session || session.status !== "OPEN") {
      throw new SaleError("Caixa fechado ou inexistente.");
    }

    // 2. Produtos
    const products = await tx.product.findMany({
      where: { id: { in: [...lines.keys()] } },
    });

    let subtotal = new Prisma.Decimal(0);
    const saleItems: Prisma.SaleItemCreateWithoutSaleInput[] = [];

    for (const [productId, line] of lines) {
      const product = products.find((p) => p.id === productId);
      if (!product || !product.active) {
        throw new SaleError("Produto inexistente ou inativo.");
      }
      if (product.controlled && !input.prescription) {
        throw new SaleError(`"${product.name}" exige registro de receita.`);
      }

      // 3. Lotes válidos, do que vence primeiro para o que vence depois (FEFO)
      const batches = await tx.batch.findMany({
        where: { productId, quantity: { gt: 0 }, expiresAt: { gte: today } },
        orderBy: { expiresAt: "asc" },
      });

      let remaining = line.quantity;
      const used: { batchId: string; quantity: number }[] = [];

      for (const batch of batches) {
        if (remaining === 0) break;
        const take = Math.min(batch.quantity, remaining);

        // Baixa atômica: só decrementa se ainda houver saldo (evita venda dupla)
        const { count } = await tx.batch.updateMany({
          where: { id: batch.id, quantity: { gte: take } },
          data: { quantity: { decrement: take } },
        });
        if (count === 0) {
          throw new SaleError("Estoque alterado por outra venda. Tente novamente.");
        }

        used.push({ batchId: batch.id, quantity: take });
        remaining -= take;
      }

      if (remaining > 0) {
        throw new SaleError(`Estoque válido insuficiente para "${product.name}".`);
      }

      // 4. Valores do item
      const discount = new Prisma.Decimal(line.discount);
      const total = product.price.mul(line.quantity).sub(discount);
      if (total.isNegative()) {
        throw new SaleError(`Desconto maior que o valor de "${product.name}".`);
      }
      subtotal = subtotal.add(total);

      saleItems.push({
        product: { connect: { id: productId } },
        quantity: line.quantity,
        unitPrice: product.price,
        discount,
        total,
        batches: { create: used },
      });
    }

    const saleDiscount = new Prisma.Decimal(input.discount);
    const total = subtotal.sub(saleDiscount);
    if (total.isNegative()) throw new SaleError("Desconto maior que o total.");

    // 5. Pagamentos e troco (o troco sai do pagamento em dinheiro)
    const paid = input.payments.reduce(
      (acc, p) => acc.add(p.amount),
      new Prisma.Decimal(0),
    );
    if (paid.lt(total)) throw new SaleError("Pagamento insuficiente.");

    const change = paid.sub(total);
    const payments = input.payments.map((p) => ({
      method: p.method,
      amount: new Prisma.Decimal(p.amount),
    }));

    if (change.gt(0)) {
      const cash = payments.find((p) => p.method === "DINHEIRO");
      if (!cash || cash.amount.lt(change)) {
        throw new SaleError("Troco só pode ser dado sobre pagamento em dinheiro.");
      }
      cash.amount = cash.amount.sub(change);
    }

    // 6. Grava a venda
    const sale = await tx.sale.create({
      data: {
        cashSession: { connect: { id: input.cashSessionId } },
        user: { connect: { id: input.userId } },
        ...(input.customerId && {
          customer: { connect: { id: input.customerId } },
        }),
        subtotal,
        discount: saleDiscount,
        total,
        items: { create: saleItems },
        payments: { create: payments.filter((p) => p.amount.gt(0)) },
        ...(input.prescription && {
          prescription: { create: input.prescription },
        }),
      },
      include: { items: { include: { batches: true } }, payments: true },
    });

    // 7. Histórico de movimentação de estoque
    await tx.stockMovement.createMany({
      data: sale.items.flatMap((item) =>
        item.batches.map((b) => ({
          batchId: b.batchId,
          userId: input.userId,
          saleId: sale.id,
          type: "SALE" as const,
          quantity: -b.quantity,
        })),
      ),
    });

    return { sale, change };
  });
}