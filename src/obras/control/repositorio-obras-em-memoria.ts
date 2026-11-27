import type {
  DadosCadastroObra,
  ProfissionalTecnico,
  Proprietario,
  ResumoObra,
} from "../entity/esquema-obra.ts";
import { Obra, type EstadoObra } from "../entity/obra.ts";
import type { PapelObra } from "../entity/papel-obra.ts";
import { normalizarNome } from "../../compartilhado/texto.ts";
import type { DiretorioUsuarios, UsuarioDiretorio } from "./diretorio-usuarios.ts";
import type { RegistroHistorico, RepositorioObras } from "./repositorio-obras.ts";

/** Repositório em memória, só para testes: exercita o control sem banco de dados. */
export function repositorioObrasEmMemoria() {
  const resumos: ResumoObra[] = [];
  const estados = new Map<string, EstadoObra>();
  // O id de cada vínculo é a sua posição na lista.
  const vinculos: { codigo: string; usuarioId: string; papel: PapelObra; revogado?: boolean }[] =
    [];
  const historico: (RegistroHistorico & { codigo: string })[] = [];
  const profissionais: ProfissionalTecnico[] = [];
  const proprietarios: Proprietario[] = [];
  const cadastros = new Map<string, DadosCadastroObra>();

  const nomeAtivoEmUso = (nome: string, excetoCodigo?: string) =>
    resumos.some(
      (obra) =>
        obra.codigo !== excetoCodigo &&
        !["Concluída", "Cancelada"].includes(estados.get(obra.codigo)?.situacao ?? "") &&
        normalizarNome(obra.nome) === normalizarNome(nome),
    );

  const repositorio: RepositorioObras = {
    existeAtivaComNome: async (nome, excetoCodigo) => nomeAtivoEmUso(nome, excetoCodigo),
    cadastrar: async (dados, gestorId) => {
      if (nomeAtivoEmUso(dados.nome)) return undefined;
      const codigo = `OBR-${resumos.length + 1}`;
      resumos.push({ ...dados, codigo, situacao: "Em planejamento", gestorId });
      cadastros.set(codigo, dados);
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
      const tecnicoNome = profissionais.find((profissional) => profissional.id === tecnicoId)?.nome;
      return {
        ...resumo,
        situacao: estado.situacao,
        tecnicoId,
        tecnicoNome: tecnicoNome ?? null,
        endereco: cadastros.get(codigo) ?? null,
        proprietario:
          proprietarios.find((dono) => dono.id === cadastros.get(codigo)?.proprietarioId) ?? null,
        inicioReal,
        terminoReal,
        versao,
      };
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
        .filter((vinculo) => !vinculo.revogado)
        .map((vinculo) => vinculo.papel),
    salvarDadosGerais: async (codigo, versao, dados, operacoes) => {
      const estado = estados.get(codigo);
      if (estado?.versao !== versao) return false;
      if (nomeAtivoEmUso(dados.nome, codigo)) return "NomeEmUso";
      estados.set(codigo, { ...estado, versao: versao + 1 });
      const indice = resumos.findIndex((obra) => obra.codigo === codigo);
      resumos[indice] = { ...resumos[indice]!, ...dados };
      cadastros.set(codigo, dados);
      for (const operacao of operacoes) {
        historico.push({ id: String(historico.length + 1), codigo, ...operacao, instante: "" });
      }
      return true;
    },
    listarVinculos: async (codigo) =>
      vinculos.flatMap(({ codigo: obraCodigo, usuarioId, papel, revogado }, indice) =>
        obraCodigo === codigo && !revogado ? [{ id: String(indice), usuarioId, papel }] : [],
      ),
    alterarVinculos: async (codigo, versao, alteracao, operacao) => {
      const estado = estados.get(codigo);
      if (estado?.versao !== versao) return false;
      estados.set(codigo, { ...estado, versao: versao + 1 });
      if ("vincular" in alteracao) vinculos.push({ codigo, ...alteracao.vincular });
      if ("revogar" in alteracao) vinculos[Number(alteracao.revogar)]!.revogado = true;
      if ("designarGestor" in alteracao) {
        const indice = resumos.findIndex((obra) => obra.codigo === codigo);
        resumos[indice] = { ...resumos[indice]!, gestorId: alteracao.designarGestor };
      }
      const id = String(historico.length + 1);
      historico.push({ id, codigo, ...operacao, instante: new Date().toISOString() });
      return true;
    },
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
    buscarProfissionais: async (texto) =>
      profissionais.filter((profissional) => profissional.nome.includes(texto)),
    obterProfissional: async (id) => profissionais.find((profissional) => profissional.id === id),
    cadastrarProfissional: async (dados) => {
      const repetido = profissionais.some(
        ({ conselho, uf, registro }) =>
          conselho === dados.conselho && uf === dados.uf && registro === dados.registro,
      );
      if (repetido) return undefined;
      const id = `PROF-${profissionais.length + 1}`;
      profissionais.push({ ...dados, id });
      return id;
    },
    buscarProprietario: async (documento) =>
      proprietarios.find((dono) => dono.documento === documento),
    obterProprietario: async (id) => proprietarios.find((dono) => dono.id === id),
    cadastrarProprietario: async (dados) => {
      if (proprietarios.some((dono) => dono.documento === dados.documento)) return undefined;
      const id = `00000000-0000-4000-8000-${String(proprietarios.length + 1).padStart(12, "0")}`;
      proprietarios.push({ ...dados, id });
      return id;
    },
  };
  return Object.assign(repositorio, { estados, vinculos, historico, profissionais, proprietarios });
}

/** Diretório de usuários em memória, só para testes. */
export function diretorioEmMemoria(usuarios: UsuarioDiretorio[] = []): DiretorioUsuarios {
  return {
    buscar: async (texto) => usuarios.filter((usuario) => usuario.nome.includes(texto)),
    obter: async (usuarioId) => usuarios.find((usuario) => usuario.id === usuarioId),
  };
}
