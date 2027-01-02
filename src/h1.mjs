/** On Node: HTTP/1.1 for every fetch of this process. The fetch that is built into Node 26 speaks HTTP/2 by itself, and in 26.13.1 it hangs for ever and fills the memory, when a request is given up before its body has left (mended in Node 26.15.0: http2, no. 67372). What we speak is our choice, and not that of the Node it runs on.
 *  There is no setting for it without a package of its own; but fetch keeps its agent where it can be found, and an agent of the same kind can be told. -> whether that was done; no: it is an older Node, which speaks 1.1. */
export function speakH1() {
  const k = Symbol.for('undici.globalDispatcher.2'); fetch('data:,').catch(() => {}); const D = globalThis[k]?.constructor; if (!D || D === Object) return false;          // (the agent is made when fetch is first touched)
  globalThis[k] = new D({ allowH2: false }); return true;
}
