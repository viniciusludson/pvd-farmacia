export type ProductDTO = {
  id: string;
  barcode: string;
  name: string;
  price: number; // em reais
  controlled: boolean;
  requiresPrescription: boolean;
  available: number; // unidades em lotes válidos (não vencidos)
};

export type PaymentMethod = "DINHEIRO" | "PIX" | "CARTAO_DEBITO" | "CARTAO_CREDITO";

export type FinalizeInput = {
  items: { productId: string; quantity: number }[];
  payments: { method: PaymentMethod; amount: number }[];
  discount: number;
  prescription?: {
    patientName: string;
    patientDocument: string;
    prescriberName: string;
    prescriberCouncil: string;
    prescriberNumber: string;
    prescriberUf: string;
    prescriptionNumber?: string;
    prescriptionDate: string; // YYYY-MM-DD
  };
};
