import type { ResultadoDadosGerais } from "../../control/obra-aplicacao.ts";

/** Mensagem de cada resultado das alterações de dados gerais (UC-OBR-04). */
export const MENSAGENS_DADOS_GERAIS: Record<ResultadoDadosGerais["tipo"], string> = {
  DadosAlterados: "Dados da obra atualizados",
  SemAlteracao: "Nada foi alterado",
  CamposInvalidos: "Confira os campos destacados",
  NomeEmUso: "Já existe outra obra não encerrada com esse nome",
  ProprietarioNaoEncontrado: "Proprietário não encontrado",
  RetiradaNaoPermitida:
    "Em obra Em execução ou Paralisada o responsável técnico só pode ser substituído",
  ProfissionalNaoEncontrado: "Profissional técnico não encontrado",
  ObraNaoEncontrada: "Obra não encontrada",
  SemPermissao: "Você não tem permissão para alterar esta obra",
  ObraEncerrada: "Obra encerrada: os dados não podem ser alterados",
  Conflito: "A obra foi alterada por outro usuário; recarregue o panorama",
  FalhaAoGravar: "Não foi possível gravar. Tente novamente.",
};
