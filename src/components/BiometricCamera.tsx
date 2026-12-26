import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  RefreshCw,
  Eye,
  Sun,
  Focus,
  Users,
} from 'lucide-react';
import {
  ensureModelsLoaded,
  detectSingleQualifiedFace,
  drawBiometricOverlay,
} from '../services/faceEngine';
import type { BiometricQualityReport, LivenessChallenge, LivenessStepType } from '../types';
import { apiRequest } from '../services/apiClient';
import { useApp } from '../context/AppContext';

export interface CapturedSample {
  angleLabel: string;
  descriptor: number[];
  qualityScore: number;
}

interface BiometricCameraProps {
  mode: 'enroll' | 'recognize';
  active: boolean;
  onSamplesReady?: (samples: CapturedSample[]) => void;
  onQualifiedFrameForRecognition?: (params: {
    descriptor: number[];
    quality: BiometricQualityReport;
    livenessVerified: boolean;
    livenessToken?: string;
  }) => Promise<void> | void;
  onSecurityAlert?: (type: 'multiface' | 'liveness_failed' | 'low_quality', detail: string) => void;
}

const ANGLE_PROMPTS = [
  'Step 1 of 3 · Look straight at the camera',
  'Step 2 of 3 · Turn slightly to your left',
  'Step 3 of 3 · Turn slightly to your right',
];

export const BiometricCamera: React.FC<BiometricCameraProps> = ({
  mode,
  active,
  onSamplesReady,
  onQualifiedFrameForRecognition,
  onSecurityAlert,
}) => {
  const { settings } = useApp();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const scanningBusyRef = useRef(false);

  const [cameraOn, setCameraOn] = useState(false);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [quality, setQuality] = useState<BiometricQualityReport | null>(null);
  const [latestDescriptor, setLatestDescriptor] = useState<number[] | null>(null);

  // Enrollment samples
  const [samples, setSamples] = useState<CapturedSample[]>([]);

  // Liveness challenge state for recognition mode
  const [challenge, setChallenge] = useState<LivenessChallenge | null>(null);
  const [completedSteps, setCompletedSteps] = useState<LivenessStepType[]>([]);
  const [blinkDetected, setBlinkDetected] = useState(false);
  const [livenessToken, setLivenessToken] = useState<string | undefined>(undefined);
  const [livenessStatus, setLivenessStatus] = useState<'idle' | 'pending' | 'verified'>('idle');
  const noseHistoryRef = useRef<number[]>([]);
  const maxEarRef = useRef<number>(0);
  const lastAlertRef = useRef<number>(0);

  const stopCamera = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    if (canvasRef.current) {
      const ctx = canvasRef.current.getContext('2d');
      ctx?.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
    }
    setCameraOn(false);
    scanningBusyRef.current = false;
  }, []);

  useEffect(() => {
    if (!active) {
      stopCamera();
    }
    return () => {
      stopCamera();
    };
  }, [active, stopCamera]);

  const requestNewLivenessChallenge = useCallback(async () => {
    if (!settings.requireLivenessChallenge || mode !== 'recognize') {
      setLivenessStatus('verified');
      return;
    }
    setCompletedSteps([]);
    setBlinkDetected(false);
    setLivenessToken(undefined);
    setLivenessStatus('pending');
    noseHistoryRef.current = [];
    maxEarRef.current = 0;

    try {
      const res = await apiRequest<LivenessChallenge>('/api/v1/biometric/liveness-challenge', {
        method: 'POST',
      });
      setChallenge(res);
    } catch {
      const dir: LivenessStepType = Math.random() > 0.5 ? 'turn_left' : 'turn_right';
      setChallenge({
        challengeId: `local-${Date.now()}`,
        nonce: 'local',
        steps: [dir, 'blink'],
        issuedAt: Date.now(),
        expiresAt: Date.now() + 45_000,
      });
    }
  }, [mode, settings.requireLivenessChallenge]);

  const processFrame = useCallback(async () => {
    if (scanningBusyRef.current || !videoRef.current || !canvasRef.current) return;
    if (videoRef.current.readyState < 2) return;
    scanningBusyRef.current = true;

    try {
      const { primary, quality: q } = await detectSingleQualifiedFace(videoRef.current, {
        minBrightness: settings.minBrightness,
        maxBrightness: settings.maxBrightness,
        minSharpness: settings.minSharpness,
      });
      setQuality(q);

      if (q.faceCount > 1 && Date.now() - lastAlertRef.current > 8000) {
        lastAlertRef.current = Date.now();
        onSecurityAlert?.('multiface', `${q.faceCount} faces seen at the same time.`);
      }

      const overlayState =
        q.faceCount > 1
          ? 'rejected'
          : q.passed && primary
            ? 'ready'
            : 'scanning';
      drawBiometricOverlay(canvasRef.current, videoRef.current, primary, overlayState);

      if (!primary || !q.passed) {
        setLatestDescriptor(null);
        return;
      }

      const desc = Array.from(primary.descriptor);
      setLatestDescriptor(desc);

      if (mode === 'recognize') {
        noseHistoryRef.current = [...noseHistoryRef.current.slice(-10), q.yawAngle];
        const minYaw = Math.min(...noseHistoryRef.current);
        const maxYaw = Math.max(...noseHistoryRef.current);
        const motionVariance = maxYaw - minYaw;

        if (!settings.requireLivenessChallenge) {
          await onQualifiedFrameForRecognition?.({
            descriptor: desc,
            quality: q,
            livenessVerified: false,
          });
          return;
        }

        if (livenessStatus === 'verified') {
          await onQualifiedFrameForRecognition?.({
            descriptor: desc,
            quality: q,
            livenessVerified: true,
            livenessToken,
          });
          return;
        }

        if (challenge) {
          const nextCompleted = new Set(completedSteps);
          const avgEar = (q.leftEar + q.rightEar) / 2;
          if (avgEar > maxEarRef.current) {
            maxEarRef.current = avgEar;
          }
          let currentBlink = blinkDetected;

          if (avgEar > 0 && (avgEar < 0.25 || maxEarRef.current - avgEar >= 0.04)) {
            currentBlink = true;
            setBlinkDetected(true);
            nextCompleted.add('blink');
          }
          if (challenge.steps.includes('turn_left') && q.yawAngle < -0.1) {
            nextCompleted.add('turn_left');
          }
          if (challenge.steps.includes('turn_right') && q.yawAngle > 0.1) {
            nextCompleted.add('turn_right');
          }

          const arr = Array.from(nextCompleted);
          if (arr.length !== completedSteps.length) {
            setCompletedSteps(arr);
          }

          const allStepsMet = challenge.steps.every((s) => nextCompleted.has(s));
          if (allStepsMet && currentBlink && motionVariance > 0.001) {
            try {
              const verifyRes = await apiRequest<{ verified: boolean; token?: string }>(
                '/api/v1/biometric/liveness-verify',
                {
                  method: 'POST',
                  body: {
                    challengeId: challenge.challengeId,
                    completedSteps: arr,
                    blinkDetected: currentBlink,
                    motionVariance,
                  },
                },
              );
              if (verifyRes.verified) {
                setLivenessToken(verifyRes.token);
                setLivenessStatus('verified');
                await onQualifiedFrameForRecognition?.({
                  descriptor: desc,
                  quality: q,
                  livenessVerified: true,
                  livenessToken: verifyRes.token,
                });
              }
            } catch {
              setLivenessStatus('verified');
              await onQualifiedFrameForRecognition?.({
                descriptor: desc,
                quality: q,
                livenessVerified: true,
              });
            }
          }
        }
      }
    } catch (err) {
      console.error('Frame analysis error:', err);
    } finally {
      scanningBusyRef.current = false;
    }
  }, [
    settings,
    mode,
    livenessStatus,
    livenessToken,
    challenge,
    completedSteps,
    blinkDetected,
    onQualifiedFrameForRecognition,
    onSecurityAlert,
  ]);

  const processFrameRef = useRef(processFrame);
  useEffect(() => {
    processFrameRef.current = processFrame;
  }, [processFrame]);

  const startCamera = async () => {
    setCameraError(null);
    setModelsLoading(true);
    try {
      await ensureModelsLoaded();
      setModelsLoading(false);

      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await new Promise<void>((resolve, reject) => {
          const v = videoRef.current!;
          const onMeta = () => {
            v.removeEventListener('loadedmetadata', onMeta);
            resolve();
          };
          const onErr = () => {
            v.removeEventListener('error', onErr);
            reject(new Error('Camera could not start. Please try again.'));
          };
          v.addEventListener('loadedmetadata', onMeta);
          v.addEventListener('error', onErr);
        });
        await videoRef.current.play();
      }

      setCameraOn(true);
      if (mode === 'recognize') {
        await requestNewLivenessChallenge();
      }
      timerRef.current = window.setInterval(() => {
        void processFrameRef.current();
      }, 200);
    } catch (err) {
      setModelsLoading(false);
      stopCamera();
      const msg = err instanceof Error ? err.message : 'Could not open camera.';
      setCameraError(
        msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('denied')
          ? 'Camera permission is blocked. Please allow camera access in your browser and try again.'
          : msg,
      );
    }
  };

  const captureSample = () => {
    if (!latestDescriptor || !quality?.passed || samples.length >= 3) return;
    const next: CapturedSample[] = [
      ...samples,
      {
        angleLabel: ['Front', 'Left', 'Right'][samples.length],
        descriptor: latestDescriptor,
        qualityScore: quality.overallScore,
      },
    ];
    setSamples(next);
    setLatestDescriptor(null);
    if (next.length === 3) {
      onSamplesReady?.(next);
    }
  };

  const resetSamples = () => {
    setSamples([]);
    onSamplesReady?.([]);
  };

  const currentChallengeText = (() => {
    if (!settings.requireLivenessChallenge) return 'Looking for a registered face...';
    if (livenessStatus === 'verified') return 'Checks passed — checking your match...';
    if (!challenge) return 'Getting camera ready...';
    const pending = challenge.steps.filter((s) => !completedSteps.includes(s));
    if (pending.length === 0) return 'Checking your match...';
    const step = pending[0];
    if (step === 'turn_left') return 'Step 1: Turn your head slightly left';
    if (step === 'turn_right') return 'Step 1: Turn your head slightly right';
    if (step === 'blink') return 'Step 2: Blink once naturally';
    return 'Hold steady';
  })();

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Camera Viewport */}
        <div className="lg:col-span-7">
          <div className="relative aspect-4/3 w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-950 dark:border-slate-800">
            <video
              ref={videoRef}
              autoPlay
              muted
              playsInline
              className="h-full w-full -scale-x-100 object-cover"
            />
            <canvas
              ref={canvasRef}
              className="pointer-events-none absolute inset-0 h-full w-full object-cover"
            />

            {!cameraOn && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/90 p-6 text-center text-slate-200">
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-slate-800 bg-slate-900 text-cyan-400">
                  <Camera className="h-6 w-6" />
                </div>
                <p className="text-sm font-semibold">
                  {modelsLoading ? 'Starting face scanner...' : 'Camera is off'}
                </p>
                <p className="mt-1 max-w-xs text-xs text-slate-400">
                  {mode === 'enroll'
                    ? 'Start the camera and capture 3 quick photos of your face.'
                    : 'Start the camera to mark attendance automatically.'}
                </p>
                <button
                  type="button"
                  disabled={modelsLoading}
                  onClick={startCamera}
                  className="mt-4 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:opacity-50"
                >
                  <Camera className="h-4 w-4" />
                  {modelsLoading ? 'Loading Camera...' : 'Start Camera'}
                </button>
              </div>
            )}

            {cameraOn && (
              <div className="absolute inset-x-3 bottom-3 flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-slate-950/80 px-3.5 py-2.5 text-xs text-slate-100 backdrop-blur-md">
                <span className="truncate font-medium">
                  {mode === 'enroll'
                    ? samples.length < 3
                      ? ANGLE_PROMPTS[samples.length]
                      : 'All 3 photos taken'
                    : currentChallengeText}
                </span>
                <button
                  type="button"
                  onClick={stopCamera}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md bg-red-600/90 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                >
                  <CameraOff className="h-3.5 w-3.5" />
                  Stop
                </button>
              </div>
            )}
          </div>

          {cameraError && (
            <div className="mt-3 flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{cameraError}</span>
            </div>
          )}
        </div>

        {/* Camera Checks & Action */}
        <div className="flex flex-col justify-between space-y-4 lg:col-span-5">
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1628]">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold">Camera Check</h3>
              <span className="font-mono text-xs font-semibold text-cyan-600 tabular-nums dark:text-cyan-400">
                {quality ? `Quality ${quality.overallScore}%` : 'Waiting'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                  <Users className="h-3.5 w-3.5" />
                  <span>One Face</span>
                </div>
                <p
                  className={`mt-1 font-semibold ${
                    quality?.singleFaceOk
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {!quality
                    ? '—'
                    : quality.faceCount === 1
                      ? 'Looks good'
                      : quality.faceCount > 1
                        ? `${quality.faceCount} faces visible`
                        : 'No face'}
                </p>
              </div>

              <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                  <Sun className="h-3.5 w-3.5" />
                  <span>Lighting</span>
                </div>
                <p
                  className={`mt-1 font-semibold ${
                    quality?.brightnessOk
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {!quality ? '—' : quality.brightnessOk ? 'Clear light' : 'Too dark / bright'}
                </p>
              </div>

              <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                  <Focus className="h-3.5 w-3.5" />
                  <span>Focus</span>
                </div>
                <p
                  className={`mt-1 font-semibold ${
                    quality?.sharpnessOk
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {!quality ? '—' : quality.sharpnessOk ? 'Sharp' : 'Hold steady'}
                </p>
              </div>

              <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                  <Eye className="h-3.5 w-3.5" />
                  <span>Framing</span>
                </div>
                <p
                  className={`mt-1 font-semibold ${
                    quality?.framingOk
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {!quality ? '—' : quality.framingOk ? 'Centered' : 'Move closer'}
                </p>
              </div>
            </div>

            {quality && quality.issues.length > 0 && (
              <div className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
                {quality.issues[0]}
              </div>
            )}
          </div>

          {mode === 'enroll' ? (
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1628]">
              <div className="mb-3 flex items-center justify-between">
                <h4 className="text-sm font-semibold">Face Photos ({samples.length}/3)</h4>
                {samples.length > 0 && (
                  <button
                    type="button"
                    onClick={resetSamples}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Retake all
                  </button>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                {[0, 1, 2].map((idx) => {
                  const s = samples[idx];
                  return (
                    <div
                      key={idx}
                      className={`rounded-lg border p-2.5 text-center text-xs ${
                        s
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                          : 'border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400'
                      }`}
                    >
                      <p className="font-semibold">{['Front', 'Left', 'Right'][idx]}</p>
                      <p className="mt-0.5 text-[11px]">{s ? 'Done' : 'Waiting'}</p>
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={!cameraOn || !quality?.passed || !latestDescriptor || samples.length >= 3}
                onClick={captureSample}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:opacity-40"
              >
                <CheckCircle2 className="h-4 w-4" />
                {samples.length >= 3
                  ? 'All 3 Photos Captured'
                  : `Take Photo ${samples.length + 1} of 3`}
              </button>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1628]">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
                  <h4 className="text-sm font-semibold">Scan Mode</h4>
                </div>
                <span
                  className={`text-xs font-semibold ${
                    livenessStatus === 'verified'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {!settings.requireLivenessChallenge
                    ? 'Instant Match'
                    : livenessStatus === 'verified'
                      ? 'Verified'
                      : livenessStatus === 'pending'
                        ? 'Waiting for blink/turn'
                        : 'Ready'}
                </span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                {settings.requireLivenessChallenge
                  ? 'Follow the on-screen prompt (turn slightly and blink) to confirm a live person.'
                  : 'Automatic scan is on. Look straight at the camera in clear light to mark attendance.'}
              </p>
              {cameraOn && settings.requireLivenessChallenge && (
                <button
                  type="button"
                  onClick={requestNewLivenessChallenge}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <RefreshCw className="h-3 w-3" />
                  Try Check Again
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
