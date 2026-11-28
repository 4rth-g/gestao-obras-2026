import { CONSULTA_LOCACAO_COMPRAS } from "./control/consulta-locacoes.ts";
import { ConsultaLocacoesPrisma } from "./infra/consulta-locacoes-prisma.ts";
import { CONSULTA_TRANSPORTADORES } from "./control/consulta-transportadores.ts";
import { ConsultaTransportadoresPrisma } from "./infra/consulta-transportadores-prisma.ts";
import { ReferenciasMateriaisComprasPrisma } from "./infra/referencias-materiais-prisma.ts";
import { REFERENCIAS_MATERIAIS_COMPRAS } from "./control/contratos-pedidos.ts";
import { ConsultasComprasController } from "./boundary/http/consultas-compras.controller.ts";
import { PedidosController } from "./boundary/http/pedidos.controller.ts";
import { RepositorioPedidosPrisma } from "./infra/repositorio-pedidos-prisma.ts";
import { REPOSITORIO_PEDIDOS } from "./control/contratos-pedidos.ts";
import { ConsultaPedidosPrisma } from "./infra/consulta-pedidos-prisma.ts";
import { CONSULTA_PEDIDOS } from "./control/contratos-pedidos.ts";
import { Global, Module } from "@nestjs/common";
import { FornecedoresController } from "./boundary/http/fornecedores.controller.ts";
import { REPOSITORIO_FORNECEDORES } from "./control/repositorio-fornecedores.ts";
import { RepositorioFornecedoresPrisma } from "./infra/repositorio-fornecedores-prisma.ts";

/** Módulo NestJS de Compras e Fornecedores. */
@Global()
@Module({
  exports: [
    CONSULTA_LOCACAO_COMPRAS,
    CONSULTA_TRANSPORTADORES,
    CONSULTA_PEDIDOS,
    REFERENCIAS_MATERIAIS_COMPRAS,
  ],
  controllers: [FornecedoresController, PedidosController, ConsultasComprasController],
  providers: [
    { provide: CONSULTA_LOCACAO_COMPRAS, useClass: ConsultaLocacoesPrisma },
    { provide: CONSULTA_TRANSPORTADORES, useClass: ConsultaTransportadoresPrisma },
    { provide: REFERENCIAS_MATERIAIS_COMPRAS, useClass: ReferenciasMateriaisComprasPrisma },
    { provide: CONSULTA_PEDIDOS, useClass: ConsultaPedidosPrisma },
    { provide: REPOSITORIO_PEDIDOS, useClass: RepositorioPedidosPrisma },
    { provide: REPOSITORIO_FORNECEDORES, useClass: RepositorioFornecedoresPrisma },
  ],
})
export class ComprasModule {}
