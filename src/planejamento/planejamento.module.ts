import { HistoricoController } from "./boundary/http/historico.controller.ts";
import { REPOSITORIO_HISTORICO } from "./control/repositorio-historico.ts";
import { RepositorioHistoricoPrisma } from "./infra/repositorio-historico-prisma.ts";
import { ImpedimentosController } from "./boundary/http/impedimentos.controller.ts";
import { IntegracaoPlanejamentoService } from "./boundary/http/integracao-planejamento.service.ts";
import { RepositorioIntegracaoPrisma } from "./infra/repositorio-integracao-prisma.ts";
import {
  REPOSITORIO_INTEGRACAO,
  RECEBIMENTO_CONTROLE_PLANEJAMENTO,
} from "./control/contratos-integracao.ts";
import { CONSULTA_PLANEJAMENTO } from "./control/consulta-publica.ts";
import { ExecucaoController } from "./boundary/http/execucao.controller.ts";
import { REPOSITORIO_EXECUCAO } from "./control/repositorio-execucao.ts";
import { RepositorioExecucaoPrisma } from "./infra/repositorio-execucao-prisma.ts";
import { LinhasBaseController } from "./boundary/http/linhas-base.controller.ts";
import { REPOSITORIO_LINHAS_BASE } from "./control/repositorio-linhas-base.ts";
import { RepositorioLinhasBasePrisma } from "./infra/repositorio-linhas-base-prisma.ts";
import { DependenciasController } from "./boundary/http/dependencias.controller.ts";
import { REPOSITORIO_DEPENDENCIAS } from "./control/repositorio-dependencias.ts";
import { RepositorioDependenciasPrisma } from "./infra/repositorio-dependencias-prisma.ts";
import { MarcosController } from "./boundary/http/marcos.controller.ts";
import { REPOSITORIO_MARCOS } from "./control/repositorio-marcos.ts";
import { RepositorioMarcosPrisma } from "./infra/repositorio-marcos-prisma.ts";
import { ManutencaoController } from "./boundary/http/manutencao.controller.ts";
import { REPOSITORIO_MANUTENCAO } from "./control/repositorio-manutencao.ts";
import { REGISTRO_REFERENCIAS_ETAPA } from "./control/referencias-etapa.ts";
import { RepositorioManutencaoPrisma } from "./infra/repositorio-manutencao-prisma.ts";
import { ReferenciasEtapaPrisma } from "./infra/referencias-etapa-prisma.ts";
import { AtividadesController } from "./boundary/http/atividades.controller.ts";
import { REPOSITORIO_ATIVIDADES } from "./control/repositorio-atividades.ts";
import { RepositorioAtividadesPrisma } from "./infra/repositorio-atividades-prisma.ts";
import { Global, Module } from "@nestjs/common";
import { EtapasController } from "./boundary/http/etapas.controller.ts";
import { REPOSITORIO_ETAPAS } from "./control/repositorio-etapas.ts";
import { RepositorioEtapasPrisma } from "./infra/repositorio-etapas-prisma.ts";

@Global()
@Module({
  exports: [REGISTRO_REFERENCIAS_ETAPA, RECEBIMENTO_CONTROLE_PLANEJAMENTO, CONSULTA_PLANEJAMENTO],
  controllers: [
    HistoricoController,
    ImpedimentosController,
    ExecucaoController,
    LinhasBaseController,
    DependenciasController,
    MarcosController,
    ManutencaoController,
    EtapasController,
    AtividadesController,
  ],
  providers: [
    { provide: REPOSITORIO_HISTORICO, useClass: RepositorioHistoricoPrisma },
    IntegracaoPlanejamentoService,
    { provide: REPOSITORIO_INTEGRACAO, useClass: RepositorioIntegracaoPrisma },
    { provide: RECEBIMENTO_CONTROLE_PLANEJAMENTO, useExisting: IntegracaoPlanejamentoService },
    { provide: CONSULTA_PLANEJAMENTO, useExisting: IntegracaoPlanejamentoService },
    { provide: REPOSITORIO_EXECUCAO, useClass: RepositorioExecucaoPrisma },
    { provide: REPOSITORIO_LINHAS_BASE, useClass: RepositorioLinhasBasePrisma },
    { provide: REPOSITORIO_DEPENDENCIAS, useClass: RepositorioDependenciasPrisma },
    { provide: REPOSITORIO_MARCOS, useClass: RepositorioMarcosPrisma },
    { provide: REPOSITORIO_MANUTENCAO, useClass: RepositorioManutencaoPrisma },
    { provide: REGISTRO_REFERENCIAS_ETAPA, useClass: ReferenciasEtapaPrisma },
    { provide: REPOSITORIO_ATIVIDADES, useClass: RepositorioAtividadesPrisma },
    { provide: REPOSITORIO_ETAPAS, useClass: RepositorioEtapasPrisma },
  ],
})
export class PlanejamentoModule {}
