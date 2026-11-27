import type { ResultadoCadastro } from "../../control/cadastrar-obra.ts";
import type { UsuarioDiretorio } from "../../control/diretorio-usuarios.ts";
import type {
  ConsultaPanorama,
  ConsultaVinculos,
  ObraListada,
  ResultadoDadosGerais,
  ResultadoObra,
  ResultadoVinculos,
} from "../../control/obra-aplicacao.ts";
import type { RegistroHistorico } from "../../control/repositorio-obras.ts";
import type {
  DadosAlterarSituacao,
  DadosCadastroObra,
  DadosProfissionalTecnico,
  ProfissionalTecnico,
  Proprietario,
} from "../../entity/esquema-obra.ts";
import type { ResultadoCadastroProfissional } from "../../control/manter-profissionais.ts";
import type { ResultadoCadastroProprietario } from "../../control/manter-proprietarios.ts";
import { requisitar } from "../../../web/clienteHttp.ts";

export async function buscarObras(): Promise<ObraListada[]> {
  const resposta = await requisitar("/api/obras");
  if (!resposta.ok) throw new Error(`Falha ao listar obras (${resposta.status})`);
  return (await resposta.json()) as ObraListada[];
}

/** Além dos resultados do caso de uso, a API pode recusar por falta de login ou de perfil. */
export type RespostaCadastro = ResultadoCadastro | { tipo: "SemPermissao" };

export async function enviarObra(dados: DadosCadastroObra): Promise<RespostaCadastro> {
  const resposta = await requisitar("/api/obras", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(dados),
  });
  if (resposta.status === 401 || resposta.status === 403) return { tipo: "SemPermissao" };
  return (await resposta.json()) as ResultadoCadastro;
}

export async function buscarPanorama(codigo: string): Promise<ConsultaPanorama> {
  const resposta = await requisitar(`/api/obras/${encodeURIComponent(codigo)}`);
  if (!resposta.ok) throw new Error(`Falha ao consultar a obra (${resposta.status})`);
  return (await resposta.json()) as ConsultaPanorama;
}

export type HistoricoComNomes = { registros: RegistroHistorico[]; nomes: Record<string, string> };

export async function buscarHistorico(codigo: string): Promise<HistoricoComNomes> {
  const resposta = await requisitar(`/api/obras/${encodeURIComponent(codigo)}/historico`);
  if (!resposta.ok) throw new Error(`Falha ao consultar o histórico (${resposta.status})`);
  return (await resposta.json()) as HistoricoComNomes;
}

export async function enviarSituacao(
  codigo: string,
  dados: DadosAlterarSituacao,
): Promise<ResultadoObra> {
  const resposta = await requisitar(`/api/obras/${encodeURIComponent(codigo)}/situacao`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(dados),
  });
  if (resposta.status === 401) return { tipo: "SemPermissao" };
  return (await resposta.json()) as ResultadoObra;
}

// UC-OBR-06 Manter vínculos da obra

const caminhoObra = (codigo: string) => `/api/obras/${encodeURIComponent(codigo)}`;

export async function buscarVinculos(codigo: string): Promise<ConsultaVinculos> {
  const resposta = await requisitar(`${caminhoObra(codigo)}/vinculos`);
  if (!resposta.ok) throw new Error(`Falha ao consultar os vínculos (${resposta.status})`);
  return (await resposta.json()) as ConsultaVinculos;
}

export async function buscarUsuarios(codigo: string, texto: string): Promise<UsuarioDiretorio[]> {
  const resposta = await requisitar(
    `${caminhoObra(codigo)}/vinculos/usuarios?texto=${encodeURIComponent(texto)}`,
  );
  if (!resposta.ok) throw new Error(`Falha ao buscar usuários (${resposta.status})`);
  return (await resposta.json()) as UsuarioDiretorio[];
}

/** Envia uma operação de vínculo; a resposta já traz o resultado do caso de uso. */
export async function enviarVinculos(
  caminho: string,
  metodo: "POST" | "PUT",
  corpo: object,
): Promise<ResultadoVinculos> {
  const resposta = await requisitar(caminho, {
    method: metodo,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(corpo),
  });
  if (resposta.status === 401) return { tipo: "SemPermissao" };
  return (await resposta.json()) as ResultadoVinculos;
}

export const caminhosVinculos = {
  vincular: (codigo: string) => `${caminhoObra(codigo)}/vinculos`,
  revogar: (codigo: string, vinculoId: string) =>
    `${caminhoObra(codigo)}/vinculos/${encodeURIComponent(vinculoId)}/revogacao`,
  designarGestor: (codigo: string) => `${caminhoObra(codigo)}/gestor`,
};

// UC-OBR-07 Profissionais técnicos e UC-OBR-04 responsável técnico

export async function buscarProfissionais(texto: string): Promise<ProfissionalTecnico[]> {
  const resposta = await requisitar(
    `/api/profissionais-tecnicos?texto=${encodeURIComponent(texto)}`,
  );
  if (!resposta.ok) throw new Error(`Falha ao buscar profissionais (${resposta.status})`);
  return (await resposta.json()) as ProfissionalTecnico[];
}

export async function enviarProfissional(
  dados: DadosProfissionalTecnico,
): Promise<ResultadoCadastroProfissional> {
  const resposta = await requisitar("/api/profissionais-tecnicos", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(dados),
  });
  if (resposta.status === 401) return { tipo: "SemPermissao" };
  return (await resposta.json()) as ResultadoCadastroProfissional;
}

export async function enviarResponsavelTecnico(
  codigo: string,
  profissionalId: string | null,
  versao: number,
): Promise<ResultadoDadosGerais> {
  const resposta = await requisitar(`${caminhoObra(codigo)}/responsavel-tecnico`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ profissionalId, versao }),
  });
  if (resposta.status === 401) return { tipo: "SemPermissao" };
  return (await resposta.json()) as ResultadoDadosGerais;
}

// UC-OBR-07 Proprietários

/** Busca pelo documento completo; undefined se não houver (A1 do UC-OBR-01). */
export async function buscarProprietarioPorDocumento(
  documento: string,
): Promise<Proprietario | undefined> {
  const resposta = await requisitar(
    `/api/proprietarios?documento=${encodeURIComponent(documento)}`,
  );
  if (resposta.status === 404) return undefined;
  if (!resposta.ok) throw new Error(`Falha ao buscar o proprietário (${resposta.status})`);
  return (await resposta.json()) as Proprietario;
}

export async function enviarProprietario(dados: {
  tipoPessoa: string;
  nome: string;
  documento: string;
}): Promise<ResultadoCadastroProprietario> {
  const resposta = await requisitar("/api/proprietarios", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(dados),
  });
  if (resposta.status === 401) return { tipo: "SemPermissao" };
  return (await resposta.json()) as ResultadoCadastroProprietario;
}

/** UC-OBR-04: envia os dados gerais com a versão lida (RF-OBR-20). */
export async function enviarDadosGerais(
  codigo: string,
  dados: DadosCadastroObra,
  versao: number,
): Promise<ResultadoDadosGerais> {
  const resposta = await requisitar(`${caminhoObra(codigo)}/dados-gerais`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...dados, versao }),
  });
  if (resposta.status === 401) return { tipo: "SemPermissao" };
  return (await resposta.json()) as ResultadoDadosGerais;
}
