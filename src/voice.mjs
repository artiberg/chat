// The sound of a call, in the browser: microphone, line and loudspeaker. What goes to the other side and what comes from it is made and looked at in calls.mjs; the page (app.mjs) says when.
// The default device only: on a phone that is the loudspeaker. Changing it in the middle of a call silenced a Samsung (Chrome 159) for good.
import { small, full, relayOf } from './calls.mjs';
export const canVoice = () => !!globalThis.RTCPeerConnection && !!navigator.mediaDevices?.getUserMedia;
const NOMIC = { NotAllowedError: 'The microphone is not allowed for this app. Allow it in the settings of the browser, then call again.', NotFoundError: 'This device has no microphone that the browser can find.', NotReadableError: 'The microphone is used by another program.' };
export class Voice {
  /** told: (state) => ..., with 'on', 'lost' (it tries by itself to come back) or 'broken'. mic: the microphone of the call before, when the line is made anew. */
  constructor(told, mic = null) { this.told = told; this.mic = mic; }
  async open(server, r) {
    if (this.mic?.getAudioTracks()[0]?.readyState !== 'live') try { this.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); } catch (e) { throw new Error(NOMIC[e.name] || 'The microphone could not be opened.'); }
    if (this.shut) { this.close(); throw new Error('The call is over'); }          // ended while the browser asked about the microphone
    this.pc?.close(); this.out?.remove(); const pc = this.pc = new RTCPeerConnection(relayOf(server, r)), a = this.out = document.createElement('audio'); a.autoplay = true; a.setAttribute('playsinline', ''); a.hidden = true; document.body.append(a);
    pc.ontrack = (e) => { a.srcObject = e.streams[0] || new MediaStream([e.track]); a.play().catch(() => {}); };
    pc.onconnectionstatechange = () => { const s = pc.connectionState; if (this.shut) return; if (s === 'connected') { this.awake(); this.told('on'); } if (s === 'disconnected') this.told('lost'); if (s === 'failed') this.told('broken'); };
  }
  /** Until all places at the relay are known, or half a second after the first, for one is enough: where a network lets no UDP through, a browser looks for that way for 40 s. Four seconds at most. */
  async mine(d) {
    const pc = this.pc; await pc.setLocalDescription(d); await new Promise((r) => { setTimeout(r, 4000); const f = () => { if (pc.iceGatheringState === 'complete') r(); }; pc.onicegatheringstatechange = f; pc.onicecandidate = (e) => { if (e.candidate?.candidate) setTimeout(r, 500); }; f(); });
    if (this.shut) throw new Error('The call is over'); const w = small(pc.localDescription.sdp); if (!w.c.length) throw Object.assign(new Error('The relay for calls cannot be reached from here.'), { noPlace: true }); return w;
  }
  /** The one who calls: -> its side of the line. */
  async offer(server, r) { await this.open(server, r); this.pc.addTrack(this.mic.getAudioTracks()[0], this.mic); const w = await this.mine(await this.pc.createOffer()); this.o = w.o; return w; }
  async answered(w) { await this.pc.setRemoteDescription({ type: 'answer', sdp: full(w, 'answer', this.o) }); }
  /** The one who is called. */
  async answer(server, r, w) { await this.open(server, r); await this.pc.setRemoteDescription({ type: 'offer', sdp: full(w, 'offer', w.o) }); this.pc.addTrack(this.mic.getAudioTracks()[0], this.mic); return this.mine(await this.pc.createAnswer()); }
  /** The microphone, silent or not. */
  mute(on) { for (const t of this.mic?.getAudioTracks() || []) t.enabled = !on; }
  /** The screen stays on: a phone takes the microphone from a page that is not seen. Asked for again each time the page comes to the front. */
  async awake() { if (this.shut || this.lock && !this.lock.released) return; try { const l = await navigator.wakeLock.request('screen'); if (this.shut) l.release(); else this.lock = l; } catch { /* the call goes on, as long as the screen does */ } }
  close() { this.shut = true; this.mic?.getTracks().forEach((t) => t.stop()); this.pc?.close(); this.out?.remove(); this.lock?.release?.().catch(() => {}); }
}
