import { DecisaoMedicao } from "./DecisaoMedicao.tsx";
import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { requisitar } from "../../../web/clienteHttp.ts";
import { CATEGORIAS_CUSTO_MEDICAO, type Medicao } from "../../entity/medicao.ts";
import "./controle.css";

type Dados = {
  medicoes: Omit<Medicao, "impressao" | "chaveComando">[];
  evidencias: { id: string; medicaoId: string; tipo: string; tamanho: number }[];
  atividades: {
    id: string;
    codigo: string;
    nome: string;
    progresso: number;
    terminoReal?: string;
    cancelada: boolean;
  }[];
  podeSolicitar: boolean;
  podeDecidir: boolean;
  encerrada: boolean;
  pedidosConectados: boolean;
  limiteArquivo: number;
};
type Arquivo = { arquivo: File; chave: string; id?: string; erro?: string };
const vazio = { atividadeId: "", valor: "", categoria: "Serviços", pedidoId: "" };
const mensagens: Record<string, string> = {
  AcessoNegado: "Sem permissão para esta operação na Obra.",
  ObraEncerrada: "Obra encerrada: novas solicitações estão bloqueadas.",
  AtividadeInvalida: "Selecione uma Atividade desta Obra.",
  AtividadeCancelada: "A Atividade está cancelada.",
  ServicoNaoConcluido: "A Atividade deve estar concluída, com 100% e término real.",
  ComprasIndisponivel: "Não foi possível verificar o pedido no módulo Compras.",
  PedidoInvalido: "O pedido deve estar Aprovado, pertencer à Obra e conter item de serviço.",
  EvidenciasInvalidas: "As evidências não puderam ser verificadas. Confira os arquivos enviados.",
  EvidenciaInvalida: "Envie imagem PNG, JPEG, GIF, WebP ou PDF dentro do limite informado.",
  LimiteEvidencias: "O limite é de 20 evidências por solicitação.",
  ChaveReutilizada:
    "Esta confirmação já foi usada com outros dados. Recarregue as medições para conferir.",
  SolicitacaoConfirmada: "A solicitação já foi confirmada. Recarregue as medições para conferir.",
};
async function obter<T>(url: string): Promise<T> {
  const r = await requisitar(url);
  if (!r.ok)
    throw new Error(
      r.status === 403 ? mensagens.AcessoNegado : "Não foi possível consultar os dados.",
    );
  return r.json() as Promise<T>;
}
export function PaginaMedicoes() {
  const cache = useQueryClient();
  const [obra, setObra] = useState("");
  const [form, setForm] = useState(vazio);
  const [chave, setChave] = useState(() => crypto.randomUUID());
  const [arquivos, setArquivos] = useState<Arquivo[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const trava = useRef(false);
  // Após resultado incerto, repetir exatamente o comando anterior antes de editar.
  const [incerto, setIncerto] = useState(false);
  const [erro, setErro] = useState("");
  const [mensagem, setMensagem] = useState("");
  const obras = useQuery({
    queryKey: ["controle", "obras"],
    queryFn: () => obter<{ codigo: string; nome: string }[]>("/api/obras"),
    retry: false,
  });
  const url = `/api/controle/obras/${encodeURIComponent(obra)}/medicoes`;
  const consulta = useQuery({
    queryKey: ["controle", "medicoes", obra],
    queryFn: () => obter<Dados>(url),
    enabled: !!obra,
    retry: false,
  });
  const d = consulta.data;
  function limpar() {
    setForm(vazio);
    setArquivos([]);
    setChave(crypto.randomUUID());
    setIncerto(false);
    setErro("");
  }
  async function enviarArquivos(itens: Arquivo[]) {
    if (trava.current) return;
    trava.current = true;
    setOcupado(true);
    setErro("");
    setMensagem("");
    const novos = [...itens];
    try {
      for (let i = 0; i < novos.length; i++) {
        const item = novos[i]!;
        if (item.id) continue;
        const body = new FormData();
        body.append("chaveComando", item.chave);
        body.append("arquivo", item.arquivo);
        try {
          const r = await requisitar(`${url}/preparacoes/${chave}/evidencias`, {
            method: "POST",
            body,
          });
          const resposta = (await r.json()) as { tipo: string; id?: string };
          if (!r.ok || !resposta.id)
            throw new Error(
              mensagens[resposta.tipo] ||
                (r.status === 413
                  ? "O arquivo excede o limite permitido."
                  : "Falha no envio. Tente novamente."),
            );
          novos[i] = { ...item, id: resposta.id, erro: undefined };
        } catch (e) {
          novos[i] = {
            ...item,
            erro: e instanceof Error ? e.message : "Falha de conexão. Tente novamente.",
          };
        }
        setArquivos([...novos]);
      }
    } finally {
      trava.current = false;
      setOcupado(false);
    }
  }
  function selecionar(lista: FileList | null) {
    if (!lista?.length || trava.current || !d) return;
    if (arquivos.length + lista.length > 20) {
      setErro(mensagens.LimiteEvidencias!);
      return;
    }
    const adicionados = Array.from(lista);
    if (
      adicionados.some(
        (a) =>
          !a.size ||
          a.size > d.limiteArquivo ||
          !["image/png", "image/jpeg", "image/gif", "image/webp", "application/pdf"].includes(
            a.type,
          ),
      )
    ) {
      setErro(mensagens.EvidenciaInvalida!);
      return;
    }
    const novos = [
      ...arquivos,
      ...adicionados.map((arquivo) => ({ arquivo, chave: crypto.randomUUID() })),
    ];
    setArquivos(novos);
    // Inicia o envio na própria seleção, antes da confirmação da solicitação.
    void enviarArquivos(novos);
  }
  async function confirmar() {
    if (trava.current) return;
    if (!arquivos.length || arquivos.some((a) => !a.id)) {
      setErro("Envie ao menos uma evidência e resolva as falhas de envio antes de confirmar.");
      return;
    }
    const valor = form.valor.replace(",", ".");
    if (!/^\d+(\.\d{1,2})?$/.test(valor)) {
      setErro("Informe valor não negativo com até duas casas decimais.");
      return;
    }
    const [inteiro, fracao = ""] = valor.split(".");
    const valorCentavos = Number(inteiro) * 100 + Number(fracao.padEnd(2, "0"));
    if (!Number.isSafeInteger(valorCentavos)) {
      setErro("O valor excede o limite permitido.");
      return;
    }
    trava.current = true;
    setOcupado(true);
    setErro("");
    setMensagem("");
    try {
      const r = await requisitar(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          chaveComando: chave,
          atividadeId: form.atividadeId,
          valorCentavos,
          categoria: form.categoria,
          ...(form.pedidoId ? { pedidoId: form.pedidoId } : {}),
          evidencias: arquivos.map((a) => a.id),
        }),
      });
      const resposta = (await r.json()) as {
        tipo: string;
        codigo?: string;
        campos?: { campo: string; mensagem: string }[];
      };
      if (!r.ok) {
        setIncerto(r.status >= 500 && resposta.tipo !== "ComprasIndisponivel");
        setErro(
          resposta.campos?.map((c) => `${c.campo}: ${c.mensagem}`).join("; ") ||
            mensagens[resposta.tipo] ||
            "Não foi possível confirmar. Os campos foram preservados; tente novamente.",
        );
        return;
      }
      limpar();
      setMensagem(`Medição ${resposta.codigo} enviada para decisão.`);
      await cache.invalidateQueries({ queryKey: ["controle", "medicoes", obra] });
    } catch {
      setIncerto(true);
      setErro(
        "Falha de conexão. Os campos foram preservados. Repita a confirmação para conferir o resultado sem duplicar a medição.",
      );
    } finally {
      trava.current = false;
      setOcupado(false);
    }
  }
  async function baixar(id: string) {
    try {
      const r = await requisitar(`${url}/evidencias/${id}`);
      if (!r.ok) throw new Error();
      const href = URL.createObjectURL(await r.blob());
      const a = document.createElement("a");
      a.href = href;
      a.download = `evidencia-${id}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(href), 1000);
    } catch {
      setErro("Não foi possível obter a evidência com integridade verificada.");
    }
  }
  return (
    <div className="ctl-pagina">
      <h1>Medições de serviço</h1>
      {erro && <p role="alert">{erro}</p>}
      {mensagem && <p role="status">{mensagem}</p>}
      {obras.error && <p role="alert">{obras.error.message}</p>}
      <label htmlFor="med-obra">Obra da medição</label>
      <select
        id="med-obra"
        value={obra}
        disabled={ocupado || incerto}
        onChange={(e) => {
          setObra(e.target.value);
          limpar();
          setMensagem("");
        }}
      >
        <option value="">Selecione</option>
        {obras.data?.map((o) => (
          <option key={o.codigo} value={o.codigo}>
            {o.codigo} — {o.nome}
          </option>
        ))}
      </select>
      {consulta.error && <p role="alert">{consulta.error.message}</p>}
      {consulta.isFetching && obra && <p role="status">Consultando medições…</p>}
      {obra && (
        <button disabled={ocupado} onClick={() => void consulta.refetch()}>
          Recarregar medições
        </button>
      )}
      {d && (
        <>
          {d.encerrada && <p>Obra encerrada: solicitações preservadas para consulta.</p>}
          {d.podeSolicitar && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void confirmar();
              }}
            >
              <fieldset disabled={ocupado || d.encerrada}>
                <legend>Solicitar medição de serviço</legend>
                <fieldset disabled={incerto}>
                  <legend>Dados e evidências do serviço</legend>
                  <label htmlFor="med-atividade">Atividade concluída</label>
                  <select
                    id="med-atividade"
                    required
                    value={form.atividadeId}
                    onChange={(e) => setForm({ ...form, atividadeId: e.target.value })}
                  >
                    <option value="">Selecione</option>
                    {d.atividades
                      .filter((a) => !a.cancelada && a.progresso === 100 && a.terminoReal)
                      .map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.codigo} — {a.nome}
                        </option>
                      ))}
                  </select>
                  <label htmlFor="med-valor">Valor do serviço (R$)</label>
                  <input
                    id="med-valor"
                    inputMode="decimal"
                    required
                    value={form.valor}
                    onChange={(e) => setForm({ ...form, valor: e.target.value })}
                  />
                  <label htmlFor="med-categoria">Categoria de custo</label>
                  <select
                    id="med-categoria"
                    value={form.categoria}
                    onChange={(e) => setForm({ ...form, categoria: e.target.value })}
                  >
                    {CATEGORIAS_CUSTO_MEDICAO.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                  {d.pedidosConectados ? (
                    <>
                      <label htmlFor="med-pedido">Pedido de compra de referência (opcional)</label>
                      <input
                        id="med-pedido"
                        value={form.pedidoId}
                        onChange={(e) => setForm({ ...form, pedidoId: e.target.value })}
                      />
                    </>
                  ) : (
                    <p>
                      A referência a pedido de compra ficará disponível quando a consulta a Compras
                      estiver conectada.
                    </p>
                  )}
                  <label htmlFor="med-arquivos">Evidências do serviço</label>
                  <p id="med-limite">
                    Imagens ou PDF, até {(d.limiteArquivo / 1024 / 1024).toLocaleString("pt-BR")} MB
                    por arquivo. Até 20 arquivos; ao menos um é obrigatório. O envio começa ao
                    selecionar.
                  </p>
                  <input
                    id="med-arquivos"
                    type="file"
                    multiple
                    aria-describedby="med-limite"
                    accept="image/png,image/jpeg,image/gif,image/webp,application/pdf"
                    onChange={(e) => {
                      selecionar(e.target.files);
                      e.target.value = "";
                    }}
                  />
                  <ul aria-label="Evidências selecionadas">
                    {arquivos.map((a) => (
                      <li key={a.chave}>
                        {a.arquivo.name} — {a.id ? "Enviada" : a.erro || "Enviando…"}
                      </li>
                    ))}
                  </ul>
                  {arquivos.some((a) => a.erro) && (
                    <button type="button" onClick={() => void enviarArquivos(arquivos)}>
                      Tentar enviar evidências novamente
                    </button>
                  )}
                </fieldset>
                {incerto && (
                  <p>Repita a confirmação com os mesmos dados para conferir o resultado.</p>
                )}
                <button disabled={!arquivos.length || arquivos.some((a) => !a.id)}>
                  Confirmar solicitação de medição
                </button>
              </fieldset>
            </form>
          )}
          <section aria-label="Medições solicitadas">
            <h2>Medições solicitadas</h2>
            {!d.medicoes.length && <p>Nenhuma medição solicitada nesta Obra.</p>}
            <ul>
              {d.medicoes.map((m) => (
                <li key={m.id}>
                  <h3>
                    {m.codigo} — {m.situacao}
                  </h3>
                  <p>
                    Atividade:{" "}
                    {d.atividades.find((a) => a.id === m.atividadeId)?.nome ?? m.atividadeId} ·
                    Categoria: {m.categoria} · Valor:{" "}
                    {(m.valorCentavos / 100).toLocaleString("pt-BR", {
                      style: "currency",
                      currency: "BRL",
                    })}
                  </p>
                  <p>
                    Solicitante: {m.solicitanteId} · Registro: {m.solicitadaEm}
                  </p>
                  {m.pedidoId && <p>Pedido de referência: {m.pedidoId}</p>}
                  <ul>
                    {d.evidencias
                      .filter((e) => e.medicaoId === m.id)
                      .map((e) => (
                        <li key={e.id}>
                          <button onClick={() => void baixar(e.id)}>
                            Baixar {e.tipo} {e.id}
                          </button>
                        </li>
                      ))}
                  </ul>
                </li>
              ))}
            </ul>
            {d &&
              !d.encerrada &&
              d.medicoes.map((m) => (
                <DecisaoMedicao
                  key={`${obra}:${m.id}:${m.versao}`}
                  obra={obra}
                  medicao={m}
                  podeDecidir={d.podeDecidir}
                  podeComplementar={d.podeSolicitar}
                />
              ))}
          </section>
        </>
      )}
    </div>
  );
}
