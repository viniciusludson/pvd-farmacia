// Uso: bun prisma/create-admin.ts "Nome" email@exemplo.com SenhaForte123
import { auth } from "../src/lib/auth";
import { prisma } from "../src/lib/prisma";

async function main() {
  const [name, email, password] = process.argv.slice(2);

  if (!name || !email || !password) {
    console.error('Uso: bun prisma/create-admin.ts "Nome" email senha');
    process.exit(1);
  }
  if (password.length < 8) {
    console.error("A senha precisa ter pelo menos 8 caracteres.");
    process.exit(1);
  }

  const exists = await prisma.user.findUnique({ where: { email } });
  if (exists) {
    console.error("Já existe um usuário com esse e-mail.");
    process.exit(1);
  }

  const ctx = await auth.$context;
  const hash = await ctx.password.hash(password);
  const id = crypto.randomUUID();

  await prisma.user.create({
    data: {
      id,
      name,
      email,
      emailVerified: true,
      role: "ADMIN",
      accounts: {
        create: {
          id: crypto.randomUUID(),
          accountId: id,
          providerId: "credential",
          password: hash,
        },
      },
    },
  });

  console.log(`✔ Admin criado: ${email}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
