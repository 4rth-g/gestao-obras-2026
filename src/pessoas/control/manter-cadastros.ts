import { z } from "zod";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import {
  esquemaPessoa,
  esquemaEquipe,
  esquemaFuncao,
  esquemaVersao,
  type DadosPessoa,
  type DadosEquipe,
  type Funcao,
  type Catalogo,
  type ComandoCadastro,
} from "../entity/cadastros.ts";
export const REPOSITORIO_PESSOAS = Symbol("RepositorioPessoas");
export interface RepositorioPessoas {
  transacionar<T>(f: () => Promise<T>): Promise<T>;
  listar(): Promise<Catalogo>;
  salvarPessoa(dados: DadosPessoa, id?: string): Promise<string>;
  salvarEquipe(dados: DadosEquipe, id?: string): Promise<string>;
  salvarFuncao(dados: Pick<Funcao, "nome" | "ativo">, id?: string): Promise<string>;
}
export function podeManterPessoas(usuario: UsuarioAutenticado | undefined) {
  return !!usuario?.id && usuario.perfis.some((p) => p === "gestor" || p === "administrador");
}
export async function consultarCadastros(
  repo: RepositorioPessoas,
  usuario: UsuarioAutenticado | undefined,
) {
  if (!podeManterPessoas(usuario)) return { tipo: "AcessoNegado" as const };
  return { tipo: "Consultado" as const, catalogo: await repo.transacionar(() => repo.listar()) };
}
export async function manterCadastro(
  repo: RepositorioPessoas,
  usuario: UsuarioAutenticado | undefined,
  comando: ComandoCadastro,
) {
  if (!podeManterPessoas(usuario)) return { tipo: "AcessoNegado" as const };
  if (
    (comando.id &&
      (!z.uuid().safeParse(comando.id).success ||
        !esquemaVersao.safeParse(comando.versao).success)) ||
    (!comando.id && comando.versao !== undefined)
  )
    return { tipo: "CamposInvalidos" as const };
  const p = comando.tipo === "pessoa" ? esquemaPessoa.safeParse(comando.dados) : undefined;
  const e = comando.tipo === "equipe" ? esquemaEquipe.safeParse(comando.dados) : undefined;
  const f = comando.tipo === "funcao" ? esquemaFuncao.safeParse(comando.dados) : undefined;
  if (!p?.success && !e?.success && !f?.success) return { tipo: "CamposInvalidos" as const };
  try {
    return await repo.transacionar(async () => {
      const c = await repo.listar();
      const lista =
        comando.tipo === "pessoa" ? c.pessoas : comando.tipo === "equipe" ? c.equipes : c.funcoes;
      const anterior = lista.find((item) => item.id === comando.id);
      if (comando.id && !anterior) return { tipo: "NaoEncontrado" as const };
      if (anterior && anterior.versao !== comando.versao) return { tipo: "Conflito" as const };
      let id: string;
      if (p?.success) {
        if (!comando.id && !p.data.ativo) return { tipo: "CamposInvalidos" as const };
        if (c.pessoas.some((a) => a.cpf === p.data.cpf && a.id !== comando.id))
          return { tipo: "CpfDuplicado" as const };
        const funcao = c.funcoes.find((a) => a.id === p.data.funcaoId);
        const original = c.pessoas.find((a) => a.id === comando.id);
        if (!funcao || (!funcao.ativo && original?.funcaoId !== funcao.id))
          return { tipo: "FuncaoInvalida" as const };
        id = await repo.salvarPessoa(p.data, comando.id);
      } else if (e?.success) {
        if (e.data.membros.some((id) => !c.pessoas.some((a) => a.id === id)))
          return { tipo: "MembroInvalido" as const };
        id = await repo.salvarEquipe(e.data, comando.id);
      } else if (f?.success) {
        if (
          c.funcoes.some(
            (a) =>
              a.id !== comando.id &&
              a.nome.toLocaleLowerCase("pt-BR") === f.data.nome.toLocaleLowerCase("pt-BR"),
          )
        )
          return { tipo: "FuncaoDuplicada" as const };
        id = await repo.salvarFuncao(f.data, comando.id);
      } else return { tipo: "CamposInvalidos" as const };
      return { tipo: "Salvo" as const, id };
    });
  } catch {
    return { tipo: "FalhaAoGravar" as const };
  }
}
