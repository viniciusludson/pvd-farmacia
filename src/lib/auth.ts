import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { prisma } from "@/lib/prisma";

export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  emailAndPassword: {
    enabled: true,
    disableSignUp: true, // ninguém se cadastra sozinho: só o admin cria usuários
    minPasswordLength: 8,
  },
  user: {
    additionalFields: {
      // input: false => o usuário NUNCA consegue definir isso pelo cliente
      role: { type: "string", required: false, defaultValue: "CASHIER", input: false },
      active: { type: "boolean", required: false, defaultValue: true, input: false },
    },
  },
  session: {
    expiresIn: 60 * 60 * 12, // 12 horas (um turno)
    updateAge: 60 * 60,
  },
  plugins: [nextCookies()], // sempre o último da lista
});
