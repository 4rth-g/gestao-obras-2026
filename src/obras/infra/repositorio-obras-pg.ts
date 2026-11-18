import { count, eq } from "drizzle-orm";
import type { Banco } from "../../servidor/banco.ts";
import type { RepositorioObras } from "../control/repositorio-obras.ts";
import type { Obra, TipoObra } from "../entity/esquema-obra.ts";
import { obra } from "./tabelas.ts";

/** Implementação do RepositorioObras com PostgreSQL (Drizzle). */
export function repositorioObrasPg(banco: Banco): RepositorioObras {
  return {
    async existeAtivaComNome(nome) {
      const [linha] = await banco.select({ total: count() }).from(obra).where(eq(obra.nome, nome));
      return (linha?.total ?? 0) > 0;
    },

    async cadastrar(dados) {
      return banco.transaction(async (tx) => {
        const [linha] = await tx.select({ total: count() }).from(obra);
        const codigo = `OBR-${String((linha?.total ?? 0) + 1).padStart(5, "0")}`;
        await tx.insert(obra).values({ ...dados, codigo, descricao: dados.descricao ?? null });
        return codigo;
      });
    },

    async listar(): Promise<Obra[]> {
      const linhas = await banco.select().from(obra).orderBy(obra.codigo);
      return linhas.map((l) => ({
        codigo: l.codigo,
        nome: l.nome,
        tipo: l.tipo as TipoObra,
        cidade: l.cidade,
        uf: l.uf as Obra["uf"],
        inicioPrevisto: l.inicioPrevisto,
        terminoPrevisto: l.terminoPrevisto,
        ...(l.descricao ? { descricao: l.descricao } : {}),
      }));
    },
  };
}
