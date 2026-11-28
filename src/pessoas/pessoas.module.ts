import { ConclusoesController } from "./boundary/http/conclusoes.controller.ts";
import { REPOSITORIO_CONCLUSAO_PESSOAS } from "./control/concluir-alocacao.ts";
import { RepositorioConclusaoPrisma } from "./infra/repositorio-conclusao-prisma.ts";
import { ConsultaOperadoresPrisma } from "./infra/consulta-operadores-prisma.ts";
import {
  CONSULTA_OPERADORES_PESSOAS,
  CONSULTA_QUALIFICACOES_PESSOAS,
} from "./control/consulta-operadores.ts";
import { RealocacaoController } from "./boundary/http/realocacao.controller.ts";
import { RealocacaoService } from "./boundary/http/realocacao.service.ts";
import { RepositorioRealocacaoPrisma } from "./infra/repositorio-realocacao-prisma.ts";
import { REPOSITORIO_REALOCACAO } from "./control/manter-realocacao.ts";
import { RECEBIMENTO_OCORRENCIAS_PESSOAS } from "./control/recebimento-ocorrencias.ts";
import { Global, Module } from "@nestjs/common";
import { PessoasController } from "./boundary/http/pessoas.controller.ts";
import { AlocacoesController } from "./boundary/http/alocacoes.controller.ts";
import { AlocacoesService } from "./boundary/http/alocacoes.service.ts";
import { REPOSITORIO_PESSOAS } from "./control/manter-cadastros.ts";
import { REPOSITORIO_ALOCACOES, type RepositorioAlocacoes } from "./control/alocar-pessoas.ts";
import { CONSULTA_DISPONIBILIDADE_PESSOAS } from "./control/consulta-disponibilidade.ts";

import {
  fonteDisponibilidadePessoas,
  FONTE_DISPONIBILIDADE_PESSOAS,
} from "./control/fonte-disponibilidade.ts";
import { RepositorioPessoasPrisma } from "./infra/repositorio-pessoas-prisma.ts";
import { RepositorioAlocacoesPrisma } from "./infra/repositorio-alocacoes-prisma.ts";
@Global()
@Module({
  controllers: [ConclusoesController, PessoasController, AlocacoesController, RealocacaoController],
  providers: [
    { provide: REPOSITORIO_CONCLUSAO_PESSOAS, useClass: RepositorioConclusaoPrisma },
    ConsultaOperadoresPrisma,
    { provide: CONSULTA_OPERADORES_PESSOAS, useExisting: ConsultaOperadoresPrisma },
    { provide: CONSULTA_QUALIFICACOES_PESSOAS, useExisting: ConsultaOperadoresPrisma },
    RepositorioPessoasPrisma,
    { provide: REPOSITORIO_REALOCACAO, useClass: RepositorioRealocacaoPrisma },
    RealocacaoService,
    { provide: RECEBIMENTO_OCORRENCIAS_PESSOAS, useExisting: RealocacaoService },
    { provide: REPOSITORIO_PESSOAS, useExisting: RepositorioPessoasPrisma },
    { provide: REPOSITORIO_ALOCACOES, useClass: RepositorioAlocacoesPrisma },
    AlocacoesService,
    { provide: CONSULTA_DISPONIBILIDADE_PESSOAS, useExisting: AlocacoesService },
    {
      provide: FONTE_DISPONIBILIDADE_PESSOAS,
      inject: [REPOSITORIO_ALOCACOES],
      useFactory: (repo: RepositorioAlocacoes) => fonteDisponibilidadePessoas(repo),
    },
  ],
  exports: [
    CONSULTA_OPERADORES_PESSOAS,
    CONSULTA_QUALIFICACOES_PESSOAS,
    RECEBIMENTO_OCORRENCIAS_PESSOAS,
    CONSULTA_DISPONIBILIDADE_PESSOAS,
    FONTE_DISPONIBILIDADE_PESSOAS,
  ],
})
export class PessoasModule {}
