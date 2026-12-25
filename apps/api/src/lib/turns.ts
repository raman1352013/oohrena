/**
 * Shares out something there is only so much of, such as memory: whoever needs more than is left waits, first come, first
 * served. Wait for `ready`, then call `end` once: when done, or when giving up before it was ready.
 */
export function turns(total: number) {
  let used = 0;
  const waiting: { amount: number; start: () => void }[] = [];
  const startNext = () => {
    while (waiting[0] && used + waiting[0].amount <= total) {
      const turn = waiting.shift()!;
      used += turn.amount;
      turn.start();
    }
  };
  return (amount: number) => {
    let start = () => {};
    const ready = new Promise<void>((resolve) => { start = resolve; });
    const turn = { amount, start };
    waiting.push(turn);
    startNext();
    return {
      ready,
      end: () => {
        const place = waiting.indexOf(turn);
        if (place < 0) used -= amount;
        else waiting.splice(place, 1);
        startNext();
      },
    };
  };
}
