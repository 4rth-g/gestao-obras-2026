import { Global, Module } from "@nestjs/common";
import { PessoasModule } from "../pessoas/pessoas.module.ts";
import { MateriaisModule } from "../materiais/materiais.module.ts";
import { FerramentasModule } from "../ferramentas/ferramentas.module.ts";
import { FONTE_DISPONIBILIDADE_PESSOAS } from "../pessoas/api.ts";
import { FONTE_DISPONIBILIDADE_MATERIAIS } from "../materiais/api.ts";
import { FONTE_DISPONIBILIDADE_MAQUINARIO } from "../ferramentas/api.ts";
import {
  FONTES_DISPONIBILIDADE_PLANEJAMENTO,
  type FonteDisponibilidade,
} from "../planejamento/api.ts";
/** Composição única. Cada produtor fornece sua porta pública, sem substituir o dos demais. */
@Global()
@Module({
  imports: [PessoasModule, MateriaisModule, FerramentasModule],
  providers: [
    {
      provide: FONTES_DISPONIBILIDADE_PLANEJAMENTO,
      inject: [
        FONTE_DISPONIBILIDADE_PESSOAS,
        FONTE_DISPONIBILIDADE_MATERIAIS,
        FONTE_DISPONIBILIDADE_MAQUINARIO,
      ],
      useFactory: (p: FonteDisponibilidade, m: FonteDisponibilidade, f: FonteDisponibilidade) => [
        p,
        m,
        f,
      ],
    },
  ],
  exports: [FONTES_DISPONIBILIDADE_PLANEJAMENTO],
})
export class FontesPlanejamentoModule {}
