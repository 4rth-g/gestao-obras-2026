import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  esquemaCadastroItemMaquinario,
  type DadosCadastroItemMaquinario,
} from "../../entity/esquema-item-maquinario.ts";
import {
  esquemaAlteracaoItemMaquinario,
  type DadosAlteracaoItemMaquinario,
} from "../../entity/esquema-alteracao-item-maquinario.ts";
import type { ItemResumoMaquinario } from "../../entity/esquema-listagem-itens.ts";

import {
  buscarItens,
  cadastrarItem,
  alterarItem,
  buscarQualificacoes,
  incluirQualificacao,
  removerQualificacao,
  type RespostaOperacaoFER,
} from "./cliente-itens.ts";

const formatoMoeda = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

// Converte entradas vazias ou nulas sem lançar exceções.
function textoOuNull(valor: unknown): string | null {
  return typeof valor === "string" ? valor.trim() || null : null;
}

function diariaOuNull(valor: unknown): number | null {
  if (valor == null || (typeof valor === "string" && valor.trim() === "")) {
    return null;
  }

  return Number(valor);
}

function mensagemErro(r: RespostaOperacaoFER): string {
  switch (r.tipo) {
    case "DadosInvalidos":
      return `Dados inválidos: ${r.campos?.join(", ") ?? "verifique o formulário"}.`;
    case "IdentificacaoEmUso":
      return "Identificação já cadastrada.";
    case "SemPermissao":
      return "Seu usuário não possui permissão para essa operação.";
    case "IntegracaoIndisponivel":
      return "Integração externa ainda indisponível.";
    case "NaoEncontrado":
      return "Item não encontrado.";
    case "NaoEquipamento":
      return "Qualificações só podem ser exigidas de equipamentos.";
    case "QualificacaoInexistente":
      return "A qualificação informada não existe no PES.";
    case "JaExigida":
      return "Essa qualificação já é exigida.";
    case "NaoExigida":
      return "Essa qualificação não está cadastrada.";
    default:
      return "Não foi possível concluir a operação.";
  }
}

const valoresIniciais: DadosCadastroItemMaquinario = {
  descricao: "",
  categoria: "",
  tipo: "ferramenta",
  origem: "proprio",
  identificacao: null,
  diaria: null,
  itemPedidoId: null,
};

// UC-FER-01 — T-FER-1 e T-FER-2.
export function PaginaFerramentas() {
  const clienteQuery = useQueryClient();

  const [tipo, setTipo] = useState<"" | "ferramenta" | "equipamento">("");
  const [categoria, setCategoria] = useState("");
  const [aviso, setAviso] = useState("");

  const [emEdicao, setEmEdicao] = useState<ItemResumoMaquinario | null>(null);

  const [itemQualificacoes, setItemQualificacoes] = useState<ItemResumoMaquinario | null>(null);
  const [novaQualificacao, setNovaQualificacao] = useState("");

  // UC-FER-01 / T-FER-1 — Consultar itens e aplicar filtros.
  const consulta = useQuery({
    queryKey: ["fer-itens", tipo, categoria],
    queryFn: () =>
      buscarItens({
        tipo: tipo || undefined,
        categoria: categoria.trim() || undefined,
      }),
  });

  // UC-FER-01 / RF-FER-02 — Consultar qualificações.
  const qualificacoes = useQuery({
    queryKey: ["fer-qualificacoes", itemQualificacoes?.id],
    queryFn: () => buscarQualificacoes(itemQualificacoes!.id),
    enabled: itemQualificacoes !== null,
  });

  const formCadastro = useForm<DadosCadastroItemMaquinario>({
    resolver: zodResolver(esquemaCadastroItemMaquinario),
    defaultValues: valoresIniciais,
  });

  const formAlteracao = useForm<DadosAlteracaoItemMaquinario>({
    resolver: zodResolver(esquemaAlteracaoItemMaquinario),
  });

  const cadastro = useMutation({
    mutationFn: cadastrarItem,
  });

  const alteracao = useMutation({
    mutationFn: ({ id, dados }: { id: string; dados: DadosAlteracaoItemMaquinario }) =>
      alterarItem(id, dados),
  });

  const incluir = useMutation({
    mutationFn: ({ itemId, qualificacaoId }: { itemId: string; qualificacaoId: string }) =>
      incluirQualificacao(itemId, qualificacaoId),
  });

  const remover = useMutation({
    mutationFn: ({ itemId, qualificacaoId }: { itemId: string; qualificacaoId: string }) =>
      removerQualificacao(itemId, qualificacaoId),
  });

  // Cadastro de ferramentas e equipamentos.
  async function cadastrar(dados: DadosCadastroItemMaquinario) {
    setAviso("");

    try {
      const resultado = await cadastro.mutateAsync(dados);

      if (resultado.tipo !== "Cadastrado") {
        setAviso(mensagemErro(resultado));
        return;
      }

      setAviso(`Item cadastrado: ${resultado.id}.`);
      formCadastro.reset(valoresIniciais);

      await clienteQuery.invalidateQueries({
        queryKey: ["fer-itens"],
      });
    } catch {
      setAviso("Erro de comunicação ao cadastrar.");
    }
  }

  // Preparar formulário de alteração.
  function iniciarEdicao(item: ItemResumoMaquinario) {
    setAviso("");
    setEmEdicao(item);

    formAlteracao.reset({
      descricao: item.descricao,
      categoria: item.categoria,
      identificacao: item.identificacao,
      diaria: item.diariaCentavos === null ? null : item.diariaCentavos / 100,
      ativo: item.ativo,
    });
  }

  // Alterar item existente.
  async function salvarAlteracao(dados: DadosAlteracaoItemMaquinario) {
    if (!emEdicao) return;

    setAviso("");

    try {
      const resultado = await alteracao.mutateAsync({
        id: emEdicao.id,
        dados,
      });

      if (resultado.tipo !== "Alterado") {
        setAviso(mensagemErro(resultado));
        return;
      }

      setAviso("Item atualizado.");
      setEmEdicao(null);

      await clienteQuery.invalidateQueries({
        queryKey: ["fer-itens"],
      });
    } catch {
      setAviso("Erro de comunicação ao alterar.");
    }
  }

  // RF-FER-02 — Incluir qualificação exigida.
  async function adicionarQualificacao() {
    if (!itemQualificacoes || !novaQualificacao.trim()) return;

    setAviso("");

    try {
      const resultado = await incluir.mutateAsync({
        itemId: itemQualificacoes.id,
        qualificacaoId: novaQualificacao.trim(),
      });

      if (resultado.tipo !== "Incluida") {
        setAviso(mensagemErro(resultado));
        return;
      }

      setNovaQualificacao("");
      setAviso("Qualificação incluída.");

      await clienteQuery.invalidateQueries({
        queryKey: ["fer-qualificacoes", itemQualificacoes.id],
      });
    } catch {
      setAviso("Erro de comunicação com o servidor.");
    }
  }

  // RF-FER-02 — Remover qualificação exigida.
  async function excluirQualificacao(qualificacaoId: string) {
    if (!itemQualificacoes) return;

    setAviso("");

    try {
      const resultado = await remover.mutateAsync({
        itemId: itemQualificacoes.id,
        qualificacaoId,
      });

      if (resultado.tipo !== "Removida") {
        setAviso(mensagemErro(resultado));
        return;
      }

      setAviso("Qualificação removida.");

      await clienteQuery.invalidateQueries({
        queryKey: ["fer-qualificacoes", itemQualificacoes.id],
      });
    } catch {
      setAviso("Erro de comunicação com o servidor.");
    }
  }

  // useWatch evita o warning do React Compiler.
  const origem = useWatch({
    control: formCadastro.control,
    name: "origem",
  });

  return (
    <section>
      <h1>Ferramentas e Maquinário</h1>

      {aviso && <p role="status">{aviso}</p>}

      {/* UC-FER-01 / T-FER-1 — Listagem e filtros */}
      <h2>Itens cadastrados</h2>

      <label>
        Tipo
        <select
          value={tipo}
          onChange={(e) => setTipo(e.target.value as "" | "ferramenta" | "equipamento")}
        >
          <option value="">Todos</option>
          <option value="ferramenta">Ferramentas</option>
          <option value="equipamento">Equipamentos</option>
        </select>
      </label>

      <label>
        Categoria
        <input
          value={categoria}
          onChange={(e) => setCategoria(e.target.value)}
          placeholder="Filtrar categoria"
        />
      </label>

      {consulta.isPending && <p>Carregando itens...</p>}

      {consulta.isError && (
        <p role="alert">Não foi possível listar os itens. Verifique suas permissões.</p>
      )}

      {consulta.data?.length === 0 && <p>Nenhum item encontrado.</p>}

      {consulta.data && (
        <ul>
          {consulta.data.map((item) => (
            <li key={item.id}>
              <strong>{item.codigo}</strong> — {item.descricao}
              {" — "}
              {item.tipo} / {item.categoria}
              {" — "}
              {item.origem}
              {" — "}
              {item.ativo ? "Ativo" : "Inativo"}
              {item.identificacao && ` — Identificação: ${item.identificacao}`}
              {item.diariaCentavos !== null &&
                ` — Diária: ${formatoMoeda.format(item.diariaCentavos / 100)}`}{" "}
              <button type="button" onClick={() => iniciarEdicao(item)}>
                Alterar
              </button>
              {item.tipo === "equipamento" && (
                <button
                  type="button"
                  onClick={() => {
                    setItemQualificacoes(item);
                    setNovaQualificacao("");
                  }}
                >
                  Qualificações
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {/* UC-FER-01 / T-FER-2 — Cadastro */}
      <h2>Cadastrar item</h2>

      <form onSubmit={formCadastro.handleSubmit(cadastrar)} noValidate>
        <label>
          Descrição
          <input {...formCadastro.register("descricao")} />
        </label>

        {formCadastro.formState.errors.descricao && (
          <p role="alert">{formCadastro.formState.errors.descricao.message}</p>
        )}

        <label>
          Categoria
          <input {...formCadastro.register("categoria")} />
        </label>

        {formCadastro.formState.errors.categoria && (
          <p role="alert">{formCadastro.formState.errors.categoria.message}</p>
        )}

        <label>
          Tipo
          <select {...formCadastro.register("tipo")}>
            <option value="ferramenta">Ferramenta</option>
            <option value="equipamento">Equipamento</option>
          </select>
        </label>

        <label>
          Origem
          <select
            {...formCadastro.register("origem", {
              onChange: (e) => {
                if (e.target.value === "proprio") {
                  formCadastro.setValue("itemPedidoId", null);
                } else {
                  formCadastro.setValue("diaria", null);
                }
              },
            })}
          >
            <option value="proprio">Próprio</option>
            <option value="locado">Locado</option>
          </select>
        </label>

        <label>
          Identificação
          <input
            {...formCadastro.register("identificacao", {
              setValueAs: textoOuNull,
            })}
          />
        </label>

        {formCadastro.formState.errors.identificacao && (
          <p role="alert">{formCadastro.formState.errors.identificacao.message}</p>
        )}

        {origem === "proprio" && (
          <label>
            Diária (R$)
            <input
              type="number"
              min="0"
              step="0.01"
              {...formCadastro.register("diaria", {
                setValueAs: diariaOuNull,
              })}
            />
          </label>
        )}

        {origem === "locado" && (
          <>
            <label>
              UUID do item de pedido (COM)
              <input
                {...formCadastro.register("itemPedidoId", {
                  setValueAs: textoOuNull,
                })}
              />
            </label>

            <p>O cadastro de locados depende da integração COM.</p>
          </>
        )}

        {formCadastro.formState.errors.diaria && (
          <p role="alert">{formCadastro.formState.errors.diaria.message}</p>
        )}

        {formCadastro.formState.errors.itemPedidoId && (
          <p role="alert">{formCadastro.formState.errors.itemPedidoId.message}</p>
        )}

        <button type="submit" disabled={formCadastro.formState.isSubmitting}>
          Cadastrar
        </button>
      </form>

      {/* UC-FER-01 / T-FER-2 — Alteração */}
      {emEdicao && (
        <section>
          <h2>Alterar {emEdicao.codigo}</h2>

          <p>Tipo e origem permanecem inalterados.</p>

          <form onSubmit={formAlteracao.handleSubmit(salvarAlteracao)} noValidate>
            <label>
              Descrição
              <input {...formAlteracao.register("descricao")} />
            </label>

            <label>
              Categoria
              <input {...formAlteracao.register("categoria")} />
            </label>

            <label>
              Identificação
              <input
                {...formAlteracao.register("identificacao", {
                  setValueAs: textoOuNull,
                })}
              />
            </label>

            {emEdicao.origem === "proprio" && (
              <label>
                Diária (R$)
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  {...formAlteracao.register("diaria", {
                    setValueAs: diariaOuNull,
                  })}
                />
              </label>
            )}

            <label>
              <input type="checkbox" {...formAlteracao.register("ativo")} />
              Ativo
            </label>

            {Object.keys(formAlteracao.formState.errors).length > 0 && (
              <p role="alert">Verifique os dados da alteração.</p>
            )}

            <button type="submit" disabled={formAlteracao.formState.isSubmitting}>
              Salvar alterações
            </button>

            <button type="button" onClick={() => setEmEdicao(null)}>
              Cancelar
            </button>
          </form>
        </section>
      )}

      {/* UC-FER-01 / RF-FER-02 — Qualificações exigidas */}
      {itemQualificacoes && (
        <section>
          <h2>Qualificações — {itemQualificacoes.codigo}</h2>

          {qualificacoes.isPending && <p>Carregando qualificações...</p>}

          {qualificacoes.isError && <p role="alert">Não foi possível consultar qualificações.</p>}

          <ul>
            {qualificacoes.data?.map((q) => (
              <li key={q}>
                {q}{" "}
                <button
                  type="button"
                  disabled={remover.isPending}
                  onClick={() => excluirQualificacao(q)}
                >
                  Remover
                </button>
              </li>
            ))}
          </ul>

          <label>
            Qualificação do PES
            <input value={novaQualificacao} onChange={(e) => setNovaQualificacao(e.target.value)} />
          </label>

          <button
            type="button"
            disabled={incluir.isPending || !novaQualificacao.trim()}
            onClick={adicionarQualificacao}
          >
            Incluir qualificação
          </button>

          <button type="button" onClick={() => setItemQualificacoes(null)}>
            Fechar
          </button>
        </section>
      )}
    </section>
  );
}
