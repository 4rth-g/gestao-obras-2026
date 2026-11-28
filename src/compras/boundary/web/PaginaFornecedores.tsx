//Implementa a tela T-COM-3 completa: cadastro (RF-COM-01), alteração/inativação (UC-COM-03) e consulta do histórico de pedidos do fornecedor com a situação de cada pedido (RF-COM-02).
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { z } from "zod";
import {
  esquemaAlteracaoFornecedor,
  esquemaCadastroFornecedor,
  type DadosAlteracaoFornecedor,
  type DadosCadastroFornecedor,
  type Fornecedor,
} from "../../entity/esquema-fornecedor.ts";
import {
  buscarFornecedores,
  buscarHistoricoPedidos,
  enviarAlteracaoFornecedor,
  enviarCadastroFornecedor,
} from "./cliente-fornecedores.ts";

type EntradaCadastro = z.input<typeof esquemaCadastroFornecedor>;
type EntradaAlteracao = z.input<typeof esquemaAlteracaoFornecedor>;

const formatadorMoeda = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

function formatarCentavos(centavos: number): string {
  return formatadorMoeda.format(centavos / 100);
}

/** Tela T-COM-3: cadastro, alteração e histórico de pedidos de Fornecedores (UC-COM-03). */
export function PaginaFornecedores() {
  const consulta = useQuery({
    queryKey: ["fornecedores"],
    queryFn: buscarFornecedores,
  });
  const clienteQuery = useQueryClient();

  const [aviso, setAviso] = useState<string | null>(null);
  const [emEdicao, setEmEdicao] = useState<Fornecedor | null>(null);
  const [fornecedorHistoricoId, setFornecedorHistoricoId] = useState<string | null>(null);

  const historico = useQuery({
    queryKey: ["fornecedor-pedidos", fornecedorHistoricoId],
    queryFn: () => buscarHistoricoPedidos(fornecedorHistoricoId!),
    enabled: fornecedorHistoricoId !== null,
  });

  const formCadastro = useForm<EntradaCadastro, unknown, DadosCadastroFornecedor>({
    resolver: zodResolver(esquemaCadastroFornecedor),
    defaultValues: { tipoPessoa: "JURIDICA" },
  });

  const formAlteracao = useForm<EntradaAlteracao, unknown, DadosAlteracaoFornecedor>({
    resolver: zodResolver(esquemaAlteracaoFornecedor),
  });

  const cadastro = useMutation({ mutationFn: enviarCadastroFornecedor });
  const alteracao = useMutation({
    mutationFn: ({ id, dados }: { id: string; dados: DadosAlteracaoFornecedor }) =>
      enviarAlteracaoFornecedor(id, dados),
  });

  async function cadastrar(dados: DadosCadastroFornecedor) {
    setAviso(null);
    let r: Awaited<ReturnType<typeof enviarCadastroFornecedor>>;
    try {
      r = await cadastro.mutateAsync(dados);
    } catch {
      setAviso(
        "Não foi possível comunicar com o servidor. Os dados foram mantidos; tente novamente.",
      );
      return;
    }
    switch (r.tipo) {
      case "Sucesso":
        setAviso(`Fornecedor "${r.fornecedor.nome}" cadastrado.`);
        formCadastro.reset({ tipoPessoa: "JURIDICA" });
        await clienteQuery.invalidateQueries({ queryKey: ["fornecedores"] });
        break;
      case "CamposInvalidos":
        for (const [campo, mensagem] of Object.entries(r.erros)) {
          formCadastro.setError(campo as keyof EntradaCadastro, { message: mensagem });
        }
        break;
      case "DocumentoJaCadastrado":
        formCadastro.setError("documento", {
          message: `Já existe um fornecedor cadastrado com o documento ${r.documento}.`,
        });
        break;
      case "SemPermissao":
        setAviso(
          "Seu perfil de acesso não permite cadastrar fornecedores (exige Gestor ou Administrador).",
        );
        break;
      case "FalhaAoGravar":
      case "NaoEncontrado":
        setAviso("Não foi possível gravar o fornecedor. Tente novamente.");
        break;
    }
  }

  function iniciarEdicao(fornecedor: Fornecedor) {
    setAviso(null);
    setEmEdicao(fornecedor);
    formAlteracao.reset({
      nome: fornecedor.nome,
      telefone: fornecedor.telefone ?? "",
      email: fornecedor.email ?? "",
      ativo: fornecedor.ativo,
    });
  }

  async function salvarAlteracao(dados: DadosAlteracaoFornecedor) {
    if (!emEdicao) return;
    setAviso(null);
    let r: Awaited<ReturnType<typeof enviarAlteracaoFornecedor>>;
    try {
      r = await alteracao.mutateAsync({ id: emEdicao.id, dados });
    } catch {
      setAviso(
        "Não foi possível comunicar com o servidor. Os dados foram mantidos; tente novamente.",
      );
      return;
    }
    switch (r.tipo) {
      case "Sucesso":
        setAviso(`Fornecedor "${r.fornecedor.nome}" atualizado.`);
        setEmEdicao(null);
        await clienteQuery.invalidateQueries({ queryKey: ["fornecedores"] });
        break;
      case "CamposInvalidos":
        for (const [campo, mensagem] of Object.entries(r.erros)) {
          formAlteracao.setError(campo as keyof EntradaAlteracao, { message: mensagem });
        }
        break;
      case "SemPermissao":
        setAviso(
          "Seu perfil de acesso não permite alterar fornecedores (exige Gestor ou Administrador).",
        );
        break;
      case "NaoEncontrado":
        setAviso("Fornecedor não encontrado.");
        setEmEdicao(null);
        break;
      case "FalhaAoGravar":
      case "DocumentoJaCadastrado":
        setAviso("Não foi possível atualizar o fornecedor. Tente novamente.");
        break;
    }
  }

  return (
    <section>
      <h1>Fornecedores</h1>

      <h2>Novo fornecedor</h2>
      <form onSubmit={formCadastro.handleSubmit(cadastrar)} noValidate>
        <label>
          Razão social ou nome <input {...formCadastro.register("nome")} />
        </label>
        {formCadastro.formState.errors.nome && (
          <p role="alert">{formCadastro.formState.errors.nome.message}</p>
        )}

        <label>
          Tipo de pessoa{" "}
          <select {...formCadastro.register("tipoPessoa")}>
            <option value="JURIDICA">Pessoa Jurídica (CNPJ)</option>
            <option value="FISICA">Pessoa Física (CPF)</option>
          </select>
        </label>

        <label>
          CPF ou CNPJ <input {...formCadastro.register("documento")} />
        </label>
        {formCadastro.formState.errors.documento && (
          <p role="alert">{formCadastro.formState.errors.documento.message}</p>
        )}

        <label>
          Telefone <input {...formCadastro.register("telefone")} />
        </label>
        {formCadastro.formState.errors.telefone && (
          <p role="alert">{formCadastro.formState.errors.telefone.message}</p>
        )}

        <label>
          E-mail <input type="email" {...formCadastro.register("email")} />
        </label>
        {formCadastro.formState.errors.email && (
          <p role="alert">{formCadastro.formState.errors.email.message}</p>
        )}

        <button type="submit" disabled={formCadastro.formState.isSubmitting}>
          Cadastrar
        </button>
      </form>

      {aviso && <p>{aviso}</p>}

      {emEdicao && (
        <section>
          <h2>Alterar fornecedor ({emEdicao.documento})</h2>
          <form onSubmit={formAlteracao.handleSubmit(salvarAlteracao)} noValidate>
            <label>
              Razão social ou nome <input {...formAlteracao.register("nome")} />
            </label>
            {formAlteracao.formState.errors.nome && (
              <p role="alert">{formAlteracao.formState.errors.nome.message}</p>
            )}

            <label>
              Telefone <input {...formAlteracao.register("telefone")} />
            </label>

            <label>
              E-mail <input type="email" {...formAlteracao.register("email")} />
            </label>
            {formAlteracao.formState.errors.email && (
              <p role="alert">{formAlteracao.formState.errors.email.message}</p>
            )}

            <label>
              <input type="checkbox" {...formAlteracao.register("ativo")} /> Ativo
            </label>

            <button type="submit" disabled={formAlteracao.formState.isSubmitting}>
              Salvar alterações
            </button>
            <button type="button" onClick={() => setEmEdicao(null)}>
              Cancelar
            </button>
          </form>
        </section>
      )}

      <h2>Fornecedores cadastrados</h2>
      {consulta.isPending && <p>Carregando…</p>}
      {consulta.isError && <p role="alert">Não foi possível carregar os fornecedores.</p>}
      {consulta.data && consulta.data.length === 0 && <p>Nenhum fornecedor cadastrado.</p>}
      {consulta.data && consulta.data.length > 0 && (
        <ul>
          {consulta.data.map((f) => (
            <li key={f.id}>
              <strong>{f.nome}</strong> — {f.documento} ({f.ativo ? "Ativo" : "Inativo"}){" "}
              <button type="button" onClick={() => iniciarEdicao(f)}>
                Alterar
              </button>{" "}
              <button type="button" onClick={() => setFornecedorHistoricoId(f.id)}>
                Ver pedidos
              </button>
            </li>
          ))}
        </ul>
      )}

      {fornecedorHistoricoId && (
        <section>
          <h2>Histórico de pedidos</h2>
          {historico.isPending && <p>Carregando pedidos…</p>}
          {historico.isError && (
            <p role="alert">Não foi possível carregar o histórico de pedidos.</p>
          )}
          {historico.data?.tipo === "NaoEncontrado" && (
            <p role="alert">Fornecedor não encontrado.</p>
          )}
          {historico.data?.tipo === "SemPermissao" && (
            <p role="alert">
              Seu perfil de acesso não permite consultar o histórico de pedidos (exige Gestor,
              Administrador ou vínculo ativo de Gestor da obra).
            </p>
          )}
          {historico.data?.tipo === "Sucesso" && (
            <>
              <p>Fornecedor: {historico.data.fornecedor.nome}</p>
              {historico.data.pedidos.length === 0 ? (
                <p>Nenhum pedido registrado para este fornecedor.</p>
              ) : (
                <ul>
                  {historico.data.pedidos.map((p) => (
                    <li key={p.id}>
                      {p.codigo} — Obra {p.obraId} — Situação: {p.situacao} — Emissão:{" "}
                      {p.dataEmissao} — Prazo: {p.prazoEntrega} — Total:{" "}
                      {formatarCentavos(p.valorTotalCentavos)}
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
          <button type="button" onClick={() => setFornecedorHistoricoId(null)}>
            Fechar histórico
          </button>
        </section>
      )}
    </section>
  );
}
