-- Provably fair dice (app/src/fair.ts). The server holds no secret: only the seals of the two players' lists, which every
-- new match stores so that whoever joins can still ask for fair dice, and for fair matches everything that happened.
ALTER TABLE matches ADD COLUMN creator_seal TEXT;
ALTER TABLE matches ADD COLUMN joiner_seal TEXT;
ALTER TABLE matches ADD COLUMN events TEXT; -- JSON array of MatchEvent
