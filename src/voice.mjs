// The sound of a call, in the browser: microphone, line and loudspeaker. What goes to the other side and what comes from it is made and looked at in calls.mjs; the page (app.mjs) says when.
// Where the sound comes out is chosen before the call. The browser's own choice is a headset, else a phone's loudspeaker. The part that one holds to the ear is offered by Chrome on Android, as a microphone: to open that one moves the sound too (tried on a Samsung, Chrome 159). Changing it in the middle of a call silenced the same phone for good.
import { small, full, relayOf } from './calls.mjs';
export const canVoice = () => !!globalThis.RTCPeerConnection && !!navigator.mediaDevices?.getUserMedia;
const NOMIC = { NotAllowedError: 'The microphone is not allowed for this app. Allow it in the settings of the browser, then call again.', NotFoundError: 'This device has no microphone that the browser can find.', NotReadableError: 'The microphone is used by another program.' };
const EAR = /earpiece/i, WORN = /wired|bluetooth|usb|hearing/i, worn = (l) => l.some((d) => !EAR.test(d.label) && WORN.test(d.label)), sources = async () => (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput'), named = (l) => l.some((d) => d.label);
/** Can one choose the ear here? Not while a headset is there, for then the sound goes to it by itself. The names are told only once the microphone has been allowed: before that, Chrome on Android is believed to have an ear. */
export async function canEar() { const u = navigator.userAgent; if (!canVoice() || !/Android/.test(u) || !/Chrome\//.test(u)) return false; try { const l = await sources(); return !named(l) || (l.some((d) => EAR.test(d.label)) && !worn(l)); } catch { return false; } }
export class Voice {
  /** told: (state) => ..., with 'mic' (it is open), 'on', 'lost' (it tries by itself to come back) or 'broken'. mic: the microphone of the call before, when the line is made anew. ear: in the ear, if that can be had; once the microphone is open it says whether it was. */
  constructor(told, mic = null, ear = false) { this.told = told; this.mic = mic; this.ear = ear; }
  async listen() {
    const want = (id) => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, ...(id ? { deviceId: { exact: id } } : {}) } }); if (!this.ear) return want();
    let m = null, l = await sources().catch(() => []); if (!named(l)) { m = await want(); l = await sources().catch(() => []); }          // the first time: opened once for the names
    const d = worn(l) ? null : l.find((x) => EAR.test(x.label)); if (d) { m?.getTracks().forEach((t) => t.stop()); try { return await want(d.deviceId); } catch { m = null; } } this.ear = false; return m || want();
  }
  async open(server, r) {
    if (this.mic?.getAudioTracks()[0]?.readyState !== 'live') try { this.mic = await this.listen(); } catch (e) { throw new Error(NOMIC[e.name] || 'The microphone could not be opened.'); }
    if (this.shut) { this.close(); throw new Error('The call is over'); }          // ended while the browser asked about the microphone
    this.told('mic');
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
