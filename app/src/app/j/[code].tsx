import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api';
import * as fairDevice from '../../fair-dice';
import { Accept, DeadEnd, Front, Inviter } from '../../front';
import { goBack } from '../../nav';
import { FairSwitch } from '../../match-ui/FairSwitch';
import { MatchTerms } from '../../match-ui/MatchTerms';
import { loadMatch, receive, useStore } from '../../store';
import { Retry } from '../../ui';
import { useIfHere, useLoad } from '../../useAction';

export default function JoinMatch() {
  const code = String(useLocalSearchParams<{ code: string }>().code).toUpperCase();
  const signedIn = useStore((s) => !!s.token);
  const me = useStore((s) => s.home?.me.id);
  const { data: invite, problem, load } = useLoad(useCallback(() => api.invite(code), [code]));
  const [refused, setRefused] = useState(false);
  const ifHere = useIfHere();
  const [wantsFair, setWantsFair] = useState(false);

  // Your own link, or a match you already play in, leads straight to the match.
  useEffect(() => {
    if (!me) return;
    let gone = false;
    setRefused(false);
    loadMatch(code).then((m) => {
      if (!gone && (m.white.id === me || m.black?.id === me)) router.replace(`/match/${code}`);
    }).catch((e) => { if (!gone) setRefused(e.status === 403); });
    return () => { gone = true; };
  }, [code, me]);

  // It may be withdrawn or taken while someone is still picking a name.
  const open = invite?.status === 'open';
  useEffect(() => {
    if (!open) return;
    const t = setInterval(() => { api.invite(code).then((i) => { if (i.status !== 'open') load(); }).catch(() => {}); }, 10_000);
    return () => clearInterval(t);
  }, [open, code, load]);

  const join = async () => {
    try {
      receive(await fairDevice.join(code, invite?.settings.fair || wantsFair, invite?.seal ?? null));
    } catch (e) {
      load(); // someone else may have been faster
      throw e;
    }
    ifHere(() => router.replace(`/match/${code}`));
  };

  const body = () => {
    if (problem?.status === 404) return <DeadEnd title="There is no match with this code" body={`Check the code ${code} with whoever sent it.`} />;
    if (problem) return <Retry problem={problem.message} onRetry={load} />;
    if (!invite) return null;
    const { from, settings, status } = invite;
    if (status === 'closed') return <DeadEnd title="This invite was withdrawn" body={`Ask ${from.name} for a new one.`} />;
    if (status !== 'open') return <DeadEnd title="This match already has two players" body={`Ask ${from.name} for a link of your own.`} />;
    if (invite.addressed && refused) return <DeadEnd title="This invite is for someone else" body={`Ask ${from.name} to challenge you, or for a link of your own.`} />;
    return (
      <>
        <Inviter person={from} title={`${from.name} invites you to play backgammon`} />
        {/* Fair dice have a line of their own below. */}
        <MatchTerms settings={{ ...settings, fair: false }} />
        {settings.fair ? <FairSwitch /> : invite.seal && <FairSwitch value={wantsFair} onChange={setWantsFair} />}
        {/* Before joining: this is what nobody can change once your number is out. */}
        <Accept action="Join match" work={join} />
      </>
    );
  };
  return (
    <Front pageTitle={invite ? `${invite.from.name} invites you` : 'Invite'} onClose={signedIn ? goBack : undefined}>{body()}</Front>
  );
}
