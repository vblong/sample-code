// Counts consecutive failures per key (an order id). Kept in memory on purpose: after a
// restart an order simply gets a fresh set of attempts.
export class AttemptTracker {
    private readonly counts = new Map<string, number>();

    // Records a failure and returns how many in a row there have been, including this one.
    failure(key: string): number {
        const count = (this.counts.get(key) ?? 0) + 1;
        this.counts.set(key, count);
        return count;
    }

    clear(key: string) {
        this.counts.delete(key);
    }

    count(key: string) {
        return this.counts.get(key) ?? 0;
    }
}
