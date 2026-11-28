import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { requisitar } from "../../../web/clienteHttp.ts";
import type { MaterialCatalogo } from "../../entity/catalogo-material.ts";
type Gestao = {
  materiais: MaterialCatalogo[];
  unidades: string[];
  categorias: string[];
  historico: {
    id: string;
    operacao: string;
    autorId: string;
    instante: string;
    dados: { depois: MaterialCatalogo };
  }[];
};
const mensagens: Record<string, string> = {
  MaterialDuplicado: "Já existe material com essa descrição normalizada e unidade.",
  Conflito: "O material foi alterado por outra pessoa. Atualize o catálogo e reabra a edição.",
  UnidadeEmUso:
    "A unidade de um material já utilizado não pode ser alterada. Cadastre outro material para outra unidade.",
  OpcaoInvalida: "Selecione unidade e categoria cadastradas.",
  SemPermissao: "Seu perfil ou conta atual não permite manter o catálogo.",
};
async function carregar() {
  const r = await requisitar("/api/materiais/catalogo/gestao");
  if (!r.ok) throw new Error("Consulta recusada ou indisponível");
  return r.json() as Promise<Gestao>;
}
export function PaginaCatalogoMaterial() {
  const cliente = useQueryClient(),
    q = useQuery({ queryKey: ["gestao-catalogo-material"], queryFn: carregar });
  const [edicao, setEdicao] = useState<MaterialCatalogo | null>(null),
    [descricao, setDescricao] = useState(""),
    [unidade, setUnidade] = useState(""),
    [categoria, setCategoria] = useState(""),
    [situacao, setSituacao] = useState("Ativa");
  const [novaUnidade, setNovaUnidade] = useState(""),
    [novaCategoria, setNovaCategoria] = useState(""),
    [ocupado, setOcupado] = useState(false),
    [erro, setErro] = useState(""),
    [aviso, setAviso] = useState("");
  async function enviar(caminho: string, metodo: string, dados: unknown) {
    setOcupado(true);
    setErro("");
    setAviso("");
    try {
      const r = await requisitar(`/api/materiais/catalogo${caminho}`, {
        method: metodo,
        headers: { "content-type": "application/json" },
        body: JSON.stringify(dados),
      });
      const d = (await r.json()) as { tipo: string; erros?: Record<string, string> };
      if (!r.ok || d.tipo !== "Sucesso") {
        setErro(
          mensagens[d.tipo] ??
            (Object.values(d.erros ?? {}).join("; ") || "Não foi possível gravar o catálogo."),
        );
        return false;
      }
      await cliente.invalidateQueries({ queryKey: ["gestao-catalogo-material"] });
      await cliente.invalidateQueries({ queryKey: ["materiais-catalogo"] });
      await cliente.invalidateQueries({ queryKey: ["materiais-pedido"] });
      setAviso("Catálogo atualizado.");
      return true;
    } catch {
      setErro("Falha de conexão. Os dados foram preservados; tente novamente.");
      return false;
    } finally {
      setOcupado(false);
    }
  }
  function editar(m: MaterialCatalogo) {
    setEdicao(m);
    setDescricao(m.descricaoPadronizada);
    setUnidade(m.unidadeEstoque);
    setCategoria(m.categoria);
    setSituacao(m.situacao);
    setErro("");
    setAviso("");
  }
  function cancelar() {
    setEdicao(null);
    setDescricao("");
    setSituacao("Ativa");
  }
  return (
    <section>
      <h1>Catálogo de materiais</h1>
      {q.isError && (
        <p role="alert">Não foi possível consultar o catálogo ou seu acesso foi recusado.</p>
      )}
      {erro && <p role="alert">{erro}</p>}
      {aviso && <p role="status">{aviso}</p>}
      {q.data && (
        <>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void enviar(edicao ? `/${edicao.id}` : "", edicao ? "PUT" : "POST", {
                descricaoPadronizada: descricao,
                unidadeEstoque: unidade,
                categoria,
                ...(edicao ? { versao: edicao.versao, situacao } : {}),
              }).then((ok) => {
                if (ok) cancelar();
              });
            }}
          >
            <fieldset disabled={ocupado}>
              <legend>{edicao ? `Alterar ${edicao.codigoInterno}` : "Cadastrar material"}</legend>
              <label>
                Descrição do material
                <input
                  required
                  minLength={3}
                  maxLength={100}
                  value={descricao}
                  onChange={(e) => setDescricao(e.target.value)}
                />
              </label>
              <label>
                Unidade de estoque
                <select required value={unidade} onChange={(e) => setUnidade(e.target.value)}>
                  <option value="">Selecione</option>
                  {q.data.unidades.map((u) => (
                    <option key={u}>{u}</option>
                  ))}
                </select>
              </label>
              <label>
                Categoria do material
                <select required value={categoria} onChange={(e) => setCategoria(e.target.value)}>
                  <option value="">Selecione</option>
                  {q.data.categorias.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
              {edicao && (
                <label>
                  Situação do material
                  <select value={situacao} onChange={(e) => setSituacao(e.target.value)}>
                    <option>Ativa</option>
                    <option>Inativa</option>
                  </select>
                </label>
              )}
              <button type="submit">
                {edicao ? "Salvar alteração do material" : "Cadastrar material"}
              </button>
              {edicao && (
                <button type="button" onClick={cancelar}>
                  Cancelar edição do material
                </button>
              )}
            </fieldset>
          </form>
          <h2>Materiais cadastrados</h2>
          <table>
            <caption>Catálogo da organização</caption>
            <thead>
              <tr>
                <th scope="col">Código</th>
                <th scope="col">Descrição</th>
                <th scope="col">Unidade</th>
                <th scope="col">Categoria</th>
                <th scope="col">Situação</th>
                <th scope="col">Ação</th>
              </tr>
            </thead>
            <tbody>
              {q.data.materiais.map((m) => (
                <tr key={m.id}>
                  <th scope="row">{m.codigoInterno}</th>
                  <td>{m.descricaoPadronizada}</td>
                  <td>{m.unidadeEstoque}</td>
                  <td>{m.categoria}</td>
                  <td>{m.situacao}</td>
                  <td>
                    <button type="button" disabled={ocupado} onClick={() => editar(m)}>
                      Alterar {m.codigoInterno}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <h2>Unidades e categorias da organização</h2>
          <p>
            Cadastre as opções padronizadas que a organização utiliza antes de selecionar no
            material.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void enviar("/unidades", "POST", { valor: novaUnidade }).then((ok) => {
                if (ok) setNovaUnidade("");
              });
            }}
          >
            <fieldset disabled={ocupado}>
              <legend>Nova unidade</legend>
              <label>
                Código da unidade
                <input
                  required
                  maxLength={20}
                  value={novaUnidade}
                  onChange={(e) => setNovaUnidade(e.target.value)}
                />
              </label>
              <button type="submit">Cadastrar unidade de estoque</button>
            </fieldset>
          </form>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void enviar("/categorias", "POST", { valor: novaCategoria }).then((ok) => {
                if (ok) setNovaCategoria("");
              });
            }}
          >
            <fieldset disabled={ocupado}>
              <legend>Nova categoria</legend>
              <label>
                Nome da categoria
                <input
                  required
                  maxLength={60}
                  value={novaCategoria}
                  onChange={(e) => setNovaCategoria(e.target.value)}
                />
              </label>
              <button type="submit">Cadastrar categoria de material</button>
            </fieldset>
          </form>
          <h2>Histórico do catálogo</h2>
          <ul>
            {q.data.historico.map((h) => (
              <li key={h.id}>
                {h.instante} — {h.operacao} — {h.dados.depois.descricaoPadronizada} —{" "}
                {h.dados.depois.unidadeEstoque} — {h.dados.depois.categoria} —{" "}
                {h.dados.depois.situacao} — autor {h.autorId}
              </li>
            ))}
          </ul>
        </>
      )}
      <button type="button" disabled={q.isFetching || ocupado} onClick={() => void q.refetch()}>
        Atualizar catálogo de materiais
      </button>
    </section>
  );
}
