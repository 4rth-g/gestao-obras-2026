ALTER TABLE agenda_item_maquinario ADD COLUMN natureza_bloqueio varchar(20), ADD COLUMN encerrado_em timestamptz, ADD COLUMN dias_cobrados integer;
ALTER TABLE agenda_item_maquinario ADD CONSTRAINT agenda_dias_cobrados CHECK(dias_cobrados IS NULL OR dias_cobrados>0);
ALTER TABLE agenda_item_maquinario ADD CONSTRAINT agenda_natureza_bloqueio CHECK(natureza_bloqueio IS NULL OR (tipo='Bloqueio' AND natureza_bloqueio IN ('Manutenção','Outro motivo')));
CREATE TABLE comando_movimento_item(chave uuid PRIMARY KEY, agenda_id uuid NOT NULL REFERENCES agenda_item_maquinario(id) ON DELETE RESTRICT ON UPDATE CASCADE, operacao varchar(30) NOT NULL CHECK(operacao IN ('Retirada','Devolução','Encerramento de bloqueio')), autor_id uuid NOT NULL, impressao char(64) NOT NULL, criado_em timestamptz NOT NULL DEFAULT now());
ALTER TABLE agenda_item_maquinario ADD CONSTRAINT agenda_retirada_alocacao CHECK(retirada_em IS NULL OR tipo='Alocação');
CREATE UNIQUE INDEX agenda_item_um_retirado ON agenda_item_maquinario(item_id) WHERE retirada_em IS NOT NULL AND devolvida_em IS NULL;
-- Atualização de retirada não revalida todo o intervalo histórico contra bloqueios futuros.
CREATE OR REPLACE FUNCTION verificar_bloqueio_agenda_item() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE verificar_intervalo boolean;
BEGIN
 PERFORM id FROM item_maquinario WHERE id=NEW.item_id FOR UPDATE;
 verificar_intervalo:=TG_OP='INSERT';
 IF TG_OP='UPDATE' THEN verificar_intervalo:=NEW.item_id IS DISTINCT FROM OLD.item_id OR NEW.inicio IS DISTINCT FROM OLD.inicio OR NEW.fim IS DISTINCT FROM OLD.fim OR NEW.tipo IS DISTINCT FROM OLD.tipo OR NEW.situacao IS DISTINCT FROM OLD.situacao; END IF;
 IF verificar_intervalo AND NEW.situacao='Ativa' AND NEW.tipo IN ('Reserva','Alocação') AND EXISTS(
 SELECT 1 FROM agenda_item_maquinario b WHERE b.item_id=NEW.item_id AND b.id<>NEW.id AND b.situacao='Ativa' AND b.tipo='Bloqueio' AND daterange(b.inicio,b.fim,'[]') && daterange(NEW.inicio,NEW.fim,'[]'))
 THEN RAISE EXCEPTION 'Item bloqueado no intervalo' USING ERRCODE='23514'; END IF;
 IF TG_OP='UPDATE' AND NEW.retirada_em IS NOT NULL AND OLD.retirada_em IS NULL AND EXISTS(
 SELECT 1 FROM agenda_item_maquinario b WHERE b.item_id=NEW.item_id AND b.situacao='Ativa' AND b.tipo='Bloqueio' AND (NEW.retirada_em AT TIME ZONE 'UTC')::date BETWEEN b.inicio AND b.fim)
 THEN RAISE EXCEPTION 'Item bloqueado para retirada' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
ALTER TABLE agenda_item_maquinario ADD CONSTRAINT agenda_retirada_no_intervalo CHECK(retirada_em IS NULL OR (retirada_em AT TIME ZONE 'UTC')::date BETWEEN inicio AND fim);
ALTER TABLE agenda_item_maquinario ADD CONSTRAINT agenda_dias_no_intervalo CHECK(dias_cobrados IS NULL OR dias_cobrados<=fim-inicio+1);
