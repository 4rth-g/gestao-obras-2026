import { PlanejamentoModule } from "../planejamento/planejamento.module.ts";
import { Module } from "@nestjs/common";
import { ObrasModule } from "../obras/obras.module.ts";
import { AutenticacaoModule } from "./autenticacao/autenticacao.module.ts";
import { InfraestruturaModule } from "./infraestrutura.module.ts";
import { SaudeController } from "./saude.controller.ts";
import { FerramentasModule } from "../ferramentas/ferramentas.module.ts";

/** Módulo raiz: cada módulo do sistema acrescenta aqui o seu XxxModule. */
@Module({
  imports: [
    InfraestruturaModule,
    AutenticacaoModule,
    ObrasModule,
    PlanejamentoModule,
    FerramentasModule,
    // ComprasModule, …
  ],
  controllers: [SaudeController],
})
export class AppModule {}
