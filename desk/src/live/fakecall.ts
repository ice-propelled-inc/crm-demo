/*
 * Browser-to-browser call between the built-in caller and the desk (same protocol as crm-demo fakecall.js).
 * Signalling goes over the Supabase Realtime Broadcast channel "fake-call"; audio goes over WebRTC.
 *   caller -> desk: ring { phone, transfer, business }, cancel, offer { sdp }, hangup
 *   desk -> caller: accept, decline, answer { sdp }, hangup
 * SDP is sent once ICE gathering is complete, so no separate ICE messages are needed.
 * The desk and the caller use separate Supabase clients, so they reach each other on the same page too.
 */
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { CFG } from '@/config';

export type FakeEvent = 'ring' | 'cancel' | 'offer' | 'hangup' | 'accept' | 'decline' | 'answer';
export interface FakePayload {
  call_id?: string; phone?: string; transfer?: boolean; business?: string;
  sdp?: RTCSessionDescriptionInit; [k: string]: unknown;
}
export type Side = 'desk' | 'caller';

const EVENTS: FakeEvent[] = ['ring', 'cancel', 'offer', 'hangup', 'accept', 'decline', 'answer'];

export const FakeCall = {
  join(sb: SupabaseClient, onMessage: (ev: FakeEvent, p: FakePayload) => void): RealtimeChannel {
    const ch = sb.channel('fake-call', { config: { broadcast: { self: false } } });
    EVENTS.forEach(ev => ch.on('broadcast', { event: ev }, m => onMessage(ev, (m.payload || {}) as FakePayload)));
    ch.subscribe();
    return ch;
  },

  send(ch: RealtimeChannel | null, event: FakeEvent, payload: FakePayload) {
    return ch?.send({ type: 'broadcast', event, payload });
  },

  peer(localStream: MediaStream, onRemote: (s: MediaStream) => void) {
    const pc = new RTCPeerConnection({ iceServers: CFG.iceServers || [] });
    localStream.getTracks().forEach(tr => pc.addTrack(tr, localStream));
    pc.ontrack = e => onRemote(e.streams[0]);
    return pc;
  },

  async gathered(pc: RTCPeerConnection) {
    if (pc.iceGatheringState === 'complete') return;
    await new Promise<void>(resolve => {
      const timer = setTimeout(resolve, 3000);
      pc.addEventListener('icegatheringstatechange', () => {
        if (pc.iceGatheringState === 'complete') { clearTimeout(timer); resolve(); }
      });
    });
  },

  async offer(pc: RTCPeerConnection) {
    await pc.setLocalDescription(await pc.createOffer());
    await this.gathered(pc);
    return { type: pc.localDescription!.type, sdp: pc.localDescription!.sdp };
  },

  async answer(pc: RTCPeerConnection, offer: RTCSessionDescriptionInit) {
    await pc.setRemoteDescription(offer);
    await pc.setLocalDescription(await pc.createAnswer());
    await this.gathered(pc);
    return { type: pc.localDescription!.type, sdp: pc.localDescription!.sdp };
  },

  /** One audio element per side, so the desk and the caller can share a page. */
  play(side: Side, stream: MediaStream) {
    const id = `fakeCallAudio-${side}`;
    let el = document.getElementById(id) as HTMLAudioElement | null;
    if (!el) {
      el = Object.assign(document.createElement('audio'), { id, autoplay: true });
      document.body.appendChild(el);
    }
    el.srcObject = stream;
    el.play().catch(() => {});
  },

  stopAudio(side: Side) {
    const el = document.getElementById(`fakeCallAudio-${side}`) as HTMLAudioElement | null;
    if (el) el.srcObject = null;
  },

  close(pc?: RTCPeerConnection | null, stream?: MediaStream | null) {
    try { pc?.close(); } catch { /* ignore */ }
    stream?.getTracks().forEach(tr => tr.stop());
  },
};

export const openMic = () => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
