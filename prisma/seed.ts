// prisma/seed.ts
import { prisma } from "../src/lib/prisma";
import { createSale, SaleError } from "../src/lib/sales";

const daysFromNow = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d;
};

async function main() {
  // Usuário e caixa aberto
  const user = await prisma.user.upsert({
    where: { email: "admin@farmacia.com" },
    update: {},
    create: { name: "Administrador", email: "admin@farmacia.com", role: "ADMIN" },
  });

  let session = await prisma.cashSession.findFirst({
    where: { userId: user.id, status: "OPEN" },
  });
  if (!session) {
    session = await prisma.cashSession.create({
      data: { userId: user.id, openingAmount: 100 },
    });
  }

  // Produtos
  const dipirona = await prisma.product.upsert({
    where: { barcode: "7891000000001" },
    update: {},
    create: {
      barcode: "7891000000001",
      name: "Dipirona 500mg",
      activeIngredient: "Dipirona sódica",
      tarja: "LIVRE",
      price: 8.9,
      costPrice: 4.5,
      minStock: 10,
    },
  });

  const amoxicilina = await prisma.product.upsert({
    where: { barcode: "7891000000002" },
    update: {},
    create: {
      barcode: "7891000000002",
      name: "Amoxicilina 500mg",
      activeIngredient: "Amoxicilina",
      tarja: "VERMELHA",
      requiresPrescription: true,
      price: 24.9,
      costPrice: 12,
      minStock: 5,
    },
  });

  const clonazepam = await prisma.product.upsert({
    where: { barcode: "7891000000003" },
    update: {},
    create: {
      barcode: "7891000000003",
      name: "Clonazepam 2mg",
      activeIngredient: "Clonazepam",
      tarja: "PRETA",
      requiresPrescription: true,
      controlled: true,
      price: 18,
      costPrice: 9,
      minStock: 5,
    },
  });

  // Lotes (cada execução do seed reinicia o estoque)
  const batches = [
    { productId: dipirona.id, batchNumber: "DIP-A", expiresAt: daysFromNow(60), quantity: 10 },
    { productId: dipirona.id, batchNumber: "DIP-B", expiresAt: daysFromNow(365), quantity: 50 },
    { productId: dipirona.id, batchNumber: "DIP-VENCIDO", expiresAt: daysFromNow(-10), quantity: 30 },
    { productId: amoxicilina.id, batchNumber: "AMX-A", expiresAt: daysFromNow(200), quantity: 20 },
    { productId: clonazepam.id, batchNumber: "CLO-A", expiresAt: daysFromNow(300), quantity: 15 },
  ];

  for (const b of batches) {
    await prisma.batch.upsert({
      where: {
        productId_batchNumber: { productId: b.productId, batchNumber: b.batchNumber },
      },
      update: { quantity: b.quantity, expiresAt: b.expiresAt },
      create: { ...b, costPrice: 3 },
    });
  }

  console.log("✔ Seed concluído\n");

  // ── Teste 1: venda de 12 dipironas ──
  // Esperado: 10 do lote DIP-A + 2 do lote DIP-B (o vencido é ignorado)
  const { sale, change } = await createSale({
    userId: user.id,
    cashSessionId: session.id,
    items: [{ productId: dipirona.id, quantity: 12 }],
    payments: [{ method: "DINHEIRO", amount: 120 }],
  });
  console.log(`Teste 1 OK: venda #${sale.number}, total R$ ${sale.total}, troco R$ ${change}`);

  const stock = await prisma.batch.findMany({
    where: { productId: dipirona.id },
    orderBy: { expiresAt: "asc" },
  });
  console.log("Estoque de dipirona:", stock.map((b) => `${b.batchNumber}=${b.quantity}`).join(", "));

  // ── Teste 2: controlado sem receita deve ser bloqueado ──
  try {
    await createSale({
      userId: user.id,
      cashSessionId: session.id,
      items: [{ productId: clonazepam.id, quantity: 1 }],
      payments: [{ method: "PIX", amount: 18 }],
    });
    console.log("Teste 2 FALHOU: a venda deveria ter sido bloqueada");
  } catch (e) {
    if (e instanceof SaleError) console.log(`Teste 2 OK (bloqueado): ${e.message}`);
    else throw e;
  }

  // ── Teste 3: estoque insuficiente (o lote vencido não conta) ──
  try {
    await createSale({
      userId: user.id,
      cashSessionId: session.id,
      items: [{ productId: dipirona.id, quantity: 100 }],
      payments: [{ method: "PIX", amount: 890 }],
    });
    console.log("Teste 3 FALHOU: a venda deveria ter sido bloqueada");
  } catch (e) {
    if (e instanceof SaleError) console.log(`Teste 3 OK (bloqueado): ${e.message}`);
    else throw e;
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());