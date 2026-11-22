import { RTCCandidateItem } from '../types';

export interface WebRTCConfig {
  iceServers: RTCIceServer[];
  infrastructureDisclosure?: {
    type: string;
    turnRelayRequirement: string;
  };
}

const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
];

export async function fetchWebRTCConfig(): Promise<WebRTCConfig> {
  try {
    const res = await fetch('/api/webrtc/config');
    if (res.ok) {
      return await res.json();
    }
  } catch (err) {
    console.warn('[WebRTC] Falling back to default STUN configuration:', err);
  }
  return { iceServers: DEFAULT_ICE_SERVERS };
}

export async function listAudioOutputDevices(): Promise<MediaDeviceInfo[]> {
  if (!navigator.mediaDevices?.enumerateDevices) return [];
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((d) => d.kind === 'audiooutput');
  } catch {
    return [];
  }
}

export async function setAudioOutputDevice(
  audioEl: HTMLMediaElement | null,
  deviceId: string
): Promise<boolean> {
  if (!audioEl) return false;
  const sinkTarget = audioEl as HTMLMediaElement & { setSinkId?: (id: string) => Promise<void> };
  if (typeof sinkTarget.setSinkId !== 'function') return false;
  try {
    await sinkTarget.setSinkId(deviceId);
    return true;
  } catch {
    return false;
  }
}

// Synthesize ringtones & call sound cues via Web Audio API
class AudioToneGenerator {
  private ctx: AudioContext | null = null;
  private ringInterval: number | null = null;
  private isUnlocked = false;

  private getContext(): AudioContext {
    if (!this.ctx || this.ctx.state === 'closed') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  async unlockAudio(): Promise<boolean> {
    try {
      const ctx = this.getContext();
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.05);
      this.isUnlocked = true;
      return true;
    } catch {
      return false;
    }
  }

  getAudioUnlocked(): boolean {
    return this.isUnlocked || (this.ctx?.state === 'running');
  }

  private getPreferredToneAndVolume(): { tone: 'cadence' | 'chime' | 'pulse'; volume: number } {
    try {
      const toneRaw = localStorage.getItem('mrs_ringtone_tone');
      const volRaw = Number(localStorage.getItem('mrs_sound_volume') || '85');
      const tone =
        toneRaw === 'chime' || toneRaw === 'pulse' || toneRaw === 'cadence' ? toneRaw : 'cadence';
      const volume = Number.isFinite(volRaw) ? Math.min(1, Math.max(0.05, volRaw / 100)) : 0.85;
      return { tone, volume };
    } catch {
      return { tone: 'cadence', volume: 0.85 };
    }
  }

  playPreview(toneOverride?: 'cadence' | 'chime' | 'pulse', volumePercent?: number) {
    try {
      const ctx = this.getContext();
      const prefs = this.getPreferredToneAndVolume();
      const tone = toneOverride || prefs.tone;
      const vol = volumePercent !== undefined ? Math.min(1, Math.max(0.05, volumePercent / 100)) : prefs.volume;
      const now = ctx.currentTime;
      const gain = ctx.createGain();
      gain.connect(ctx.destination);

      if (tone === 'chime') {
        const notes = [587.33, 783.99, 987.77];
        notes.forEach((freq, i) => {
          const osc = ctx.createOscillator();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now + i * 0.14);
          const nGain = ctx.createGain();
          nGain.gain.setValueAtTime(0.001, now + i * 0.14);
          nGain.gain.linearRampToValueAtTime(vol * 0.16, now + i * 0.14 + 0.03);
          nGain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.14 + 0.35);
          osc.connect(nGain);
          nGain.connect(ctx.destination);
          osc.start(now + i * 0.14);
          osc.stop(now + i * 0.14 + 0.36);
        });
      } else if (tone === 'pulse') {
        for (let i = 0; i < 3; i++) {
          const osc = ctx.createOscillator();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(520, now + i * 0.22);
          gain.gain.setValueAtTime(vol * 0.14, now + i * 0.22);
          gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.22 + 0.14);
          osc.connect(gain);
          osc.start(now + i * 0.22);
          osc.stop(now + i * 0.22 + 0.15);
        }
      } else {
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        osc1.type = 'sine';
        osc2.type = 'sine';
        osc1.frequency.setValueAtTime(440, now);
        osc2.frequency.setValueAtTime(480, now);
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(vol * 0.15, now + 0.04);
        gain.gain.setValueAtTime(vol * 0.15, now + 0.55);
        gain.gain.linearRampToValueAtTime(0, now + 0.65);
        osc1.connect(gain);
        osc2.connect(gain);
        osc1.start(now);
        osc2.start(now);
        osc1.stop(now + 0.66);
        osc2.stop(now + 0.66);
      }
      this.isUnlocked = true;
    } catch (e) {
      console.warn('[Audio Generator] Preview error:', e);
    }
  }

  startRinging() {
    this.stopRinging();
    try {
      const ctx = this.getContext();
      let active = true;

      const playBurst = () => {
        if (!active) return;
        const { tone, volume } = this.getPreferredToneAndVolume();
        const now = ctx.currentTime;

        if (tone === 'chime') {
          [587.33, 783.99, 987.77].forEach((freq, idx) => {
            const osc = ctx.createOscillator();
            const g = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, now + idx * 0.16);
            g.gain.setValueAtTime(0.001, now + idx * 0.16);
            g.gain.linearRampToValueAtTime(volume * 0.14, now + idx * 0.16 + 0.03);
            g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.16 + 0.45);
            osc.connect(g);
            g.connect(ctx.destination);
            osc.start(now + idx * 0.16);
            osc.stop(now + idx * 0.16 + 0.46);
          });
        } else if (tone === 'pulse') {
          for (let i = 0; i < 4; i++) {
            const osc = ctx.createOscillator();
            const g = ctx.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(520, now + i * 0.25);
            g.gain.setValueAtTime(volume * 0.14, now + i * 0.25);
            g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.25 + 0.16);
            osc.connect(g);
            g.connect(ctx.destination);
            osc.start(now + i * 0.25);
            osc.stop(now + i * 0.25 + 0.18);
          }
        } else {
          const osc1 = ctx.createOscillator();
          const osc2 = ctx.createOscillator();
          const gain = ctx.createGain();

          osc1.type = 'sine';
          osc2.type = 'sine';
          osc1.frequency.setValueAtTime(440, now);
          osc2.frequency.setValueAtTime(480, now);

          gain.gain.setValueAtTime(0, now);
          gain.gain.linearRampToValueAtTime(volume * 0.14, now + 0.05);
          gain.gain.setValueAtTime(volume * 0.14, now + 1.8);
          gain.gain.linearRampToValueAtTime(0, now + 2.0);

          osc1.connect(gain);
          osc2.connect(gain);
          gain.connect(ctx.destination);

          osc1.start(now);
          osc2.start(now);
          osc1.stop(now + 2.0);
          osc2.stop(now + 2.0);
        }
      };

      playBurst();
      this.ringInterval = window.setInterval(playBurst, 3800);
    } catch (e) {
      console.warn('[Audio Generator] Ringing tone error:', e);
    }
  }

  stopRinging() {
    if (this.ringInterval !== null) {
      clearInterval(this.ringInterval);
      this.ringInterval = null;
    }
  }

  playConnectedChime() {
    try {
      const ctx = this.getContext();
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.setValueAtTime(659.25, now + 0.1);
      gain.gain.setValueAtTime(0.1, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.3);
    } catch {
      // Ignore if AudioContext is locked prior to gesture
    }
  }

  playEndedChime() {
    try {
      const ctx = this.getContext();
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.setValueAtTime(330, now + 0.15);
      gain.gain.setValueAtTime(0.1, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.35);
    } catch {
      // Handled
    }
  }
}

export const toneGenerator = new AudioToneGenerator();

export class WebRTCConnection {
  public peerConnection: RTCPeerConnection | null = null;
  public localStream: MediaStream | null = null;
  public remoteStream: MediaStream = new MediaStream();
  public currentFacingMode: 'user' | 'environment' = 'user';
  public isAudioMuted = false;
  public isVideoMuted = false;

  private onRemoteStreamCallback?: (stream: MediaStream) => void;
  private onConnectionStateChange?: (state: RTCPeerConnectionState) => void;
  private onIceCandidateCallback?: (candidate: RTCCandidateItem) => void;
  private onRemoteTrackStateCallback?: () => void;

  private pendingCandidates: RTCCandidateItem[] = [];

  async initLocalMedia(type: 'audio' | 'video'): Promise<MediaStream> {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Media devices API is unavailable in this browser context. Ensure HTTPS is active.');
    }

    const constraints: MediaStreamConstraints = {
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
      video:
        type === 'video'
          ? {
              facingMode: this.currentFacingMode,
              width: { ideal: 1280 },
              height: { ideal: 720 },
            }
          : false,
    };

    try {
      this.localStream = await navigator.mediaDevices.getUserMedia(constraints);
      return this.localStream;
    } catch (err: any) {
      // If camera is unavailable or denied for a video call, try microphone-only real audio capture before throwing
      if (type === 'video' && (err?.name === 'NotFoundError' || err?.name === 'OverconstrainedError')) {
        try {
          this.localStream = await navigator.mediaDevices.getUserMedia({ audio: constraints.audio });
          this.isVideoMuted = true;
          return this.localStream;
        } catch (audioErr: any) {
          throw new Error(
            audioErr?.name === 'NotAllowedError'
              ? 'Microphone permission was denied. Please allow microphone access in your browser and tap Retry.'
              : 'No microphone or camera hardware detected. Connect a device and tap Retry.'
          );
        }
      }

      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        throw new Error(
          type === 'video'
            ? 'Camera and microphone access denied. Allow permissions in your browser address bar and tap Retry.'
            : 'Microphone access denied. Allow microphone permission in your browser and tap Retry.'
        );
      }

      if (err?.name === 'NotFoundError') {
        throw new Error(
          type === 'video'
            ? 'No camera or microphone found on this device.'
            : 'No microphone found on this device.'
        );
      }

      throw new Error(err?.message || 'Unable to access microphone or camera.');
    }
  }

  async setupPeerConnection(
    onRemoteStream: (stream: MediaStream) => void,
    onConnectionStateChange: (state: RTCPeerConnectionState) => void,
    onIceCandidate: (candidate: RTCCandidateItem) => void,
    onRemoteTrackStateChange?: () => void
  ): Promise<RTCPeerConnection> {
    this.onRemoteStreamCallback = onRemoteStream;
    this.onConnectionStateChange = onConnectionStateChange;
    this.onIceCandidateCallback = onIceCandidate;
    this.onRemoteTrackStateCallback = onRemoteTrackStateChange;
    this.pendingCandidates = [];

    const config = await fetchWebRTCConfig();
    this.peerConnection = new RTCPeerConnection({
      iceServers: config.iceServers,
      iceCandidatePoolSize: 10,
    });

    this.peerConnection.ontrack = (event) => {
      const track = event.track;
      if (event.streams && event.streams[0]) {
        event.streams[0].getTracks().forEach((t) => {
          if (!this.remoteStream.getTracks().some((existing) => existing.id === t.id)) {
            this.remoteStream.addTrack(t);
          }
        });
      } else if (track) {
        if (!this.remoteStream.getTracks().some((existing) => existing.id === track.id)) {
          this.remoteStream.addTrack(track);
        }
      }

      if (track) {
        track.onmute = () => this.onRemoteTrackStateCallback?.();
        track.onunmute = () => this.onRemoteTrackStateCallback?.();
        track.onended = () => this.onRemoteTrackStateCallback?.();
      }
      this.onRemoteStreamCallback?.(this.remoteStream);
    };

    this.peerConnection.onconnectionstatechange = () => {
      if (this.peerConnection) {
        const state = this.peerConnection.connectionState;
        this.onConnectionStateChange?.(state);
        if (state === 'connected') {
          toneGenerator.playConnectedChime();
        } else if (state === 'failed' || state === 'closed' || state === 'disconnected') {
          toneGenerator.playEndedChime();
        }
      }
    };

    this.peerConnection.onicecandidate = (event) => {
      if (event.candidate) {
        this.onIceCandidateCallback?.({
          candidate: event.candidate.candidate,
          sdpMid: event.candidate.sdpMid,
          sdpMLineIndex: event.candidate.sdpMLineIndex,
          usernameFragment: event.candidate.usernameFragment,
        });
      }
    };

    if (this.localStream) {
      this.localStream.getTracks().forEach((track) => {
        this.peerConnection?.addTrack(track, this.localStream!);
      });
    }

    return this.peerConnection;
  }

  async createOffer(): Promise<RTCSessionDescriptionInit> {
    if (!this.peerConnection) throw new Error('PeerConnection not initialized');
    const offer = await this.peerConnection.createOffer({
      offerToReceiveAudio: true,
      offerToReceiveVideo: true,
    });
    await this.peerConnection.setLocalDescription(offer);
    return {
      type: offer.type,
      sdp: offer.sdp,
    };
  }

  private async drainPendingCandidates(): Promise<void> {
    if (!this.peerConnection || !this.peerConnection.remoteDescription) return;
    const candidates = [...this.pendingCandidates];
    this.pendingCandidates = [];
    for (const cand of candidates) {
      try {
        await this.peerConnection.addIceCandidate(
          new RTCIceCandidate({
            candidate: cand.candidate,
            sdpMid: cand.sdpMid,
            sdpMLineIndex: cand.sdpMLineIndex,
            usernameFragment: cand.usernameFragment || undefined,
          })
        );
      } catch (err) {
        console.warn('[WebRTC] Draining candidate error:', err);
      }
    }
  }

  async handleAnswer(answer: RTCSessionDescriptionInit): Promise<void> {
    if (!this.peerConnection) throw new Error('PeerConnection not initialized');
    await this.peerConnection.setRemoteDescription(new RTCSessionDescription(answer));
    await this.drainPendingCandidates();
  }

  async createAnswer(offer: RTCSessionDescriptionInit): Promise<RTCSessionDescriptionInit> {
    if (!this.peerConnection) throw new Error('PeerConnection not initialized');
    await this.peerConnection.setRemoteDescription(new RTCSessionDescription(offer));
    const answer = await this.peerConnection.createAnswer();
    await this.peerConnection.setLocalDescription(answer);
    await this.drainPendingCandidates();
    return {
      type: answer.type,
      sdp: answer.sdp,
    };
  }

  async addRemoteCandidate(candidateItem: RTCCandidateItem): Promise<void> {
    if (!this.peerConnection || !this.peerConnection.remoteDescription) {
      this.pendingCandidates.push(candidateItem);
      return;
    }
    try {
      await this.peerConnection.addIceCandidate(
        new RTCIceCandidate({
          candidate: candidateItem.candidate,
          sdpMid: candidateItem.sdpMid,
          sdpMLineIndex: candidateItem.sdpMLineIndex,
          usernameFragment: candidateItem.usernameFragment || undefined,
        })
      );
    } catch (e) {
      console.warn('[WebRTC] Error adding ICE candidate:', e);
    }
  }

  toggleAudio(): boolean {
    if (!this.localStream) return this.isAudioMuted;
    this.isAudioMuted = !this.isAudioMuted;
    this.localStream.getAudioTracks().forEach((track) => {
      track.enabled = !this.isAudioMuted;
    });
    return this.isAudioMuted;
  }

  toggleVideo(): boolean {
    if (!this.localStream) return this.isVideoMuted;
    this.isVideoMuted = !this.isVideoMuted;
    this.localStream.getVideoTracks().forEach((track) => {
      track.enabled = !this.isVideoMuted;
    });
    return this.isVideoMuted;
  }

  async flipCamera(): Promise<void> {
    if (!this.localStream) return;
    const currentVideoTrack = this.localStream.getVideoTracks()[0];
    if (!currentVideoTrack) return;

    this.currentFacingMode = this.currentFacingMode === 'user' ? 'environment' : 'user';

    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: this.currentFacingMode },
      });
      const newVideoTrack = newStream.getVideoTracks()[0];

      const sender = this.peerConnection?.getSenders().find((s) => s.track?.kind === 'video');
      if (sender) {
        await sender.replaceTrack(newVideoTrack);
      }

      this.localStream.removeTrack(currentVideoTrack);
      currentVideoTrack.stop();
      this.localStream.addTrack(newVideoTrack);
    } catch (err) {
      console.warn('[WebRTC] Flip camera error:', err);
    }
  }

  teardown() {
    toneGenerator.stopRinging();
    if (this.localStream) {
      this.localStream.getTracks().forEach((track) => track.stop());
      this.localStream = null;
    }
    if (this.peerConnection) {
      this.peerConnection.close();
      this.peerConnection = null;
    }
    this.remoteStream = new MediaStream();
  }
}
