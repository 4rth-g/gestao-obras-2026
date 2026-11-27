# Obras e Projetos — mapa do módulo

Fonte oficial da Obra: identidade, situação, endereço, Proprietário, responsável técnico,
vínculos (quem participa e com qual papel) e histórico. Os outros módulos não acessam as
tabelas de Obras: consultam a situação e os papéis pela porta `CONSULTA_OBRAS_PLANEJAMENTO`
(`src/obras/api.ts`) e recusam lançamentos em obra encerrada (RF-OBR-27).

## Camadas (BCE)

| Pasta           | Papel                             | Principais arquivos                                                                                                                             |
| --------------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `boundary/web`  | Telas T-OBR-1 a 7 (React)         | `PaginaObras`, `PaginaObra`, `FormularioObra`, `AlteracaoDadosGerais`, `VinculosObra`, `ResponsavelTecnico`, `ProprietarioDaObra`               |
| `boundary/http` | Rotas REST (NestJS)               | `obras.controller`, `proprietarios.controller`, `profissionais-tecnicos.controller`                                                             |
| `control`       | Roteiro dos casos de uso e portas | `obra-aplicacao` (`ObraAplicacao`), `cadastrar-obra`, `manter-proprietarios`, `manter-profissionais`, `repositorio-obras`, `diretorio-usuarios` |
| `entity`        | Regras e tabelas da ERS           | `obra` (classe `Obra`), `codigo-obra`, `situacao-obra`, `permissoes-obra`, `vinculo-obra`, `esquema-obra`, `documento`                          |
| `infra`         | PostgreSQL (Prisma) e Keycloak    | `repositorio-obras-prisma`, `diretorio-usuarios-keycloak`, `consulta-planejamento-prisma`                                                       |

Nenhuma classe usa herança. `Obra` guarda o estado em campo privado e só muda por
`transicionar` e `definirResponsavelTecnico`; as entidades da figura 1 que só têm atributos
(Proprietário, Profissional técnico, Histórico) são tipos de dados.

## Casos de uso

| Caso de uso                                      | Tela                                                         | Rota                                                                        | Control                                                                        | Entidade                                                      | Testes                                                                                    |
| ------------------------------------------------ | ------------------------------------------------------------ | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| UC-OBR-01 Cadastrar obra                         | T-OBR-2 `FormularioObra` + `ProprietarioDaObra`              | `POST /api/obras`, `GET/POST /api/proprietarios`                            | `cadastrarObra`, `cadastrarProprietario`, `buscarProprietario`                 | `esquemaCadastroObra`, `CodigoObra`, `cpfValido`/`cnpjValido` | `cadastrar-obra`, `manter-proprietarios`, `esquema-obra`, `documento`, `codigo-obra`, E2E |
| UC-OBR-02 Consultar obras                        | T-OBR-1 `PaginaObras`                                        | `GET /api/obras`                                                            | `ObraAplicacao.listar`                                                         | —                                                             | `obra-aplicacao`, `PaginaObras`, E2E                                                      |
| UC-OBR-03 Consultar panorama                     | T-OBR-3 `PaginaObra`, T-OBR-6 `HistoricoObra`                | `GET /api/obras/:codigo`, `…/historico`                                     | `consultarPanorama`, `consultarHistorico`                                      | `pode` (permissões), `indicadoresVisiveis`                    | `obra-aplicacao`, `PaginaObra`, E2E                                                       |
| UC-OBR-04 Alterar dados gerais                   | T-OBR-2 `AlteracaoDadosGerais`, T-OBR-7 `ResponsavelTecnico` | `PUT …/dados-gerais`, `PUT …/responsavel-tecnico`                           | `alterarDadosGerais`, `definirResponsavelTecnico`                              | `Obra.definirResponsavelTecnico`, `esquemaCadastroObra`       | `obra-aplicacao`, `obra`, E2E                                                             |
| UC-OBR-05 Alterar situação                       | T-OBR-4 `AlteracaoSituacao` (em `PaginaObra`)                | `PATCH …/situacao`                                                          | `alterarSituacao`                                                              | `Obra.transicionar`, `TRANSICOES_OBRA`                        | `obra`, `situacao-obra`, `obra-aplicacao`, `PaginaObra`, E2E                              |
| UC-OBR-06 Manter vínculos                        | T-OBR-5 `VinculosObra`                                       | `GET/POST …/vinculos`, `…/vinculos/usuarios`, `…/revogacao`, `PUT …/gestor` | `consultarVinculos`, `buscarUsuarios`, `vincular`, `revogar`, `designarGestor` | `recusaDaVinculacao`, `candidatosAGestor`, `PAPEIS_OBRA`      | `obra-aplicacao`, `VinculosObra`, `papel-obra`, E2E                                       |
| UC-OBR-07 Proprietários e Profissionais técnicos | T-OBR-7 `ResponsavelTecnico`, `ProprietarioDaObra`           | `GET/POST /api/profissionais-tecnicos`, `/api/proprietarios`                | `cadastrarProfissional`, `buscarProfissionais`, `cadastrarProprietario`        | `esquemaProfissionalTecnico`, `esquemaProprietario`           | `manter-profissionais`, `manter-proprietarios`, E2E                                       |

Testes de unidade ao lado de cada arquivo (`*.test.ts`); ponta a ponta em
`testes/e2e/obras.spec.ts` (um fluxo principal por caso de uso).

## Regras que atravessam os casos de uso

| Regra                                                                   | Onde                                                                                         |
| ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Quem pode o quê (tabela de permissões, RF-OBR-36, 37)                   | `entity/permissoes-obra.ts` → `pode(usuario, acao, papeis)`                                  |
| Conta desativada não opera, mesmo com sessão válida (RF-OBR-35)         | `ObraAplicacao.acesso` / `autorAtivo`; `consulta-planejamento-prisma` para os outros módulos |
| Conflito de versão: a tela envia a versão que o usuário viu (RF-OBR-20) | `Obra.versao`, `RepositorioObras.salvar`, `boundary/web/versao-lida.ts`                      |
| Histórico na mesma transação da alteração (RF-OBR-40, 41, 42)           | `repositorio-obras-prisma.ts` (`salvar`, `salvarDadosGerais`, `alterarVinculos`)             |
| Obra encerrada não aceita alteração (RF-OBR-26, 27)                     | `situacaoEncerrada` em `entity/situacao-obra.ts`, exportada em `api.ts`                      |

## Requisitos → código

| Requisito              | Arquivo principal                                                                |
| ---------------------- | -------------------------------------------------------------------------------- |
| RF-OBR-01, 03          | `entity/esquema-obra.ts` (campos e regras da ERS)                                |
| RF-OBR-02              | `entity/codigo-obra.ts`                                                          |
| RF-OBR-04              | `RepositorioObras.existeAtivaComNome`                                            |
| RF-OBR-05, 06          | `infra/repositorio-obras-prisma.ts` (`cadastrar`)                                |
| RF-OBR-07, 08          | `control/manter-proprietarios.ts`, `ProprietarioDaObra.tsx`                      |
| RF-OBR-09, 10          | `control/manter-profissionais.ts`, `definirResponsavelTecnico`                   |
| RF-OBR-13, 14          | `ObraAplicacao.listar` (filtro em `repositorio-obras-prisma.ts`)                 |
| RF-OBR-17, 18          | `alterarDadosGerais`, `Obra.definirResponsavelTecnico`                           |
| RF-OBR-21 a 25         | `entity/situacao-obra.ts` (tabela de transições) e `Obra.transicionar`           |
| RF-OBR-26, 27          | `situacaoEncerrada`; nos outros módulos, via `ContextoObraPlanejamento.situacao` |
| RF-OBR-28              | sem rota de exclusão (`obras.controller.ts`)                                     |
| RF-OBR-29 a 31, 33, 34 | `entity/vinculo-obra.ts`, `ObraAplicacao.vincular/revogar/designarGestor`        |
| RF-OBR-35 a 37         | `ObraAplicacao.acesso`, `entity/permissoes-obra.ts`                              |
| RF-OBR-38, 39          | `PaginaObra.tsx`, `entity/indicadores-obra.ts`                                   |
| RF-OBR-40 a 42         | `repositorio-obras-prisma.ts`, `consultarHistorico`                              |

Não implementados (Should): RF-OBR-11, 12, 15, 16, 19 e 32. Corte declarado (Must):
RF-OBR-39 mostra os indicadores como "Informação indisponível no momento", porque dependem
dos módulos fornecedores.

## Desvios em relação à P2 (declarados no código)

- `RepositorioObras` = ObraRepositorio e `PaginaObra` = TelaObra das figuras 13 e 20.
- A `Transacao` das figuras 13 e 20 fica dentro de `RepositorioObras.salvar`.
- `VinculoObra.estaVigente()` (figura 1) é resolvido na consulta: o repositório só devolve
  vínculos vigentes.
- UC-OBR-04 não tem diagrama na P2: segue o roteiro das figuras 13 e 20.
- Endereço e proprietário são opcionais no banco (obras antigas) e obrigatórios no cadastro.
