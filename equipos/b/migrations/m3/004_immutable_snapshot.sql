CREATE FUNCTION protect_game_snapshot() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.snapshot IS DISTINCT FROM OLD.snapshot OR NEW.owner_id IS DISTINCT FROM OLD.owner_id OR NEW.quiz_id IS DISTINCT FROM OLD.quiz_id OR NEW.version_id IS DISTINCT FROM OLD.version_id THEN
    RAISE EXCEPTION 'El snapshot de una partida es inmutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER game_snapshot_immutable BEFORE UPDATE ON games FOR EACH ROW EXECUTE FUNCTION protect_game_snapshot();
