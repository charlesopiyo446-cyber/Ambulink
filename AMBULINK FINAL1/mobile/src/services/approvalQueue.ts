/**
 * Admin APPROVAL QUEUE (mobile).
 *
 * Holds the emergencies awaiting an APPROVE RELEASE decision by this admin, ordered
 * by soonest 60 s deadline (most urgent first). Lets one admin clear several pending
 * releases within the window instead of being buried under stacked full-screen
 * alerts. Items are added from the `emergency_admin_alert` WebSocket fan-out and
 * removed when approved/declined/escalated or when another admin approves first
 * (`approval_closed`). Self-prunes items whose 60 s window has elapsed.
 */
export interface ApprovalItem {
  requestId: number;
  requiresApproval: boolean;
  deadline: number; // epoch ms when this item escalates server-side
}
type Listener = (items: ApprovalItem[]) => void;

const WINDOW_MS = 60000;

class ApprovalQueue {
  private items: ApprovalItem[] = [];
  private listeners = new Set<Listener>();

  private prune() {
    const now = Date.now();
    const before = this.items.length;
    this.items = this.items.filter((i) => i.deadline > now);
    return this.items.length !== before;
  }
  private sort() { this.items.sort((a, b) => a.deadline - b.deadline); }
  private emit() { const snap = [...this.items]; this.listeners.forEach((l) => l(snap)); }

  /** Add (or refresh the deadline of) a pending approval. */
  add(requestId: number, requiresApproval = true, deadline = Date.now() + WINDOW_MS) {
    this.prune();
    const ex = this.items.find((i) => i.requestId === requestId);
    if (ex) { ex.deadline = deadline; ex.requiresApproval = requiresApproval; }
    else this.items.push({ requestId, requiresApproval, deadline });
    this.sort();
    this.emit();
  }

  remove(requestId: number) {
    const before = this.items.length;
    this.items = this.items.filter((i) => i.requestId !== requestId);
    if (this.items.length !== before) this.emit();
  }

  /** Most urgent pending item, or null. */
  head(): ApprovalItem | null { this.prune(); this.sort(); return this.items[0] ?? null; }
  /** Next pending item excluding the given request (used to advance after a decision). */
  next(excludeId: number): ApprovalItem | null {
    this.prune(); this.sort();
    return this.items.find((i) => i.requestId !== excludeId) ?? null;
  }
  all(): ApprovalItem[] { this.prune(); this.sort(); return [...this.items]; }
  count(): number { this.prune(); return this.items.length; }
  clear() { this.items = []; this.emit(); }

  subscribe(l: Listener): () => void {
    this.listeners.add(l);
    l([...this.items]);
    return () => { this.listeners.delete(l); };
  }
}

export default new ApprovalQueue();
