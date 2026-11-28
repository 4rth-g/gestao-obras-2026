import { OperacoesController } from "./boundary/http/operacoes.controller.ts";
import { REPOSITORIO_OPERACIONAL } from "./control/operacoes.ts";
import { RepositorioOperacionalPrisma } from "./infra/repositorio-operacional-prisma.ts";
import { MedicoesController } from "./boundary/http/medicoes.controller.ts";
import { MedicoesService } from "./boundary/http/medicoes.service.ts";
import { RepositorioMedicoesPrisma } from "./infra/repositorio-medicoes-prisma.ts";
import { REPOSITORIO_MEDICOES } from "./control/contratos-medicao.ts";
import { MulterModule } from "@nestjs/platform-express";
import { OpcoesUploadEvidencia } from "./infra/opcoes-upload.ts";
import { OcorrenciasController } from "./boundary/http/ocorrencias.controller.ts";
import { OcorrenciasService } from "./boundary/http/ocorrencias.service.ts";
import { RepositorioOcorrenciasPrisma } from "./infra/repositorio-ocorrencias-prisma.ts";
import { ArquivosEvidenciaS3 } from "./infra/arquivos-evidencia-s3.ts";
import { REPOSITORIO_OCORRENCIAS, ARQUIVOS_EVIDENCIA } from "./control/contratos-ocorrencia.ts";
import { Module } from "@nestjs/common";
import { AndamentoController } from "./boundary/http/andamento.controller.ts";
import { REPOSITORIO_ANDAMENTO } from "./control/registrar-andamento.ts";
import { RepositorioAndamentoPrisma } from "./infra/repositorio-andamento-prisma.ts";
@Module({
  imports: [MulterModule.registerAsync({ useClass: OpcoesUploadEvidencia })],
  controllers: [
    OperacoesController,
    AndamentoController,
    OcorrenciasController,
    MedicoesController,
  ],
  providers: [
    { provide: REPOSITORIO_OPERACIONAL, useClass: RepositorioOperacionalPrisma },
    MedicoesService,
    { provide: REPOSITORIO_MEDICOES, useClass: RepositorioMedicoesPrisma },
    { provide: REPOSITORIO_ANDAMENTO, useClass: RepositorioAndamentoPrisma },
    OcorrenciasService,
    { provide: REPOSITORIO_OCORRENCIAS, useClass: RepositorioOcorrenciasPrisma },
    { provide: ARQUIVOS_EVIDENCIA, useClass: ArquivosEvidenciaS3 },
  ],
})
export class ControleModule {}
