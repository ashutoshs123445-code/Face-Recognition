import type {
  BiometricQualityReport,
  PersonRecord,
  RecognitionMatchResult,
} from '../types';

export const MODEL_URL = 'https://cdn.jsdelivr.net/gh/justadudewhohacks/face-api.js/weights';

interface FaceApiLandmarkPoint {
  x: number;
  y: number;
}

interface FaceApiLandmarks {
  getLeftEye(): FaceApiLandmarkPoint[];
  getRightEye(): FaceApiLandmarkPoint[];
  getNose(): FaceApiLandmarkPoint[];
  getJawOutline(): FaceApiLandmarkPoint[];
}

export interface FaceApiDetectionResult {
  detection: {
    box: { x: number; y: number; width: number; height: number };
    score: number;
  };
  landmarks: FaceApiLandmarks;
  descriptor: Float32Array;
}

interface FaceApiGlobal {
  nets: {
    tinyFaceDetector: { loadFromUri: (url: string) => Promise<void>; isLoaded: boolean };
    faceLandmark68Net: { loadFromUri: (url: string) => Promise<void>; isLoaded: boolean };
    faceRecognitionNet: { loadFromUri: (url: string) => Promise<void>; isLoaded: boolean };
  };
  TinyFaceDetectorOptions: new (opts: { inputSize: number; scoreThreshold: number }) => unknown;
  detectAllFaces: (input: HTMLVideoElement | HTMLCanvasElement, options: unknown) => {
    withFaceLandmarks: () => {
      withFaceDescriptors: () => Promise<FaceApiDetectionResult[]>;
    };
  };
}

declare global {
  interface Window {
    faceapi?: FaceApiGlobal;
  }
}

let modelsLoadedPromise: Promise<void> | null = null;
let analysisCanvas: HTMLCanvasElement | null = null;

function getAnalysisCanvas(): HTMLCanvasElement {
  if (!analysisCanvas) {
    analysisCanvas = document.createElement('canvas');
  }
  return analysisCanvas;
}

export async function waitForFaceApi(timeoutMs = 15000): Promise<FaceApiGlobal> {
  const start = Date.now();
  while (!window.faceapi) {
    if (Date.now() - start > timeoutMs) {
      throw new Error('Face recognition library failed to load from CDN.');
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  return window.faceapi;
}

export async function ensureModelsLoaded(): Promise<void> {
  if (!modelsLoadedPromise) {
    modelsLoadedPromise = (async () => {
      const faceapi = await waitForFaceApi();
      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
        faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
        faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL),
      ]);
    })().catch((err) => {
      modelsLoadedPromise = null;
      throw err;
    });
  }
  return modelsLoadedPromise;
}

export function isModelsLoaded(): boolean {
  const f = window.faceapi;
  return Boolean(
    f &&
      f.nets.tinyFaceDetector.isLoaded &&
      f.nets.faceLandmark68Net.isLoaded &&
      f.nets.faceRecognitionNet.isLoaded,
  );
}

function pointDist(a: FaceApiLandmarkPoint, b: FaceApiLandmarkPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function computeEyeAspectRatio(eye: FaceApiLandmarkPoint[]): number {
  if (eye.length < 6) return 0;
  const v1 = pointDist(eye[1], eye[5]);
  const v2 = pointDist(eye[2], eye[4]);
  const h = pointDist(eye[0], eye[3]);
  if (h <= 0.0001) return 0;
  return (v1 + v2) / (2 * h);
}

export function computePoseMetrics(landmarks: FaceApiLandmarks): {
  yawAngle: number;
  rollDegrees: number;
  leftEar: number;
  rightEar: number;
} {
  const leftEye = landmarks.getLeftEye();
  const rightEye = landmarks.getRightEye();
  const nose = landmarks.getNose();
  const jaw = landmarks.getJawOutline();

  const leftEar = computeEyeAspectRatio(leftEye);
  const rightEar = computeEyeAspectRatio(rightEye);

  const eyeCenter = (pts: FaceApiLandmarkPoint[]) => ({
    x: pts.reduce((s, p) => s + p.x, 0) / Math.max(1, pts.length),
    y: pts.reduce((s, p) => s + p.y, 0) / Math.max(1, pts.length),
  });

  const lc = eyeCenter(leftEye);
  const rc = eyeCenter(rightEye);
  const rollDegrees = (Math.atan2(rc.y - lc.y, rc.x - lc.x) * 180) / Math.PI;

  // Normalized yaw estimate using nose tip relative to jaw left/right extremes.
  // Negative = turned towards camera-left (mirrored user right), positive = camera-right.
  let yawAngle = 0;
  if (jaw.length >= 17 && nose.length >= 4) {
    const leftJaw = jaw[0];
    const rightJaw = jaw[16];
    const noseTip = nose[3];
    const midX = (leftJaw.x + rightJaw.x) / 2;
    const halfWidth = Math.max(1, (rightJaw.x - leftJaw.x) / 2);
    yawAngle = Math.max(-1, Math.min(1, (noseTip.x - midX) / halfWidth));
  }

  return { yawAngle, rollDegrees, leftEar, rightEar };
}

export function analyzeFrameQuality(
  video: HTMLVideoElement,
  detections: FaceApiDetectionResult[],
  minBrightness = 35,
  maxBrightness = 235,
  minSharpness = 10,
): BiometricQualityReport {
  const faceCount = detections.length;
  if (faceCount === 0) {
    return {
      faceCount: 0,
      singleFaceOk: false,
      brightness: 0,
      brightnessOk: false,
      contrast: 0,
      sharpness: 0,
      sharpnessOk: false,
      faceAreaRatio: 0,
      framingOk: false,
      yawAngle: 0,
      rollDegrees: 0,
      leftEar: 0,
      rightEar: 0,
      eyesOpen: false,
      overallScore: 0,
      passed: false,
      issues: ['No face seen yet. Look toward the camera in clear light.'],
    };
  }

  if (faceCount > 1) {
    return {
      faceCount,
      singleFaceOk: false,
      brightness: 0,
      brightnessOk: false,
      contrast: 0,
      sharpness: 0,
      sharpnessOk: false,
      faceAreaRatio: 0,
      framingOk: false,
      yawAngle: 0,
      rollDegrees: 0,
      leftEar: 0,
      rightEar: 0,
      eyesOpen: false,
      overallScore: 15,
      passed: false,
      issues: [`${faceCount} faces seen. Only one person should be in front of the camera.`],
    };
  }

  const det = detections[0];
  const { box } = det.detection;
  const vw = Math.max(1, video.videoWidth || 640);
  const vh = Math.max(1, video.videoHeight || 480);
  const faceAreaRatio = (box.width * box.height) / (vw * vh);
  const framingOk =
    faceAreaRatio >= 0.045 &&
    faceAreaRatio <= 0.65 &&
    box.x > 6 &&
    box.y > 6 &&
    box.x + box.width < vw - 6 &&
    box.y + box.height < vh - 6;

  // Extract a 96x96 grayscale crop of the face for luminance, contrast & Laplacian blur analysis.
  const canvas = getAnalysisCanvas();
  const sampleSize = 96;
  canvas.width = sampleSize;
  canvas.height = sampleSize;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  let brightness = 128;
  let contrast = 35;
  let sharpness = 30;

  if (ctx) {
    ctx.drawImage(
      video,
      Math.max(0, box.x),
      Math.max(0, box.y),
      Math.max(1, box.width),
      Math.max(1, box.height),
      0,
      0,
      sampleSize,
      sampleSize,
    );
    const img = ctx.getImageData(0, 0, sampleSize, sampleSize).data;
    const gray = new Float32Array(sampleSize * sampleSize);
    let sum = 0;
    for (let i = 0, p = 0; i < img.length; i += 4, p++) {
      const lum = 0.299 * img[i] + 0.587 * img[i + 1] + 0.114 * img[i + 2];
      gray[p] = lum;
      sum += lum;
    }
    brightness = sum / gray.length;

    let varSum = 0;
    for (let i = 0; i < gray.length; i++) {
      const diff = gray[i] - brightness;
      varSum += diff * diff;
    }
    contrast = Math.sqrt(varSum / gray.length);

    // 4-neighbor Laplacian variance for sharpness/blur estimation
    let lapSum = 0;
    let lapSqSum = 0;
    let lapCount = 0;
    for (let y = 1; y < sampleSize - 1; y++) {
      for (let x = 1; x < sampleSize - 1; x++) {
        const idx = y * sampleSize + x;
        const lap =
          4 * gray[idx] -
          gray[idx - 1] -
          gray[idx + 1] -
          gray[idx - sampleSize] -
          gray[idx + sampleSize];
        lapSum += lap;
        lapSqSum += lap * lap;
        lapCount++;
      }
    }
    const lapMean = lapSum / Math.max(1, lapCount);
    sharpness = Math.sqrt(Math.max(0, lapSqSum / Math.max(1, lapCount) - lapMean * lapMean));
  }

  const brightnessOk = brightness >= minBrightness && brightness <= maxBrightness;
  const sharpnessOk = sharpness >= minSharpness;
  const pose = computePoseMetrics(det.landmarks);
  const eyesOpen = pose.leftEar > 0.18 && pose.rightEar > 0.18;

  const issues: string[] = [];
  if (!brightnessOk) {
    issues.push(
      brightness < minBrightness
        ? 'Too dark. Turn on a light or face a brighter spot.'
        : 'Too much glare or backlight. Move slightly away from bright lights.',
    );
  }
  if (!sharpnessOk) {
    issues.push('Picture looks a bit blurry. Hold still for a second.');
  }
  if (!framingOk) {
    issues.push(
      faceAreaRatio < 0.045
        ? 'Move a little closer to the camera.'
        : 'Keep your whole face centered inside the box.',
    );
  }
  if (Math.abs(pose.rollDegrees) > 18) {
    issues.push('Hold your head straight.');
  }

  // Weighted composite quality score (0 - 100)
  const lightScore = brightnessOk ? 25 : Math.max(0, 25 - Math.abs(brightness - 128) * 0.25);
  const blurScore = Math.min(25, (sharpness / Math.max(1, minSharpness * 2)) * 25);
  const frameScore = framingOk ? 25 : 10;
  const poseScore =
    Math.abs(pose.rollDegrees) <= 15 && Math.abs(pose.yawAngle) <= 0.45 ? 25 : 14;
  const overallScore = Math.round(Math.min(100, lightScore + blurScore + frameScore + poseScore));

  const passed =
    faceCount === 1 &&
    brightnessOk &&
    sharpnessOk &&
    framingOk &&
    Math.abs(pose.rollDegrees) <= 18;

  return {
    faceCount,
    singleFaceOk: true,
    brightness: Math.round(brightness),
    brightnessOk,
    contrast: Math.round(contrast),
    sharpness: Math.round(sharpness * 10) / 10,
    sharpnessOk,
    faceAreaRatio: Math.round(faceAreaRatio * 1000) / 1000,
    framingOk,
    yawAngle: Math.round(pose.yawAngle * 100) / 100,
    rollDegrees: Math.round(pose.rollDegrees * 10) / 10,
    leftEar: Math.round(pose.leftEar * 100) / 100,
    rightEar: Math.round(pose.rightEar * 100) / 100,
    eyesOpen,
    overallScore,
    passed,
    issues,
  };
}

export async function detectSingleQualifiedFace(
  video: HTMLVideoElement,
  options?: {
    minBrightness?: number;
    maxBrightness?: number;
    minSharpness?: number;
    scoreThreshold?: number;
  },
): Promise<{
  detections: FaceApiDetectionResult[];
  primary: FaceApiDetectionResult | null;
  quality: BiometricQualityReport;
}> {
  const faceapi = await waitForFaceApi();
  const detOpts = new faceapi.TinyFaceDetectorOptions({
    inputSize: 320,
    scoreThreshold: options?.scoreThreshold ?? 0.65,
  });

  const detections = await faceapi
    .detectAllFaces(video, detOpts)
    .withFaceLandmarks()
    .withFaceDescriptors();

  const quality = analyzeFrameQuality(
    video,
    detections,
    options?.minBrightness,
    options?.maxBrightness,
    options?.minSharpness,
  );

  return {
    detections,
    primary: detections.length === 1 ? detections[0] : null,
    quality,
  };
}

export function euclideanDistance(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return Infinity;
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    sum += d * d;
  }
  return Math.sqrt(sum);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  return denom === 0 ? 0 : dot / denom;
}

export function extractPersonDescriptors(person: PersonRecord): number[][] {
  if (person.descriptors) {
    const raw = Array.isArray(person.descriptors)
      ? person.descriptors
      : Object.values(person.descriptors);
    return raw.filter((arr): arr is number[] => Array.isArray(arr) && arr.length > 0);
  }
  if (Array.isArray(person.descriptor) && person.descriptor.length > 0) {
    return [person.descriptor];
  }
  return [];
}

export function matchDescriptorAgainstPeople(
  probeDescriptor: number[],
  people: PersonRecord[],
  threshold = 0.46,
  ambiguityMargin = 0.04,
): RecognitionMatchResult {
  const activePeople = people.filter((p) => p.active !== false);
  if (!activePeople.length) {
    return {
      matched: false,
      person: null,
      distance: Infinity,
      cosineSimilarity: 0,
      confidenceScore: 0,
      secondBestDistance: Infinity,
      margin: 0,
      reason: 'no_enrolled_people',
    };
  }

  let bestPerson: PersonRecord | null = null;
  let bestDist = Infinity;
  let bestCosine = 0;
  let secondDist = Infinity;

  for (const person of activePeople) {
    const templates = extractPersonDescriptors(person);
    if (!templates.length) continue;

    let minSampleDist = Infinity;
    let sumDist = 0;
    let maxCos = -1;
    let validCount = 0;

    for (const template of templates) {
      if (template.length !== probeDescriptor.length) continue;
      const d = euclideanDistance(probeDescriptor, template);
      const cos = cosineSimilarity(probeDescriptor, template);
      if (d < minSampleDist) minSampleDist = d;
      if (cos > maxCos) maxCos = cos;
      sumDist += d;
      validCount++;
    }

    if (validCount === 0) continue;
    // Weighted blend of closest sample (70%) and multi-angle mean (30%) for higher stability.
    const meanDist = sumDist / validCount;
    const personDist = 0.7 * minSampleDist + 0.3 * meanDist;

    if (personDist < bestDist) {
      secondDist = bestDist;
      bestDist = personDist;
      bestPerson = person;
      bestCosine = maxCos;
    } else if (personDist < secondDist) {
      secondDist = personDist;
    }
  }

  const margin = isFinite(secondDist) ? secondDist - bestDist : Infinity;
  const calibratedScore = isFinite(bestDist)
    ? Math.max(0, Math.min(100, Math.round((1 - bestDist / 0.8) * 100)))
    : 0;

  if (!bestPerson || bestDist >= threshold) {
    return {
      matched: false,
      person: null,
      distance: bestDist,
      cosineSimilarity: Math.max(0, bestCosine),
      confidenceScore: calibratedScore,
      secondBestDistance: secondDist,
      margin: isFinite(margin) ? margin : 1,
      reason: 'below_threshold',
    };
  }

  if (isFinite(secondDist) && margin <= ambiguityMargin) {
    return {
      matched: false,
      person: null,
      distance: bestDist,
      cosineSimilarity: Math.max(0, bestCosine),
      confidenceScore: calibratedScore,
      secondBestDistance: secondDist,
      margin,
      reason: 'ambiguous',
    };
  }

  return {
    matched: true,
    person: bestPerson,
    distance: bestDist,
    cosineSimilarity: Math.max(0, bestCosine),
    confidenceScore: calibratedScore,
    secondBestDistance: secondDist,
    margin: isFinite(margin) ? margin : 1,
    reason: 'verified',
  };
}

export function drawBiometricOverlay(
  canvas: HTMLCanvasElement,
  video: HTMLVideoElement,
  detection: FaceApiDetectionResult | null,
  state: 'scanning' | 'ready' | 'verified' | 'rejected',
): void {
  const w = video.videoWidth || 640;
  const h = video.videoHeight || 480;
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, w, h);
  if (!detection) return;

  const { box } = detection.detection;
  // Mirror horizontally because video element uses scaleX(-1)
  const x = w - (box.x + box.width);
  const y = box.y;
  const bw = box.width;
  const bh = box.height;

  const colorMap = {
    scanning: '#38BDF8',
    ready: '#22D3EE',
    verified: '#22C55E',
    rejected: '#EF4444',
  };
  const stroke = colorMap[state];

  ctx.save();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 2.5;
  ctx.shadowColor = stroke;
  ctx.shadowBlur = 10;

  const corner = Math.min(26, Math.max(14, bw * 0.18));
  // Draw crisp corner reticles
  const corners = [
    [x, y + corner, x, y, x + corner, y],
    [x + bw - corner, y, x + bw, y, x + bw, y + corner],
    [x, y + bh - corner, x, y + bh, x + corner, y + bh],
    [x + bw - corner, y + bh, x + bw, y + bh, x + bw, y + bh - corner],
  ];

  for (const [x1, y1, x2, y2, x3, y3] of corners) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x3, y3);
    ctx.stroke();
  }
  ctx.restore();
}
