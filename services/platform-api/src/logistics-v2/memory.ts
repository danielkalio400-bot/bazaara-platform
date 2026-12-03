import { randomUUID } from 'node:crypto';
import { check, money, type Doc, type Journal, type Store, type Tx } from './engine.js';
export type State = {
  docs: Record<string, Doc>;
  balances: Record<string, number>;
  journals: Journal[];
  events: Doc[];
};
export const emptyState = (): State => ({ docs: {}, balances: {}, journals: [], events: [] });
export class MemoryStore implements Store {
  private tail = Promise.resolve();
  constructor(public state: State = emptyState()) {}
  async run<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    const prev = this.tail;
    let release!: () => void;
    this.tail = new Promise<void>((r) => {
      release = r;
    });
    await prev;
    try {
      const draft = structuredClone(this.state);
      const tx: Tx = {
        get: async (k, id) => draft.docs[k + ':' + id] ?? null,
        list: async (k) =>
          Object.entries(draft.docs)
            .filter(([id]) => id.startsWith(k + ':'))
            .map(([, doc]) => doc),
        put: async (k, doc) => {
          draft.docs[k + ':' + doc.id] = structuredClone(doc);
        },
        journal: async (j) => {
          check(
            !draft.journals.some((x) => x.reference === j.reference),
            'DUPLICATE_JOURNAL',
            'Financial reference already used',
          );
          check(
            j.lines.reduce((n, l) => n + (l.direction === 'DEBIT' ? l.amount : -l.amount), 0) === 0,
            'UNBALANCED_JOURNAL',
            'Journal must balance',
          );
          for (const l of j.lines) {
            money(l.amount);
            if (l.direction === 'DEBIT' && l.account !== 'l2:delay-expense')
              check(
                (draft.balances[l.account] ?? 0) >= l.amount,
                'INSUFFICIENT_FUNDS',
                'Insufficient settled Wallet or escrow funds',
              );
            draft.balances[l.account] =
              (draft.balances[l.account] ?? 0) + (l.direction === 'CREDIT' ? l.amount : -l.amount);
          }
          draft.journals.push(j);
        },
        audit: async (order, actor, type, data = {}) => {
          draft.events.push({
            id: randomUUID(),
            order,
            actor,
            type,
            data,
            at: new Date().toISOString(),
          });
        },
        events: async (id) => draft.events.filter((e) => e.order === id),
      };
      const result = await fn(tx);
      this.state = draft;
      return result;
    } finally {
      release();
    }
  }
}
