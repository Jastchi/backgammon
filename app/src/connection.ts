// A WebSocket that is kept open: it notices when the line is dead, and tries again, ever more rarely.
const BEAT_MS = 30_000;
const ANSWER_MS = 10_000;

export function keepConnected({ open, onChange, onOpen, onMessage, onClose }: {
  /** Starts a connection; null when there is nothing to connect for. */
  open: () => WebSocket | null;
  onChange: (connected: boolean) => void; onOpen: () => void; onMessage: (text: string) => void;
  /** `opened`: false if it was refused. Returns whether to try again. */
  onClose: (code: number, opened: boolean) => boolean;
}) {
  let socket: WebSocket | null = null;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let beat: ReturnType<typeof setInterval> | undefined;
  let silence: ReturnType<typeof setTimeout> | undefined;
  let attempts = 0;

  const send = (text: string) => socket?.send(text);
  /** A connection can die without a word, for example when the phone changes networks. Then the ping stays unanswered. */
  function check() {
    send('ping');
    clearTimeout(silence);
    silence = setTimeout(connect, ANSWER_MS);
  }
  function connect() {
    disconnect();
    const ws = open();
    if (!ws) return;
    socket = ws;
    let opened = false;
    ws.onopen = () => {
      opened = true;
      attempts = 0;
      onChange(true);
      beat = setInterval(check, BEAT_MS);
      onOpen();
    };
    ws.onmessage = (e) => {
      if (socket !== ws) return;
      clearTimeout(silence);
      if (e.data !== 'pong') onMessage(e.data);
    };
    ws.onclose = (e) => {
      if (socket !== ws) return;
      clearInterval(beat);
      clearTimeout(silence);
      onChange(false);
      if (onClose(e.code, opened)) retry = setTimeout(connect, Math.min(30_000, 1000 * 2 ** attempts++));
    };
  }
  function disconnect() {
    clearTimeout(retry);
    clearTimeout(silence);
    clearInterval(beat);
    const old = socket;
    socket = null;
    old?.close();
    onChange(false);
  }
  return {
    connect, disconnect, check, send,
    isOpen: () => socket?.readyState === WebSocket.OPEN,
    /** Connects now, without waiting for the next try. */
    hurry: () => { attempts = 0; connect(); },
  };
}
