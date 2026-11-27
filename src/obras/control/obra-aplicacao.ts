import type { ErrosDeCampo } from "../../compartilhado/erros-de-campo.ts";
import { camposInvalidos, falha } from "../../compartilhado/resultado.ts";
import { dataDeHoje } from "../../compartilhado/data.ts";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { ResultadoTransicao } from "../entity/obra.ts";
import { pode } from "../entity/permissoes-obra.ts";
import { transicoesPossiveis, type SituacaoObra } from "../entity/situacao-obra.ts";
import { esquemaCadastroObra, type PanoramaObra, type ResumoObra } from "../entity/esquema-obra.ts";
import { indicadoresVisiveis, type IndicadorObra } from "../entity/indicadores-obra.ts";
import type { PapelObra } from "../entity/papel-obra.ts";
import { situacaoEncerrada } from "../entity/situacao-obra.ts";
import {
  candidatosAGestor,
  eVinculoDoGestorResponsavel,
  recusaDaVinculacao,
  type VinculoObra,
} from "../entity/vinculo-obra.ts";
import type { DiretorioUsuarios, UsuarioDiretorio } from "./diretorio-usuarios.ts";
import type {
  AlteracaoVinculos,
  OperacaoHistorico,
  RegistroHistorico,
  RepositorioObras,
} from "./repositorio-obras.ts";

/** Resultados das operações sobre uma obra existente (ResultadoObra da figura 13 da P2). */
export type ResultadoObra =
  | ResultadoTransicao
  | { tipo: "ObraNaoEncontrada" }
  | { tipo: "SemPermissao" }
  | { tipo: "Conflito" } // E1, RF-OBR-20: outro usuário alterou a obra antes
  | { tipo: "FalhaAoGravar" };

/** Linha da lista de obras (T-OBR-1), com o nome do gestor responsável (RF-OBR-13). */
export type ObraListada = ResumoObra & { gestorNome: string | null };

/** Panorama da obra (T-OBR-3) e o que o usuário pode fazer nele. */
export type ConsultaPanorama = PanoramaObra & {
  transicoes: SituacaoObra[]; // vazio se não pode alterar a situação (UC-OBR-05, passo 1)
  podeConsultarHistorico: boolean;
  podeManterVinculos: boolean; // botão Vínculos (T-OBR-5)
  podeAlterarDados: boolean; // responsável técnico e dados gerais (UC-OBR-04)
  gestorNome: string | null;
  indicadores: IndicadorObra[]; // categorias visíveis ao usuário (RF-OBR-39)
};

export type ResultadoHistorico =
  | { tipo: "Historico"; registros: RegistroHistorico[]; nomes: Record<string, string> }
  | { tipo: "ObraNaoEncontrada" }
  | { tipo: "SemPermissao" };

/** Vínculos vigentes com o nome e a situação da conta de cada usuário (T-OBR-5). */
export type ConsultaVinculos = {
  versao: number;
  gestorId: string | null;
  vinculos: (VinculoObra & { nome: string; ativo: boolean })[];
};

/** Resultados das operações do UC-OBR-06 Manter vínculos da obra. */
export type ResultadoVinculos =
  | { tipo: "VinculosAlterados" }
  | { tipo: "ObraNaoEncontrada" }
  | { tipo: "SemPermissao" }
  | { tipo: "ObraEncerrada" } // pré-condição do UC-OBR-06, RF-OBR-26
  | { tipo: "Conflito" } // RF-OBR-20
  | { tipo: "FalhaAoGravar" }
  | { tipo: "UsuarioNaoEncontrado" }
  | { tipo: "UsuarioInativo" } // RF-OBR-29
  | { tipo: "VinculoRepetido" } // A3, RF-OBR-30
  | { tipo: "GestorSemPerfil" } // A4, RF-OBR-31
  | { tipo: "RevogacaoDoGestorResponsavel" } // A1, RF-OBR-33
  | { tipo: "GestorInvalido" }; // A2, RF-OBR-34

/** Resultados das alterações de dados gerais da obra (UC-OBR-04). */
export type ResultadoDadosGerais =
  | { tipo: "DadosAlterados" }
  | { tipo: "SemAlteracao" }
  | { tipo: "CamposInvalidos"; erros: ErrosDeCampo } // RF-OBR-03
  | { tipo: "NomeEmUso"; nome: string } // RF-OBR-04
  | { tipo: "ProprietarioNaoEncontrado" }
  | { tipo: "RetiradaNaoPermitida" } // RF-OBR-18
  | { tipo: "ProfissionalNaoEncontrado" }
  | { tipo: "ObraNaoEncontrada" }
  | { tipo: "SemPermissao" }
  | { tipo: "ObraEncerrada" } // RF-OBR-26
  | { tipo: "Conflito" } // RF-OBR-20
  | { tipo: "FalhaAoGravar" };

/** Campos dos dados gerais e o rótulo gravado no histórico (tabela de campos da ERS). */
const CAMPOS_DADOS_GERAIS = [
  ["nome", "Nome"],
  ["tipo", "Tipo de obra"],
  ["cidade", "Cidade"],
  ["uf", "UF"],
  ["inicioPrevisto", "Início previsto"],
  ["terminoPrevisto", "Término previsto"],
  ["descricao", "Descrição"],
  ["logradouro", "Logradouro"],
  ["numero", "Número"],
  ["complemento", "Complemento"],
  ["bairro", "Bairro"],
  ["cep", "CEP"],
  ["proprietarioId", "Proprietário"], // RF-OBR-41: só a referência
] as const;

/** ObraAplicacao (figuras 13 e 20 da P2): roteiro das operações que alteram uma obra. */
export class ObraAplicacao {
  constructor(
    private readonly obras: RepositorioObras,
    private readonly diretorio: DiretorioUsuarios,
    private readonly hoje: () => string = dataDeHoje,
  ) {}

  /** UC-OBR-02 Consultar obras: as do usuário (RF-OBR-13) ou todas, para o Administrador (RF-OBR-14). */
  async listar(usuario: UsuarioAutenticado): Promise<ObraListada[]> {
    const autor = await this.autorAtivo(usuario);
    const obras = autor === false ? [] : await this.obras.listar(usuario);
    const gestores = await this.obterUsuarios(obras.flatMap((obra) => obra.gestorId ?? []));
    return obras.map((obra) => ({
      ...obra,
      gestorNome: (obra.gestorId && gestores.get(obra.gestorId)?.nome) || null,
    }));
  }

  /** UC-OBR-03 Consultar panorama da obra; quem não pode consultar recebe "não encontrada". */
  async consultarPanorama(
    usuario: UsuarioAutenticado,
    codigo: string,
  ): Promise<ConsultaPanorama | undefined> {
    const panorama = await this.obras.obterPanorama(codigo);
    const acesso = await this.acesso(usuario, codigo, "leitura");
    if (!panorama || acesso === "DiretorioIndisponivel") return undefined;
    const { usuario: ator, papeis } = acesso; // conta inativa: sem perfis nem vínculos
    if (!pode(ator, "Consultar obra", papeis)) return undefined;
    return {
      ...panorama,
      transicoes: pode(ator, "Alterar dados e situação", papeis)
        ? transicoesPossiveis(panorama.situacao)
        : [],
      podeConsultarHistorico: pode(ator, "Consultar histórico", papeis),
      podeManterVinculos: pode(ator, "Manter vínculos e designar gestor", papeis),
      podeAlterarDados: pode(ator, "Alterar dados e situação", papeis),
      proprietario: panorama.proprietario && {
        id: panorama.proprietario.id,
        tipoPessoa: panorama.proprietario.tipoPessoa,
        nome: panorama.proprietario.nome,
        ...(pode(ator, "Consultar documento do proprietário", papeis)
          ? { documento: panorama.proprietario.documento }
          : {}),
      },
      gestorNome: panorama.gestorId
        ? ((await this.obterUsuarios([panorama.gestorId])).get(panorama.gestorId)?.nome ?? null)
        : null,
      indicadores: indicadoresVisiveis(ator, papeis),
    };
  }

  /** Histórico da obra (T-OBR-6), do mais recente para o mais antigo (RF-OBR-42). */
  async consultarHistorico(
    usuario: UsuarioAutenticado,
    codigo: string,
  ): Promise<ResultadoHistorico> {
    const panorama = await this.consultarPanorama(usuario, codigo);
    if (!panorama) return falha("ObraNaoEncontrada");
    if (!panorama.podeConsultarHistorico) return falha("SemPermissao");
    const registros = await this.obras.listarHistorico(codigo);
    const ids = registros.flatMap((registro) => [
      registro.autorId,
      ...["usuario", "gestorAnterior", "gestorNovo"].flatMap(
        (chave) => registro.atributos?.[chave] ?? [],
      ),
    ]);
    const usuarios = await this.obterUsuarios(ids);
    const nomes = Object.fromEntries(
      [...usuarios].map(([id, encontrado]) => [id, encontrado.nome]),
    );
    // RF-OBR-41: o histórico guarda só a referência ao Profissional técnico; o nome vem do cadastro
    const referencias = (campo: string) =>
      registros
        .filter((registro) => registro.atributos?.campo === campo)
        .flatMap((registro) => [registro.atributos?.valorAnterior, registro.atributos?.valorNovo]);
    for (const id of new Set(referencias("Responsável técnico"))) {
      const profissional = id ? await this.obras.obterProfissional(id) : undefined;
      if (profissional) nomes[profissional.id] = profissional.nome;
    }
    for (const id of new Set(referencias("Proprietário"))) {
      const proprietario = id ? await this.obras.obterProprietario(id) : undefined;
      if (proprietario) nomes[proprietario.id] = proprietario.nome;
    }
    return { tipo: "Historico", registros, nomes };
  }

  /** UC-OBR-05 Alterar situação da obra. */
  async alterarSituacao(
    usuario: UsuarioAutenticado,
    codigo: string,
    destino: SituacaoObra,
    justificativa: string | undefined,
    versao: number,
  ): Promise<ResultadoObra> {
    const obra = await this.obras.obterParaAtualizacao(codigo);
    if (!obra) return falha("ObraNaoEncontrada");
    const acesso = await this.acesso(usuario, codigo, "escrita");
    if (acesso === "DiretorioIndisponivel") return falha("FalhaAoGravar");
    if (!pode(acesso.usuario, "Alterar dados e situação", acesso.papeis))
      return falha("SemPermissao");
    if (obra.versao !== versao) return falha("Conflito");

    const resultado = obra.transicionar(destino, justificativa, this.hoje());
    if (resultado.tipo !== "Transicionada") return resultado; // A1, A2 ou transição inexistente

    try {
      const gravou = await this.obras.salvar(obra, {
        autorId: usuario.id,
        operacao: "Alteração de situação",
        atributos: {
          anterior: resultado.anterior,
          nova: resultado.nova,
          justificativa: justificativa?.trim() || null,
        },
      });
      return gravou ? resultado : falha("Conflito");
    } catch {
      return falha("FalhaAoGravar");
    }
  }

  /** UC-OBR-06, passo 1: vínculos vigentes, com usuário e papel, e o gestor responsável. */
  async consultarVinculos(
    usuario: UsuarioAutenticado,
    codigo: string,
  ): Promise<ConsultaVinculos | ResultadoVinculos> {
    const preparo = await this.prepararVinculos(usuario, codigo);
    if ("tipo" in preparo) return preparo;
    const usuarios = await this.obterUsuarios(preparo.vigentes.map((vinculo) => vinculo.usuarioId));
    return {
      versao: preparo.versao,
      gestorId: preparo.gestorId,
      vinculos: preparo.vigentes.map((vinculo) => ({
        ...vinculo,
        nome: usuarios.get(vinculo.usuarioId)?.nome ?? vinculo.usuarioId,
        ativo: usuarios.get(vinculo.usuarioId)?.ativo ?? false,
      })),
    };
  }

  /** Busca de usuários para vincular: só para quem mantém os vínculos desta obra. */
  async buscarUsuarios(
    usuario: UsuarioAutenticado,
    codigo: string,
    texto: string,
  ): Promise<UsuarioDiretorio[]> {
    const preparo = await this.prepararVinculos(usuario, codigo);
    return "tipo" in preparo || !texto.trim() ? [] : this.diretorio.buscar(texto.trim());
  }

  /** UC-OBR-06, passo 2: vincula um usuário com conta ativa a um papel. */
  async vincular(
    usuario: UsuarioAutenticado,
    codigo: string,
    usuarioId: string,
    papel: PapelObra,
    versao: number,
  ): Promise<ResultadoVinculos> {
    const preparo = await this.prepararVinculos(usuario, codigo, versao);
    if ("tipo" in preparo) return preparo;
    const alvo = await this.diretorio.obter(usuarioId);
    if (!alvo) return falha("UsuarioNaoEncontrado");
    const recusa = recusaDaVinculacao(preparo.vigentes, alvo, papel);
    if (recusa) return falha(recusa);
    return this.gravarVinculos(
      codigo,
      versao,
      { vincular: { usuarioId, papel } },
      {
        autorId: usuario.id,
        operacao: "Vinculação",
        atributos: { usuario: usuarioId, papel },
      },
    );
  }

  /** A1: revoga um vínculo, exceto o de Gestor da obra do gestor responsável (RF-OBR-33). */
  async revogar(
    usuario: UsuarioAutenticado,
    codigo: string,
    vinculoId: string,
    versao: number,
  ): Promise<ResultadoVinculos> {
    const preparo = await this.prepararVinculos(usuario, codigo, versao);
    if ("tipo" in preparo) return preparo;
    const vinculo = preparo.vigentes.find((vigente) => vigente.id === vinculoId);
    if (!vinculo) return falha("Conflito"); // já revogado por outro usuário
    if (eVinculoDoGestorResponsavel(vinculo, preparo.gestorId)) {
      return falha("RevogacaoDoGestorResponsavel");
    }
    return this.gravarVinculos(
      codigo,
      versao,
      { revogar: vinculoId },
      {
        autorId: usuario.id,
        operacao: "Revogação de vínculo",
        atributos: { usuario: vinculo.usuarioId, papel: vinculo.papel },
      },
    );
  }

  /** A2: designa gestor responsável outro usuário com vínculo de Gestor da obra (RF-OBR-34). */
  async designarGestor(
    usuario: UsuarioAutenticado,
    codigo: string,
    novoGestorId: string,
    versao: number,
  ): Promise<ResultadoVinculos> {
    const preparo = await this.prepararVinculos(usuario, codigo, versao);
    if ("tipo" in preparo) return preparo;
    if (!candidatosAGestor(preparo.vigentes, preparo.gestorId).includes(novoGestorId)) {
      return falha("GestorInvalido");
    }
    return this.gravarVinculos(
      codigo,
      versao,
      { designarGestor: novoGestorId },
      {
        autorId: usuario.id,
        operacao: "Designação do gestor responsável",
        atributos: { gestorAnterior: preparo.gestorId, gestorNovo: novoGestorId },
      },
    );
  }

  /**
   * UC-OBR-04 Alterar dados gerais (RF-OBR-03, 04, 17, 20, 26, 40, 41).
   * Desvio declarado: o UC-OBR-04 não tem fluxo detalhado na ERS nem diagrama na P2; segue o
   * roteiro das figuras 13 e 20 (conta ativa → permissão → obra encerrada → versão → gravação).
   */
  async alterarDadosGerais(
    usuario: UsuarioAutenticado,
    codigo: string,
    entrada: unknown,
    versao: number,
  ): Promise<ResultadoDadosGerais> {
    const atual = await this.obras.obterPanorama(codigo);
    if (!atual) return falha("ObraNaoEncontrada");
    const acesso = await this.acesso(usuario, codigo, "escrita");
    if (acesso === "DiretorioIndisponivel") return falha("FalhaAoGravar");
    if (!pode(acesso.usuario, "Alterar dados e situação", acesso.papeis))
      return falha("SemPermissao");
    if (situacaoEncerrada(atual.situacao)) return falha("ObraEncerrada");
    if (atual.versao !== versao) return falha("Conflito");

    const validacao = esquemaCadastroObra.safeParse(entrada);
    if (!validacao.success) return camposInvalidos(validacao.error);
    const dados = validacao.data;
    if (await this.obras.existeAtivaComNome(dados.nome, codigo)) {
      return { tipo: "NomeEmUso", nome: dados.nome };
    }
    if (!(await this.obras.obterProprietario(dados.proprietarioId))) {
      return falha("ProprietarioNaoEncontrado");
    }

    // Uma linha de histórico por campo alterado: campo, valor anterior e valor novo.
    const anteriores: Record<string, string | undefined> = {
      nome: atual.nome,
      tipo: atual.tipo,
      cidade: atual.cidade,
      uf: atual.uf,
      inicioPrevisto: atual.inicioPrevisto,
      terminoPrevisto: atual.terminoPrevisto,
      descricao: atual.descricao,
      ...atual.endereco,
      proprietarioId: atual.proprietario?.id,
    };
    const operacoes = CAMPOS_DADOS_GERAIS.filter(
      ([campo]) => (anteriores[campo] || null) !== (dados[campo] || null), // vazio = sem valor
    ).map(([campo, rotulo]) => ({
      autorId: usuario.id,
      operacao: "Alteração de dados gerais",
      atributos: {
        campo: rotulo,
        valorAnterior: anteriores[campo] || null,
        valorNovo: dados[campo] || null,
      },
    }));
    if (operacoes.length === 0) return falha("SemAlteracao");
    try {
      const gravou = await this.obras.salvarDadosGerais(codigo, versao, dados, operacoes);
      if (gravou === "NomeEmUso") return { tipo: "NomeEmUso", nome: dados.nome };
      return gravou ? { tipo: "DadosAlterados" } : falha("Conflito");
    } catch {
      return falha("FalhaAoGravar");
    }
  }

  /** UC-OBR-04: associa, substitui ou retira o responsável técnico (RF-OBR-09, 18, 41). */
  async definirResponsavelTecnico(
    usuario: UsuarioAutenticado,
    codigo: string,
    profissionalId: string | null,
    versao: number,
  ): Promise<ResultadoDadosGerais> {
    const obra = await this.obras.obterParaAtualizacao(codigo);
    if (!obra) return falha("ObraNaoEncontrada");
    const acesso = await this.acesso(usuario, codigo, "escrita");
    if (acesso === "DiretorioIndisponivel") return falha("FalhaAoGravar");
    if (!pode(acesso.usuario, "Alterar dados e situação", acesso.papeis))
      return falha("SemPermissao");
    if (situacaoEncerrada(obra.situacao)) return falha("ObraEncerrada");
    if (obra.versao !== versao) return falha("Conflito");
    if (profissionalId && !(await this.obras.obterProfissional(profissionalId))) {
      return falha("ProfissionalNaoEncontrado");
    }

    const resultado = obra.definirResponsavelTecnico(profissionalId);
    if (resultado.tipo !== "ResponsavelDefinido") return resultado;
    try {
      const gravou = await this.obras.salvar(obra, {
        autorId: usuario.id,
        operacao: "Alteração de dados gerais",
        // RF-OBR-41: só a referência ao Profissional técnico, sem dados pessoais
        atributos: {
          campo: "Responsável técnico",
          valorAnterior: resultado.anterior,
          valorNovo: resultado.novo,
        },
      });
      return gravou ? { tipo: "DadosAlterados" } : falha("Conflito");
    } catch {
      return falha("FalhaAoGravar");
    }
  }

  /** Pré-condição do UC-OBR-06: obra existente, permissão e, ao alterar, obra não encerrada. */
  private async prepararVinculos(usuario: UsuarioAutenticado, codigo: string, versao?: number) {
    const panorama = await this.obras.obterPanorama(codigo);
    if (!panorama) return falha("ObraNaoEncontrada");
    const acesso = await this.acesso(usuario, codigo, versao === undefined ? "leitura" : "escrita");
    if (acesso === "DiretorioIndisponivel") return falha("FalhaAoGravar");
    if (!pode(acesso.usuario, "Manter vínculos e designar gestor", acesso.papeis)) {
      return falha("SemPermissao");
    }
    if (versao !== undefined && situacaoEncerrada(panorama.situacao)) return falha("ObraEncerrada");
    if (versao !== undefined && versao !== panorama.versao) return falha("Conflito");
    const vigentes = await this.obras.listarVinculos(codigo);
    return { versao: panorama.versao, gestorId: panorama.gestorId, vigentes };
  }

  private async gravarVinculos(
    codigo: string,
    versao: number,
    alteracao: AlteracaoVinculos,
    operacao: OperacaoHistorico,
  ): Promise<ResultadoVinculos> {
    try {
      const gravou = await this.obras.alterarVinculos(codigo, versao, alteracao, operacao);
      return gravou ? { tipo: "VinculosAlterados" } : falha("Conflito");
    } catch {
      return falha("FalhaAoGravar");
    }
  }

  /**
   * RF-OBR-35: o token pode continuar válido depois que a conta é desativada; por isso a conta
   * do autor é conferida no diretório a cada operação. Conta inativa perde perfis e vínculos.
   * Se o diretório não responder, leituras seguem com o token e escritas são recusadas.
   */
  private async acesso(
    usuario: UsuarioAutenticado,
    codigo: string,
    tipo: "leitura" | "escrita",
  ): Promise<{ usuario: UsuarioAutenticado; papeis: PapelObra[] } | "DiretorioIndisponivel"> {
    const ativo = await this.autorAtivo(usuario);
    if (ativo === "indisponivel" && tipo === "escrita") return "DiretorioIndisponivel";
    if (ativo === false) return { usuario: { ...usuario, perfis: [] }, papeis: [] };
    return { usuario, papeis: await this.obras.papeisDoUsuario(codigo, usuario.id) };
  }

  private async autorAtivo(usuario: UsuarioAutenticado): Promise<boolean | "indisponivel"> {
    try {
      return (await this.diretorio.obter(usuario.id))?.ativo ?? false;
    } catch {
      return "indisponivel";
    }
  }

  /** Usuários do diretório por id; se o diretório falhar, a tela mostra os ids. */
  private async obterUsuarios(ids: string[]): Promise<Map<string, UsuarioDiretorio>> {
    try {
      const usuarios = await Promise.all([...new Set(ids)].map((id) => this.diretorio.obter(id)));
      return new Map(
        usuarios.flatMap((encontrado) => (encontrado ? [[encontrado.id, encontrado]] : [])),
      );
    } catch {
      return new Map();
    }
  }
}
