import type { ResumoObra } from "../entity/esquema-obra.ts";
import { Obra, type EstadoObra } from "../entity/obra.ts";
import type { PapelObra } from "../entity/papel-obra.ts";
import type { RegistroHistorico, RepositorioObras } from "./repositorio-obras.ts";

/** Repositório em memória, só para testes: exercita o control sem banco de dados. */
export function repositorioObrasEmMemoria() {
  const resumos: ResumoObra[] = [];
  const estados = new Map<string, EstadoObra>();
  const vinculos: { codigo: string; usuarioId: string; papel: PapelObra }[] = [];
  const historico: (RegistroHistorico & { codigo: string })[] = [];

  const repositorio: RepositorioObras = {
    existeAtivaComNome: async (nome) => resumos.some((obra) => obra.nome === nome),
    cadastrar: async (dados, gestorId) => {
      const codigo = `OBR-${resumos.length + 1}`;
      resumos.push({ ...dados, codigo, situacao: "Em planejamento", gestorId });
      estados.set(codigo, {
        codigo,
        situacao: "Em planejamento",
        tecnicoId: null,
        inicioReal: null,
        terminoReal: null,
        versao: 0,
      });
      vinculos.push({ codigo, usuarioId: gestorId, papel: "Gestor da obra" });
      historico.push({
        id: String(historico.length + 1),
        codigo,
        autorId: gestorId,
        operacao: "Cadastro da obra",
        instante: "",
      });
      return codigo;
    },
    listar: async () => resumos,
    obterPanorama: async (codigo) => {
      const resumo = resumos.find((obra) => obra.codigo === codigo);
      const estado = estados.get(codigo);
      if (!resumo || !estado) return undefined;
      const { tecnicoId, inicioReal, terminoReal, versao } = estado;
      return { ...resumo, situacao: estado.situacao, tecnicoId, inicioReal, terminoReal, versao };
    },
    listarHistorico: async (codigo) =>
      historico.filter((registro) => registro.codigo === codigo).reverse(),
    obterParaAtualizacao: async (codigo) => {
      const estado = estados.get(codigo);
      return estado && new Obra(estado);
    },
    papeisDoUsuario: async (codigo, usuarioId) =>
      vinculos
        .filter((vinculo) => vinculo.codigo === codigo && vinculo.usuarioId === usuarioId)
        .map((vinculo) => vinculo.papel),
    salvar: async (obra, operacao) => {
      if (estados.get(obra.codigo)?.versao !== obra.versao) return false;
      const { codigo, situacao, tecnicoId, inicioReal, terminoReal } = obra;
      estados.set(codigo, {
        codigo,
        situacao,
        tecnicoId,
        inicioReal,
        terminoReal,
        versao: obra.versao + 1,
      });
      historico.push({
        id: String(historico.length + 1),
        codigo,
        ...operacao,
        instante: new Date().toISOString(),
      });
      return true;
    },
  };
  return Object.assign(repositorio, { estados, vinculos, historico });
}
