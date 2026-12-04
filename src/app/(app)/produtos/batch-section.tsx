"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { addBatch, adjustBatch } from "./actions";
import type { BatchRowData } from "./types";

const brl = (n: number) =>
  n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const fmtDate = (iso: string) => iso.split("-").reverse().join("/");

const num = (s: string) => {
  const n = Number(s.replace(",", "."));
  return Number.isFinite(n) ? n : NaN;
};

export function BatchSection({
  productId,
  defaultCost,
  batches,
}: {
  productId: string;
  defaultCost: string;
  batches: BatchRowData[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();

  // novo lote
  const [batchNumber, setBatchNumber] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [quantity, setQuantity] = useState("");
  const [cost, setCost] = useState(defaultCost);

  // ajuste
  const [editingId, setEditingId] = useState<string | null>(null);
  const [newQty, setNewQty] = useState("");
  const [adjType, setAdjType] = useState<"ADJUSTMENT" | "LOSS">("ADJUSTMENT");
  const [note, setNote] = useState("");

  function onAdd(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const q = num(quantity);
    const c = cost.trim() ? num(cost) : 0;
    if (!Number.isInteger(q) || q <= 0 || Number.isNaN(c)) {
      toast.error("Confira a quantidade e o custo.");
      return;
    }
    start(async () => {
      const res = await addBatch(productId, {
        batchNumber,
        expiresAt,
        quantity: q,
        costPrice: c,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Lote adicionado ao estoque.");
      setBatchNumber("");
      setExpiresAt("");
      setQuantity("");
      router.refresh();
    });
  }

  function openAdjust(b: BatchRowData) {
    setEditingId(b.id);
    setNewQty(String(b.quantity));
    setAdjType("ADJUSTMENT");
    setNote("");
  }

  function onAdjust(e: React.FormEvent<HTMLFormElement>, id: string) {
    e.preventDefault();
    const q = num(newQty);
    if (!Number.isInteger(q) || q < 0) {
      toast.error("Quantidade inválida.");
      return;
    }
    start(async () => {
      const res = await adjustBatch(id, { newQuantity: q, type: adjType, note });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Estoque ajustado.");
      setEditingId(null);
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Lotes e estoque</CardTitle>
        <CardDescription>
          Toda entrada e ajuste fica registrado no histórico de movimentação.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <form onSubmit={onAdd} className="grid gap-3 sm:grid-cols-5 sm:items-end">
          <div className="space-y-1.5">
            <Label htmlFor="b-number">Lote</Label>
            <Input
              id="b-number"
              value={batchNumber}
              onChange={(e) => setBatchNumber(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="b-exp">Validade</Label>
            <Input
              id="b-exp"
              type="date"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="b-qty">Quantidade</Label>
            <Input
              id="b-qty"
              inputMode="numeric"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="b-cost">Custo (R$)</Label>
            <Input
              id="b-cost"
              inputMode="decimal"
              value={cost}
              onChange={(e) => setCost(e.target.value)}
            />
          </div>
          <Button type="submit" disabled={pending}>
            Adicionar lote
          </Button>
        </form>

        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Lote</TableHead>
              <TableHead>Validade</TableHead>
              <TableHead>Qtd</TableHead>
              <TableHead>Custo</TableHead>
              <TableHead className="text-right">Ação</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {batches.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={5}
                  className="py-8 text-center text-muted-foreground"
                >
                  Nenhum lote cadastrado.
                </TableCell>
              </TableRow>
            )}

            {batches.map((b) => (
              <BatchRows
                key={b.id}
                b={b}
                editing={editingId === b.id}
                onOpen={() => openAdjust(b)}
                onCancel={() => setEditingId(null)}
              >
                <form
                  onSubmit={(e) => onAdjust(e, b.id)}
                  className="grid gap-3 sm:grid-cols-4 sm:items-end"
                >
                  <div className="space-y-1.5">
                    <Label className="text-xs">Nova quantidade</Label>
                    <Input
                      inputMode="numeric"
                      value={newQty}
                      onChange={(e) => setNewQty(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Tipo</Label>
                    <Select
                      value={adjType}
                      onValueChange={(t) => setAdjType(t as "ADJUSTMENT" | "LOSS")}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ADJUSTMENT">Ajuste de inventário</SelectItem>
                        <SelectItem value="LOSS">Perda / avaria / vencimento</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Motivo *</Label>
                    <Input value={note} onChange={(e) => setNote(e.target.value)} />
                  </div>
                  <Button type="submit" disabled={pending}>
                    Confirmar ajuste
                  </Button>
                </form>
              </BatchRows>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

function BatchRows({
  b,
  editing,
  onOpen,
  onCancel,
  children,
}: {
  b: BatchRowData;
  editing: boolean;
  onOpen: () => void;
  onCancel: () => void;
  children: React.ReactNode;
}) {
  return (
    <>
      <TableRow>
        <TableCell className="font-medium">{b.batchNumber}</TableCell>
        <TableCell>
          {fmtDate(b.expiresAt)}
          {b.daysLeft < 0 && (
            <Badge variant="destructive" className="ml-2">
              Vencido
            </Badge>
          )}
          {b.daysLeft >= 0 && b.daysLeft <= 90 && (
            <Badge variant="secondary" className="ml-2 bg-amber-100 text-amber-900">
              {b.daysLeft}d
            </Badge>
          )}
        </TableCell>
        <TableCell>{b.quantity}</TableCell>
        <TableCell>{brl(b.costPrice)}</TableCell>
        <TableCell className="text-right">
          <Button variant="outline" size="sm" onClick={editing ? onCancel : onOpen}>
            {editing ? "Cancelar" : "Ajustar"}
          </Button>
        </TableCell>
      </TableRow>
      {editing && (
        <TableRow>
          <TableCell colSpan={5} className="bg-muted/40">
            {children}
          </TableCell>
        </TableRow>
      )}
    </>
  );
}
