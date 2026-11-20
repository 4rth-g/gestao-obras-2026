import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { it } from "node:test";

const url = process.env.PLANEJAMENTO_TEST_DATABASE_URL;
it(
  "PostgreSQL: migration, unicidade, sequência, rollback e histórico imutável",
  { skip: !url },
  async () => {
    const { Client } = await import("pg");
    const cliente = new Client({ connectionString: url });
    await cliente.connect();
    try {
      await cliente.query("BEGIN");
      const esquema = `pex_teste_${crypto.randomUUID().replaceAll("-", "")}`;
      await cliente.query(`CREATE SCHEMA "${esquema}"`);
      await cliente.query(`SET LOCAL search_path TO "${esquema}"`);
      for (const caminho of [
        "../../prisma/migrations/20261119173537_inicial/migration.sql",
        "../../prisma/migrations/20261120000000_cadastro_etapas/migration.sql",
        "../../prisma/migrations/20261120010000_cadastro_atividades/migration.sql",
        "../../prisma/migrations/20261120020000_manutencao_estrutura/migration.sql",
        "../../prisma/migrations/20261120030000_marcos/migration.sql",
        "../../prisma/migrations/20261120040000_dependencias/migration.sql",
        "../../prisma/migrations/20261120050000_linhas_base/migration.sql",
        "../../prisma/migrations/20261120060000_execucao_progresso/migration.sql",
        "../../prisma/migrations/20261120070000_integracao_planejamento/migration.sql",
        "../../prisma/migrations/20261120080000_consulta_historico/migration.sql",
      ]) {
        await cliente.query(await readFile(new URL(caminho, import.meta.url), "utf8"));
      }
      await cliente.query(
        "INSERT INTO obra(codigo,nome,tipo,cidade,uf,inicio_previsto,termino_previsto) VALUES ('OBR-00001','Obra teste','residencial','Aracaju','SE','2026-11-01','2026-12-31')",
      );
      const inserir =
        "INSERT INTO etapa(id,obra_codigo,codigo,nome,nome_normalizado,ordem,peso,inicio_planejado,termino_planejado) VALUES ($1,'OBR-00001',$2,'Fundação','fundacao',1,1,'2026-11-02','2026-11-30')";
      await cliente.query(inserir, [crypto.randomUUID(), "PEX-ETA-001"]);
      await cliente.query("SAVEPOINT duplicata");
      await assert.rejects(cliente.query(inserir, [crypto.randomUUID(), "PEX-ETA-002"]), {
        code: "23505",
      });
      await cliente.query("ROLLBACK TO SAVEPOINT duplicata");
      const historico = crypto.randomUUID();
      await cliente.query(
        "INSERT INTO historico_plano(id,obra_codigo,autor_id,instante,acao,dados) VALUES ($1,'OBR-00001',$2,now(),'Etapa cadastrada','{}')",
        [historico, crypto.randomUUID()],
      );
      for (const sql of [
        "UPDATE historico_plano SET acao = 'alterado'",
        "DELETE FROM historico_plano",
        "TRUNCATE historico_plano",
      ]) {
        await cliente.query("SAVEPOINT protecao");
        await assert.rejects(cliente.query(sql), /somente inclusão/);
        await cliente.query("ROLLBACK TO SAVEPOINT protecao");
      }
      await cliente.query("SAVEPOINT gravacao");
      await cliente.query("INSERT INTO sequencia_etapa(obra_codigo,ultimo) VALUES ('OBR-00001',1)");
      await cliente.query(
        "UPDATE sequencia_etapa SET ultimo = ultimo + 1 WHERE obra_codigo = 'OBR-00001'",
      );
      await cliente.query("DELETE FROM etapa");
      await cliente.query("ROLLBACK TO SAVEPOINT gravacao");
      assert.equal((await cliente.query("SELECT * FROM sequencia_etapa")).rowCount, 0);
      assert.equal((await cliente.query("SELECT * FROM etapa")).rowCount, 1);
      assert.equal((await cliente.query("SELECT * FROM historico_plano")).rowCount, 1);
      const etapaId = (await cliente.query("SELECT id FROM etapa LIMIT 1")).rows[0].id;
      const atividadeSql =
        "INSERT INTO atividade(id,obra_codigo,etapa_id,codigo,nome,inicio_planejado,termino_planejado,peso,prioridade,responsavel_id) VALUES ($1,$2,$3,'PEX-ATI-0001','Escavação','2026-11-02','2026-11-06',1,'Normal',$4)";
      await cliente.query(atividadeSql, [
        crypto.randomUUID(),
        "OBR-00001",
        etapaId,
        crypto.randomUUID(),
      ]);
      await cliente.query("SAVEPOINT etapa_referenciada");
      await assert.rejects(cliente.query("DELETE FROM etapa"), { code: "23503" });
      await cliente.query("ROLLBACK TO SAVEPOINT etapa_referenciada");
      await cliente.query(
        "INSERT INTO obra(codigo,nome,tipo,cidade,uf,inicio_previsto,termino_previsto) VALUES ('OUTRA','Outra Obra','residencial','Aracaju','SE','2026-11-01','2026-12-31')",
      );
      await cliente.query("SAVEPOINT obra_divergente");
      await assert.rejects(
        cliente.query(atividadeSql, [crypto.randomUUID(), "OUTRA", etapaId, crypto.randomUUID()]),
        { code: "23503" },
      );
      await cliente.query("ROLLBACK TO SAVEPOINT obra_divergente");
      assert.equal(
        (
          await cliente.query(
            "UPDATE etapa SET nome='Revisada', versao=versao+1 WHERE id=$1 AND versao=1 RETURNING versao",
            [etapaId],
          )
        ).rows[0].versao,
        2,
      );
      assert.equal(
        (
          await cliente.query(
            "UPDATE etapa SET nome='Valor antigo', versao=versao+1 WHERE id=$1 AND versao=1",
            [etapaId],
          )
        ).rowCount,
        0,
      );
      await cliente.query("SAVEPOINT edicao_com_historico");
      await cliente.query(
        "UPDATE etapa SET nome='Não deve persistir', versao=versao+1 WHERE id=$1",
        [etapaId],
      );
      await assert.rejects(
        cliente.query(
          "INSERT INTO historico_plano(id,obra_codigo,autor_id,instante,acao,dados) VALUES ($1,'OBR-00001',$2,now(),'Falha simulada','{}')",
          [historico, crypto.randomUUID()],
        ),
        { code: "23505" },
      );
      await cliente.query("ROLLBACK TO SAVEPOINT edicao_com_historico");
      assert.deepEqual(
        (await cliente.query("SELECT nome,versao FROM etapa WHERE id=$1", [etapaId])).rows[0],
        { nome: "Revisada", versao: 2 },
      );
      await cliente.query(
        "UPDATE atividade SET cancelada=true, motivo_cancelamento='Cancelamento de teste SQL'",
      );
      await cliente.query("SAVEPOINT etapa_com_cancelada");
      await assert.rejects(cliente.query("DELETE FROM etapa WHERE id=$1", [etapaId]), {
        code: "23503",
      });
      await cliente.query("ROLLBACK TO SAVEPOINT etapa_com_cancelada");
      const marcoId = crypto.randomUUID();
      await cliente.query(
        "INSERT INTO marco(id,obra_codigo,nome,data,natureza,etapa_id) VALUES ($1,'OBR-00001','Entrega de teste','2026-11-07','Entrega',$2)",
        [marcoId, etapaId],
      );
      await cliente.query("SAVEPOINT marco_vinculo_exclusivo");
      await assert.rejects(
        cliente.query(
          "UPDATE marco SET atividade_id=(SELECT id FROM atividade LIMIT 1) WHERE id=$1",
          [marcoId],
        ),
        { code: "23514" },
      );
      await cliente.query("ROLLBACK TO SAVEPOINT marco_vinculo_exclusivo");
      await cliente.query("SAVEPOINT marco_outra_obra");
      await assert.rejects(
        cliente.query(
          "INSERT INTO marco(id,obra_codigo,nome,data,natureza,etapa_id) VALUES ($1,'OUTRA','Marco inválido','2026-11-07','Controle',$2)",
          [crypto.randomUUID(), etapaId],
        ),
        { code: "23503" },
      );
      await cliente.query("ROLLBACK TO SAVEPOINT marco_outra_obra");
      const marcoAtividadeId = crypto.randomUUID();
      await cliente.query(
        "INSERT INTO marco(id,obra_codigo,nome,data,natureza,atividade_id) VALUES ($1,'OBR-00001','Marco da Atividade','2026-11-07','Decisão',(SELECT id FROM atividade LIMIT 1))",
        [marcoAtividadeId],
      );
      await cliente.query("SAVEPOINT atividade_com_marco");
      await assert.rejects(cliente.query("DELETE FROM atividade"), { code: "23503" });
      await cliente.query("ROLLBACK TO SAVEPOINT atividade_com_marco");
      const protegidaId = crypto.randomUUID();
      await cliente.query(
        "INSERT INTO etapa(id,obra_codigo,codigo,nome,nome_normalizado,ordem,peso,inicio_planejado,termino_planejado) VALUES ($1,'OBR-00001','PEX-ETA-002','Protegida','protegida',2,1,'2026-11-02','2026-11-30')",
        [protegidaId],
      );
      for (const origem of ["Marco", "LinhaBase", "Externa"]) {
        await cliente.query("SAVEPOINT referencia_integracao");
        await cliente.query(
          "INSERT INTO referencia_etapa(obra_codigo,etapa_id,origem,chave) VALUES ('OBR-00001',$1,$2,'teste')",
          [protegidaId, origem],
        );
        await assert.rejects(cliente.query("DELETE FROM etapa WHERE id=$1", [protegidaId]), {
          code: "23503",
        });
        await cliente.query("ROLLBACK TO SAVEPOINT referencia_integracao");
      }
      const canceladoId = crypto.randomUUID();
      await cliente.query(
        "INSERT INTO marco(id,obra_codigo,nome,data,natureza,etapa_id,cancelado) VALUES ($1,'OBR-00001','Marco cancelado','2026-11-07','Controle',$2,true)",
        [canceladoId, protegidaId],
      );
      await cliente.query("SAVEPOINT etapa_com_marco_cancelado");
      await assert.rejects(cliente.query("DELETE FROM etapa WHERE id=$1", [protegidaId]), {
        code: "23503",
      });
      await cliente.query("ROLLBACK TO SAVEPOINT etapa_com_marco_cancelado");
      assert.equal(
        (
          await cliente.query(
            "UPDATE marco SET nome='Revisado',versao=versao+1 WHERE id=$1 AND versao=1 RETURNING versao",
            [canceladoId],
          )
        ).rows[0].versao,
        2,
      );
      assert.equal(
        (
          await cliente.query(
            "UPDATE marco SET nome='Valor antigo',versao=versao+1 WHERE id=$1 AND versao=1",
            [canceladoId],
          )
        ).rowCount,
        0,
      );
      const predecessoraId = crypto.randomUUID();
      const sucessoraId = crypto.randomUUID();
      for (const [id, codigo] of [
        [predecessoraId, "PEX-ATI-0002"],
        [sucessoraId, "PEX-ATI-0003"],
      ]) {
        await cliente.query(atividadeSql.replace("PEX-ATI-0001", codigo), [
          id,
          "OBR-00001",
          etapaId,
          crypto.randomUUID(),
        ]);
      }
      const dependenciaId = crypto.randomUUID();
      const dependenciaSql =
        "INSERT INTO dependencia(id,obra_codigo,predecessora_id,sucessora_id,tipo,defasagem) VALUES ($1,$2,$3,$4,$5,$6)";
      await cliente.query(dependenciaSql, [
        dependenciaId,
        "OBR-00001",
        predecessoraId,
        sucessoraId,
        "Término-Início",
        -2,
      ]);
      for (const [obra, pred, suc, tipo, code] of [
        ["OBR-00001", predecessoraId, predecessoraId, "Término-Início", "23514"],
        ["OUTRA", predecessoraId, sucessoraId, "Término-Início", "23503"],
        ["OBR-00001", predecessoraId, sucessoraId, "Inválido", "23514"],
      ]) {
        await cliente.query("SAVEPOINT dependencia_invalida");
        await assert.rejects(
          cliente.query(dependenciaSql, [crypto.randomUUID(), obra, pred, suc, tipo, 0]),
          { code },
        );
        await cliente.query("ROLLBACK TO SAVEPOINT dependencia_invalida");
      }
      for (const id of [predecessoraId, sucessoraId]) {
        await cliente.query("SAVEPOINT atividade_com_dependencia");
        await assert.rejects(cliente.query("DELETE FROM atividade WHERE id=$1", [id]), {
          code: "23503",
        });
        await cliente.query("ROLLBACK TO SAVEPOINT atividade_com_dependencia");
      }
      assert.equal(
        (
          await cliente.query(
            "UPDATE dependencia SET defasagem=3,versao=versao+1 WHERE id=$1 AND versao=1 RETURNING versao",
            [dependenciaId],
          )
        ).rows[0].versao,
        2,
      );
      assert.equal(
        (await cliente.query("DELETE FROM dependencia WHERE id=$1 AND versao=1", [dependenciaId]))
          .rowCount,
        0,
      );
      await cliente.query("SAVEPOINT dependencia_com_historico");
      await cliente.query("DELETE FROM dependencia WHERE id=$1 AND versao=2", [dependenciaId]);
      await assert.rejects(
        cliente.query(
          "INSERT INTO historico_plano(id,obra_codigo,autor_id,instante,acao,dados) VALUES ($1,'OBR-00001',$2,now(),'Dependência excluída','{}')",
          [historico, crypto.randomUUID()],
        ),
        { code: "23505" },
      );
      await cliente.query("ROLLBACK TO SAVEPOINT dependencia_com_historico");
      assert.deepEqual(
        (
          await cliente.query("SELECT versao,defasagem FROM dependencia WHERE id=$1", [
            dependenciaId,
          ])
        ).rows[0],
        { versao: 2, defasagem: 3 },
      );
      assert.equal(
        (await cliente.query("DELETE FROM dependencia WHERE id=$1 AND versao=2", [dependenciaId]))
          .rowCount,
        1,
      );
      assert.equal(
        (await cliente.query("DELETE FROM atividade WHERE id=$1", [sucessoraId])).rowCount,
        1,
      );
      const baseId = crypto.randomUUID();
      const copia = {
        codigoObra: "OBR-00001",
        etapas: [],
        atividades: [],
        dependencias: [],
        marcos: [],
      };
      const baseSql =
        "INSERT INTO linha_base(id,obra_codigo,numero,nome,autor_id,instante,plano) VALUES ($1,'OBR-00001',$2,'Plano aprovado',$3,now(),$4::jsonb)";
      await cliente.query(baseSql, [baseId, 1, crypto.randomUUID(), JSON.stringify(copia)]);
      for (const sql of [
        "UPDATE linha_base SET nome='Alterado'",
        "DELETE FROM linha_base",
        "TRUNCATE linha_base",
      ]) {
        await cliente.query("SAVEPOINT base_imutavel");
        await assert.rejects(cliente.query(sql), /imutável/);
        await cliente.query("ROLLBACK TO SAVEPOINT base_imutavel");
      }
      await cliente.query("SAVEPOINT base_numero_repetido");
      await assert.rejects(
        cliente.query(baseSql, [
          crypto.randomUUID(),
          1,
          crypto.randomUUID(),
          JSON.stringify(copia),
        ]),
        { code: "23505" },
      );
      await cliente.query("ROLLBACK TO SAVEPOINT base_numero_repetido");
      for (const invalida of [{ ...copia, codigoObra: "OUTRA" }, { codigoObra: "OBR-00001" }]) {
        await cliente.query("SAVEPOINT base_obra_divergente");
        await assert.rejects(
          cliente.query(baseSql, [
            crypto.randomUUID(),
            2,
            crypto.randomUUID(),
            JSON.stringify(invalida),
          ]),
          { code: "23514" },
        );
        await cliente.query("ROLLBACK TO SAVEPOINT base_obra_divergente");
      }
      await cliente.query("SAVEPOINT base_falha_historico");
      await cliente.query(baseSql, [
        crypto.randomUUID(),
        2,
        crypto.randomUUID(),
        JSON.stringify(copia),
      ]);
      await cliente.query(
        "INSERT INTO referencia_etapa(obra_codigo,etapa_id,origem,chave) VALUES ('OBR-00001',$1,'LinhaBase','rollback-base')",
        [etapaId],
      );
      await assert.rejects(
        cliente.query(
          "INSERT INTO historico_plano(id,obra_codigo,autor_id,instante,acao,dados) VALUES ($1,'OBR-00001',$2,now(),'Linha de base aprovada','{}')",
          [historico, crypto.randomUUID()],
        ),
        { code: "23505" },
      );
      await cliente.query("ROLLBACK TO SAVEPOINT base_falha_historico");
      assert.equal(
        (await cliente.query("SELECT * FROM referencia_etapa WHERE chave='rollback-base'"))
          .rowCount,
        0,
      );
      assert.equal((await cliente.query("SELECT * FROM linha_base")).rowCount, 1);
      await cliente.query(baseSql, [
        crypto.randomUUID(),
        2,
        crypto.randomUUID(),
        JSON.stringify(copia),
      ]);
      assert.equal(
        (await cliente.query("SELECT max(numero) AS numero FROM linha_base")).rows[0].numero,
        2,
      );
      const progressoId = crypto.randomUUID();
      const progressoSql =
        "INSERT INTO atualizacao_progresso(id,obra_codigo,atividade_id,versao_atividade,progresso_anterior,novo_progresso,data_referencia,autor_id,instante,origem,inicio_real) VALUES ($1,$2,$3,$4,0,60,'2026-11-02',$5,now(),'Planejamento e Execução','2026-11-02')";
      await cliente.query(
        "UPDATE atividade SET progresso=60,inicio_real='2026-11-02',versao=2 WHERE id=$1",
        [predecessoraId],
      );
      await cliente.query(progressoSql, [
        progressoId,
        "OBR-00001",
        predecessoraId,
        2,
        crypto.randomUUID(),
      ]);
      for (const sql of [
        "UPDATE atualizacao_progresso SET novo_progresso=30",
        "DELETE FROM atualizacao_progresso",
        "TRUNCATE atualizacao_progresso",
      ]) {
        await cliente.query("SAVEPOINT progresso_imutavel");
        await assert.rejects(cliente.query(sql), /imutável/);
        await cliente.query("ROLLBACK TO SAVEPOINT progresso_imutavel");
      }
      for (const [sql, params, code] of [
        [
          progressoSql,
          [crypto.randomUUID(), "OBR-00001", predecessoraId, 2, crypto.randomUUID()],
          "23505",
        ],
        [
          progressoSql,
          [crypto.randomUUID(), "OUTRA", predecessoraId, 3, crypto.randomUUID()],
          "23503",
        ],
        [
          progressoSql.replace(",0,60,", ",60,30,"),
          [crypto.randomUUID(), "OBR-00001", predecessoraId, 3, crypto.randomUUID()],
          "23514",
        ],
        [
          progressoSql.replace(",0,60,", ",0,100,"),
          [crypto.randomUUID(), "OBR-00001", predecessoraId, 3, crypto.randomUUID()],
          "23514",
        ],
        [
          progressoSql.replace("'Planejamento e Execução'", "'Controle Operacional da Obra'"),
          [crypto.randomUUID(), "OBR-00001", predecessoraId, 3, crypto.randomUUID()],
          "23514",
        ],
      ] as const) {
        await cliente.query("SAVEPOINT progresso_invalido");
        await assert.rejects(cliente.query(sql, [...params]), { code });
        await cliente.query("ROLLBACK TO SAVEPOINT progresso_invalido");
      }
      await cliente.query("SAVEPOINT progresso_falha_historico");
      await cliente.query("UPDATE atividade SET progresso=70,versao=3 WHERE id=$1", [
        predecessoraId,
      ]);
      await cliente.query(progressoSql.replace(",0,60,", ",60,70,"), [
        crypto.randomUUID(),
        "OBR-00001",
        predecessoraId,
        3,
        crypto.randomUUID(),
      ]);
      await assert.rejects(
        cliente.query(
          "INSERT INTO historico_plano(id,obra_codigo,autor_id,instante,acao,dados) VALUES ($1,'OBR-00001',$2,now(),'Progresso atualizado','{}')",
          [historico, crypto.randomUUID()],
        ),
        { code: "23505" },
      );
      await cliente.query("ROLLBACK TO SAVEPOINT progresso_falha_historico");
      assert.equal(
        (await cliente.query("SELECT versao FROM atividade WHERE id=$1", [predecessoraId])).rows[0]
          .versao,
        2,
      );
      assert.equal(
        Number(
          (await cliente.query("SELECT progresso FROM atividade WHERE id=$1", [predecessoraId]))
            .rows[0].progresso,
        ),
        60,
      );
      assert.equal((await cliente.query("SELECT * FROM atualizacao_progresso")).rowCount, 1);
      const impedimentoId = crypto.randomUUID();
      const impSql =
        "INSERT INTO impedimento_controle(id,obra_codigo,atividade_id,tipo,chave_origem,descricao,inicio,termino,autor_id,instante) VALUES ($1,$2,$3,'OcorrenciaPrazo',$4,'Chuva','2026-11-02','2026-11-06',$5,now())";
      await cliente.query(impSql, [
        impedimentoId,
        "OBR-00001",
        predecessoraId,
        "OC-SQL-1",
        crypto.randomUUID(),
      ]);
      const eventoSql =
        "INSERT INTO evento_controle_planejamento(id,tipo,chave_origem,obra_codigo,impressao,resultado) VALUES ($1,'OcorrenciaPrazo','OC-SQL-1','OBR-00001',$2,$3::jsonb)";
      await cliente.query(eventoSql, [
        crypto.randomUUID(),
        "a".repeat(64),
        JSON.stringify({ tipo: "ImpedimentoRecebido", impedimento: { id: impedimentoId } }),
      ]);
      for (const tabela of ["evento_controle_planejamento", "impedimento_controle"]) {
        for (const sql of [
          `UPDATE ${tabela} SET id=id`,
          `DELETE FROM ${tabela}`,
          `TRUNCATE ${tabela}`,
        ]) {
          await cliente.query("SAVEPOINT integracao_imutavel");
          await assert.rejects(cliente.query(sql), /imutável/);
          await cliente.query("ROLLBACK TO SAVEPOINT integracao_imutavel");
        }
      }
      await cliente.query("SAVEPOINT integracao_obra_errada");
      await assert.rejects(
        cliente.query(impSql, [
          crypto.randomUUID(),
          "OUTRA",
          predecessoraId,
          "OC-SQL-2",
          crypto.randomUUID(),
        ]),
        { code: "23503" },
      );
      await cliente.query("ROLLBACK TO SAVEPOINT integracao_obra_errada");
      await cliente.query("SAVEPOINT integracao_falha_recibo");
      await cliente.query(impSql, [
        crypto.randomUUID(),
        "OBR-00001",
        predecessoraId,
        "OC-SQL-2",
        crypto.randomUUID(),
      ]);
      await assert.rejects(cliente.query(eventoSql, [crypto.randomUUID(), "b".repeat(64), "{}"]), {
        code: "23505",
      });
      await cliente.query("ROLLBACK TO SAVEPOINT integracao_falha_recibo");
      assert.equal((await cliente.query("SELECT * FROM impedimento_controle")).rowCount, 1);
      assert.equal((await cliente.query("SELECT * FROM evento_controle_planejamento")).rowCount, 1);
      const cursorMicro = crypto.randomUUID(),
        anteriorMicro = crypto.randomUUID();
      await cliente.query(
        "INSERT INTO historico_plano(id,obra_codigo,autor_id,instante,acao,dados) VALUES ($1,'OBR-00001',$3,'2027-01-04T10:00:00.123456Z','Paginação','{}'),($2,'OBR-00001',$3,'2027-01-04T10:00:00.123455Z','Paginação','{}')",
        [cursorMicro, anteriorMicro, crypto.randomUUID()],
      );
      const paginaMicro = await cliente.query(
        "SELECT h.id FROM historico_plano h WHERE h.obra_codigo=$1 AND h.acao='Paginação' AND (h.instante,h.id)<(SELECT limite.instante,limite.id FROM historico_plano limite WHERE limite.obra_codigo=$1 AND limite.id=$2) ORDER BY h.instante DESC,h.id DESC LIMIT 51",
        ["OBR-00001", cursorMicro],
      );
      assert.deepEqual(
        paginaMicro.rows.map((r) => r.id),
        [anteriorMicro],
      );
      assert.equal(
        (
          await cliente.query(
            "SELECT * FROM pg_indexes WHERE schemaname=current_schema() AND indexname='historico_plano_obra_codigo_instante_id_idx'",
          )
        ).rowCount,
        1,
      );
    } finally {
      await cliente.query("ROLLBACK");
      await cliente.end();
    }
  },
);
