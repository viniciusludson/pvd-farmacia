import { requireUser } from "@/lib/session";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ProductForm } from "../product-form";
import { emptyProduct } from "../types";

export const instant = false;

export default async function NovoProdutoPage() {
  await requireUser(["ADMIN", "PHARMACIST"]);

  return (
    <Card className="mx-auto max-w-3xl">
      <CardHeader>
        <CardTitle>Novo produto</CardTitle>
      </CardHeader>
      <CardContent>
        <ProductForm initial={emptyProduct} />
      </CardContent>
    </Card>
  );
}
