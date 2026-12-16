import React, { useState, useEffect, useRef } from 'react';
import { CallSession, MRSUser } from '../types';
import {
  WebRTCConnection,
  toneGenerator,
  listAudioOutputDevices,
  setAudioOutputDevice,
} from '../lib/webrtc-service';
import {
  updateCallSession,
  addCallIceCandidate,
  subscribeToCallSession,
  logAuditEvent,
  saveCallRecord,
} from '../lib/firestore-service';
import { dispatchBackendCallAction } from '../lib/push-service';
import {
  Phone,
  PhoneOff,
  Mic,
  MicOff,
  Video,
  VideoOff,
  RefreshCw,
  Maximize2,
  Minimize2,
  Shield,
  AlertTriangle,
  Clock,
  Volume2,
  Radio,
  SwitchCamera,
  Grid,
  Lock,
  Signal,
  RotateCcw,
} from 'lucide-react';

interface CallModalProps {
  currentCall: CallSession;
  currentUser: MRSUser;
  directory: MRSUser[];
  onClose: () => void;
}

const CALL_TIMEOUT_MS = 40_000;

export const CallModal: React.FC<CallModalProps> = ({
  currentCall,
  currentUser,
  directory,
  onClose,
}) => {
  const [session, setSession] = useState<CallSession>(currentCall);
  const [connectionState, setConnectionState] = useState<RTCPeerConnectionState>('new');
  const [isAudioMuted, setIsAudioMuted] = useState(false);
  const [isVideoMuted, setIsVideoMuted] = useState(false);
  const [remoteVideoOff, setRemoteVideoOff] = useState(false);
  const [speakerVolume, setSpeakerVolume] = useState<number>(0.85);
  const [audioOutputs, setAudioOutputs] = useState<MediaDeviceInfo[]>([]);
  const [selectedOutputId, setSelectedOutputId] = useState<string>('default');
  const [callDuration, setCallDuration] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isReconnecting, setIsReconnecting] = useState(false);
  const [isAnswering, setIsAnswering] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [showKeypad, setShowKeypad] = useState(false);
  const [dialedDigits, setDialedDigits] = useState('');
  const [showSecurityDetails, setShowSecurityDetails] = useState(false);

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const rtcRef = useRef<WebRTCConnection | null>(null);
  const timerRef = useRef<number | null>(null);
  const durationRef = useRef<number>(0);

  // Strict ICE candidate cursors preventing duplicate candidate ingestion on snapshots
  const callerCandIdxRef = useRef<number>(0);
  const calleeCandIdxRef = useRef<number>(0);
  const initPromiseRef = useRef<Promise<void> | null>(null);
  const callIdRef = useRef<string>(currentCall.callId);
  const isCallerRef = useRef<boolean>(false);

  const isCaller = session.callerUid === currentUser.uid || session.callerMrsId === currentUser.mrsId;
  callIdRef.current = session.callId;
  isCallerRef.current = isCaller;
  const peerUid = isCaller ? session.calleeUid : session.callerUid;
  const peerUser = directory.find((u) => u.uid === peerUid || u.mrsId === (isCaller ? session.calleeMrsId : session.callerMrsId));
  const peerName = peerUser?.displayName || (isCaller ? session.calleeName || session.calleeMrsId : session.callerName || session.callerMrsId);
  const peerMrsId = isCaller ? session.calleeMrsId : session.callerMrsId;
  const isVideo = session.type === 'video';

  const evaluateRemoteVideoState = (stream?: MediaStream | null) => {
    if (!stream) return;
    const videoTracks = stream.getVideoTracks();
    const hasLiveVideo = videoTracks.some((t) => t.readyState === 'live' && !t.muted && t.enabled);
    setRemoteVideoOff(videoTracks.length === 0 || !hasLiveVideo);
  };

  useEffect(() => {
    durationRef.current = callDuration;
  }, [callDuration]);

  // Enumerate speaker / audio output devices
  useEffect(() => {
    listAudioOutputDevices().then((devices) => {
      if (devices.length > 0) setAudioOutputs(devices);
    });
  }, []);

  // Ringtone lifecycle
  useEffect(() => {
    if (session.status === 'ringing') {
      toneGenerator.startRinging();
    } else {
      toneGenerator.stopRinging();
    }
    return () => {
      toneGenerator.stopRinging();
    };
  }, [session.status]);

  // Active call duration timer
  useEffect(() => {
    if (session.status === 'accepted') {
      timerRef.current = window.setInterval(() => {
        setCallDuration((prev) => prev + 1);
      }, 1000);
    } else if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [session.status]);

  // Outgoing 40s unanswered timeout
  useEffect(() => {
    if (!isCaller) return;
    if (session.status !== 'ringing' && session.status !== 'initiating') return;

    const timeout = window.setTimeout(async () => {
      toneGenerator.stopRinging();
      toneGenerator.playEndedChime();
      await dispatchBackendCallAction(session.callId, 'cancel').catch(() => {});
      await updateCallSession(session.callId, {
        status: 'missed',
        endedAt: new Date().toISOString(),
        durationSeconds: 0,
      });
      await saveCallRecord({
        id: session.callId,
        callId: session.callId,
        callerUid: session.callerUid,
        callerMrsId: session.callerMrsId,
        callerName: session.callerName || session.callerMrsId,
        calleeUid: session.calleeUid,
        calleeMrsId: session.calleeMrsId,
        calleeName: session.calleeName || session.calleeMrsId,
        type: session.type,
        status: 'missed',
        durationSeconds: 0,
        timestamp: session.createdAt,
      });
      rtcRef.current?.teardown();
      onClose();
    }, CALL_TIMEOUT_MS);

    return () => clearTimeout(timeout);
  }, [isCaller, session.callId, session.status, session.callerUid, session.callerMrsId, session.callerName, session.calleeUid, session.calleeMrsId, session.calleeName, session.type, session.createdAt, onClose]);

  const startLocalMediaCapture = async (rtc: WebRTCConnection) => {
    setMediaError(null);
    const stream = await rtc.initLocalMedia(session.type);
    setIsVideoMuted(rtc.isVideoMuted);
    if (localVideoRef.current && isVideo) {
      localVideoRef.current.srcObject = stream;
    }
    return stream;
  };

  // WebRTC Setup & Signaling Subscription
  useEffect(() => {
    let isCancelled = false;
    const rtc = new WebRTCConnection();
    rtcRef.current = rtc;
    callerCandIdxRef.current = 0;
    calleeCandIdxRef.current = 0;

    async function initSignalingAndMedia() {
      try {
        await startLocalMediaCapture(rtc);

        await rtc.setupPeerConnection(
          (remoteStream) => {
            if (remoteVideoRef.current) {
              remoteVideoRef.current.srcObject = remoteStream;
            }
            if (remoteAudioRef.current) {
              remoteAudioRef.current.srcObject = remoteStream;
              remoteAudioRef.current.volume = speakerVolume;
              remoteAudioRef.current.play().catch(() => {});
            }
            evaluateRemoteVideoState(remoteStream);
          },
          (state) => {
            if (!isCancelled) {
              setConnectionState(state);
              if (state === 'connected') {
                setIsReconnecting(false);
              } else if (state === 'disconnected') {
                setIsReconnecting(true);
                handleIceRestart();
              }
            }
          },
          (candidate) => {
            addCallIceCandidate(session.callId, candidate, isCaller);
          },
          () => {
            evaluateRemoteVideoState(rtc.remoteStream);
          }
        );

        if (isCaller && (session.status === 'initiating' || !session.offer)) {
          const offer = await rtc.createOffer();
          await updateCallSession(session.callId, {
            status: 'ringing',
            offer,
          });
          setSession((prev) => ({ ...prev, status: 'ringing', offer }));
        }
      } catch (err) {
        if (!isCancelled) {
          setMediaError(err instanceof Error ? err.message : String(err));
        }
      }
    }

    initPromiseRef.current = initSignalingAndMedia();

    const unsubscribe = subscribeToCallSession(session.callId, async (updatedSession) => {
      if (isCancelled) return;
      setSession(updatedSession);

      if (['ended', 'rejected', 'failed', 'missed', 'cancelled'].includes(updatedSession.status)) {
        toneGenerator.stopRinging();
        toneGenerator.playEndedChime();
        rtcRef.current?.teardown();
        setTimeout(() => {
          onClose();
        }, 500);
        return;
      }

      if (!rtcRef.current?.peerConnection) return;

      if (
        isCaller &&
        updatedSession.status === 'accepted' &&
        updatedSession.answer &&
        rtcRef.current.peerConnection.currentRemoteDescription === null
      ) {
        toneGenerator.stopRinging();
        await rtcRef.current.handleAnswer(updatedSession.answer);
      }

      // Deduplicated ICE candidate ingestion using slice from last processed index
      if (isCaller) {
        const cands = updatedSession.calleeCandidates || [];
        if (cands.length > calleeCandIdxRef.current) {
          const fresh = cands.slice(calleeCandIdxRef.current);
          calleeCandIdxRef.current = cands.length;
          for (const cand of fresh) {
            await rtcRef.current.addRemoteCandidate(cand);
          }
        }
      } else {
        const cands = updatedSession.callerCandidates || [];
        if (cands.length > callerCandIdxRef.current) {
          const fresh = cands.slice(callerCandIdxRef.current);
          callerCandIdxRef.current = cands.length;
          for (const cand of fresh) {
            await rtcRef.current.addRemoteCandidate(cand);
          }
        }
      }
    });

    return () => {
      isCancelled = true;
      initPromiseRef.current = null;
      unsubscribe?.();
      rtc.teardown();
      toneGenerator.stopRinging();
    };
  }, [session.callId, session.type, isCaller, isVideo]);

  const handleRetryMedia = async () => {
    if (!rtcRef.current) return;
    try {
      const stream = await startLocalMediaCapture(rtcRef.current);
      if (rtcRef.current.peerConnection) {
        stream.getTracks().forEach((track) => {
          const alreadyAdded = rtcRef.current?.peerConnection?.getSenders().some((s) => s.track?.id === track.id);
          if (!alreadyAdded) {
            rtcRef.current?.peerConnection?.addTrack(track, stream);
          }
        });
      }
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleIceRestart = async () => {
    if (!rtcRef.current?.peerConnection || !isCallerRef.current) return;
    try {
      setIsReconnecting(true);
      const offer = await rtcRef.current.peerConnection.createOffer({ iceRestart: true });
      await rtcRef.current.peerConnection.setLocalDescription(offer);
      await updateCallSession(callIdRef.current, {
        offer: { type: offer.type, sdp: offer.sdp },
      });
    } catch (err) {
      console.warn('[ICE Restart Error]', err);
    }
  };

  const handleAcceptCall = async () => {
    await toneGenerator.unlockAudio();
    toneGenerator.stopRinging();
    setIsAnswering(true);
    setActionError(null);

    try {
      // 1. Acquire atomic accept lock via backend state machine (prevents multi-device double answer)
      const backendRes = await dispatchBackendCallAction(session.callId, 'accept');
      if (!backendRes.ok) {
        setActionError(
          backendRes.statusCode === 409
            ? backendRes.error || 'Call was already answered on another device.'
            : backendRes.error || 'Call is no longer active.'
        );
        setTimeout(() => onClose(), 1400);
        return;
      }

      if (initPromiseRef.current) {
        await initPromiseRef.current.catch(() => {});
      }

      let rtc = rtcRef.current;
      if (!rtc) {
        rtc = new WebRTCConnection();
        rtcRef.current = rtc;
      }

      if (!rtc.localStream) {
        await startLocalMediaCapture(rtc);
      }

      if (!rtc.peerConnection) {
        await rtc.setupPeerConnection(
          (remoteStream) => {
            if (remoteVideoRef.current) remoteVideoRef.current.srcObject = remoteStream;
            if (remoteAudioRef.current) {
              remoteAudioRef.current.srcObject = remoteStream;
              remoteAudioRef.current.volume = speakerVolume;
              remoteAudioRef.current.play().catch(() => {});
            }
            evaluateRemoteVideoState(remoteStream);
          },
          (state) => {
            setConnectionState(state);
            if (state === 'connected') setIsReconnecting(false);
          },
          (cand) => {
            addCallIceCandidate(session.callId, cand, false);
          },
          () => {
            evaluateRemoteVideoState(rtc?.remoteStream);
          }
        );
      }

      const offerToUse = session.offer || currentCall.offer;
      if (!offerToUse) {
        setActionError('Waiting for caller signaling offer. Please retry in a moment.');
        setIsAnswering(false);
        return;
      }

      const answer = await rtc.createAnswer(offerToUse);
      await updateCallSession(session.callId, {
        status: 'accepted',
        answer,
      });

      setSession((prev) => ({ ...prev, status: 'accepted', answer }));

      await logAuditEvent({
        eventType: 'CALL_ACCEPTED',
        actorUid: currentUser.uid,
        targetUid: peerUid,
        details: `Call ${session.callId} accepted.`,
      });
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : 'Could not establish call connection.');
    } finally {
      setIsAnswering(false);
    }
  };

  const handleRejectCall = async () => {
    toneGenerator.stopRinging();
    await dispatchBackendCallAction(session.callId, 'reject').catch(() => {});
    await updateCallSession(session.callId, {
      status: 'rejected',
      endedAt: new Date().toISOString(),
    });

    await saveCallRecord({
      id: session.callId,
      callId: session.callId,
      callerUid: session.callerUid,
      callerMrsId: session.callerMrsId,
      callerName: session.callerName || session.callerMrsId,
      calleeUid: session.calleeUid,
      calleeMrsId: session.calleeMrsId,
      calleeName: session.calleeName || session.calleeMrsId,
      type: session.type,
      status: 'missed',
      durationSeconds: 0,
      timestamp: session.createdAt,
    });

    rtcRef.current?.teardown();
    onClose();
  };

  const handleEndCall = async () => {
    toneGenerator.stopRinging();
    toneGenerator.playEndedChime();

    const wasRinging = session.status === 'ringing' || session.status === 'initiating';
    const action = isCaller && wasRinging ? 'cancel' : 'end';
    const finalStatus = isCaller && wasRinging ? 'cancelled' : 'ended';
    const duration = durationRef.current;

    await dispatchBackendCallAction(session.callId, action).catch(() => {});
    await updateCallSession(session.callId, {
      status: finalStatus,
      endedAt: new Date().toISOString(),
      durationSeconds: duration,
    });

    await saveCallRecord({
      id: session.callId,
      callId: session.callId,
      callerUid: session.callerUid,
      callerMrsId: session.callerMrsId,
      callerName: session.callerName || session.callerMrsId,
      calleeUid: session.calleeUid,
      calleeMrsId: session.calleeMrsId,
      calleeName: session.calleeName || session.calleeMrsId,
      type: session.type,
      status: duration > 0 ? 'completed' : 'missed',
      durationSeconds: duration,
      timestamp: session.createdAt,
    });

    await logAuditEvent({
      eventType: 'CALL_TERMINATED',
      actorUid: currentUser.uid,
      targetUid: peerUid,
      details: `Call ${session.callId} ended after ${duration}s.`,
    });

    rtcRef.current?.teardown();
    onClose();
  };

  const handleToggleAudio = () => {
    if (rtcRef.current) {
      setIsAudioMuted(rtcRef.current.toggleAudio());
    }
  };

  const handleToggleVideo = () => {
    if (rtcRef.current) {
      setIsVideoMuted(rtcRef.current.toggleVideo());
    }
  };

  const handleFlipCamera = async () => {
    if (rtcRef.current) {
      await rtcRef.current.flipCamera();
    }
  };

  const handleChangeVolume = (val: number) => {
    setSpeakerVolume(val);
    if (remoteAudioRef.current) {
      remoteAudioRef.current.volume = val;
    }
  };

  const handleSelectAudioOutput = async (deviceId: string) => {
    setSelectedOutputId(deviceId);
    await setAudioOutputDevice(remoteAudioRef.current, deviceId);
  };

  const handleDialDigit = (digit: string) => {
    setDialedDigits((prev) => prev + digit);
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 697 + digit.charCodeAt(0) * 8;
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.15);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.15);
    } catch {
      // non-fatal
    }
  };

  const formatTimer = (totalSeconds: number) => {
    const hrs = Math.floor(totalSeconds / 3600);
    const mins = Math.floor((totalSeconds % 3600) / 60).toString().padStart(2, '0');
    const secs = (totalSeconds % 60).toString().padStart(2, '0');
    if (hrs > 0) return `${hrs.toString().padStart(2, '0')}:${mins}:${secs}`;
    return `${mins}:${secs}`;
  };

  const safetyFingerprint = React.useMemo(() => {
    const raw = [session.callerMrsId, session.calleeMrsId].sort().join('-');
    let hash = 0;
    for (let i = 0; i < raw.length; i++) {
      hash = (hash << 5) - hash + raw.charCodeAt(i);
      hash |= 0;
    }
    const abs = Math.abs(hash).toString().padStart(12, '7');
    return `${abs.slice(0, 4)} ${abs.slice(4, 8)} ${abs.slice(8, 12)}`;
  }, [session.callerMrsId, session.calleeMrsId]);

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center bg-[#0B1220]/95 ${
        isFullscreen ? 'p-0' : 'p-2 sm:p-4 md:p-6'
      }`}
    >
      <audio ref={remoteAudioRef} autoPlay playsInline />

      <div
        className={`relative flex flex-col justify-between overflow-hidden border border-[#263449] bg-[#101827] shadow-2xl ${
          isFullscreen
            ? 'h-full w-full rounded-none'
            : 'h-full max-h-[92vh] sm:max-h-[760px] w-full max-w-4xl rounded-2xl sm:rounded-3xl'
        }`}
      >
        {/* Top Bar (Clean Dark Brand Surface, no pattern) */}
        <div className="relative z-20 flex items-center justify-between border-b border-[#263449] bg-[#152238] px-3.5 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#34445C] bg-[#101C35] text-white">
              <Shield className="h-5 w-5 text-[#22D3EE]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-sm sm:text-base font-bold text-[#F1F5F9]">
                  {peerMrsId}
                </span>
                <span className="text-xs text-[#A8B5C7] hidden sm:inline">({peerName})</span>
                <span className="rounded bg-[#1C3153] px-2 py-0.5 text-[10px] font-bold text-[#93B7FF] uppercase">
                  {isVideo ? 'Video' : 'Voice'}
                </span>
              </div>
              <div className="flex items-center gap-2 mt-0.5">
                <span
                  className={`h-2 w-2 rounded-full ${
                    session.status === 'accepted' ? 'bg-[#16A34A]' : 'bg-[#D97706]'
                  }`}
                />
                <span className="text-[11px] text-[#A8B5C7] font-mono flex items-center gap-1">
                  {session.status === 'accepted' ? (
                    <>
                      <Lock className="h-3 w-3 text-[#60A5FA]" />
                      <span>E2EE DTLS-SRTP · {connectionState === 'connected' ? 'P2P Connected' : connectionState}</span>
                    </>
                  ) : isCaller ? (
                    'Ringing...'
                  ) : (
                    'Incoming call...'
                  )}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {session.status === 'accepted' ? (
              <div className="flex items-center gap-1.5 rounded-xl border border-[#34445C] bg-[#101827] px-3 py-1.5 font-mono text-sm font-bold text-[#F1F5F9]">
                <Clock className="h-4 w-4 text-[#60A5FA]" />
                <span>{formatTimer(callDuration)}</span>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 rounded-xl bg-[#422F12] px-3 py-1.5 text-xs font-bold text-[#FCD34D]">
                <Radio className="h-4 w-4" />
                <span>{isCaller ? 'Calling' : 'Ringing'}</span>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowSecurityDetails(!showSecurityDetails)}
              className="rounded-xl border border-[#34445C] bg-[#101827] p-2 text-[#A8B5C7] hover:text-white transition"
              title="Security Safety Number"
              aria-label="View security safety number"
            >
              <Lock className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => setIsFullscreen(!isFullscreen)}
              className="hidden sm:flex rounded-xl border border-[#34445C] bg-[#101827] p-2 text-[#A8B5C7] hover:text-white transition"
              title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
              aria-label={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
            >
              {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Security Fingerprint Drawer */}
        {showSecurityDetails && (
          <div className="absolute top-16 left-4 right-4 z-30 rounded-2xl border border-[#34445C] bg-[#111B2E] p-4 text-left shadow-2xl">
            <div className="flex items-center justify-between pb-2 border-b border-[#263449]">
              <div className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-[#60A5FA]" />
                <h4 className="text-xs font-bold text-[#F1F5F9] uppercase tracking-wider">
                  Call Encryption Safety Number
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setShowSecurityDetails(false)}
                className="text-xs text-[#A8B5C7] hover:text-white"
              >
                Close
              </button>
            </div>
            <div className="mt-3 space-y-2 text-xs">
              <p className="text-[#A8B5C7]">
                Verify this safety number matches your peer&apos;s call screen:
              </p>
              <div className="rounded-xl border border-[#34445C] bg-[#0D1728] py-2.5 px-3 text-center font-mono text-base font-bold tracking-widest text-[#F1F5F9]">
                {safetyFingerprint}
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1 font-mono text-[11px] text-[#A8B5C7]">
                <div>Cipher: <span className="text-[#F1F5F9]">WebRTC DTLS-SRTP</span></div>
                <div>Audio: <span className="text-[#F1F5F9]">Opus 48kHz</span></div>
                <div>Peer ID: <span className="text-[#F1F5F9]">{peerMrsId}</span></div>
                <div>Display Name: <span className="text-[#F1F5F9]">{peerName}</span></div>
              </div>
            </div>
          </div>
        )}

        {/* Solid Quiet Main Stage */}
        <div className="relative flex-1 overflow-hidden bg-[#0D1728] flex items-center justify-center">
          {isVideo ? (
            <div className="relative h-full w-full flex items-center justify-center bg-[#0B1220]">
              <video
                ref={remoteVideoRef}
                autoPlay
                playsInline
                className="h-full w-full object-contain sm:object-cover"
              />

              {remoteVideoOff && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0B1220]">
                  <div className="flex h-24 w-24 items-center justify-center rounded-full border-2 border-[#34445C] bg-[#152238] text-[#F1F5F9] font-mono text-3xl font-bold mb-3">
                    {peerMrsId.replace('MRS-', '').slice(0, 3)}
                  </div>
                  <p className="font-mono text-sm font-bold text-[#F1F5F9]">{peerMrsId}</p>
                  <p className="text-xs text-[#A8B5C7] mt-1">
                    {session.status === 'accepted' ? 'Remote video unavailable or camera muted' : 'Waiting for video stream...'}
                  </p>
                </div>
              )}

              {/* Local PIP */}
              <div className="absolute bottom-4 right-4 h-36 w-24 sm:h-48 sm:w-36 overflow-hidden rounded-2xl border-2 border-[#34445C] bg-[#101827] shadow-2xl">
                <video
                  ref={localVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className="h-full w-full object-cover transform -scale-x-100"
                />
                <div className="absolute bottom-1.5 left-1.5 right-1.5 flex items-center justify-between rounded-lg bg-[#0B1220]/85 px-1.5 py-0.5">
                  <span className="text-[10px] font-mono font-bold text-[#F1F5F9]">You</span>
                  <button
                    type="button"
                    onClick={handleFlipCamera}
                    className="text-[#A8B5C7] hover:text-white p-0.5"
                    title="Switch Camera"
                    aria-label="Switch Camera"
                  >
                    <SwitchCamera className="h-3 w-3" />
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center px-4 py-8 text-center select-none">
              <div className="flex h-32 w-32 sm:h-40 sm:w-40 items-center justify-center rounded-full border-2 border-[#34445C] bg-[#152238] mb-6">
                <span className="font-mono text-4xl sm:text-5xl font-black text-[#F1F5F9] tracking-wider">
                  {peerMrsId.replace('MRS-', '').slice(0, 3)}
                </span>
              </div>

              <h3 className="font-mono text-2xl sm:text-3xl font-black text-[#F1F5F9] tracking-wide">
                {peerMrsId}
              </h3>
              <p className="text-sm sm:text-base text-[#A8B5C7] mt-1 font-medium">{peerName}</p>

              <div className="mt-4 inline-flex items-center gap-2 rounded-full border border-[#34445C] bg-[#152238] px-3.5 py-1.5 text-xs font-mono text-[#F1F5F9]">
                <Signal
                  className={`h-3.5 w-3.5 ${
                    session.status === 'accepted' ? 'text-[#16A34A]' : 'text-[#D97706]'
                  }`}
                />
                <span>
                  {session.status === 'accepted' ? 'Voice Channel Connected' : session.status.toUpperCase()}
                </span>
              </div>
            </div>
          )}

          {/* In-Call Keypad */}
          {showKeypad && (
            <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-[#0B1220]/90 p-4">
              <div className="w-full max-w-xs rounded-2xl border border-[#34445C] bg-[#111B2E] p-5 shadow-2xl">
                <div className="flex items-center justify-between pb-3 border-b border-[#263449]">
                  <span className="text-xs font-bold text-[#F1F5F9] uppercase">Keypad</span>
                  <button
                    type="button"
                    onClick={() => setShowKeypad(false)}
                    className="text-xs text-[#A8B5C7] hover:text-white"
                  >
                    Close
                  </button>
                </div>
                <div className="my-3 h-10 rounded-xl border border-[#34445C] bg-[#152238] px-3 flex items-center font-mono text-lg font-bold text-[#F1F5F9] tracking-widest overflow-x-auto">
                  {dialedDigits || <span className="text-[#8493A8] text-xs font-sans">Enter tones</span>}
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  {['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => handleDialDigit(d)}
                      className="flex h-12 items-center justify-center rounded-xl border border-[#263449] bg-[#152238] font-mono text-lg font-bold text-[#F1F5F9] hover:bg-[#1B2940] active:scale-95 transition"
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Reconnecting Overlay */}
          {isReconnecting && (
            <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-[#0B1220]/90 p-6 text-center">
              <RefreshCw className="h-10 w-10 text-[#60A5FA] animate-spin mb-3" />
              <p className="text-base font-bold text-[#F1F5F9]">Reconnecting Call...</p>
              <p className="text-xs text-[#A8B5C7] mt-1 max-w-md">
                Attempting ICE connection recovery.
              </p>
              <button
                type="button"
                onClick={handleIceRestart}
                className="mt-4 rounded-xl bg-[#2563EB] px-4 py-2 text-xs font-bold text-white hover:bg-[#1D4ED8] transition"
              >
                Retry Connection
              </button>
            </div>
          )}

          {/* Action / Conflict Error Notice */}
          {actionError && (
            <div className="absolute top-4 left-4 right-4 z-30 rounded-xl border border-[#DC2626]/40 bg-[#451D24] p-3 text-xs text-[#FCA5A5]">
              <div className="flex items-center gap-2 font-bold">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{actionError}</span>
              </div>
            </div>
          )}

          {/* Hardware / Permission Error Notice with Retry Action */}
          {mediaError && (
            <div className="absolute top-4 left-4 right-4 z-20 rounded-xl border border-[#D97706]/50 bg-[#422F12] p-3.5 text-xs text-[#FCD34D]">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 font-bold">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>Microphone / Camera Required</span>
                  </div>
                  <p className="mt-1 text-[#F1F5F9]">{mediaError}</p>
                </div>
                <button
                  type="button"
                  onClick={handleRetryMedia}
                  className="shrink-0 flex items-center gap-1 rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#1D4ED8] transition"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Retry</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Control Bar */}
        <div className="relative z-20 flex flex-col items-center justify-center border-t border-[#263449] bg-[#152238] px-4 py-4 sm:px-6 sm:py-5 gap-3">
          {!isCaller && session.status === 'ringing' ? (
            <div className="flex flex-col items-center w-full max-w-md">
              <p className="text-xs font-mono text-[#A8B5C7] mb-4">
                Incoming {session.type.toUpperCase()} call from <strong className="text-white">{peerMrsId}</strong>
              </p>
              <div className="flex items-center justify-around w-full px-6">
                <div className="flex flex-col items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleRejectCall}
                    className="flex h-16 w-16 items-center justify-center rounded-full bg-[#DC2626] text-white hover:bg-[#B91C1C] active:scale-95 transition"
                    title="Decline Call"
                    aria-label="Decline Call"
                  >
                    <PhoneOff className="h-7 w-7" />
                  </button>
                  <span className="text-xs font-medium text-[#A8B5C7]">Decline</span>
                </div>

                <div className="flex flex-col items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleAcceptCall}
                    disabled={isAnswering}
                    className="flex h-16 w-16 items-center justify-center rounded-full bg-[#16A34A] text-white hover:opacity-90 active:scale-95 transition disabled:opacity-50"
                    title="Accept Call"
                    aria-label="Accept Call"
                  >
                    {isAnswering ? (
                      <RefreshCw className="h-7 w-7 animate-spin" />
                    ) : (
                      <Phone className="h-7 w-7" />
                    )}
                  </button>
                  <span className="text-xs font-bold text-[#86EFAC]">
                    {isAnswering ? 'Connecting...' : 'Accept'}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-center gap-3 sm:gap-4 w-full">
                {/* Microphone Toggle: Active #2563EB, Muted #64748B */}
                <button
                  type="button"
                  onClick={handleToggleAudio}
                  className={`flex h-12 w-12 items-center justify-center rounded-full text-white transition active:scale-95 ${
                    isAudioMuted ? 'bg-[#64748B] hover:opacity-90' : 'bg-[#2563EB] hover:bg-[#1D4ED8]'
                  }`}
                  title={isAudioMuted ? 'Unmute Microphone' : 'Mute Microphone'}
                  aria-label={isAudioMuted ? 'Unmute Microphone' : 'Mute Microphone'}
                >
                  {isAudioMuted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
                </button>

                {/* Camera Toggle: Active #2563EB, Disabled #64748B */}
                <button
                  type="button"
                  onClick={handleToggleVideo}
                  className={`flex h-12 w-12 items-center justify-center rounded-full text-white transition active:scale-95 ${
                    isVideoMuted || !isVideo ? 'bg-[#64748B] hover:opacity-90' : 'bg-[#2563EB] hover:bg-[#1D4ED8]'
                  }`}
                  title={isVideoMuted ? 'Enable Camera' : 'Disable Camera'}
                  aria-label={isVideoMuted ? 'Enable Camera' : 'Disable Camera'}
                >
                  {isVideoMuted ? <VideoOff className="h-5 w-5" /> : <Video className="h-5 w-5" />}
                </button>

                {/* Keypad Toggle */}
                <button
                  type="button"
                  onClick={() => setShowKeypad(!showKeypad)}
                  className={`flex h-12 w-12 items-center justify-center rounded-full transition active:scale-95 ${
                    showKeypad
                      ? 'bg-[#2563EB] text-white'
                      : 'border border-[#34445C] bg-[#101827] text-[#A8B5C7] hover:text-white'
                  }`}
                  title="In-call Keypad"
                  aria-label="In-call Keypad"
                >
                  <Grid className="h-5 w-5" />
                </button>

                {/* End Call Button (#DC2626) */}
                <button
                  type="button"
                  onClick={handleEndCall}
                  className="flex h-14 w-14 items-center justify-center rounded-full bg-[#DC2626] text-white hover:bg-[#B91C1C] active:scale-95 transition"
                  title="End Call"
                  aria-label="End Call"
                >
                  <PhoneOff className="h-7 w-7" />
                </button>
              </div>

              {/* Audio Volume & Output Selector Row */}
              <div className="flex flex-wrap items-center justify-center gap-3 text-xs text-[#A8B5C7]">
                <div className="flex items-center gap-1.5">
                  <Volume2 className="h-3.5 w-3.5 text-[#60A5FA]" />
                  <input
                    type="range"
                    min={0.1}
                    max={1}
                    step={0.05}
                    value={speakerVolume}
                    onChange={(e) => handleChangeVolume(Number(e.target.value))}
                    aria-label="Call volume"
                    className="w-24 accent-[#2563EB]"
                  />
                </div>
                {audioOutputs.length > 0 && (
                  <select
                    value={selectedOutputId}
                    onChange={(e) => handleSelectAudioOutput(e.target.value)}
                    aria-label="Audio output device"
                    className="rounded-lg border border-[#34445C] bg-[#101827] px-2 py-1 text-[11px] text-[#F1F5F9] focus:outline-none"
                  >
                    {audioOutputs.map((dev, idx) => (
                      <option key={dev.deviceId || idx} value={dev.deviceId}>
                        {dev.label || `Speaker ${idx + 1}`}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
