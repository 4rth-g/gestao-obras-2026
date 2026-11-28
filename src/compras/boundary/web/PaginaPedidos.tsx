import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { requisitar } from "../../../web/clienteHttp.ts";
import { CATEGORIAS_PEDIDO, type DadosEmitirPedido, type Pedido } from "../../entity/pedido.ts";
import type { Fornecedor } from "../../entity/esquema-fornecedor.ts";
type Obra = { codigo: string; nome: string };
type Material = { id: string; descricaoPadronizada: string; unidadeEstoque: string };
type Deposito = { id: string; nome: string };
async function consultar<T>(url: string): Promise<T> {
  const r = await requisitar(url);
  if (!r.ok)
    throw new Error("Não foi possível consultar os dados. Verifique seu acesso e tente novamente.");
  return r.json() as Promise<T>;
}
const vazio = () => ({
  tipo: "servico",
  materialId: "",
  descricaoServico: "",
  unidade: "un",
  quantidade: "1",
  precoUnitario: "0",
});
export function PaginaPedidos() {
  const cliente = useQueryClient();
  const [obra, setObra] = useState("");
  const [fornecedor, setFornecedor] = useState("");
  const [categoria, setCategoria] = useState<DadosEmitirPedido["categoria"]>("Materiais");
  const [deposito, setDeposito] = useState("");
  const [prazo, setPrazo] = useState("");
  const [itens, setItens] = useState([vazio()]);
  const [chave, setChave] = useState(() => crypto.randomUUID());
  const [mensagem, setMensagem] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const obras = useQuery({
    queryKey: ["obras-compras"],
    queryFn: () => consultar<Obra[]>("/api/compras/obras"),
  });
  const fornecedores = useQuery({
    queryKey: ["fornecedores-pedido"],
    queryFn: () => consultar<Fornecedor[]>("/api/compras/fornecedores"),
  });
  const materiais = useQuery({
    queryKey: ["materiais-pedido"],
    queryFn: () => consultar<Material[]>("/api/materiais/catalogo"),
  });
  const depositos = useQuery({
    queryKey: ["depositos-pedido", obra],
    enabled: Boolean(obra),
    queryFn: () =>
      consultar<Deposito[]>(`/api/materiais/obras/${encodeURIComponent(obra)}/depositos`),
  });
  const lista = useQuery({
    queryKey: ["pedidos", obra],
    enabled: Boolean(obra),
    queryFn: () =>
      consultar<{ pedidos: Pedido[]; podeOperar: boolean }>(
        `/api/obras/${encodeURIComponent(obra)}/compras/pedidos`,
      ),
  });
  function mudar(i: number, dados: Partial<ReturnType<typeof vazio>>) {
    setItens(itens.map((item, indice) => (indice === i ? { ...item, ...dados } : item)));
    setChave(crypto.randomUUID());
  }
  async function enviar(caminho: string, dados: unknown) {
    setOcupado(true);
    setErro("");
    setMensagem("");
    try {
      const r = await requisitar(
        `/api/obras/${encodeURIComponent(obra)}/compras/pedidos${caminho}`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(dados),
        },
      );
      const resultado = (await r.json()) as {
        tipo: string;
        mensagem?: string;
        erros?: Record<string, string>;
        pedido?: Pedido;
      };
      if (!r.ok || resultado.tipo !== "Sucesso") {
        setErro(
          resultado.mensagem ??
            (Object.values(resultado.erros ?? {}).join("; ") ||
              "Operação recusada. Confira os dados e atualize a lista."),
        );
        return;
      }
      setMensagem(`Pedido ${resultado.pedido?.codigo} — ${resultado.pedido?.situacao}`);
      if (!caminho) {
        setChave(crypto.randomUUID());
        setItens([vazio()]);
      }
      await cliente.invalidateQueries({ queryKey: ["pedidos", obra] });
      await cliente.invalidateQueries({ queryKey: ["panorama", obra] });
      return true;
    } catch {
      setErro("Falha de conexão. Os dados foram preservados; tente novamente.");
    } finally {
      setOcupado(false);
    }
  }
  return (
    <section>
      <h1>Pedidos de compra</h1>
      <label>
        Obra do pedido
        <select
          value={obra}
          onChange={(e) => {
            setObra(e.target.value);
            setDeposito("");
            setChave(crypto.randomUUID());
            setErro("");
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
      </label>
      {(obras.isError ||
        fornecedores.isError ||
        materiais.isError ||
        depositos.isError ||
        lista.isError) && (
        <p role="alert">Não foi possível consultar os dados ou seu acesso foi recusado.</p>
      )}
      {erro && <p role="alert">{erro}</p>}
      {mensagem && <p role="status">{mensagem}</p>}
      {lista.data?.podeOperar && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void enviar("", {
              chaveComando: chave,
              fornecedorId: fornecedor,
              categoria,
              depositoId: deposito || null,
              prazoEntrega: prazo,
              itens: itens.map((i) => ({
                ...(i.tipo === "material"
                  ? { materialId: i.materialId }
                  : { descricaoServico: i.descricaoServico }),
                unidade: i.unidade,
                quantidade: i.quantidade.replace(",", "."),
                precoUnitario: i.precoUnitario.replace(",", "."),
              })),
            });
          }}
        >
          <fieldset disabled={ocupado}>
            <legend>Emitir pedido</legend>
            <label>
              Fornecedor do pedido
              <select
                required
                value={fornecedor}
                onChange={(e) => {
                  setFornecedor(e.target.value);
                  setChave(crypto.randomUUID());
                }}
              >
                <option value="">Selecione</option>
                {fornecedores.data
                  ?.filter((f) => f.ativo)
                  .map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.nome}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Categoria do pedido
              <select
                value={categoria}
                onChange={(e) => {
                  setCategoria(e.target.value as DadosEmitirPedido["categoria"]);
                  setChave(crypto.randomUUID());
                }}
              >
                {CATEGORIAS_PEDIDO.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label>
              Depósito de entrega
              <select
                value={deposito}
                onChange={(e) => {
                  setDeposito(e.target.value);
                  setChave(crypto.randomUUID());
                }}
              >
                <option value="">Sem depósito (somente serviços)</option>
                {depositos.data?.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.nome}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Prazo de entrega
              <input
                type="date"
                required
                value={prazo}
                onChange={(e) => {
                  setPrazo(e.target.value);
                  setChave(crypto.randomUUID());
                }}
              />
            </label>
            {itens.map((item, i) => (
              <fieldset key={i}>
                <legend>Item {i + 1}</legend>
                <label>
                  Tipo do item
                  <select value={item.tipo} onChange={(e) => mudar(i, { tipo: e.target.value })}>
                    <option value="servico">Serviço</option>
                    <option value="material">Material</option>
                  </select>
                </label>
                {item.tipo === "material" ? (
                  <label>
                    Material do pedido
                    <select
                      required
                      value={item.materialId}
                      onChange={(e) =>
                        mudar(i, {
                          materialId: e.target.value,
                          unidade:
                            materiais.data?.find((m) => m.id === e.target.value)?.unidadeEstoque ??
                            "un",
                        })
                      }
                    >
                      <option value="">Selecione</option>
                      {materiais.data?.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.descricaoPadronizada}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <label>
                    Descrição do serviço
                    <input
                      required
                      minLength={3}
                      maxLength={200}
                      value={item.descricaoServico}
                      onChange={(e) => mudar(i, { descricaoServico: e.target.value })}
                    />
                  </label>
                )}
                <label>
                  Unidade do item
                  <input
                    required
                    readOnly={item.tipo === "material"}
                    value={item.unidade}
                    maxLength={20}
                    onChange={(e) => mudar(i, { unidade: e.target.value })}
                  />
                </label>
                <label>
                  Quantidade do item
                  <input
                    required
                    inputMode="decimal"
                    value={item.quantidade}
                    onChange={(e) => mudar(i, { quantidade: e.target.value })}
                  />
                </label>
                <label>
                  Preço unitário (R$)
                  <input
                    required
                    inputMode="decimal"
                    value={item.precoUnitario}
                    onChange={(e) => mudar(i, { precoUnitario: e.target.value })}
                  />
                </label>
                {itens.length > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      setItens(itens.filter((_, indice) => indice !== i));
                      setChave(crypto.randomUUID());
                    }}
                  >
                    Remover item {i + 1}
                  </button>
                )}
              </fieldset>
            ))}
            <button
              type="button"
              disabled={itens.length >= 100}
              onClick={() => {
                setItens([...itens, vazio()]);
                setChave(crypto.randomUUID());
              }}
            >
              Adicionar item
            </button>
            <button type="submit">Emitir pedido pendente</button>
          </fieldset>
        </form>
      )}
      <h2>Pedidos da obra</h2>
      <button type="button" disabled={!obra || ocupado} onClick={() => void lista.refetch()}>
        Atualizar pedidos
      </button>
      <ul>
        {lista.data?.pedidos.map((p) => (
          <li key={p.id}>
            <strong>{p.codigo}</strong> — {p.situacao} —{" "}
            {(p.valorTotalCentavos / 100).toLocaleString("pt-BR", {
              style: "currency",
              currency: "BRL",
            })}{" "}
            — prazo {p.prazoEntrega}
            <ul>
              {p.itens.map((i) => (
                <li key={i.id}>
                  {i.descricaoServico ??
                    materiais.data?.find((m) => m.id === i.materialId)?.descricaoPadronizada ??
                    i.materialId}{" "}
                  — {i.quantidade} {i.unidade} — recebido {i.quantidadeRecebida}
                </li>
              ))}
            </ul>
            {lista.data.podeOperar &&
              ["Aprovado", "Recebido parcialmente"].includes(p.situacao) &&
              p.itens.some((i) => i.materialId) && (
                <FormularioRecebimento
                  key={`${p.id}:${p.versao}`}
                  pedido={p}
                  ocupado={ocupado}
                  enviar={enviar}
                />
              )}
            {p.situacao === "Pendente" && lista.data.podeOperar && (
              <button
                type="button"
                disabled={ocupado}
                onClick={() => void enviar(`/${p.id}/aprovacao`, { versao: p.versao })}
              >
                Aprovar {p.codigo}
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function FormularioRecebimento({
  pedido,
  ocupado,
  enviar,
}: {
  pedido: Pedido;
  ocupado: boolean;
  enviar: (c: string, d: unknown) => Promise<boolean | undefined>;
}) {
  const [quantidades, setQuantidades] = useState<Record<string, string>>({});
  const [chave, setChave] = useState(() => crypto.randomUUID());
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void enviar(`/${pedido.id}/recebimentos`, {
          chaveComando: chave,
          versao: pedido.versao,
          itens: Object.entries(quantidades)
            .filter(([, q]) => q.trim() !== "")
            .map(([itemId, quantidade]) => ({ itemId, quantidade: quantidade.replace(",", ".") })),
        });
      }}
    >
      <fieldset disabled={ocupado}>
        <legend>Receber materiais de {pedido.codigo}</legend>
        {pedido.itens
          .filter((i) => i.materialId)
          .map((i, n) => (
            <label key={i.id}>
              Quantidade recebida do item {n + 1} de {pedido.codigo}
              <input
                inputMode="decimal"
                value={quantidades[i.id] ?? ""}
                onChange={(e) => {
                  setQuantidades({ ...quantidades, [i.id]: e.target.value });
                  setChave(crypto.randomUUID());
                }}
              />
            </label>
          ))}
        <button type="submit">Registrar recebimento de {pedido.codigo}</button>
      </fieldset>
    </form>
  );
}
