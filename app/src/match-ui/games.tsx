// The games of a match for looking at them again: their records, and the sheet to choose one.
import { useCallback, useState } from 'react';
import { api } from '../api';
import type { MatchView, PlayedGame } from '../contract';
import type { LogEntry, Match } from '../match';
import { Button, Group, Icon, Retry, Row, Sheet } from '../ui';
import { useLoad } from '../useAction';
import type { Names } from '../format';
import { endingText, wonText } from './words';

export function useGames(view: MatchView, match: Match) {
  // Earlier games come from the server; one more is there each time a new game has started.
  const latest = match.game;
  const { data: earlier, problem, load } = useLoad<PlayedGame[]>(
    useCallback(() => (latest > 1 ? api.playedGames(view.code) : Promise.resolve([])), [view.code, latest]),
  );
  // The game on the screen may become an earlier one while it is watched, before the server has handed it back.
  const [opened] = useState<PlayedGame>({ game: match.game, log: match.log });
  const logOf = (game: number): LogEntry[] | null =>
    (game === latest ? match.log : earlier?.find((g) => g.game === game)?.log ?? (game === opened.game ? opened.log : null));
  return { latest, logOf, loading: !earlier && !problem, problem, load };
}

/** `none`: what a game says that cannot be chosen. `finished`: only games that are over. */
export function ChooseGame({ games, match, names, game, visible, onClose, onChoose, none, finished }: {
  games: ReturnType<typeof useGames>; match: Match; names: Names; game: number; visible: boolean; onClose: () => void;
  onChoose: (game: number, log: LogEntry[]) => void; none: string; finished?: boolean;
}) {
  return (
    <Sheet visible={visible} onClose={onClose} title="Choose a game">
      <Retry problem={games.problem?.message} onRetry={games.load} />
      <Group>
        {Array.from({ length: games.latest }, (_, i) => i + 1).map((g) => {
          const r = match.results[g - 1];
          if (!r && finished) return null;
          const how = r ? `${wonText(r.winner, names)}. ${endingText(r, match.length, names)}` : match.phase === 'over' ? 'Draw' : 'Being played';
          const log = games.logOf(g);
          return (
            <Row key={g} title={`Game ${g}`} detail={log || games.loading ? how : `${how}. ${none}`} right={g === game && <Icon name="check" />}
              onPress={log ? () => { onClose(); onChoose(g, log); } : undefined} />
          );
        })}
      </Group>
      <Button kind="quiet" label="Close" onPress={onClose} />
    </Sheet>
  );
}
