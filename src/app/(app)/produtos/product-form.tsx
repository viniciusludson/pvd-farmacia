"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { createProduct, updateProduct } from "./actions";
import type { ProductFormValues, Tarja } from "./types";

const num = (s: string, empty = NaN) => {
  if (!s.trim()) return empty;
  const n = Number(s.replace(",", "."));
  return Number.isFinite(n) ? n : NaN;
};

type TextKey = "barcode" | "name" | "activeIngredient" | "manufacturer" | "anvisaRegistry" | "ncm";

const TEXT_FIELDS: { key: TextKey; label: string }[] = [
  { key: "barcode", label: "Código de barras *" },
  { key: "name", label: "Nome *" },
  { key: "activeIngredient", label: "Princípio ativo" },
  { key: "manufacturer", label: "Fabricante" },
  { key: "anvisaRegistry", label: "Registro ANVISA" },
  { key: "ncm", label: "NCM" },
];

export function ProductForm({
  initial,
  productId,
}: {
  initial: ProductFormValues;
  productId?: string;
}) {
  const router = useRouter();
  const [v, setV] = useState<ProductFormValues>(initial);
  const [pending, start] = useTransition();

  const set = <K extends keyof ProductFormValues>(key: K, value: ProductFormValues[K]) =>
    setV((prev) => ({ ...prev, [key]: value }));

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();

    const price = num(v.price);
    if (!(price > 0)) {
      toast.error("Informe um preço válido.");
      return;
    }
    const input = {
      ...v,
      price,
      costPrice: num(v.costPrice, 0),
      minStock: Math.trunc(num(v.minStock, 0)),
    };
    if (Number.isNaN(input.costPrice) || Number.isNaN(input.minStock)) {
      toast.error("Confira custo e estoque mínimo.");
      return;
    }

    start(async () => {
      if (productId) {
        const res = await updateProduct(productId, input);
        if (!res.ok) {
          toast.error(res.error);
          return;
        }
        toast.success("Produto atualizado.");
        router.refresh();
      } else {
        const res = await createProduct(input);
        if (!res.ok) {
          toast.error(res.error);
          return;
        }
        toast.success("Produto cadastrado. Agora adicione os lotes.");
        router.push(`/produtos/${res.id}`);
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        {TEXT_FIELDS.map((f) => (
          <div key={f.key} className="space-y-1.5">
            <Label htmlFor={f.key}>{f.label}</Label>
            <Input
              id={f.key}
              value={v[f.key]}
              onChange={(e) => set(f.key, e.target.value)}
            />
          </div>
        ))}

        <div className="space-y-1.5">
          <Label>Tarja</Label>
          <Select value={v.tarja} onValueChange={(t) => set("tarja", t as Tarja)}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="LIVRE">Livre (sem tarja)</SelectItem>
              <SelectItem value="VERMELHA">Tarja vermelha</SelectItem>
              <SelectItem value="PRETA">Tarja preta</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="minStock">Estoque mínimo</Label>
          <Input
            id="minStock"
            inputMode="numeric"
            value={v.minStock}
            onChange={(e) => set("minStock", e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="price">Preço de venda (R$) *</Label>
          <Input
            id="price"
            inputMode="decimal"
            value={v.price}
            onChange={(e) => set("price", e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="costPrice">Custo (R$)</Label>
          <Input
            id="costPrice"
            inputMode="decimal"
            value={v.costPrice}
            onChange={(e) => set("costPrice", e.target.value)}
          />
        </div>
      </div>

      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Checkbox
            id="controlled"
            checked={v.controlled}
            onCheckedChange={(c) => set("controlled", c === true)}
          />
          <Label htmlFor="controlled">
            Medicamento controlado (exige registro de receita e farmacêutico)
          </Label>
        </div>
        <div className="flex items-center gap-2">
          <Checkbox
            id="requiresPrescription"
            checked={v.controlled || v.requiresPrescription}
            disabled={v.controlled}
            onCheckedChange={(c) => set("requiresPrescription", c === true)}
          />
          <Label htmlFor="requiresPrescription">Exige receita</Label>
        </div>
        <div className="flex items-center gap-2">
          <Checkbox
            id="active"
            checked={v.active}
            onCheckedChange={(c) => set("active", c === true)}
          />
          <Label htmlFor="active">Produto ativo (aparece no caixa)</Label>
        </div>
      </div>

      <Button type="submit" disabled={pending}>
        {pending ? "Salvando..." : productId ? "Salvar alterações" : "Cadastrar produto"}
      </Button>
    </form>
  );
}
