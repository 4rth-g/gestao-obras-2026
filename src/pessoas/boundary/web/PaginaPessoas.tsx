import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { requisitar } from "../../../web/clienteHttp.ts";
import type { Catalogo, Pessoa, Equipe, ComandoCadastro } from "../../entity/cadastros.ts";
import "./pessoas.css";
const vazio = {
  nome: "",
  cpf: "",
  funcaoId: "",
  diaria: "0.00",
  ativo: true,
  qualificacoes: [] as { tipo: string; validade: string }[],
};
const equipeVazia = { nome: "", liderId: "", membros: [] as string[], ativo: true };
const mensagens: Record<string, string> = {
  CpfDuplicado: "CPF já cadastrado.",
  FuncaoDuplicada: "Função já cadastrada.",
  CamposInvalidos: "Confira os campos, o CPF e os membros/líder da Equipe.",
  FuncaoInvalida: "Selecione uma função ativa.",
  MembroInvalido: "Um dos membros não está disponível.",
  Conflito: "Cadastro alterado por outra pessoa. Recarregue os dados antes de salvar novamente.",
  AcessoNegado: "Seu perfil não permite consultar ou manter Pessoas e Equipes.",
  NaoEncontrado: "Cadastro não encontrado.",
  FalhaAoGravar: "Não foi possível gravar. Os campos foram preservados.",
};
export function PaginaPessoas() {
  const cache = useQueryClient();
  const [pessoa, setPessoa] = useState(vazio);
  const [pessoaEditada, setPessoaEditada] = useState<Pessoa>();
  const [equipe, setEquipe] = useState(equipeVazia);
  const [equipeEditada, setEquipeEditada] = useState<Equipe>();
  const [funcao, setFuncao] = useState("");
  const [busca, setBusca] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [mensagem, setMensagem] = useState("");
  const [erro, setErro] = useState("");
  const consulta = useQuery({
    queryKey: ["pessoas", "cadastros"],
    retry: false,
    queryFn: async () => {
      const r = await requisitar("/api/pessoas");
      if (!r.ok)
        throw new Error(
          r.status === 403 ? mensagens.AcessoNegado : "Não foi possível consultar os cadastros.",
        );
      return ((await r.json()) as { catalogo: Catalogo }).catalogo;
    },
  });
  async function salvar(c: ComandoCadastro) {
    if (ocupado) return false;
    setOcupado(true);
    setErro("");
    setMensagem("");
    try {
      const r = await requisitar(`/api/pessoas/${c.tipo}${c.id ? `/${c.id}` : ""}`, {
        method: c.id ? "PUT" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ dados: c.dados, ...(c.versao ? { versao: c.versao } : {}) }),
      });
      const resultado = (await r.json()) as { tipo: string };
      if (!r.ok || resultado.tipo !== "Salvo") {
        setErro(
          mensagens[resultado.tipo] ?? "Não foi possível salvar. Os campos foram preservados.",
        );
        return false;
      }
      setMensagem("Cadastro salvo.");
      await cache.invalidateQueries({ queryKey: ["pessoas", "cadastros"] });
      return true;
    } catch {
      setErro(
        "Falha de conexão. Os campos foram preservados; consulte a lista antes de repetir um cadastro.",
      );
      return false;
    } finally {
      setOcupado(false);
    }
  }
  function editarPessoa(p: Pessoa) {
    if (pessoaEditada && !window.confirm("Descartar os campos e abrir este cadastro?")) return;
    setPessoaEditada(p);
    setPessoa({
      nome: p.nome,
      cpf: p.cpf,
      funcaoId: p.funcaoId,
      diaria: `${Math.floor(p.diariaCentavos / 100)}.${String(p.diariaCentavos % 100).padStart(2, "0")}`,
      ativo: p.ativo,
      qualificacoes: p.qualificacoes.map((q) => ({ tipo: q.tipo, validade: q.validade ?? "" })),
    });
  }
  function editarEquipe(e: Equipe) {
    if (equipeEditada && !window.confirm("Descartar os campos e abrir esta Equipe?")) return;
    setEquipeEditada(e);
    setEquipe({ nome: e.nome, liderId: e.liderId, membros: [...e.membros], ativo: e.ativo });
  }
  if (consulta.isPending) return <p role="status">Carregando Pessoas e Equipes…</p>;
  if (consulta.error)
    return (
      <div>
        <p role="alert">{consulta.error.message}</p>
        <button onClick={() => void consulta.refetch()}>Tentar novamente</button>
      </div>
    );
  const c = consulta.data!;
  return (
    <div className="pes-pagina">
      <h1>Pessoas e Equipes</h1>
      {mensagem && <p role="status">{mensagem}</p>}
      {erro && <p role="alert">{erro}</p>}
      <section aria-label="Funções">
        <h2>Funções da organização</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void salvar({ tipo: "funcao", dados: { nome: funcao, ativo: true } }).then((ok) => {
              if (ok) setFuncao("");
            });
          }}
        >
          <fieldset disabled={ocupado}>
            <legend>Nova função</legend>
            <label htmlFor="pes-funcao-nome">Nome da função</label>
            <input
              id="pes-funcao-nome"
              value={funcao}
              minLength={3}
              maxLength={100}
              required
              onChange={(e) => setFuncao(e.target.value)}
            />
            <button>Adicionar função</button>
          </fieldset>
        </form>
        <ul>
          {c.funcoes.map((f) => (
            <li key={f.id}>
              {f.nome} — {f.ativo ? "Ativa" : "Inativa"}{" "}
              <button
                disabled={ocupado}
                onClick={() =>
                  void salvar({
                    tipo: "funcao",
                    id: f.id,
                    versao: f.versao,
                    dados: { nome: f.nome, ativo: !f.ativo },
                  })
                }
              >
                {f.ativo ? "Inativar" : "Reativar"} função {f.nome}
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section aria-label="Cadastro de Pessoa">
        <h2>{pessoaEditada ? "Alterar Pessoa" : "Cadastrar Pessoa"}</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const valor = pessoa.diaria.replace(",", ".");
            if (!/^\d+(\.\d{1,2})?$/.test(valor)) {
              setErro("Informe valor diário não negativo, com até duas casas decimais.");
              return;
            }
            const [inteiro, fracao = ""] = valor.split(".");
            const diariaCentavos = Number(inteiro) * 100 + Number(fracao.padEnd(2, "0"));
            void salvar({
              tipo: "pessoa",
              ...(pessoaEditada ? { id: pessoaEditada.id, versao: pessoaEditada.versao } : {}),
              dados: {
                ...pessoa,
                diaria: undefined,
                diariaCentavos,
                qualificacoes: pessoa.qualificacoes.map((q) => ({
                  tipo: q.tipo,
                  validade: q.validade || null,
                })),
              },
            }).then((ok) => {
              if (ok) {
                setPessoa(vazio);
                setPessoaEditada(undefined);
              }
            });
          }}
        >
          <fieldset disabled={ocupado}>
            <legend>Dados da Pessoa</legend>
            <label htmlFor="pes-nome">Nome da Pessoa</label>
            <input
              id="pes-nome"
              required
              minLength={3}
              maxLength={150}
              value={pessoa.nome}
              onChange={(e) => setPessoa({ ...pessoa, nome: e.target.value })}
            />
            <label htmlFor="pes-cpf">CPF</label>
            <input
              id="pes-cpf"
              required
              inputMode="numeric"
              value={pessoa.cpf}
              onChange={(e) => setPessoa({ ...pessoa, cpf: e.target.value })}
            />
            <label htmlFor="pes-funcao">Função</label>
            <select
              id="pes-funcao"
              required
              value={pessoa.funcaoId}
              onChange={(e) => setPessoa({ ...pessoa, funcaoId: e.target.value })}
            >
              <option value="">Selecione</option>
              {c.funcoes
                .filter((f) => f.ativo || f.id === pessoa.funcaoId)
                .map((f) => (
                  <option value={f.id} key={f.id}>
                    {f.nome}
                    {!f.ativo ? " (Inativa)" : ""}
                  </option>
                ))}
            </select>
            <label htmlFor="pes-diaria">Valor diário de referência (R$)</label>
            <input
              id="pes-diaria"
              required
              inputMode="decimal"
              value={pessoa.diaria}
              onChange={(e) => setPessoa({ ...pessoa, diaria: e.target.value })}
            />
            {pessoaEditada && (
              <label>
                <input
                  type="checkbox"
                  checked={pessoa.ativo}
                  onChange={(e) => setPessoa({ ...pessoa, ativo: e.target.checked })}
                />
                Pessoa ativa
              </label>
            )}
            <h3>Qualificações</h3>
            {pessoa.qualificacoes.map((q, i) => (
              <fieldset key={i}>
                <legend>Qualificação {i + 1}</legend>
                <label htmlFor={`pes-qual-${i}`}>Nome da qualificação {i + 1}</label>
                <input
                  id={`pes-qual-${i}`}
                  required
                  maxLength={100}
                  value={q.tipo}
                  onChange={(e) =>
                    setPessoa({
                      ...pessoa,
                      qualificacoes: pessoa.qualificacoes.map((v, n) =>
                        n === i ? { ...v, tipo: e.target.value } : v,
                      ),
                    })
                  }
                />
                <label htmlFor={`pes-valid-${i}`}>Validade da qualificação {i + 1}</label>
                <input
                  id={`pes-valid-${i}`}
                  type="date"
                  min="0001-01-01"
                  max="9999-12-31"
                  value={q.validade}
                  onChange={(e) =>
                    setPessoa({
                      ...pessoa,
                      qualificacoes: pessoa.qualificacoes.map((v, n) =>
                        n === i ? { ...v, validade: e.target.value } : v,
                      ),
                    })
                  }
                />
                <button
                  type="button"
                  onClick={() =>
                    setPessoa({
                      ...pessoa,
                      qualificacoes: pessoa.qualificacoes.filter((_, n) => n !== i),
                    })
                  }
                >
                  Remover qualificação {i + 1}
                </button>
              </fieldset>
            ))}
            <button
              type="button"
              onClick={() =>
                setPessoa({
                  ...pessoa,
                  qualificacoes: [...pessoa.qualificacoes, { tipo: "", validade: "" }],
                })
              }
            >
              Adicionar qualificação
            </button>
            <button>Salvar Pessoa</button>
            {pessoaEditada && (
              <>
                <button
                  type="button"
                  onClick={async () => {
                    const atual = (await consulta.refetch()).data?.pessoas.find(
                      (p) => p.id === pessoaEditada.id,
                    );
                    if (atual) editarPessoa(atual);
                  }}
                >
                  Recarregar Pessoa
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm("Descartar os campos da Pessoa?")) {
                      setPessoaEditada(undefined);
                      setPessoa(vazio);
                    }
                  }}
                >
                  Cancelar edição da Pessoa
                </button>
              </>
            )}
          </fieldset>
        </form>
      </section>
      <section aria-label="Lista de Pessoas">
        <h2>Pessoas cadastradas</h2>
        <label htmlFor="pes-busca">Buscar Pessoa por nome ou CPF</label>
        <input id="pes-busca" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <ul>
          {c.pessoas
            .filter((p) =>
              `${p.nome} ${p.cpf}`
                .toLocaleLowerCase("pt-BR")
                .includes(busca.toLocaleLowerCase("pt-BR")),
            )
            .map((p) => (
              <li key={p.id}>
                <strong>{p.nome}</strong> — {p.cpf} — {p.ativo ? "Ativa" : "Inativa"} —{" "}
                {c.funcoes.find((f) => f.id === p.funcaoId)?.nome} —{" "}
                {(p.diariaCentavos / 100).toLocaleString("pt-BR", {
                  style: "currency",
                  currency: "BRL",
                })}
                <button disabled={ocupado} onClick={() => editarPessoa(p)}>
                  Editar Pessoa {p.nome}
                </button>
                <ul>
                  {p.qualificacoes.map((q) => (
                    <li key={q.tipo}>
                      {q.tipo} — {q.validade ?? "Sem validade"}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
        </ul>
      </section>
      <section aria-label="Cadastro de Equipe">
        <h2>{equipeEditada ? "Alterar Equipe" : "Cadastrar Equipe"}</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void salvar({
              tipo: "equipe",
              ...(equipeEditada ? { id: equipeEditada.id, versao: equipeEditada.versao } : {}),
              dados: equipe,
            }).then((ok) => {
              if (ok) {
                setEquipe(equipeVazia);
                setEquipeEditada(undefined);
              }
            });
          }}
        >
          <fieldset disabled={ocupado}>
            <legend>Dados da Equipe</legend>
            <label htmlFor="pes-equipe">Nome da Equipe</label>
            <input
              id="pes-equipe"
              required
              minLength={3}
              maxLength={100}
              value={equipe.nome}
              onChange={(e) => setEquipe({ ...equipe, nome: e.target.value })}
            />
            <fieldset>
              <legend>Membros da Equipe</legend>
              {c.pessoas.map((p) => (
                <label key={p.id}>
                  <input
                    type="checkbox"
                    checked={equipe.membros.includes(p.id)}
                    onChange={(e) =>
                      setEquipe({
                        ...equipe,
                        membros: e.target.checked
                          ? [...equipe.membros, p.id]
                          : equipe.membros.filter((id) => id !== p.id),
                        liderId: !e.target.checked && equipe.liderId === p.id ? "" : equipe.liderId,
                      })
                    }
                  />
                  {p.nome}
                  {!p.ativo ? " (Inativa)" : ""}
                </label>
              ))}
            </fieldset>
            <label htmlFor="pes-lider">Líder da Equipe</label>
            <select
              id="pes-lider"
              required
              value={equipe.liderId}
              onChange={(e) => setEquipe({ ...equipe, liderId: e.target.value })}
            >
              <option value="">Selecione um membro</option>
              {c.pessoas
                .filter((p) => equipe.membros.includes(p.id))
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nome}
                  </option>
                ))}
            </select>
            <label>
              <input
                type="checkbox"
                checked={equipe.ativo}
                onChange={(e) => setEquipe({ ...equipe, ativo: e.target.checked })}
              />
              Equipe ativa
            </label>
            <button>Salvar Equipe</button>
            {equipeEditada && (
              <>
                <button
                  type="button"
                  onClick={async () => {
                    const atual = (await consulta.refetch()).data?.equipes.find(
                      (e) => e.id === equipeEditada.id,
                    );
                    if (atual) editarEquipe(atual);
                  }}
                >
                  Recarregar Equipe
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm("Descartar os campos da Equipe?")) {
                      setEquipeEditada(undefined);
                      setEquipe(equipeVazia);
                    }
                  }}
                >
                  Cancelar edição da Equipe
                </button>
              </>
            )}
          </fieldset>
        </form>
      </section>
      <section aria-label="Lista de Equipes">
        <h2>Equipes cadastradas</h2>
        <ul>
          {c.equipes.map((e) => (
            <li key={e.id}>
              <strong>{e.nome}</strong> — {e.ativo ? "Ativa" : "Inativa"} — Líder:{" "}
              {c.pessoas.find((p) => p.id === e.liderId)?.nome ?? "Pessoa indisponível"}
              <button disabled={ocupado} onClick={() => editarEquipe(e)}>
                Editar Equipe {e.nome}
              </button>
              <ul>
                {e.historico.map((m, i) => (
                  <li key={i}>
                    {c.pessoas.find((p) => p.id === m.pessoaId)?.nome ?? "Pessoa indisponível"} —
                    Entrada: {m.inicio} — Saída: {m.fim ?? "Membro atual"}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
