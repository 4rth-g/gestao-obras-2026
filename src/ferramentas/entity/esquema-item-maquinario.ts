import { z } from "zod";

// Dados fornecidos para cadastrar um item
export const esquemaCadastroItemMaquinario = z
  .object({
    descricao: z.string().trim().min(3).max(100),

    categoria: z.string().trim().min(1),

    tipo: z.enum(["ferramenta", "equipamento"]),

    origem: z.enum(["proprio", "locado"]),

    identificacao: z.string().trim().min(1).max(80).nullable().optional(),

    diaria: z
      .number()
      .finite()
      .nonnegative()
      .refine(
        (valor) =>
          /^\d+(?:\.\d{1,2})?$/.test(String(valor)) &&
          Number.isSafeInteger(Math.round(valor * 100)),
        {
          message: "Diária deve ter no máximo duas casas decimais e caber em centavos seguros",
        },
      )
      .nullable()
      .optional(),

    itemPedidoId: z.uuid().nullable().optional(),
  })
  .refine((item) => item.tipo !== "equipamento" || Boolean(item.identificacao), {
    message: "Equipamento exige identificação individual",
    path: ["identificacao"],
  })
  .refine((item) => item.origem !== "proprio" || item.diaria != null, {
    message: "Item próprio exige valor de diária",
    path: ["diaria"],
  })

  .refine((item) => item.origem !== "locado" || item.itemPedidoId != null, {
    message: "Item locado exige item de pedido",
    path: ["itemPedidoId"],
  })
  .refine((item) => item.origem !== "proprio" || item.itemPedidoId == null, {
    message: "Item próprio não deve ter item de pedido",
    path: ["itemPedidoId"],
  });

export const esquemaItemMaquinario = esquemaCadastroItemMaquinario.safeExtend({
  codigo: z.string().trim().min(1),
  ativo: z.boolean(),
});

export type DadosCadastroItemMaquinario = z.infer<typeof esquemaCadastroItemMaquinario>;

export type DadosItemMaquinario = z.infer<typeof esquemaItemMaquinario>;
