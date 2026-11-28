import { FontesPlanejamentoModule } from "./fontes-planejamento.module.ts";
import { IdentidadeModule } from "./identidade.module.ts";
import { FerramentasModule } from "../ferramentas/ferramentas.module.ts";
import { ComprasModule } from "../compras/compras.module.ts";
import { OrcamentoModule } from "../orcamento/orcamento.module.ts";
import { MateriaisModule } from "../materiais/materiais.module.ts";
import { PessoasModule } from "../pessoas/pessoas.module.ts";
import { ControleModule } from "../controle/controle.module.ts";
import { PlanejamentoModule } from "../planejamento/planejamento.module.ts";
import { Module } from "@nestjs/common";
import { ObrasModule } from "../obras/obras.module.ts";
import { AutenticacaoModule } from "./autenticacao/autenticacao.module.ts";
import { InfraestruturaModule } from "./infraestrutura.module.ts";
import { SaudeController } from "./saude.controller.ts";

/** Módulo raiz: cada módulo do sistema acrescenta aqui o seu XxxModule. */
@Module({
  imports: [
    FontesPlanejamentoModule,
    FerramentasModule,
    InfraestruturaModule,
    AutenticacaoModule,
    ObrasModule,
    IdentidadeModule,
    PlanejamentoModule,
    ControleModule,
    PessoasModule,
    MateriaisModule,
    OrcamentoModule,
    ComprasModule,
  ],
  controllers: [SaudeController],
})
export class AppModule {}
