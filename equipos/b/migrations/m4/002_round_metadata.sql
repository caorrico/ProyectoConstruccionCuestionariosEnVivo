CREATE TABLE scored_rounds (
 round_id uuid PRIMARY KEY,
 game_id uuid NOT NULL,
 question_id uuid NOT NULL,
 question_order integer NOT NULL,
 prompt text NOT NULL,
 participant_count integer NOT NULL CHECK(participant_count >= 0),
 correct_count integer NOT NULL CHECK(correct_count >= 0 AND correct_count <= participant_count),
 recorded_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(game_id, question_order)
);
ALTER TABLE results ADD COLUMN nickname text NOT NULL DEFAULT '';
