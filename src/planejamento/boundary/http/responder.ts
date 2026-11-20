import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  InternalServerErrorException,
  UnauthorizedException,
  NotFoundException,
} from "@nestjs/common";
type ResultadoHttp = { tipo: string };
export function responder<T extends ResultadoHttp>(resultado: T): T {
  switch (resultado.tipo) {
    case "HistoricoConsultado":
    case "ObrasHistoricoListadas":
    case "ImpedimentosConsultados":
    case "ExecucaoConsultada":
    case "ResumoExecucao":
    case "ProgressoConsultado":
    case "Atualizado":
    case "Aprovada":
    case "Previa":
    case "Comparacao":
    case "LinhasListadas":
    case "Cadastrado":
    case "Alterado":
    case "Cancelado":
    case "JaCancelado":
    case "Listados":
    case "ObrasListadas":
    case "ApoiosListados":
    case "Alterada":
    case "Excluida":
    case "Cancelada":
    case "JaCancelada":
    case "Cadastrada":
    case "ResponsaveisListados":
    case "Listadas":
      return resultado;
    case "CamposInvalidos":
      throw new BadRequestException(resultado);
    case "NaoAutenticado":
      throw new UnauthorizedException(resultado);
    case "AcessoNegado":
    case "ObraNaoEncontrada":
      throw new ForbiddenException(resultado);
    case "NaoEncontrado":
    case "NaoEncontrada":
      throw new NotFoundException(resultado);
    case "PlanoInvalido":
    case "Ciclo":
    case "Conflito":
    case "EtapaReferenciada":
    case "MarcoCancelado":
    case "AtividadeCancelada":
    case "NomeEmUso":
    case "ObraEncerrada":
      throw new ConflictException(resultado);
    default:
      throw new InternalServerErrorException(resultado);
  }
}
