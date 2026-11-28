import { Global, Module } from "@nestjs/common";
import { CONSULTA_IDENTIDADE_ATUAL } from "../compartilhado/identidade.ts";
import { DIRETORIO_USUARIOS, type DiretorioUsuarios } from "../obras/api.ts";

/** Provê a consulta de identidade a partir do diretório de usuários publicado por Obras. */
@Global()
@Module({
  providers: [
    {
      provide: CONSULTA_IDENTIDADE_ATUAL,
      inject: [DIRETORIO_USUARIOS],
      useFactory: (diretorio: DiretorioUsuarios) => ({
        consultar: async (id: string) => {
          try {
            const usuario = await diretorio.obter(id);
            return usuario ? { ativo: usuario.ativo, perfis: usuario.perfis } : undefined;
          } catch {
            return undefined; // diretório fora do ar: quem consulta trata como conta não confirmada
          }
        },
      }),
    },
  ],
  exports: [CONSULTA_IDENTIDADE_ATUAL],
})
export class IdentidadeModule {}
