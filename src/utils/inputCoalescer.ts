/**
 * Sends terminal input in order without queueing one round trip per key.
 * While a send is in flight, later keystrokes collect into one buffer that
 * goes out as a single send when it finishes, so fast typing or a paste
 * waits for at most one extra round trip instead of one per character.
 */
export const createInputCoalescer = (
  send: (data: string) => Promise<void>,
  onError: (error: unknown) => void,
) => {
  let buffered = '';
  let sending = false;

  const drain = async () => {
    sending = true;
    while (buffered) {
      const data = buffered;
      buffered = '';
      try {
        await send(data);
      } catch (error) {
        onError(error);
      }
    }
    sending = false;
  };

  return (data: string) => {
    buffered += data;
    if (!sending) void drain();
  };
};
