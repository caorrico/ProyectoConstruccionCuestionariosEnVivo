-- Operación en vivo: datos del docente para el monitoreo (RF-12), cierre administrativo con motivo (RN-09),
-- presencia de participantes, cierre anticipado sin alterar el puntaje (RN-08) y auditoría de acciones.
ALTER TABLE games ADD COLUMN owner_name text;
ALTER TABLE games ADD COLUMN owner_email text;
ALTER TABLE games ADD COLUMN interrupt_reason text;
ALTER TABLE games ADD COLUMN interrupted_by uuid;
ALTER TABLE games ADD CONSTRAINT games_interrupt_reason CHECK (state <> 'INTERRUPTED' OR interrupted_by IS NULL OR length(trim(coalesce(interrupt_reason,''))) > 0);
CREATE INDEX games_owner_created ON games(owner_id, created_at DESC);
CREATE INDEX games_active_state ON games(state) WHERE state NOT IN ('FINISHED','INTERRUPTED');
ALTER TABLE participants ADD COLUMN last_seen_at timestamptz;
-- Hora límite original de la pregunta: el cierre anticipado (todos respondieron o el docente cierra)
-- mueve closes_at, pero el puntaje sigue calculándose con el tiempo total configurado.
ALTER TABLE rounds ADD COLUMN scheduled_close_at timestamptz;
UPDATE rounds SET scheduled_close_at = closes_at WHERE scheduled_close_at IS NULL;
CREATE TABLE game_audit (
 id uuid PRIMARY KEY,
 game_id uuid NOT NULL,
 actor_id uuid,
 actor_role text NOT NULL CHECK (actor_role IN ('DOCENTE','ADMINISTRADOR','SISTEMA')),
 action text NOT NULL CHECK (action IN ('CREATE','LOCK','UNLOCK','EXPEL','CLOSE_ROUND','FINISH','INTERRUPT','PURGE')),
 detail text,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK (action <> 'INTERRUPT' OR length(trim(coalesce(detail,''))) > 0)
);
CREATE INDEX game_audit_created ON game_audit(created_at DESC);
CREATE INDEX game_audit_game ON game_audit(game_id, created_at);
