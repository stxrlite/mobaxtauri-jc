import { describe, expect, it, vi } from 'vitest';
import { createInputCoalescer } from './inputCoalescer';

const deferred = () => {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};

describe('createInputCoalescer', () => {
  it('sends the first keystroke at once and batches the rest while it is in flight', async () => {
    const pending: ReturnType<typeof deferred>[] = [];
    const sent: string[] = [];
    const send = vi.fn((data: string) => {
      sent.push(data);
      const next = deferred();
      pending.push(next);
      return next.promise;
    });
    const type = createInputCoalescer(send, vi.fn());

    type('l');
    type('s');
    type(' ');
    type('-');
    expect(sent).toEqual(['l']);

    pending[0].resolve();
    await vi.waitFor(() => expect(sent).toEqual(['l', 's -']));
    pending[1].resolve();
    await Promise.resolve();

    type('a');
    await vi.waitFor(() => expect(sent).toEqual(['l', 's -', 'a']));
  });

  it('keeps sending after a failure and reports it', async () => {
    const onError = vi.fn();
    const send = vi
      .fn<(data: string) => Promise<void>>()
      .mockRejectedValueOnce(new Error('Send timed out'))
      .mockResolvedValue(undefined);
    const type = createInputCoalescer(send, onError);

    type('x');
    type('y');
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(2));
    expect(send.mock.calls.map(([data]) => data)).toEqual(['x', 'y']);
    expect(onError).toHaveBeenCalledWith(new Error('Send timed out'));
  });
});
