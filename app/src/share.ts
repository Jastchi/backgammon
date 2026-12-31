import * as Clipboard from 'expo-clipboard';
import { useEffect, useState } from 'react';
import { Platform, Share } from 'react-native';
import { ORIGIN } from './api';

export const matchLink = (code: string) => `${ORIGIN}/j/${code}`;
export const friendLink = (friendCode: string) => `${ORIGIN}/add/${friendCode}`;

// Not expo-clipboard on the web: it answers true even when the browser refused.
const writeClipboard = (text: string) =>
  Platform.OS === 'web' && navigator.clipboard
    ? navigator.clipboard.writeText(text).then(() => true, () => false)
    : Clipboard.setStringAsync(text).catch(() => false);

/** Copies text; the button's label says for a moment whether it worked. */
export function useCopy(label: string) {
  const [result, setResult] = useState<'copied' | 'refused' | null>(null);
  useEffect(() => {
    if (!result) return;
    const t = setTimeout(() => setResult(null), 2000);
    return () => clearTimeout(t);
  }, [result]);
  // Browsers may refuse the clipboard, by answering false or by throwing.
  const copy = async (text: string) => {
    const ok = await writeClipboard(text);
    setResult(ok ? 'copied' : 'refused');
    return ok;
  };
  return { copy, label: result === 'copied' ? 'Copied' : result === 'refused' ? 'Copying was blocked' : label };
}

/** Phones and tablets have a share sheet; desktop browsers mostly do not, and copying is what people expect there. */
const canShare = Platform.OS !== 'web' || (typeof navigator !== 'undefined' && !!navigator.share && matchMedia('(pointer: coarse)').matches);

/** One button for sending a link: the share sheet where there is one, otherwise the clipboard. */
export function useShareLink(message: string, url: string) {
  const { copy, label } = useCopy('Copy link');
  const share = async () => {
    if (!canShare) return copy(url);
    // Closing the share sheet is not an error, and iOS shows `url` as a link of its own.
    await Share.share(Platform.OS === 'android' ? { message: `${message} ${url}` } : { message, url }).catch(() => {});
  };
  return { share, label: canShare ? 'Share link' : label };
}

/** Hands the player a text file to keep: a download in the browser, the share sheet in the phone app. */
export function saveText(name: string, text: string) {
  if (Platform.OS !== 'web') return void Share.share({ title: name, message: text }).catch(() => {});
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  link.download = name;
  link.click();
  // Not at once: some browsers read the address only after the click has returned.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}
