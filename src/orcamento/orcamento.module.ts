import { RECEBIMENTO_ALERTAS_FINANCEIROS_CONTROLE } from "./control/alertas-controle.ts";
import { AlertasControlePrisma } from "./infra/alertas-controle-prisma.ts";
import { RECEBIMENTO_SAIDAS_MATERIAIS } from "./control/saida-material.ts";
import { SaidaMaterialPrisma } from "./infra/saida-material-prisma.ts";
import { CUSTOS_MEDICAO } from "./control/custos-medicao.ts";
import { CustosMedicaoPrisma } from "./infra/custos-medicao-prisma.ts";
import { EstornosController } from "./boundary/http/estornos.controller.ts";
import { RepositorioEstornosPrisma } from "./infra/repositorio-estornos-prisma.ts";
import { REPOSITORIO_ESTORNOS } from "./control/estornar-custo.ts";
import { PanoramaFinanceiroController } from "./boundary/http/panorama-financeiro.controller.ts";
import { RepositorioPanoramaPrisma } from "./infra/repositorio-panorama-prisma.ts";
import { REPOSITORIO_PANORAMA_FINANCEIRO } from "./control/consultar-panorama.ts";
import { RegistroCustosPrisma } from "./infra/registro-custos-prisma.ts";
import { REGISTRO_CUSTOS } from "./control/registro-custos.ts";
import { Global, Module } from "@nestjs/common";
import { OrcamentoController } from "./boundary/http/orcamento.controller.ts";
import { REPOSITORIO_ORCAMENTO } from "./control/repositorio-orcamento.ts";
import { RepositorioOrcamentoPrisma } from "./infra/repositorio-orcamento-prisma.ts";

@Global()
@Module({
  exports: [
    RECEBIMENTO_ALERTAS_FINANCEIROS_CONTROLE,
    RECEBIMENTO_SAIDAS_MATERIAIS,
    REGISTRO_CUSTOS,
    CUSTOS_MEDICAO,
  ],
  controllers: [OrcamentoController, PanoramaFinanceiroController, EstornosController],
  providers: [
    { provide: RECEBIMENTO_ALERTAS_FINANCEIROS_CONTROLE, useClass: AlertasControlePrisma },
    { provide: RECEBIMENTO_SAIDAS_MATERIAIS, useClass: SaidaMaterialPrisma },
    { provide: CUSTOS_MEDICAO, useClass: CustosMedicaoPrisma },
    { provide: REPOSITORIO_ESTORNOS, useClass: RepositorioEstornosPrisma },
    { provide: REPOSITORIO_PANORAMA_FINANCEIRO, useClass: RepositorioPanoramaPrisma },
    { provide: REGISTRO_CUSTOS, useClass: RegistroCustosPrisma },
    { provide: REPOSITORIO_ORCAMENTO, useClass: RepositorioOrcamentoPrisma },
  ],
})
export class OrcamentoModule {}
