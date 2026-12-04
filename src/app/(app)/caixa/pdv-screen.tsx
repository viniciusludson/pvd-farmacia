"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  closeCashSession,
  finalizeSale,
  lookupProducts,
  registerCashMovement,
} from "./actions";
import type { PaymentMethod, ProductDTO } from "./types";

type CartItem = { product: ProductDTO; quantity: number };
type PaymentLine = { method: PaymentMethod; cents: number };
type MovementType = "SANGRIA" | "SUPRIMENTO";

const METHODS: { value: PaymentMethod; label: string }[] = [
  { value: "DINHEIRO", label: "Dinheiro" },
  { value: "PIX", label: "Pix" },
  { value: "CARTAO_DEBITO", label: "Débito" },
  { value: "CARTAO_CREDITO", label: "Crédito" },
];

const brl = (cents: number) =>
  (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const toCents = (v: string) => {
  const n = Number(v.replace(",", "."));
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
};

const todayStr = () => new Date().toLocaleDateString("sv-SE"); // YYYY-MM-DD local

const emptyPrescription = () => ({
  patientName: "",
  patientDocument: "",
  prescriberName: "",
  prescriberCouncil: "CRM",
  prescriberNumber: "",
  prescriberUf: "",
  prescriptionNumber: "",
  prescriptionDate: todayStr(),
});

const PRESCRIPTION_FIELDS: {
  key: keyof ReturnType<typeof emptyPrescription>;
  label: string;
  type?: string;
}[] = [
  { key: "patientName", label: "Paciente" },
  { key: "patientDocument", label: "CPF/RG do paciente" },
  { key: "prescriberName", label: "Prescritor" },
  { key: "prescriberCouncil", label: "Conselho" },
  { key: "prescriberNumber", label: "Nº no conselho" },
  { key: "prescriberUf", label: "UF" },
  { key: "prescriptionNumber", label: "Nº da receita (opcional)" },
  { key: "prescriptionDate", label: "Data da receita", type: "date" },
];

export function PdvScreen({ openingAmount }: { openingAmount: number }) {
  const router = useRouter();
  const searchRef = useRef<HTMLInputElement>(null);

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ProductDTO[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [discountStr, setDiscountStr] = useState("");
  const [payments, setPayments] = useState<PaymentLine[]>([]);
  const [amountStr, setAmountStr] = useState("");
  const [prescription, setPrescription] = useState(emptyPrescription);
  const [movType, setMovType] = useState<MovementType>("SANGRIA");
  const [lastSale, setLastSale] = useState<{
    number: number;
    total: number;
    change: number;
  } | null>(null);
  const [closeResult, setCloseResult] = useState<{
    expected: number;
    counted: number;
    difference: number;
  } | null>(null);
  const [pending, start] = useTransition();

  // ── Totais (tudo em centavos para não ter erro de arredondamento) ──
  const subtotal = cart.reduce(
    (acc, c) => acc + Math.round(c.product.price * 100) * c.quantity,
    0,
  );
  const discount = Math.min(toCents(discountStr), subtotal);
  const total = subtotal - discount;
  const paid = payments.reduce((acc, p) => acc + p.cents, 0);
  const remaining = Math.max(0, total - paid);
  const change = Math.max(0, paid - total);
  const hasControlled = cart.some((c) => c.product.controlled);
  const canFinalize = cart.length > 0 && paid >= total && !pending;

  // ── Carrinho ──
  function addProduct(p: ProductDTO) {
    const current = cart.find((c) => c.product.id === p.id)?.quantity ?? 0;

    if (p.available <= 0) {
      toast.error(`Sem estoque válido de "${p.name}".`);
      return;
    }
    if (current + 1 > p.available) {
      toast.error(`Estoque insuficiente de "${p.name}" (disponível: ${p.available}).`);
      return;
    }

    setLastSale(null);
    setCart((prev) =>
      current === 0
        ? [...prev, { product: p, quantity: 1 }]
        : prev.map((c) =>
            c.product.id === p.id ? { ...c, quantity: c.quantity + 1 } : c,
          ),
    );
    setResults([]);
  }

  function changeQty(id: string, delta: number) {
    setCart((prev) =>
      prev
        .map((c) =>
          c.product.id === id
            ? { ...c, quantity: Math.min(c.quantity + delta, c.product.available) }
            : c,
        )
        .filter((c) => c.quantity > 0),
    );
  }

  function onSearch(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    setQuery("");
    start(async () => {
      const res = await lookupProducts(q);
      if (res.products.length === 0) {
        toast.error("Produto não encontrado.");
        setResults([]);
      } else if (res.exact) {
        addProduct(res.products[0]);
      } else {
        setResults(res.products);
      }
      searchRef.current?.focus();
    });
  }

  // ── Pagamentos ──
  function addPayment(method: PaymentMethod) {
    const cents = amountStr.trim() ? toCents(amountStr) : remaining;
    if (cents <= 0) return;
    setPayments((prev) => [...prev, { method, cents }]);
    setAmountStr("");
  }

  function clearSale() {
    setCart([]);
    setPayments([]);
    setDiscountStr("");
    setAmountStr("");
    setPrescription(emptyPrescription());
    searchRef.current?.focus();
  }

  // ── Finalizar ──
  function onFinalize() {
    start(async () => {
      const res = await finalizeSale({
        items: cart.map((c) => ({ productId: c.product.id, quantity: c.quantity })),
        payments: payments.map((p) => ({ method: p.method, amount: p.cents / 100 })),
        discount: discount / 100,
        ...(hasControlled && {
          prescription: {
            ...prescription,
            prescriptionNumber: prescription.prescriptionNumber || undefined,
          },
        }),
      });

      if (!res.ok) {
        toast.error(res.error);
        return;
      }

      setLastSale({ number: res.number, total: res.total, change: res.change });
      toast.success(`Venda #${res.number} concluída.`);
      clearSale();
    });
  }

  // ── Sangria / suprimento ──
  function onMovement(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const cents = toCents(String(data.get("amount") ?? ""));
    const reason = String(data.get("reason") ?? "");

    if (cents <= 0) {
      toast.error("Informe um valor válido.");
      return;
    }
    start(async () => {
      const res = await registerCashMovement({
        type: movType,
        amount: cents / 100,
        reason,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(
        `${movType === "SANGRIA" ? "Sangria" : "Suprimento"} de ${brl(cents)} registrado.`,
      );
      form.reset();
    });
  }

  // ── Fechar caixa ──
  function onClose(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (cart.length > 0) {
      toast.error("Finalize ou limpe a venda atual antes de fechar o caixa.");
      return;
    }
    const counted = toCents(String(new FormData(e.currentTarget).get("counted") ?? ""));
    start(async () => {
      const res = await closeCashSession(counted / 100);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setCloseResult({
        expected: res.expected,
        counted: res.counted,
        difference: res.difference,
      });
    });
  }

  // ── Resumo do fechamento ──
  if (closeResult) {
    const diff = closeResult.difference;
    return (
      <Card className="mx-auto mt-10 max-w-sm">
        <CardHeader>
          <CardTitle>Caixa fechado</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex justify-between text-sm">
            <span>Esperado em dinheiro</span>
            <span>{brl(Math.round(closeResult.expected * 100))}</span>
          </div>
          <div className="flex justify-between text-sm">
            <span>Contado</span>
            <span>{brl(Math.round(closeResult.counted * 100))}</span>
          </div>
          <Separator />
          {diff === 0 ? (
            <Alert className="border-green-600/40 bg-green-50 text-green-900">
              <AlertTitle>Caixa batendo certinho.</AlertTitle>
            </Alert>
          ) : (
            <Alert variant="destructive">
              <AlertTitle>
                {diff > 0 ? "Sobra" : "Falta"} de {brl(Math.abs(Math.round(diff * 100)))}
              </AlertTitle>
            </Alert>
          )}
          <Button className="w-full" onClick={() => router.refresh()}>
            Concluir
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      {/* ───── Coluna esquerda: busca e carrinho ───── */}
      <section className="space-y-4 lg:col-span-2">
        <form onSubmit={onSearch}>
          <Input
            ref={searchRef}
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Passe o código de barras ou digite o nome e tecle Enter"
            className="h-12 bg-background text-lg"
          />
        </form>

        {lastSale && (
          <Alert className="border-green-600/40 bg-green-50 text-green-900">
            <AlertTitle>Venda #{lastSale.number} concluída</AlertTitle>
            <AlertDescription className="text-green-900">
              Total {brl(Math.round(lastSale.total * 100))}
              {lastSale.change > 0 && (
                <strong className="ml-2 text-base">
                  · TROCO {brl(Math.round(lastSale.change * 100))}
                </strong>
              )}
            </AlertDescription>
          </Alert>
        )}

        {results.length > 0 && (
          <Card className="py-0">
            <ul className="divide-y">
              {results.map((p) => (
                <li key={p.id}>
                  <button
                    onClick={() => addProduct(p)}
                    className="flex w-full items-center justify-between px-4 py-3 text-left text-sm hover:bg-muted"
                  >
                    <span>
                      {p.name}
                      <span className="ml-2 text-xs text-muted-foreground">
                        estoque: {p.available}
                      </span>
                    </span>
                    <span className="font-medium">
                      {brl(Math.round(p.price * 100))}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        )}

        <Card className="py-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Produto</TableHead>
                <TableHead>Preço</TableHead>
                <TableHead>Qtd</TableHead>
                <TableHead className="text-right">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {cart.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={4}
                    className="py-10 text-center text-muted-foreground"
                  >
                    Nenhum item na venda.
                  </TableCell>
                </TableRow>
              )}
              {cart.map((c) => (
                <TableRow key={c.product.id}>
                  <TableCell>
                    <span className="font-medium">{c.product.name}</span>
                    {c.product.controlled && (
                      <Badge className="ml-2">controlado</Badge>
                    )}
                    {!c.product.controlled && c.product.requiresPrescription && (
                      <Badge variant="destructive" className="ml-2">
                        exige receita
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell>{brl(Math.round(c.product.price * 100))}</TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="icon"
                        className="h-7 w-7"
                        onClick={() => changeQty(c.product.id, -1)}
                      >
                        −
                      </Button>
                      <span className="w-6 text-center">{c.quantity}</span>
                      <Button
                        variant="outline"
                        size="icon"
                        className="h-7 w-7"
                        onClick={() => changeQty(c.product.id, 1)}
                      >
                        +
                      </Button>
                    </div>
                  </TableCell>
                  <TableCell className="text-right font-medium">
                    {brl(Math.round(c.product.price * 100) * c.quantity)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>

        {hasControlled && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Receita — medicamento controlado
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              {PRESCRIPTION_FIELDS.map((f) => (
                <div key={f.key} className="space-y-1.5">
                  <Label htmlFor={`rx-${f.key}`} className="text-xs">
                    {f.label}
                  </Label>
                  <Input
                    id={`rx-${f.key}`}
                    type={f.type ?? "text"}
                    value={prescription[f.key]}
                    onChange={(e) =>
                      setPrescription((prev) => ({ ...prev, [f.key]: e.target.value }))
                    }
                  />
                </div>
              ))}
            </CardContent>
          </Card>
        )}
      </section>

      {/* ───── Coluna direita: totais e pagamento ───── */}
      <aside className="space-y-4">
        <Card>
          <CardContent className="space-y-3">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Subtotal</span>
              <span>{brl(subtotal)}</span>
            </div>
            <div className="flex items-center justify-between gap-2 text-sm">
              <Label htmlFor="discount" className="text-muted-foreground">
                Desconto (R$)
              </Label>
              <Input
                id="discount"
                value={discountStr}
                onChange={(e) => setDiscountStr(e.target.value)}
                inputMode="decimal"
                className="h-8 w-24 text-right"
              />
            </div>
            <Separator />
            <div className="flex items-baseline justify-between">
              <span className="font-medium">Total</span>
              <span className="text-3xl font-bold">{brl(total)}</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Pagamento</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="pay-amount" className="text-xs">
                Valor (vazio = restante)
              </Label>
              <Input
                id="pay-amount"
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
                inputMode="decimal"
                placeholder={remaining > 0 ? (remaining / 100).toFixed(2) : "0,00"}
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              {METHODS.map((m) => (
                <Button
                  key={m.value}
                  variant="outline"
                  disabled={cart.length === 0}
                  onClick={() => addPayment(m.value)}
                >
                  {m.label}
                </Button>
              ))}
            </div>

            {payments.length > 0 && (
              <ul className="space-y-1 text-sm">
                {payments.map((p, i) => (
                  <li key={i} className="flex items-center justify-between">
                    <span>
                      {METHODS.find((m) => m.value === p.method)?.label}:{" "}
                      {brl(p.cents)}
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-6 px-2 text-xs text-destructive"
                      onClick={() =>
                        setPayments((prev) => prev.filter((_, idx) => idx !== i))
                      }
                    >
                      remover
                    </Button>
                  </li>
                ))}
              </ul>
            )}

            <Separator />
            <div className="space-y-1 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Falta pagar</span>
                <span>{brl(remaining)}</span>
              </div>
              <div className="flex justify-between text-base font-semibold">
                <span>Troco</span>
                <span>{brl(change)}</span>
              </div>
            </div>
          </CardContent>
        </Card>

        <Button
          size="lg"
          className="h-12 w-full bg-green-700 text-base font-semibold text-white hover:bg-green-700/90"
          onClick={onFinalize}
          disabled={!canFinalize}
        >
          {pending ? "Processando..." : "Finalizar venda"}
        </Button>

        {cart.length > 0 && (
          <Button variant="outline" className="w-full" onClick={clearSale}>
            Limpar venda
          </Button>
        )}

        <Card>
          <CardContent>
            <details className="text-sm">
              <summary className="cursor-pointer font-medium">
                Controle do caixa
              </summary>
              <p className="mt-2 text-muted-foreground">
                Abertura: {brl(Math.round(openingAmount * 100))}
              </p>

              <form onSubmit={onMovement} className="mt-3 space-y-2">
                <Select
                  value={movType}
                  onValueChange={(v) => setMovType(v as MovementType)}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="SANGRIA">Sangria (retirada)</SelectItem>
                    <SelectItem value="SUPRIMENTO">Suprimento (entrada)</SelectItem>
                  </SelectContent>
                </Select>
                <Input name="amount" placeholder="Valor (R$)" inputMode="decimal" />
                <Input name="reason" placeholder="Motivo (opcional)" />
                <Button type="submit" variant="outline" className="w-full" disabled={pending}>
                  Registrar
                </Button>
              </form>

              <Separator className="my-4" />

              <form onSubmit={onClose} className="space-y-2">
                <Input
                  name="counted"
                  placeholder="Dinheiro contado na gaveta (R$)"
                  inputMode="decimal"
                />
                <Button type="submit" className="w-full" disabled={pending}>
                  Fechar caixa
                </Button>
              </form>
            </details>
          </CardContent>
        </Card>
      </aside>
    </div>
  );
}
