import type { Atividade, Marco } from "../../entity/tipos.ts";
import {
  construirEscalaCronograma,
  posicionarIntervalo,
  posicionarMarco,
  terminoRepresentado,
} from "../../entity/cronograma.ts";
type Escala = ReturnType<typeof construirEscalaCronograma>;
function Intervalo({
  escala,
  inicio,
  termino,
  real = false,
  aberto = false,
}: {
  escala: Escala;
  inicio: string;
  termino: string;
  real?: boolean;
  aberto?: boolean;
}) {
  const p = posicionarIntervalo(escala, inicio, termino);
  return (
    <div className="pex-faixa-barra" aria-hidden="true">
      <span>{real ? "Real" : "Planejado"}</span>
      <div className="pex-trilho">
        {p && (
          <span
            className={`pex-barra ${real ? "pex-barra-real" : "pex-barra-planejada"} ${aberto ? "pex-barra-aberta" : ""}`}
            style={{ left: `${p.inicio}%`, width: `${p.largura}%` }}
          />
        )}
      </div>
    </div>
  );
}
export function CronogramaBarras({
  atividades,
  marcos,
  hoje,
  inicio,
  termino,
  situacoes,
  podeAtualizarIds,
  ocupado,
  aoAbrir,
}: {
  atividades: readonly Atividade[];
  marcos: readonly Marco[];
  hoje: string;
  inicio: string;
  termino: string;
  situacoes: Record<string, string>;
  podeAtualizarIds: readonly string[];
  ocupado: boolean;
  aoAbrir: (id: string) => void;
}) {
  const escala = construirEscalaCronograma(atividades, marcos, hoje, {
    ...(inicio ? { inicio } : {}),
    ...(termino ? { termino } : {}),
  });
  const permitidas = new Set(podeAtualizarIds);
  return (
    <section aria-label="Cronograma em barras">
      <h3>Cronograma em barras</h3>
      <p>
        Período da escala: {escala.inicio} a {escala.termino}. Escala em dias corridos, incluindo
        fins de semana; as regras de duração continuam usando dias úteis.
      </p>
      <p>
        Planejado e Real são faixas separadas. A faixa real em aberto vai até a referência {hoje} e
        não registra um término. O percentual é uma medição informada, não uma estimativa pela
        largura da barra.
      </p>
      <p>
        Marcos vinculados à Atividade seguem seus filtros. Marcos da Obra ou da Etapa permanecem
        conforme Etapa e período selecionados.
      </p>
      <div className="pex-eixo" aria-hidden="true">
        {escala.marcas.map((m, i) => (
          <span
            key={m.data}
            className={
              escala.marcas.length === 1
                ? "pex-marca-unica"
                : i !== 0 && i !== escala.marcas.length - 1
                  ? "pex-marca-intermediaria"
                  : undefined
            }
            style={{
              left: `${escala.marcas.length === 1 ? 50 : i === 0 ? 0 : i === escala.marcas.length - 1 ? 100 : m.posicao}%`,
            }}
          >
            {m.data}
          </span>
        ))}
      </div>
      {atividades.length === 0 && marcos.length === 0 && (
        <p>Nenhuma Atividade ou Marco corresponde aos filtros nesta visualização.</p>
      )}
      <ul className="pex-etapas pex-barras">
        {atividades.map((a) => {
          const fim = terminoRepresentado(a, hoje);
          const p = posicionarIntervalo(escala, a.inicioPlanejado, a.terminoPlanejado);
          const r =
            a.inicioReal && fim ? posicionarIntervalo(escala, a.inicioReal, fim) : undefined;
          return (
            <li
              key={a.id}
              id={`barra-${a.id}`}
              className={a.cancelada ? "pex-item-cancelado" : undefined}
            >
              <h4>
                {a.codigo} — {a.nome}
              </h4>
              <p>
                {situacoes[a.id]} · Progresso:{" "}
                {a.progresso.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}% · Prioridade:{" "}
                {a.prioridade}
              </p>
              <p>
                Planejado: {a.inicioPlanejado} a {a.terminoPlanejado}
              </p>
              <Intervalo escala={escala} inicio={a.inicioPlanejado} termino={a.terminoPlanejado} />
              {a.inicioReal && fim ? (
                <>
                  <p>
                    Real: {a.inicioReal}{" "}
                    {a.terminoReal ? `a ${a.terminoReal}` : `em aberto (referência ${hoje})`}
                    {!a.terminoReal && a.inicioReal > hoje
                      ? ". Início posterior à data de referência."
                      : ""}
                  </p>
                  <Intervalo
                    escala={escala}
                    inicio={a.inicioReal}
                    termino={fim}
                    real
                    aberto={!a.terminoReal}
                  />
                  {!r && <p>O intervalo real não aparece na escala selecionada.</p>}
                </>
              ) : (
                <p>Início real: Não registrado · Término real: Não registrado</p>
              )}
              {a.cancelada && !a.terminoReal && a.inicioReal && (
                <p>Atividade cancelada: a faixa em aberto não indica execução ativa.</p>
              )}
              {(!p || p.cortadoInicio || p.cortadoFim || r?.cortadoInicio || r?.cortadoFim) && (
                <p>
                  O período selecionado pode ocultar parte dos intervalos; consulte as datas
                  completas acima.
                </p>
              )}
              <p>Responsável: {a.responsavelId}</p>
              <button type="button" disabled={ocupado} onClick={() => aoAbrir(a.id)}>
                {permitidas.has(a.id) && !a.cancelada
                  ? "Atualizar progresso"
                  : "Consultar atualizações"}
              </button>
            </li>
          );
        })}
      </ul>
      <h4>Marcos no período</h4>
      {marcos.length === 0 ? (
        <p>Nenhum Marco corresponde aos filtros.</p>
      ) : (
        <ul className="pex-etapas">
          {marcos.map((m) => {
            const posicao = posicionarMarco(escala, m.data);
            return (
              <li
                key={m.id}
                id={`marco-barra-${m.id}`}
                className={m.cancelado ? "pex-item-cancelado" : undefined}
              >
                <p>
                  <strong>Marco: {m.nome}</strong> · {m.data} · {m.natureza} ·{" "}
                  {m.cancelado ? "Cancelado" : "Vigente"}
                </p>
                <div className="pex-faixa-barra" aria-hidden="true">
                  <span>Marco</span>
                  <div className="pex-trilho">
                    {posicao !== undefined && (
                      <span className="pex-marco-simbolo" style={{ left: `${posicao}%` }}>
                        ◆
                      </span>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
