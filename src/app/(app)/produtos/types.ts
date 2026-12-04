export type Tarja = "LIVRE" | "VERMELHA" | "PRETA";

// Valores do formulário (tudo texto, como o usuário digita)
export type ProductFormValues = {
  barcode: string;
  name: string;
  activeIngredient: string;
  manufacturer: string;
  anvisaRegistry: string;
  ncm: string;
  tarja: Tarja;
  requiresPrescription: boolean;
  controlled: boolean;
  price: string;
  costPrice: string;
  minStock: string;
  active: boolean;
};

export const emptyProduct: ProductFormValues = {
  barcode: "",
  name: "",
  activeIngredient: "",
  manufacturer: "",
  anvisaRegistry: "",
  ncm: "",
  tarja: "LIVRE",
  requiresPrescription: false,
  controlled: false,
  price: "",
  costPrice: "",
  minStock: "0",
  active: true,
};

// Enviado para o servidor
export type ProductInput = Omit<
  ProductFormValues,
  "price" | "costPrice" | "minStock"
> & {
  price: number;
  costPrice: number;
  minStock: number;
};

export type BatchInput = {
  batchNumber: string;
  expiresAt: string; // YYYY-MM-DD
  quantity: number;
  costPrice: number;
};

export type AdjustInput = {
  newQuantity: number;
  type: "ADJUSTMENT" | "LOSS";
  note: string;
};

export type BatchRowData = {
  id: string;
  batchNumber: string;
  expiresAt: string; // YYYY-MM-DD
  quantity: number;
  costPrice: number;
  daysLeft: number;
};
