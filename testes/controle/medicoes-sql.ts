import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

// O mesmo cenário roda em PostgreSQL e no ensaio PGlite. O segundo não substitui
// testes autenticados ou concorrência no PostgreSQL real.
export interface BancoMedicoes {
  query(sql: string, args?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
}
export async function validarMedicoesSql(db: BancoMedicoes) {
  const autor = randomUUID(),
    etapa = randomUUID(),
    atividade = randomUUID();
  await db.query(
    "INSERT INTO obra(codigo,nome,tipo,cidade,uf,inicio_previsto,termino_previsto) VALUES ('MED-TESTE','Medições SQL','residencial','Aracaju','SE','2026-01-01','2027-12-31'),('MED-OUTRA','Outra','residencial','Aracaju','SE','2026-01-01','2027-12-31')",
  );
  await db.query(
    "INSERT INTO etapa(id,obra_codigo,codigo,nome,nome_normalizado,ordem,peso,inicio_planejado,termino_planejado) VALUES ($1,'MED-TESTE','PEX-ETA-001','Fundação','fundacao',1,1,'2026-01-01','2027-12-31')",
    [etapa],
  );
  await db.query(
    "INSERT INTO atividade(id,obra_codigo,etapa_id,codigo,nome,inicio_planejado,termino_planejado,peso,prioridade,responsavel_id,progresso,inicio_real,termino_real) VALUES ($1,'MED-TESTE',$2,'PEX-ATI-0001','Serviço','2026-01-01','2027-12-31',1,'Normal',$3,100,'2026-01-01','2026-01-02')",
    [atividade, etapa, autor],
  );
  let recusas = 0;
  async function recusar(sql: string, args: unknown[] = [], codigo?: string) {
    await db.query("SAVEPOINT teste_recusa");
    if (codigo) await assert.rejects(() => db.query(sql, args), { code: codigo });
    else await assert.rejects(() => db.query(sql, args));
    await db.query("ROLLBACK TO SAVEPOINT teste_recusa");
    await db.query("RELEASE SAVEPOINT teste_recusa");
    recusas++;
  }
  const id = randomUUID(),
    chave = randomUUID(),
    eid = randomUUID();
  const inserir =
    "INSERT INTO medicao(id,codigo,obra_codigo,atividade_id,valor,categoria,solicitante_id,chave_comando,impressao) VALUES ($1,$2,$3,$4,$5,'Serviços',$6,$7,$8)";
  await db.query(inserir, [
    id,
    "MED-2026-001",
    "MED-TESTE",
    atividade,
    "123.45",
    autor,
    chave,
    "0".repeat(64),
  ]);
  await db.query(
    "INSERT INTO evidencia(id,medicao_id,repositorio,chave,tipo,mime,tamanho,hash,autor_id,chave_comando) VALUES ($1,$2,'evidencias',$3,'Documento','application/pdf',20,$4,$5,$6)",
    [eid, id, `medicoes/${eid}`, "a".repeat(64), autor, randomUUID()],
  );
  await db.query("SET CONSTRAINTS medicao_exige_evidencia IMMEDIATE");
  await db.query("SET CONSTRAINTS medicao_exige_evidencia DEFERRED");
  assert.deepEqual(
    (await db.query("SELECT valor::text,situacao,versao FROM medicao WHERE id=$1", [id])).rows,
    [{ valor: "123.45", situacao: "Aguardando decisão", versao: 1 }],
  );
  // Unicidade de comando/código, vínculo físico à Atividade da mesma Obra e faixa monetária.
  await recusar(inserir, [
    randomUUID(),
    "MED-2026-002",
    "MED-TESTE",
    atividade,
    "1",
    autor,
    chave,
    "0".repeat(64),
  ]);
  await recusar(inserir, [
    randomUUID(),
    "MED-2026-001",
    "MED-TESTE",
    atividade,
    "1",
    autor,
    randomUUID(),
    "0".repeat(64),
  ]);
  await recusar(inserir, [
    randomUUID(),
    "MED-2026-002",
    "MED-OUTRA",
    atividade,
    "1",
    autor,
    randomUUID(),
    "0".repeat(64),
  ]);
  await recusar(inserir, [
    randomUUID(),
    "MED-2026-002",
    "MED-TESTE",
    atividade,
    "-1",
    autor,
    randomUUID(),
    "0".repeat(64),
  ]);
  await recusar(inserir, [
    randomUUID(),
    "MED-2026-002",
    "MED-TESTE",
    atividade,
    "90071992547409.92",
    autor,
    randomUUID(),
    "0".repeat(64),
  ]);
  for (const sql of [
    "UPDATE medicao SET valor=0 WHERE id=$1",
    "DELETE FROM medicao WHERE id=$1",
    "UPDATE medicao SET situacao='Aprovada' WHERE id=$1",
    "UPDATE medicao SET situacao='Inventada',versao=2 WHERE id=$1",
  ])
    await recusar(sql, [id]);
  await recusar("UPDATE evidencia SET hash=$2 WHERE id=$1", [eid, "b".repeat(64)]);
  await recusar("DELETE FROM evidencia WHERE id=$1", [eid]);
  await recusar(
    "INSERT INTO evidencia(id,medicao_id,repositorio,chave,tipo,mime,tamanho,hash,autor_id,chave_comando) VALUES ($1,$2,'evidencias','arquivo-invalido','Documento','application/pdf',20,$3,$4,$5)",
    [randomUUID(), randomUUID(), "a".repeat(64), autor, randomUUID()],
    "23503",
  );
  await recusar(
    "INSERT INTO evidencia(id,medicao_id,residuo_id,repositorio,chave,tipo,mime,tamanho,hash,autor_id,chave_comando) VALUES ($1,$2,$3,'evidencias','arquivo-invalido','Documento','application/pdf',20,$4,$5,$6)",
    [randomUUID(), id, randomUUID(), "a".repeat(64), autor, randomUUID()],
    "23514",
  );
  // Sem evidência, a confirmação falha no fim da transação (simulado via SET CONSTRAINTS).
  await db.query("SAVEPOINT sem_evidencia");
  await db.query(inserir, [
    randomUUID(),
    "MED-2026-002",
    "MED-TESTE",
    atividade,
    "0",
    autor,
    randomUUID(),
    "0".repeat(64),
  ]);
  await assert.rejects(
    () => db.query("SET CONSTRAINTS medicao_exige_evidencia IMMEDIATE"),
    /exige evidência/,
  );
  await db.query("ROLLBACK TO SAVEPOINT sem_evidencia");
  recusas++;
  // Preparação não cria medição, é única e imutável.
  const preparado = randomUUID(),
    comandoArquivo = randomUUID();
  const upload =
    "INSERT INTO arquivo_medicao_preparado(id,preparacao_id,obra_codigo,autor_id,chave_comando,repositorio,chave,tipo,mime,tamanho,hash) VALUES ($1,$2,'MED-TESTE',$3,$4,'evidencias',$5,'Documento','application/pdf',20,$6)";
  await db.query(upload, [
    preparado,
    randomUUID(),
    autor,
    comandoArquivo,
    `medicoes/${preparado}`,
    "a".repeat(64),
  ]);
  await recusar(upload, [
    randomUUID(),
    randomUUID(),
    autor,
    comandoArquivo,
    "outra-chave",
    "a".repeat(64),
  ]);
  await recusar("UPDATE arquivo_medicao_preparado SET autor_id=$2 WHERE id=$1", [
    preparado,
    randomUUID(),
  ]);
  assert.equal(
    (await db.query("SELECT count(*)::int AS n FROM medicao WHERE obra_codigo='MED-TESTE'"))
      .rows[0]!.n,
    1,
  );
  return { recusas, medicao: id };
}
