import type { ReferenciasMateriaisCompras } from "../../compras/api.ts";
export {
  REFERENCIAS_MATERIAIS_COMPRAS,
  type ReferenciasMateriaisCompras,
} from "../../compras/api.ts";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import { paraErrosDeCampo } from "../../compartilhado/erros-de-campo.ts";
import {
  esquemaAlterarMaterialCatalogo,
  esquemaMaterialCatalogo,
  esquemaOpcaoCatalogo,
  normalizarDescricaoMaterial,
  type DadosMaterialCatalogo,
  type MaterialCatalogo,
} from "../entity/catalogo-material.ts";
export {
  CONSULTA_IDENTIDADE_ATUAL,
  type ConsultaIdentidadeAtual,
} from "../../compartilhado/identidade.ts";
import type { ConsultaIdentidadeAtual } from "../../compartilhado/identidade.ts";
export const REPOSITORIO_CATALOGO_MATERIAL = Symbol("RepositorioCatalogoMaterial");
export class MaterialDuplicado extends Error {}
export interface RepositorioCatalogoMaterial {
  transacionar<T>(f: () => Promise<T>): Promise<T>;
  listar(): Promise<MaterialCatalogo[]>;
  opcoes(): Promise<{ unidades: string[]; categorias: string[] }>;
  registrarOpcao(tipo: "Unidade" | "Categoria", valor: string): Promise<void>;
  buscar(id: string): Promise<MaterialCatalogo | undefined>;
  utilizado(id: string): Promise<boolean>;
  existe(descricaoNormalizada: string, unidade: string, ignorarId?: string): Promise<boolean>;
  gravar(
    autor: string,
    dados: DadosMaterialCatalogo & { situacao: string },
    existente?: MaterialCatalogo,
  ): Promise<MaterialCatalogo>;
  historico(): Promise<
    {
      id: string;
      materialId: string;
      operacao: string;
      autorId: string;
      instante: string;
      dados: unknown;
    }[]
  >;
}
export async function podeManterCatalogo(
  identidade: ConsultaIdentidadeAtual,
  u: UsuarioAutenticado,
) {
  if (!u.perfis.some((p) => p === "gestor" || p === "administrador")) return false;
  const atual = await identidade.consultar(u.id);
  return Boolean(atual?.ativo && atual.perfis.some((p) => p === "gestor" || p === "administrador"));
}
export async function manterMaterial(
  repo: RepositorioCatalogoMaterial,
  identidade: ConsultaIdentidadeAtual,
  u: UsuarioAutenticado,
  entrada: unknown,
  id?: string,
  compras?: ReferenciasMateriaisCompras,
) {
  try {
    return await repo.transacionar(async () => {
      if (!(await podeManterCatalogo(identidade, u))) return { tipo: "SemPermissao" as const };
      const v = (id ? esquemaAlterarMaterialCatalogo : esquemaMaterialCatalogo).safeParse(entrada);
      if (!v.success) return { tipo: "CamposInvalidos" as const, erros: paraErrosDeCampo(v.error) };
      const d = v.data,
        existente = id ? await repo.buscar(id) : undefined;
      if (id && !existente) return { tipo: "NaoEncontrado" as const };
      if (existente && (!("versao" in d) || d.versao !== existente.versao))
        return { tipo: "Conflito" as const };
      const opcoes = await repo.opcoes();
      if (!opcoes.unidades.includes(d.unidadeEstoque) || !opcoes.categorias.includes(d.categoria))
        return { tipo: "OpcaoInvalida" as const };
      if (
        existente &&
        existente.unidadeEstoque !== d.unidadeEstoque &&
        ((await repo.utilizado(existente.id)) ||
          !compras ||
          (await compras.materialEmPedido(existente.id)))
      )
        return { tipo: "UnidadeEmUso" as const };
      if (
        await repo.existe(normalizarDescricaoMaterial(d.descricaoPadronizada), d.unidadeEstoque, id)
      )
        return { tipo: "MaterialDuplicado" as const };
      const situacao = "situacao" in d && typeof d.situacao === "string" ? d.situacao : "Ativa";
      return {
        tipo: "Sucesso" as const,
        material: await repo.gravar(
          u.id,
          {
            descricaoPadronizada: d.descricaoPadronizada,
            unidadeEstoque: d.unidadeEstoque,
            categoria: d.categoria,
            situacao,
          },
          existente,
        ),
      };
    });
  } catch (e) {
    return {
      tipo:
        e instanceof MaterialDuplicado
          ? ("MaterialDuplicado" as const)
          : ("FalhaAoGravar" as const),
    };
  }
}
export async function manterOpcaoCatalogo(
  repo: RepositorioCatalogoMaterial,
  identidade: ConsultaIdentidadeAtual,
  u: UsuarioAutenticado,
  tipo: "Unidade" | "Categoria",
  entrada: unknown,
) {
  if (!(await podeManterCatalogo(identidade, u))) return { tipo: "SemPermissao" as const };
  const v = esquemaOpcaoCatalogo.safeParse(entrada);
  if (!v.success || (tipo === "Unidade" && v.data.valor.length > 20))
    return { tipo: "CamposInvalidos" as const };
  try {
    await repo.registrarOpcao(tipo, v.data.valor);
    return { tipo: "Sucesso" as const };
  } catch {
    return { tipo: "FalhaAoGravar" as const };
  }
}
