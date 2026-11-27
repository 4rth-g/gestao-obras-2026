import { Global, Module } from "@nestjs/common";
import { ObrasController } from "./boundary/http/obras.controller.ts";
import { ProfissionaisTecnicosController } from "./boundary/http/profissionais-tecnicos.controller.ts";
import { ProprietariosController } from "./boundary/http/proprietarios.controller.ts";
import { DIRETORIO_USUARIOS } from "./control/diretorio-usuarios.ts";
import { REPOSITORIO_OBRAS } from "./control/repositorio-obras.ts";
import { DiretorioUsuariosKeycloak } from "./infra/diretorio-usuarios-keycloak.ts";
import { CONSULTA_OBRAS_PLANEJAMENTO } from "./control/contexto-planejamento.ts";
import { ConsultaPlanejamentoPrisma } from "./infra/consulta-planejamento-prisma.ts";
import { RepositorioObrasPrisma } from "./infra/repositorio-obras-prisma.ts";

/** Módulo NestJS de Obras e Projetos: liga a fronteira HTTP ao repositório Prisma. */
@Global()
@Module({
  controllers: [ObrasController, ProfissionaisTecnicosController, ProprietariosController],
  providers: [
    { provide: REPOSITORIO_OBRAS, useClass: RepositorioObrasPrisma },
    { provide: DIRETORIO_USUARIOS, useClass: DiretorioUsuariosKeycloak },
    { provide: CONSULTA_OBRAS_PLANEJAMENTO, useClass: ConsultaPlanejamentoPrisma },
  ],
  exports: [CONSULTA_OBRAS_PLANEJAMENTO],
})
export class ObrasModule {}
