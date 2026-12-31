import { router, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';
import { api } from '../../api';
import type { Person } from '../../contract';
import { Accept, DeadEnd, Front, Inviter } from '../../front';
import { goBack } from '../../nav';
import { refreshHome, useStore } from '../../store';
import { Button, Retry, T } from '../../ui';
import { useIfHere, useLoad } from '../../useAction';

export default function AddFriend() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const signedIn = useStore((s) => !!s.token);
  const home = useStore((s) => s.home);
  const { data: person, problem, load } = useLoad(useCallback(() => api.person(code), [code]));
  const ifHere = useIfHere();

  const add = async () => {
    const friend = await api.addFriendByLink(code);
    await refreshHome();
    ifHere(() => {
      router.replace('/friends');
      router.push(`/player/${friend.id}`);
    });
  };

  const body = () => {
    if (problem?.status === 404) return <DeadEnd title="This link does not work any more" body="Ask your friend to send you theirs again." />;
    if (problem) return <Retry problem={problem.message} onRetry={load} />;
    if (!person) return null;
    if (person.id === home?.me.id) return <DeadEnd title="This is your own link" body="Send it to a friend. When they open it, you are connected." />;
    if (home?.friends.some((f) => f.id === person.id)) {
      return (
        <>
          <Head person={person} title={`You and ${person.name} are friends`} body="Start a match whenever you like." />
          <Button label={`Play ${person.name}`} onPress={() => router.replace({ pathname: '/new', params: { friend: person.id } })} />
        </>
      );
    }
    return (
      <>
        <Head person={person} title={`${person.name} wants to play backgammon with you`} body="As friends you can challenge each other and see your record." />
        <Accept action={`Add ${person.name} as a friend`} work={add} />
      </>
    );
  };
  return <Front pageTitle={person ? person.name : 'Invite'} onClose={signedIn ? goBack : undefined}>{body()}</Front>;
}

const Head = ({ person, title, body }: { person: Person; title: string; body: string }) => (
  <>
    <Inviter person={person} title={title} />
    <T dim>{body}</T>
  </>
);
