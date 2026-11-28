import { z } from "zod";
import { totalItemCentavos, unidades4 } from "../../compartilhado/decimal-exato.ts";

// Categorias do contrato público de Orçamento são repassadas por control/.
export const CATEGORIAS_PEDIDO = [
  "Mão de Obra",
  "Materiais",
  "Equipamentos",
  "Serviços",
  "Outros",
] as const;
export const decimalPedido = z
  .string()
  .regex(/^\d{1,14}(?:\.\d{1,4})?$/, "Use um decimal positivo com até quatro casas");
const dataCivil = z.iso.date();
export const esquemaItemPedido = z
  .object({
    materialId: z.uuid().optional(),
    descricaoServico: z.string().trim().min(3).max(200).optional(),
    unidade: z.string().trim().min(1).max(20),
    quantidade: decimalPedido.refine(
      (v) => /^\d{1,14}(?:\.\d{1,4})?$/.test(v) && unidades4(v) > 0n,
      "Quantidade deve ser maior que zero",
    ),
    precoUnitario: decimalPedido,
  })
  .strict()
  .refine(
    (i) => Boolean(i.materialId) !== Boolean(i.descricaoServico),
    "Informe material ou serviço",
  );
export const esquemaEmitirPedido = z
  .object({
    chaveComando: z.uuid(),
    fornecedorId: z.uuid(),
    categoria: z.enum(CATEGORIAS_PEDIDO),
    depositoId: z.uuid().nullable().optional(),
    prazoEntrega: dataCivil,
    itens: z.array(esquemaItemPedido).min(1).max(100),
  })
  .strict()
  .superRefine((d, ctx) => {
    if (d.itens.some((i) => i.materialId) && !d.depositoId)
      ctx.addIssue({
        code: "custom",
        path: ["depositoId"],
        message: "Materiais exigem depósito de entrega",
      });
    try {
      if (
        !Number.isSafeInteger(
          d.itens.reduce((s, i) => s + totalItemCentavos(i.quantidade, i.precoUnitario), 0),
        )
      )
        throw new Error();
    } catch {
      ctx.addIssue({ code: "custom", path: ["itens"], message: "Total excede o limite monetário" });
    }
  });
export const esquemaAprovarPedido = z.object({ versao: z.number().int().positive() }).strict();
export type DadosEmitirPedido = z.infer<typeof esquemaEmitirPedido>;
export type ItemPedido = DadosEmitirPedido["itens"][number] & {
  id: string;
  quantidadeRecebida: string;
};
export type Pedido = {
  id: string;
  codigo: string;
  obraCodigo: string;
  fornecedorId: string;
  depositoId: string | null;
  categoria: (typeof CATEGORIAS_PEDIDO)[number];
  situacao: string;
  dataEmissao: string;
  prazoEntrega: string;
  versao: number;
  chaveComando: string | null;
  impressao: string | null;
  autorId: string | null;
  itens: ItemPedido[];
  valorTotalCentavos: number;
};
