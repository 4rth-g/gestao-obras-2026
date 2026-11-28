-- RF-MAT-11 / RF-ORC-06: quantidade e valor rastreados sem lançar novo custo.
ALTER TABLE movimentacao_material ADD COLUMN custo_aquisicao_id uuid,
 ADD COLUMN valor_aquisicao numeric(18,2),
 ADD CONSTRAINT movimento_aquisicao_par CHECK (
  (custo_aquisicao_id IS NULL AND valor_aquisicao IS NULL) OR
  (tipo='Entrada' AND custo_aquisicao_id IS NOT NULL AND valor_aquisicao>=0)),
 ADD CONSTRAINT movimento_aquisicao_custo FOREIGN KEY(obra_codigo,custo_aquisicao_id) REFERENCES custo(obra_codigo,id);
CREATE TABLE lote_material (
 ordem bigint GENERATED ALWAYS AS IDENTITY UNIQUE NOT NULL,
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), obra_codigo varchar(20) NOT NULL,
 deposito_id uuid NOT NULL, material_id uuid NOT NULL REFERENCES material(id),
 entrada_id uuid REFERENCES movimentacao_material(id), lote_origem_id uuid REFERENCES lote_material(id),
 custo_id uuid, origem varchar(20) NOT NULL CHECK(origem IN ('Entrada','Transferencia','Ajuste','Saldo anterior')),
 quantidade_inicial numeric(18,4) NOT NULL CHECK(quantidade_inicial>0),
 quantidade_restante numeric(18,4) NOT NULL CHECK(quantidade_restante>=0 AND quantidade_restante<=quantidade_inicial),
 valor_total numeric(18,2), valor_restante numeric(18,2), criado_em timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(obra_codigo,deposito_id) REFERENCES deposito(obra_codigo,id),
 FOREIGN KEY(obra_codigo,custo_id) REFERENCES custo(obra_codigo,id),
 CHECK ((custo_id IS NULL AND valor_total IS NULL AND valor_restante IS NULL) OR
        (custo_id IS NOT NULL AND valor_total>=0 AND valor_restante>=0 AND valor_restante<=valor_total)),
 CHECK((origem='Saldo anterior' AND entrada_id IS NULL AND lote_origem_id IS NULL) OR
       (origem IN ('Entrada','Ajuste') AND entrada_id IS NOT NULL AND lote_origem_id IS NULL) OR
       (origem='Transferencia' AND entrada_id IS NOT NULL AND lote_origem_id IS NOT NULL)),
 UNIQUE(entrada_id,lote_origem_id)
);
CREATE UNIQUE INDEX lote_entrada_raiz ON lote_material(entrada_id) WHERE lote_origem_id IS NULL AND entrada_id IS NOT NULL;
CREATE INDEX lote_fifo ON lote_material(deposito_id,material_id,ordem,id) WHERE quantidade_restante>0;
CREATE INDEX lote_custo_raiz ON lote_material(custo_id) WHERE lote_origem_id IS NULL;
CREATE TABLE consumo_lote (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), movimentacao_id uuid NOT NULL REFERENCES movimentacao_material(id),
 lote_id uuid NOT NULL REFERENCES lote_material(id), quantidade numeric(18,4) NOT NULL CHECK(quantidade>0),
 valor numeric(18,2) CHECK(valor>=0), finalidade varchar(20) NOT NULL CHECK(finalidade IN ('Saida','Transferencia','Ajuste')),
 UNIQUE(movimentacao_id,lote_id)
);
CREATE INDEX consumo_por_lote ON consumo_lote(lote_id);
CREATE TABLE apropriacao_material (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), movimentacao_id uuid NOT NULL REFERENCES movimentacao_material(id),
 lote_id uuid NOT NULL REFERENCES lote_material(id), custo_id uuid NOT NULL,
 obra_codigo varchar(20) NOT NULL REFERENCES obra(codigo), etapa_id uuid NOT NULL, atividade_id uuid NOT NULL,
 quantidade numeric(18,4) NOT NULL CHECK(quantidade>0), valor numeric(18,2) NOT NULL CHECK(valor>=0),
 criada_em timestamptz NOT NULL DEFAULT now(), UNIQUE(movimentacao_id,lote_id),
 FOREIGN KEY(movimentacao_id,lote_id) REFERENCES consumo_lote(movimentacao_id,lote_id),
 FOREIGN KEY(obra_codigo,custo_id) REFERENCES custo(obra_codigo,id),
 FOREIGN KEY(obra_codigo,etapa_id) REFERENCES etapa(obra_codigo,id),
 FOREIGN KEY(obra_codigo,atividade_id) REFERENCES atividade(obra_codigo,id)
);
CREATE INDEX apropriacao_custo ON apropriacao_material(custo_id);
CREATE TABLE registro_apropriacao_saida (
 movimentacao_id uuid PRIMARY KEY REFERENCES movimentacao_material(id), impressao char(64) NOT NULL
);
CREATE TRIGGER consumo_lote_imutavel BEFORE UPDATE OR DELETE ON consumo_lote FOR EACH ROW EXECUTE FUNCTION preservar_registro_controle();
CREATE TRIGGER apropriacao_material_imutavel BEFORE UPDATE OR DELETE ON apropriacao_material FOR EACH ROW EXECUTE FUNCTION preservar_registro_controle();
CREATE TRIGGER registro_apropriacao_imutavel BEFORE UPDATE OR DELETE ON registro_apropriacao_saida FOR EACH ROW EXECUTE FUNCTION preservar_registro_controle();

CREATE FUNCTION validar_lote_material() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE m movimentacao_material; pai lote_material; c custo;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Lote histórico não pode ser excluído'; END IF;
 IF TG_OP='UPDATE' AND (to_jsonb(NEW)-'quantidade_restante'-'valor_restante') IS DISTINCT FROM
                      (to_jsonb(OLD)-'quantidade_restante'-'valor_restante') THEN
  RAISE EXCEPTION 'Origem do lote é imutável';
 END IF;
 IF NEW.entrada_id IS NOT NULL THEN
  SELECT * INTO STRICT m FROM movimentacao_material WHERE id=NEW.entrada_id;
  IF m.obra_codigo<>NEW.obra_codigo OR m.material_id<>NEW.material_id OR
   (NEW.origem='Transferencia' AND (m.tipo<>'Transferencia' OR NOT m.confirmada_recebimento OR m.deposito_destino_id<>NEW.deposito_id)) OR
   (NEW.origem<>'Transferencia' AND (m.deposito_origem_id<>NEW.deposito_id OR m.tipo<>NEW.origem)) THEN
   RAISE EXCEPTION 'Lote fora do contexto da origem';
  END IF;
  IF NEW.origem IN ('Entrada','Ajuste') AND NEW.quantidade_inicial<>m.quantidade THEN
   RAISE EXCEPTION 'Quantidade do lote diferente do movimento';
  END IF;
  IF NEW.origem='Entrada' AND (NEW.custo_id IS DISTINCT FROM m.custo_aquisicao_id OR NEW.valor_total IS DISTINCT FROM m.valor_aquisicao) THEN
   RAISE EXCEPTION 'Aquisição do lote diferente da entrada';
  END IF;
 END IF;
 IF NEW.lote_origem_id IS NOT NULL THEN
  SELECT * INTO STRICT pai FROM lote_material WHERE id=NEW.lote_origem_id;
  IF pai.obra_codigo<>NEW.obra_codigo OR pai.material_id<>NEW.material_id OR pai.custo_id IS DISTINCT FROM NEW.custo_id OR
   NOT EXISTS(SELECT 1 FROM consumo_lote s WHERE s.movimentacao_id=NEW.entrada_id AND s.lote_id=pai.id
     AND s.finalidade='Transferencia' AND s.quantidade=NEW.quantidade_inicial AND s.valor IS NOT DISTINCT FROM NEW.valor_total) THEN
   RAISE EXCEPTION 'Transferência perdeu origem ou valor';
  END IF;
 END IF;
 IF NEW.custo_id IS NOT NULL THEN
  SELECT * INTO STRICT c FROM custo WHERE id=NEW.custo_id FOR SHARE;
  IF c.obra_codigo<>NEW.obra_codigo OR c.situacao<>'Realizado' OR c.estornado_id IS NOT NULL THEN
   RAISE EXCEPTION 'Lote exige custo realizado da mesma Obra';
  END IF;
  IF NEW.lote_origem_id IS NULL AND (m.custo_aquisicao_id IS DISTINCT FROM NEW.custo_id OR m.valor_aquisicao IS DISTINCT FROM NEW.valor_total) THEN
   RAISE EXCEPTION 'Valoração diferente da aquisição';
  END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER lote_contexto BEFORE INSERT OR UPDATE OR DELETE ON lote_material FOR EACH ROW EXECUTE FUNCTION validar_lote_material();

-- A conservação é diferida porque atualização do lote e inclusão do consumo são uma unidade.
CREATE FUNCTION conferir_conservacao_lote() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE l lote_material; lid uuid; q numeric; v numeric; total numeric; custo_valor numeric;
BEGIN
 IF TG_TABLE_NAME='lote_material' THEN lid:=NEW.id; ELSE lid:=NEW.lote_id; END IF;
 SELECT * INTO STRICT l FROM lote_material WHERE id=lid;
 SELECT COALESCE(SUM(quantidade),0),COALESCE(SUM(valor),0) INTO q,v FROM consumo_lote WHERE lote_id=lid;
 IF l.quantidade_restante+q<>l.quantidade_inicial OR
    (l.custo_id IS NOT NULL AND l.valor_restante+v<>l.valor_total) THEN
  RAISE EXCEPTION 'Quantidade ou valor do lote não conservado';
 END IF;
 IF l.custo_id IS NOT NULL THEN
  SELECT valor INTO custo_valor FROM custo WHERE id=l.custo_id;
  SELECT COALESCE(SUM(valor_total),0) INTO total FROM lote_material WHERE custo_id=l.custo_id AND lote_origem_id IS NULL;
  IF total>custo_valor THEN RAISE EXCEPTION 'Lotes excedem custo de aquisição'; END IF;
 END IF;
 IF TG_TABLE_NAME='consumo_lote' THEN
 IF (SELECT SUM(quantidade) FROM consumo_lote WHERE movimentacao_id=NEW.movimentacao_id)<>
   (SELECT quantidade FROM movimentacao_material WHERE id=NEW.movimentacao_id) THEN
  RAISE EXCEPTION 'Parcelas não correspondem à quantidade do movimento';
 END IF;
 END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER lote_conservado AFTER INSERT OR UPDATE ON lote_material DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION conferir_conservacao_lote();
CREATE CONSTRAINT TRIGGER consumo_conservado AFTER INSERT ON consumo_lote DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION conferir_conservacao_lote();
CREATE FUNCTION validar_consumo_lote() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE l lote_material; m movimentacao_material;
BEGIN
 SELECT * INTO STRICT l FROM lote_material WHERE id=NEW.lote_id;
 SELECT * INTO STRICT m FROM movimentacao_material WHERE id=NEW.movimentacao_id;
 IF l.obra_codigo<>m.obra_codigo OR l.deposito_id<>m.deposito_origem_id OR l.material_id<>m.material_id OR
  m.tipo<>NEW.finalidade OR (l.custo_id IS NULL)<>(NEW.valor IS NULL) THEN
  RAISE EXCEPTION 'Consumo fora do contexto do lote';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER consumo_contexto BEFORE INSERT ON consumo_lote FOR EACH ROW EXECUTE FUNCTION validar_consumo_lote();
CREATE FUNCTION validar_apropriacao_material() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE s consumo_lote; l lote_material; m movimentacao_material; etapa_atividade uuid;
BEGIN
 SELECT * INTO STRICT s FROM consumo_lote WHERE movimentacao_id=NEW.movimentacao_id AND lote_id=NEW.lote_id;
 SELECT * INTO STRICT l FROM lote_material WHERE id=NEW.lote_id;
 SELECT * INTO STRICT m FROM movimentacao_material WHERE id=NEW.movimentacao_id;
 SELECT etapa_id INTO STRICT etapa_atividade FROM atividade WHERE id=NEW.atividade_id AND obra_codigo=NEW.obra_codigo;
 IF s.finalidade<>'Saida' OR s.quantidade<>NEW.quantidade OR s.valor IS DISTINCT FROM NEW.valor OR
  l.custo_id IS DISTINCT FROM NEW.custo_id OR m.obra_codigo<>NEW.obra_codigo OR
  m.atividade_id<>NEW.atividade_id OR etapa_atividade<>NEW.etapa_id THEN
  RAISE EXCEPTION 'Apropriação não corresponde ao consumo';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER apropriacao_contexto BEFORE INSERT ON apropriacao_material FOR EACH ROW EXECUTE FUNCTION validar_apropriacao_material();

-- Saldos anteriores não recebem preço inferido nem geram novos movimentos históricos.
INSERT INTO lote_material(obra_codigo,deposito_id,material_id,origem,quantidade_inicial,quantidade_restante)
 SELECT d.obra_codigo,s.deposito_id,s.material_id,'Saldo anterior',s.saldo_fisico,s.saldo_fisico
 FROM deposito_material s JOIN deposito d ON d.id=s.deposito_id WHERE s.saldo_fisico>0;
-- Transferências antigas em trânsito conservam origem desconhecida até a confirmação.
DO $$ DECLARE m movimentacao_material; lid uuid;
BEGIN
 FOR m IN SELECT * FROM movimentacao_material WHERE tipo='Transferencia' AND NOT confirmada_recebimento LOOP
  INSERT INTO lote_material(obra_codigo,deposito_id,material_id,origem,quantidade_inicial,quantidade_restante)
   VALUES(m.obra_codigo,m.deposito_origem_id,m.material_id,'Saldo anterior',m.quantidade,m.quantidade) RETURNING id INTO lid;
  UPDATE lote_material SET quantidade_restante=0 WHERE id=lid;
  INSERT INTO consumo_lote(movimentacao_id,lote_id,quantidade,finalidade) VALUES(m.id,lid,m.quantidade,'Transferencia');
 END LOOP;
END $$;

CREATE FUNCTION preparar_lotes_material(obra varchar,dep uuid,mat uuid,anterior numeric) RETURNS void LANGUAGE plpgsql AS $$
DECLARE q numeric;
BEGIN
 SELECT COALESCE(SUM(quantidade_restante),0) INTO q FROM lote_material WHERE deposito_id=dep AND material_id=mat;
 IF q=anterior THEN RETURN; END IF;
 -- Compatibilidade com saldo inicial inserido diretamente antes do primeiro movimento.
 IF anterior>0 AND NOT EXISTS(SELECT 1 FROM lote_material WHERE deposito_id=dep AND material_id=mat) THEN
  INSERT INTO lote_material(obra_codigo,deposito_id,material_id,origem,quantidade_inicial,quantidade_restante)
   VALUES(obra,dep,mat,'Saldo anterior',anterior,anterior);
 ELSE RAISE EXCEPTION 'Saldo físico diverge do livro de lotes'; END IF;
END $$;
CREATE FUNCTION consumir_lotes_material(mov uuid,qtd numeric) RETURNS void LANGUAGE plpgsql AS $$
DECLARE m movimentacao_material; l lote_material; falta numeric:=qtd; parcela numeric; valor_parcela numeric;
BEGIN
 SELECT * INTO STRICT m FROM movimentacao_material WHERE id=mov;
 IF qtd<=0 THEN RAISE EXCEPTION 'Consumo deve ser positivo'; END IF;
 FOR l IN SELECT * FROM lote_material WHERE deposito_id=m.deposito_origem_id AND material_id=m.material_id
   AND quantidade_restante>0 ORDER BY ordem,id FOR UPDATE LOOP
  parcela:=LEAST(falta,l.quantidade_restante);
  valor_parcela:=CASE WHEN l.custo_id IS NULL THEN NULL ELSE
   round(l.valor_total*(l.quantidade_inicial-l.quantidade_restante+parcela)/l.quantidade_inicial,2)-
   round(l.valor_total*(l.quantidade_inicial-l.quantidade_restante)/l.quantidade_inicial,2) END;
  UPDATE lote_material SET quantidade_restante=quantidade_restante-parcela,
   valor_restante=valor_restante-valor_parcela WHERE id=l.id;
  INSERT INTO consumo_lote(movimentacao_id,lote_id,quantidade,valor,finalidade) VALUES(mov,l.id,parcela,valor_parcela,m.tipo);
  falta:=falta-parcela;
  EXIT WHEN falta=0;
 END LOOP;
 IF falta<>0 THEN RAISE EXCEPTION 'Lotes insuficientes'; END IF;
END $$;
CREATE FUNCTION escriturar_lotes_material() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE atual numeric; anterior numeric; diferenca numeric; s consumo_lote; l lote_material;
BEGIN
 IF TG_OP='UPDATE' THEN
  IF NEW.tipo='Transferencia' AND NOT OLD.confirmada_recebimento AND NEW.confirmada_recebimento THEN
   SELECT COALESCE((SELECT saldo_fisico FROM deposito_material WHERE deposito_id=NEW.deposito_destino_id AND material_id=NEW.material_id FOR UPDATE),0) INTO atual;
   PERFORM preparar_lotes_material(NEW.obra_codigo,NEW.deposito_destino_id,NEW.material_id,atual);
   FOR s IN SELECT * FROM consumo_lote WHERE movimentacao_id=NEW.id ORDER BY lote_id LOOP
    SELECT * INTO STRICT l FROM lote_material WHERE id=s.lote_id;
    INSERT INTO lote_material(obra_codigo,deposito_id,material_id,entrada_id,lote_origem_id,custo_id,origem,quantidade_inicial,quantidade_restante,valor_total,valor_restante)
     VALUES(NEW.obra_codigo,NEW.deposito_destino_id,NEW.material_id,NEW.id,l.id,l.custo_id,'Transferencia',s.quantidade,s.quantidade,s.valor,s.valor);
   END LOOP;
  END IF;
  RETURN NEW;
 END IF;
 SELECT saldo_fisico INTO STRICT atual FROM deposito_material WHERE deposito_id=NEW.deposito_origem_id AND material_id=NEW.material_id FOR UPDATE;
 IF NEW.tipo='Entrada' THEN
  PERFORM preparar_lotes_material(NEW.obra_codigo,NEW.deposito_origem_id,NEW.material_id,atual-NEW.quantidade);
  INSERT INTO lote_material(obra_codigo,deposito_id,material_id,entrada_id,custo_id,origem,quantidade_inicial,quantidade_restante,valor_total,valor_restante)
   VALUES(NEW.obra_codigo,NEW.deposito_origem_id,NEW.material_id,NEW.id,NEW.custo_aquisicao_id,'Entrada',NEW.quantidade,NEW.quantidade,NEW.valor_aquisicao,NEW.valor_aquisicao);
 ELSIF NEW.tipo IN ('Saida','Transferencia') THEN
  PERFORM preparar_lotes_material(NEW.obra_codigo,NEW.deposito_origem_id,NEW.material_id,atual+NEW.quantidade);
  PERFORM consumir_lotes_material(NEW.id,NEW.quantidade);
 ELSIF NEW.tipo='Ajuste' THEN
  SELECT COALESCE(SUM(quantidade_restante),0) INTO anterior FROM lote_material WHERE deposito_id=NEW.deposito_origem_id AND material_id=NEW.material_id;
  diferenca:=atual-anterior;
  IF abs(diferenca)<>NEW.quantidade THEN RAISE EXCEPTION 'Ajuste diverge dos lotes'; END IF;
  IF diferenca>0 THEN
   INSERT INTO lote_material(obra_codigo,deposito_id,material_id,entrada_id,origem,quantidade_inicial,quantidade_restante)
    VALUES(NEW.obra_codigo,NEW.deposito_origem_id,NEW.material_id,NEW.id,'Ajuste',diferenca,diferenca);
  ELSE PERFORM consumir_lotes_material(NEW.id,-diferenca); END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER movimento_lotes AFTER INSERT OR UPDATE OF confirmada_recebimento ON movimentacao_material FOR EACH ROW EXECUTE FUNCTION escriturar_lotes_material();
ALTER TABLE entrega_saida_material DROP CONSTRAINT entrega_saida_material_situacao_check,
 ADD CONSTRAINT entrega_saida_material_situacao_check CHECK(situacao IN ('Pendente de valoração','Parcialmente apropriada','Apropriada'));

CREATE FUNCTION conferir_registro_apropriacao() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE sem_valor numeric; com_valor numeric; apropriado numeric; pendente numeric; estado varchar;
BEGIN
 SELECT COALESCE(SUM(quantidade) FILTER(WHERE valor IS NULL),0),COALESCE(SUM(quantidade) FILTER(WHERE valor IS NOT NULL),0)
 INTO sem_valor,com_valor FROM consumo_lote WHERE movimentacao_id=NEW.movimentacao_id AND finalidade='Saida';
 SELECT COALESCE(SUM(quantidade),0) INTO apropriado FROM apropriacao_material WHERE movimentacao_id=NEW.movimentacao_id;
 SELECT COALESCE(SUM(quantidade),0) INTO pendente FROM pendencia_valoracao_material WHERE movimentacao_id=NEW.movimentacao_id;
 SELECT situacao INTO STRICT estado FROM entrega_saida_material WHERE movimentacao_id=NEW.movimentacao_id;
 IF apropriado<>com_valor OR pendente<>sem_valor OR com_valor+sem_valor=0 OR
  estado<>(CASE WHEN sem_valor=0 THEN 'Apropriada' WHEN com_valor=0 THEN 'Pendente de valoração' ELSE 'Parcialmente apropriada' END) THEN
  RAISE EXCEPTION 'Entrega financeira incompleta ou incompatível com consumo';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER registro_apropriacao_completo BEFORE INSERT ON registro_apropriacao_saida FOR EACH ROW EXECUTE FUNCTION conferir_registro_apropriacao();
CREATE TRIGGER aquisicao_movimento_imutavel BEFORE UPDATE ON movimentacao_material FOR EACH ROW
 WHEN (NEW.custo_aquisicao_id IS DISTINCT FROM OLD.custo_aquisicao_id OR NEW.valor_aquisicao IS DISTINCT FROM OLD.valor_aquisicao)
 EXECUTE FUNCTION preservar_registro_controle();
