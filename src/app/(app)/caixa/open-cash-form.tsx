"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { openCashSession } from "./actions";

export function OpenCashForm() {
  const router = useRouter();
  const [amount, setAmount] = useState("0");
  const [pending, start] = useTransition();

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const value = Number(amount.replace(",", "."));
    if (!Number.isFinite(value) || value < 0) {
      toast.error("Valor inválido.");
      return;
    }
    start(async () => {
      const res = await openCashSession(value);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Caixa aberto.");
      router.refresh();
    });
  }

  return (
    <Card className="mx-auto mt-10 max-w-sm">
      <CardHeader>
        <CardTitle>Abrir caixa</CardTitle>
        <CardDescription>
          Informe o dinheiro que já está na gaveta (fundo de troco).
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="opening">Valor inicial (R$)</Label>
            <Input
              id="opening"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              inputMode="decimal"
            />
          </div>
          <Button type="submit" className="w-full" disabled={pending}>
            {pending ? "Abrindo..." : "Abrir caixa"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
