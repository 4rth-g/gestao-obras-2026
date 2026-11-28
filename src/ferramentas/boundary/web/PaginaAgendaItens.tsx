import { useState, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { requisitar } from "../../../web/clienteHttp.ts";
import type { consultarAgendaItens } from "../../control/manter-agenda.ts";
import type { OperacaoAgendaItem } from "../../entity/agenda-item.ts";
type Resultado = Awaited<ReturnType<typeof consultarAgendaItens>>;
async function consultar<T>(url: string) {
  const r = await requisitar(url);
  if (!r.ok) throw new Error("Consulta recusada ou indisponível");
  return r.json() as Promise<T>;
}
const mensagens: Record<string, string> = {
  ConflitoAgenda: "Há reserva, alocação ou bloqueio em conflito no intervalo.",
  OperadorIndisponivel: "Operador inativo ou com conflito de agenda.",
  QualificacoesAusentes:
    "O operador não possui todas as qualificações válidas até o fim do intervalo.",
  ItemInvalido: "Item inativo ou incompatível com a operação.",
  AtividadeInvalida: "Atividade inexistente ou cancelada.",
  SemPermissao: "Seu perfil ou vínculo não permite esta operação.",
  ObraEncerrada: "A obra está encerrada.",
  ChaveReutilizada: "O comando foi reutilizado com dados diferentes.",
};
export function PaginaAgendaItens() {
  const cliente = useQueryClient();
  const comandos = useRef(new Map<string, string>());
  const [bloqueioInicio, setBloqueioInicio] = useState(""),
    [bloqueioFim, setBloqueioFim] = useState("");
  const [natureza, setNatureza] = useState("Manutenção"),
    [motivo, setMotivo] = useState("");
  const [bloqueioChave, setBloqueioChave] = useState(() => crypto.randomUUID());
  const [obra, setObra] = useState(""),
    [item, setItem] = useState(""),
    [atividade, setAtividade] = useState("");
  const [tipo, setTipo] = useState<"Reserva" | "Alocação">("Reserva"),
    [inicio, setInicio] = useState(""),
    [fim, setFim] = useState(""),
    [operador, setOperador] = useState("");
  const [filtroTipo, setFiltroTipo] = useState(""),
    [filtroSituacao, setFiltroSituacao] = useState("");
  const [chave, setChave] = useState(() => crypto.randomUUID()),
    [ocupado, setOcupado] = useState(false),
    [erro, setErro] = useState(""),
    [aviso, setAviso] = useState("");
  const obras = useQuery({
    queryKey: ["obras-agenda-itens"],
    queryFn: () => consultar<{ codigo: string; nome: string }[]>("/api/ferramentas/obras"),
  });
  const base = `/api/ferramentas/obras/${encodeURIComponent(obra)}/agenda`;
  const agenda = useQuery({
    queryKey: ["agenda-itens", obra, item],
    enabled: Boolean(obra),
    queryFn: () => consultar<Resultado>(base + (item ? `?itemId=${encodeURIComponent(item)}` : "")),
  });
  const r = agenda.data?.tipo === "AgendaConsultada" ? agenda.data : undefined;
  const selecionado = r?.itens.find((i) => i.id === item);
  function alterar(setter: (s: string) => void, valor: string) {
    setter(valor);
    setChave(crypto.randomUUID());
  }
  async function enviar() {
    setOcupado(true);
    setErro("");
    setAviso("");
    try {
      const resp = await requisitar(`${base}/${tipo === "Reserva" ? "reservas" : "alocacoes"}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          chaveComando: chave,
          itemId: item,
          atividadeId: atividade,
          inicio,
          fim,
          ...(tipo === "Alocação" ? { operadorId: operador || null } : {}),
        }),
      });
      const dados = (await resp.json()) as {
        tipo: string;
        erros?: Record<string, string>;
        operacao?: { codigo: string };
      };
      if (!resp.ok || dados.tipo !== "Sucesso") {
        setErro(
          mensagens[dados.tipo] ??
            (Object.values(dados.erros ?? {}).join("; ") ||
              "Não foi possível registrar. Confira os dados e tente novamente."),
        );
        return;
      }
      setAviso(`${tipo} ${dados.operacao?.codigo} registrada`);
      setChave(crypto.randomUUID());
      await cliente.invalidateQueries({ queryKey: ["agenda-itens", obra] });
    } catch {
      setErro("Falha de conexão. Os dados foram preservados; tente novamente.");
    } finally {
      setOcupado(false);
    }
  }

  async function enviarMovimento(a: OperacaoAgendaItem, acao: string) {
    const identidade = `${a.id}:${a.versao}:${acao}`;
    const chaveMovimento = comandos.current.get(identidade) ?? crypto.randomUUID();
    comandos.current.set(identidade, chaveMovimento);
    setOcupado(true);
    setErro("");
    setAviso("");
    try {
      const resp = await requisitar(`${base}/${a.id}/${acao}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chaveComando: chaveMovimento, versao: a.versao }),
      });
      const d = (await resp.json()) as { tipo: string };
      if (!resp.ok || d.tipo !== "Sucesso") {
        setErro(mensagens[d.tipo] ?? `Operação recusada: ${d.tipo}`);
        return;
      }
      comandos.current.delete(identidade);
      setAviso("Movimento de maquinário registrado.");
      await cliente.invalidateQueries({ queryKey: ["agenda-itens", obra] });
      await cliente.invalidateQueries({ queryKey: ["panorama", obra] });
    } catch {
      setErro("Falha de conexão. Tente novamente para confirmar o mesmo movimento.");
    } finally {
      setOcupado(false);
    }
  }
  async function enviarBloqueio() {
    setOcupado(true);
    setErro("");
    setAviso("");
    try {
      const resp = await requisitar(`${base}/bloqueios`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          chaveComando: bloqueioChave,
          itemId: item,
          inicio: bloqueioInicio,
          fim: bloqueioFim,
          natureza,
          motivo,
        }),
      });
      const d = (await resp.json()) as { tipo: string; erros?: Record<string, string> };
      if (!resp.ok || d.tipo !== "Sucesso") {
        setErro(
          Object.values(d.erros ?? {}).join("; ") ||
            mensagens[d.tipo] ||
            `Bloqueio recusado: ${d.tipo}`,
        );
        return;
      }
      setAviso("Bloqueio de maquinário registrado.");
      setBloqueioChave(crypto.randomUUID());
      await cliente.invalidateQueries({ queryKey: ["agenda-itens", obra] });
    } catch {
      setErro("Falha de conexão. Os dados foram preservados.");
    } finally {
      setOcupado(false);
    }
  }
  return (
    <section>
      <h1>Agenda de ferramentas e maquinário</h1>
      <label>
        Obra da agenda de maquinário
        <select
          value={obra}
          onChange={(e) => {
            alterar(setObra, e.target.value);
            setItem("");
            setAtividade("");
            setOperador("");
            setErro("");
            setAviso("");
          }}
        >
          <option value="">Selecione</option>
          {obras.data?.map((o) => (
            <option key={o.codigo} value={o.codigo}>
              {o.codigo} — {o.nome}
            </option>
          ))}
        </select>
      </label>
      {(obras.isError || agenda.isError) && (
        <p role="alert">Não foi possível consultar a agenda ou seu acesso foi recusado.</p>
      )}
      {erro && <p role="alert">{erro}</p>}
      {aviso && <p role="status">{aviso}</p>}
      <label>
        Filtrar tipo de maquinário
        <select value={filtroTipo} onChange={(e) => setFiltroTipo(e.target.value)}>
          <option value="">Todos</option>
          <option value="ferramenta">Ferramenta</option>
          <option value="equipamento">Equipamento</option>
        </select>
      </label>
      <label>
        Filtrar situação de maquinário
        <select value={filtroSituacao} onChange={(e) => setFiltroSituacao(e.target.value)}>
          <option value="">Todas</option>
          {["Em manutenção", "Bloqueado", "Retirado", "Alocado", "Reservado", "Disponível"].map(
            (s) => (
              <option key={s}>{s}</option>
            ),
          )}
        </select>
      </label>
      <label>
        Item da agenda
        <select
          value={item}
          onChange={(e) => {
            alterar(setItem, e.target.value);
            setBloqueioChave(crypto.randomUUID());
            setOperador("");
          }}
        >
          <option value="">Selecione</option>
          {r?.itens
            .filter(
              (i) =>
                (!filtroTipo || i.tipo === filtroTipo) &&
                (!filtroSituacao || i.situacao === filtroSituacao),
            )
            .map((i) => (
              <option key={i.id} value={i.id}>
                {i.codigo} — {i.descricao} — {i.situacao}
                {i.ativo ? "" : " (inativo)"}
              </option>
            ))}
        </select>
      </label>
      {r?.podeReservar && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void enviar();
          }}
        >
          <fieldset disabled={ocupado}>
            <legend>Reservar ou alocar item</legend>
            <label>
              Operação da agenda
              <select
                value={tipo}
                onChange={(e) => {
                  setTipo(e.target.value as "Reserva" | "Alocação");
                  setChave(crypto.randomUUID());
                }}
              >
                <option value="Reserva">Reserva</option>
                {r.podeAlocar && <option value="Alocação">Alocação</option>}
              </select>
            </label>
            <label>
              Atividade do maquinário
              <select
                required
                value={atividade}
                onChange={(e) => alterar(setAtividade, e.target.value)}
              >
                <option value="">Selecione</option>
                {r.atividades.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.codigo} — {a.nome}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Início do uso do item
              <input
                required
                type="date"
                value={inicio}
                onChange={(e) => alterar(setInicio, e.target.value)}
              />
            </label>
            <label>
              Fim do uso do item
              <input
                required
                type="date"
                value={fim}
                onChange={(e) => alterar(setFim, e.target.value)}
              />
            </label>
            {tipo === "Alocação" && selecionado?.tipo === "equipamento" && (
              <label>
                Operador do equipamento
                <select value={operador} onChange={(e) => alterar(setOperador, e.target.value)}>
                  <option value="">Sem operador indicado</option>
                  {r.operadores.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nome}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <p>
              Indicar um operador não cria alocação de Pessoa. Essa alocação é registrada em Pessoas
              e Equipes.
            </p>
            <button type="submit" disabled={!item}>
              {tipo === "Reserva" ? "Confirmar reserva do item" : "Confirmar alocação do item"}
            </button>
          </fieldset>
        </form>
      )}
      {r?.podeBloquear && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void enviarBloqueio();
          }}
        >
          <fieldset disabled={ocupado}>
            <legend>Bloquear item selecionado</legend>
            <label>
              Início do bloqueio
              <input
                required
                type="date"
                value={bloqueioInicio}
                onChange={(e) => {
                  setBloqueioInicio(e.target.value);
                  setBloqueioChave(crypto.randomUUID());
                }}
              />
            </label>
            <label>
              Fim do bloqueio
              <input
                required
                type="date"
                value={bloqueioFim}
                onChange={(e) => {
                  setBloqueioFim(e.target.value);
                  setBloqueioChave(crypto.randomUUID());
                }}
              />
            </label>
            <label>
              Natureza do bloqueio
              <select
                value={natureza}
                onChange={(e) => {
                  setNatureza(e.target.value);
                  setBloqueioChave(crypto.randomUUID());
                }}
              >
                <option>Manutenção</option>
                <option>Outro motivo</option>
              </select>
            </label>
            <label>
              Motivo do bloqueio
              <textarea
                required={natureza === "Outro motivo"}
                maxLength={500}
                value={motivo}
                onChange={(e) => {
                  setMotivo(e.target.value);
                  setBloqueioChave(crypto.randomUUID());
                }}
              />
            </label>
            <button type="submit" disabled={!item}>
              Confirmar bloqueio do item
            </button>
          </fieldset>
        </form>
      )}
      <p>
        A retirada ocorre no intervalo alocado. A devolução libera a agenda e registra o custo dos
        dias alocados de item próprio; itens locados seguem a medição do serviço.
      </p>
      <h2>Agenda do item</h2>
      <ul>
        {r?.agenda.map((a) => (
          <li key={a.id}>
            {a.codigo} — {a.tipo} — {a.inicio} a {a.fim} — {a.situacao}
            {r.podeReservar &&
              a.obraCodigo === obra &&
              a.tipo === "Alocação" &&
              a.situacao === "Ativa" &&
              !a.retiradaEm && (
                <button
                  type="button"
                  disabled={ocupado}
                  onClick={() => void enviarMovimento(a, "retirada")}
                >
                  Registrar retirada de {a.codigo}
                </button>
              )}
            {r.podeReservar &&
              a.obraCodigo === obra &&
              a.tipo === "Alocação" &&
              a.situacao === "Ativa" &&
              a.retiradaEm &&
              !a.devolvidaEm && (
                <button
                  type="button"
                  disabled={ocupado}
                  onClick={() => void enviarMovimento(a, "devolucao")}
                >
                  Registrar devolução de {a.codigo}
                </button>
              )}
            {r.podeBloquear && a.tipo === "Bloqueio" && a.situacao === "Ativa" && (
              <button
                type="button"
                disabled={ocupado}
                onClick={() => void enviarMovimento(a, "encerramento-bloqueio")}
              >
                Encerrar bloqueio {a.codigo}
              </button>
            )}
          </li>
        ))}
      </ul>
      <h2>Histórico do item</h2>
      <ul>
        {r?.historico.map((h) => (
          <li key={h.id}>
            {h.instante} — {h.operacao} — autor {h.autorId}
          </li>
        ))}
      </ul>
      <button
        type="button"
        disabled={!obra || agenda.isFetching}
        onClick={() => void agenda.refetch()}
      >
        Atualizar agenda de maquinário
      </button>
    </section>
  );
}
