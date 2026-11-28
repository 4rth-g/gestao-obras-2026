import { z } from "zod";
import { decimalPedido } from "./pedido.ts";
import { unidades4 } from "../../compartilhado/decimal-exato.ts";
export const esquemaReceberPedido = z
  .object({
    chaveComando: z.uuid(),
    versao: z.number().int().positive(),
    itens: z
      .array(
        z
          .object({
            itemId: z.uuid(),
            quantidade: decimalPedido.refine(
              (v) => /^\d{1,14}(?:\.\d{1,4})?$/.test(v) && unidades4(v) > 0n,
              "Quantidade deve ser positiva",
            ),
          })
          .strict(),
      )
      .min(1)
      .max(100),
  })
  .strict()
  .refine((d) => new Set(d.itens.map((i) => i.itemId)).size === d.itens.length, "Item repetido");
export type DadosRecebimento = z.infer<typeof esquemaReceberPedido>;
export type Recebimento = {
  id: string;
  codigo: string;
  pedidoId: string;
  chaveComando: string;
  impressao: string | null;
  autorId: string | null;
};
