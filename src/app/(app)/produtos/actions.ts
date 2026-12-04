"use server";

import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import type { AdjustInput, BatchInput, ProductInput } from "./types";

type Fail = { ok: false; error: string };

const optional = (s: string) => (s.trim() ? s.trim() : null);
const firstError = (e: z.ZodError) => e.issues[0]?.message ?? "Dados inválidos.";

const productSchema = z.object({
  barcode: z.string().trim().min(1, "Informe o código de barras."),
  name: z.string().trim().min(2, "Informe o nome do produto."),
  activeIngredient: z.string(),
  manufacturer: z.string(),
  anvisaRegistry: z.string(),
  ncm: z.string(),
  tarja: z.enum(["LIVRE", "VERMELHA", "PRETA"]),
  requiresPrescription: z.boolean(),
  controlled: z.boolean(),
  price: z.number().positive("O preço deve ser maior que zero."),
  costPrice: z.number().min(0, "Custo inválido."),
  minStock: z.number().int().min(0, "Estoque mínimo inválido."),
  active: z.boolean(),
});

function productData(p: z.infer<typeof productSchema>) {
  return {
    barcode: p.barcode,
    name: p.name,
    activeIngredient: optional(p.activeIngredient),
    manufacturer: optional(p.manufacturer),
    anvisaRegistry: optional(p.anvisaRegistry),
    ncm: optional(p.ncm),
    tarja: p.tarja,
    controlled: p.controlled,
    // controlado sempre exige receita
    requiresPrescription: p.controlled ? true : p.requiresPrescription,
    price: p.price,
    costPrice: p.costPrice,
    minStock: p.minStock,
    active: p.active,
  };
}

const isUniqueError = (e: unknown) =>
  e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

// ───────── Produtos ─────────

export async function createProduct(
  input: ProductInput,
): Promise<{ ok: true; id: string } | Fail> {
  await requireUser(["ADMIN", "PHARMACIST"]);

  const parsed = productSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };

  try {
    const product = await prisma.product.create({ data: productData(parsed.data) });
    return { ok: true, id: product.id };
  } catch (e) {
    if (isUniqueError(e)) {
      return { ok: false, error: "Já existe um produto com esse código de barras." };
    }
    console.error(e);
    return { ok: false, error: "Erro ao cadastrar o produto." };
  }
}

export async function updateProduct(
  id: string,
  input: ProductInput,
): Promise<{ ok: true } | Fail> {
  await requireUser(["ADMIN", "PHARMACIST"]);

  const parsed = productSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };

  try {
    await prisma.product.update({ where: { id }, data: productData(parsed.data) });
    return { ok: true };
  } catch (e) {
    if (isUniqueError(e)) {
      return { ok: false, error: "Já existe outro produto com esse código de barras." };
    }
    console.error(e);
    return { ok: false, error: "Erro ao salvar o produto." };
  }
}

// ───────── Lotes ─────────

const batchSchema = z.object({
  batchNumber: z.string().trim().min(1, "Informe o número do lote."),
  expiresAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a validade."),
  quantity: z.number().int().positive("A quantidade deve ser maior que zero."),
  costPrice: z.number().min(0, "Custo inválido."),
});

export async function addBatch(
  productId: string,
  input: BatchInput,
): Promise<{ ok: true } | Fail> {
  const user = await requireUser(["ADMIN", "PHARMACIST"]);

  const parsed = batchSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };

  const todayStr = new Date().toLocaleDateString("sv-SE");
  if (parsed.data.expiresAt < todayStr) {
    return { ok: false, error: "Esse lote já está vencido." };
  }

  try {
    await prisma.$transaction(async (tx) => {
      const batch = await tx.batch.create({
        data: {
          productId,
          batchNumber: parsed.data.batchNumber,
          expiresAt: new Date(`${parsed.data.expiresAt}T00:00:00.000Z`),
          quantity: parsed.data.quantity,
          costPrice: parsed.data.costPrice,
        },
      });
      await tx.stockMovement.create({
        data: {
          batchId: batch.id,
          userId: user.id,
          type: "ENTRY",
          quantity: parsed.data.quantity,
          note: "Entrada de lote",
        },
      });
    });
    return { ok: true };
  } catch (e) {
    if (isUniqueError(e)) {
      return {
        ok: false,
        error: "Esse lote já existe para o produto. Use o ajuste de quantidade.",
      };
    }
    console.error(e);
    return { ok: false, error: "Erro ao cadastrar o lote." };
  }
}

const adjustSchema = z.object({
  newQuantity: z.number().int().min(0, "Quantidade inválida."),
  type: z.enum(["ADJUSTMENT", "LOSS"]),
  note: z.string().trim().min(3, "Explique o motivo do ajuste."),
});

export async function adjustBatch(
  batchId: string,
  input: AdjustInput,
): Promise<{ ok: true } | Fail> {
  const user = await requireUser(["ADMIN", "PHARMACIST"]);

  const parsed = adjustSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };

  return prisma.$transaction(async (tx): Promise<{ ok: true } | Fail> => {
    const batch = await tx.batch.findUnique({ where: { id: batchId } });
    if (!batch) return { ok: false, error: "Lote não encontrado." };

    const delta = parsed.data.newQuantity - batch.quantity;
    if (delta === 0) return { ok: false, error: "A quantidade é igual à atual." };
    if (parsed.data.type === "LOSS" && delta > 0) {
      return { ok: false, error: "Perda não pode aumentar o estoque." };
    }

    // Só altera se ninguém mexeu no lote nesse meio tempo (ex.: uma venda)
    const { count } = await tx.batch.updateMany({
      where: { id: batchId, quantity: batch.quantity },
      data: { quantity: parsed.data.newQuantity },
    });
    if (count === 0) {
      return { ok: false, error: "O estoque mudou durante o ajuste. Tente de novo." };
    }

    await tx.stockMovement.create({
      data: {
        batchId,
        userId: user.id,
        type: parsed.data.type,
        quantity: delta,
        note: parsed.data.note,
      },
    });
    return { ok: true };
  });
}
