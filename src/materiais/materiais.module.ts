import { DisponibilidadeMateriaisPrisma } from "./infra/disponibilidade-materiais-prisma.ts";
import {
  FONTE_DISPONIBILIDADE_MATERIAIS,
  REPOSITORIO_DISPONIBILIDADE_MATERIAIS,
  fonteDisponibilidadeMateriais,
  type RepositorioDisponibilidadeMateriais,
} from "./control/fonte-disponibilidade.ts";
import { InventarioController } from "./boundary/http/inventario.controller.ts";
import { RepositorioInventarioPrisma } from "./infra/repositorio-inventario-prisma.ts";
import { REPOSITORIO_INVENTARIO } from "./control/inventario.ts";
import { CatalogoMaterialController } from "./boundary/http/catalogo-material.controller.ts";
import { RepositorioCatalogoPrisma } from "./infra/repositorio-catalogo-prisma.ts";
import { REPOSITORIO_CATALOGO_MATERIAL } from "./control/manter-catalogo.ts";
import { ReservasMaterialController } from "./boundary/http/reservas-material.controller.ts";
import { RepositorioReservasPrisma } from "./infra/repositorio-reservas-prisma.ts";
import { REPOSITORIO_RESERVAS_MATERIAL } from "./control/contratos-reservas.ts";
import { ReceberComprasPrisma } from "./infra/receber-compras-prisma.ts";
import { ENTRADA_RECEBIMENTO_COMPRAS } from "./control/receber-compras.ts";
import { CatalogoComprasPrisma } from "./infra/catalogo-compras-prisma.ts";
import { CATALOGO_COMPRAS } from "./control/catalogo-compras.ts";
import { Global, Module } from "@nestjs/common";
import { MateriaisController } from "./boundary/http/materiais.controller.ts";
import { REPOSITORIO_MATERIAIS } from "./control/repositorio-materiais.ts";
import { RepositorioMateriaisPrisma } from "./infra/repositorio-materiais-prisma.ts";

@Global()
@Module({
  exports: [FONTE_DISPONIBILIDADE_MATERIAIS, CATALOGO_COMPRAS, ENTRADA_RECEBIMENTO_COMPRAS],
  controllers: [
    InventarioController,
    MateriaisController,
    ReservasMaterialController,
    CatalogoMaterialController,
  ],
  providers: [
    { provide: REPOSITORIO_DISPONIBILIDADE_MATERIAIS, useClass: DisponibilidadeMateriaisPrisma },
    {
      provide: FONTE_DISPONIBILIDADE_MATERIAIS,
      inject: [REPOSITORIO_DISPONIBILIDADE_MATERIAIS],
      useFactory: (repo: RepositorioDisponibilidadeMateriais) =>
        fonteDisponibilidadeMateriais(repo),
    },
    { provide: REPOSITORIO_INVENTARIO, useClass: RepositorioInventarioPrisma },
    { provide: REPOSITORIO_CATALOGO_MATERIAL, useClass: RepositorioCatalogoPrisma },
    { provide: REPOSITORIO_RESERVAS_MATERIAL, useClass: RepositorioReservasPrisma },
    { provide: ENTRADA_RECEBIMENTO_COMPRAS, useClass: ReceberComprasPrisma },
    { provide: CATALOGO_COMPRAS, useClass: CatalogoComprasPrisma },
    { provide: REPOSITORIO_MATERIAIS, useClass: RepositorioMateriaisPrisma },
  ],
})
export class MateriaisModule {}
