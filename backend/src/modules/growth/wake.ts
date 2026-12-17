import { afterCommit, type Tx } from "../../db/tenant-db.js";

// Orders change in many places (a person, a courier's report, a payment). Those places only write down what has to be
// sent; whoever sends it listens here, so they don't need to know each other.
type Listener = (tenantId: string) => void;
const listeners = new Set<Listener>();
export function onGrowthWork(f: Listener): () => void {
  listeners.add(f);
  return () => void listeners.delete(f);
}
/** Once this transaction is in: there is something to send. If nobody listens, the job finds it within two minutes. */
export const wake = (tx: Tx, tenantId: string): void => afterCommit(tx, () => listeners.forEach((f) => f(tenantId)));
