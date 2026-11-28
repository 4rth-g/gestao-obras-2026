CREATE TABLE agenda_item_maquinario(
 id uuid PRIMARY KEY, codigo varchar(30) NOT NULL UNIQUE, item_id uuid NOT NULL REFERENCES item_maquinario(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 obra_codigo varchar(20), atividade_id uuid, operador_id uuid REFERENCES pessoa(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 tipo varchar(20) NOT NULL CHECK(tipo IN ('Reserva','Alocação','Bloqueio')),
 situacao varchar(20) NOT NULL DEFAULT 'Ativa' CHECK(situacao IN ('Ativa','Substituída','Cancelada','Concluída')),
 inicio date NOT NULL, fim date NOT NULL CHECK(fim>=inicio), diaria_snapshot numeric(18,2) CHECK(diaria_snapshot>=0), origem_item varchar(10) NOT NULL CHECK(origem_item IN ('proprio','locado')),
 reserva_substituida_id uuid UNIQUE REFERENCES agenda_item_maquinario(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 chave_comando uuid NOT NULL UNIQUE, impressao char(64) NOT NULL, autor_id uuid NOT NULL, versao integer NOT NULL DEFAULT 1 CHECK(versao>0),
 motivo varchar(500), retirada_em timestamptz, devolvida_em timestamptz,
 FOREIGN KEY(obra_codigo,atividade_id) REFERENCES atividade(obra_codigo,id) ON DELETE RESTRICT ON UPDATE CASCADE,
 CHECK((tipo='Bloqueio' AND atividade_id IS NULL AND operador_id IS NULL) OR (tipo IN ('Reserva','Alocação') AND obra_codigo IS NOT NULL AND atividade_id IS NOT NULL)),
 CHECK(tipo='Alocação' OR operador_id IS NULL),
 CHECK(devolvida_em IS NULL OR (retirada_em IS NOT NULL AND devolvida_em>=retirada_em))
);
CREATE INDEX agenda_item_maquinario_obra_codigo_inicio_idx ON agenda_item_maquinario(obra_codigo,inicio);
CREATE INDEX agenda_item_maquinario_item_id_inicio_fim_idx ON agenda_item_maquinario(item_id,inicio,fim);
ALTER TABLE agenda_item_maquinario ADD CONSTRAINT agenda_item_sem_sobreposicao EXCLUDE USING gist(item_id WITH =, daterange(inicio,fim,'[]') WITH &&) WHERE(situacao='Ativa' AND tipo IN ('Reserva','Alocação'));
CREATE TABLE historico_item_maquinario(
 id uuid PRIMARY KEY, item_id uuid NOT NULL REFERENCES item_maquinario(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 agenda_id uuid NOT NULL REFERENCES agenda_item_maquinario(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 operacao varchar(40) NOT NULL, autor_id uuid NOT NULL, instante timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX historico_item_maquinario_item_id_instante_idx ON historico_item_maquinario(item_id,instante);
CREATE FUNCTION verificar_bloqueio_agenda_item() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM id FROM item_maquinario WHERE id=NEW.item_id FOR UPDATE;
 IF NEW.situacao='Ativa' AND NEW.tipo IN ('Reserva','Alocação') AND EXISTS(
 SELECT 1 FROM agenda_item_maquinario b WHERE b.item_id=NEW.item_id AND b.id<>NEW.id AND b.situacao='Ativa' AND b.tipo='Bloqueio' AND daterange(b.inicio,b.fim,'[]') && daterange(NEW.inicio,NEW.fim,'[]'))
 THEN RAISE EXCEPTION 'Item bloqueado no intervalo' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER agenda_item_verificar_bloqueio BEFORE INSERT OR UPDATE ON agenda_item_maquinario FOR EACH ROW EXECUTE FUNCTION verificar_bloqueio_agenda_item();
