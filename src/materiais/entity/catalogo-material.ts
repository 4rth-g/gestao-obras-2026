import { z } from "zod";
import { normalizarNome } from "../../compartilhado/texto.ts";
export const esquemaMaterialCatalogo = z
  .object({
    descricaoPadronizada: z.string().trim().min(3).max(100),
    unidadeEstoque: z.string().trim().min(1).max(20),
    categoria: z.string().trim().min(1).max(60),
  })
  .strict();
export const esquemaAlterarMaterialCatalogo = esquemaMaterialCatalogo.extend({
  versao: z.number().int().positive(),
  situacao: z.enum(["Ativa", "Inativa"]),
});
export const esquemaOpcaoCatalogo = z.object({ valor: z.string().trim().min(1).max(60) }).strict();
export type DadosMaterialCatalogo = z.infer<typeof esquemaMaterialCatalogo>;
export type MaterialCatalogo = DadosMaterialCatalogo & {
  id: string;
  codigoInterno: string;
  situacao: string;
  versao: number;
};
export function normalizarDescricaoMaterial(texto: string) {
  return normalizarNome(texto);
}
