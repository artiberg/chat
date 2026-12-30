// Fetching things a few at a time: the pictures of a chat. All at once they take every line that the browser has to a server, and a text
// waited for seconds on a slow network; or each gets so little of it that it is given up and begun again.

/** MOST at a time, the one that was asked for last first. One that has not ended in PATIENCE ms goes on, and lets the next begin; but never are more than LIMIT on their way. */
export class Turns {
  constructor(most = 2, limit = 4, patience = 20_000) { Object.assign(this, { most, limit, patience, queue: [], known: new Map(), held: 0, going: 0 }); }
  /** What F gives, when its turn has come. Asked again for the same ID before it has ended: the same answer, and if it still waits, it is now the last one asked for. */
  ask(id, f) {
    let e = this.known.get(id); if (e) { const i = this.queue.indexOf(e); if (i >= 0) this.queue.push(...this.queue.splice(i, 1)); return e.answer; }
    e = { id, f }; e.answer = new Promise((ok, no) => { e.ok = ok; e.no = no; }); this.known.set(id, e); this.queue.push(e); queueMicrotask(() => this.next()); return e.answer;
  }
  next() { while (this.held < this.most && this.going < this.limit && this.queue.length) this.begin(this.queue.pop()); }
  async begin(e) {
    this.held++; this.going++; let holds = true; const leave = () => { if (holds) { holds = false; this.held--; } this.next(); }, t = setTimeout(leave, this.patience);
    try { const v = await e.f(); this.known.delete(e.id); e.ok(v); } catch (x) { this.known.delete(e.id); e.no(x); } finally { clearTimeout(t); this.going--; leave(); }
  }
}
