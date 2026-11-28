export type RelativePosition = 'LEFT' | 'CENTER' | 'RIGHT';

export interface DetectedObstacle {
  id: string;
  label: string;
  confidence: number;
  bbox: [number, number, number, number]; // [x, y, width, height] in video pixels
  position: RelativePosition;
  alertMessage: string;
  severity: 'HIGH' | 'MEDIUM' | 'LOW';
  source: 'TFJS_COCO_SSD' | 'HEURISTIC_HAZARD' | 'SIMULATED_DEMO';
}

export interface VisionModelStatus {
  state: 'IDLE' | 'LOADING' | 'READY' | 'UNAVAILABLE';
  message: string;
  backendName?: string;
}

const ACCESSIBILITY_RELEVANT_LABELS = new Set([
  'person',
  'bicycle',
  'car',
  'motorcycle',
  'bus',
  'truck',
  'traffic light',
  'stop sign',
  'bench',
  'chair',
  'couch',
  'potted plant',
  'fire hydrant',
  'backpack',
  'suitcase',
  'dog',
  'door',
]);

const HIGH_PRIORITY_CLASSES = new Set([
  'car',
  'bus',
  'truck',
  'motorcycle',
  'bicycle',
]);

export function computeRelativePosition(
  bbox: [number, number, number, number],
  frameWidth: number
): RelativePosition {
  if (!frameWidth) return 'CENTER';
  const centerX = bbox[0] + bbox[2] / 2;
  const ratio = centerX / frameWidth;
  if (ratio < 0.35) return 'LEFT';
  if (ratio > 0.65) return 'RIGHT';
  return 'CENTER';
}

export function buildObstacleAlertMessage(
  label: string,
  position: RelativePosition,
  source: DetectedObstacle['source']
): string {
  const posPhrase =
    position === 'CENTER'
      ? 'ahead'
      : position === 'LEFT'
        ? 'on your left'
        : 'on your right';

  const normalized = label.toLowerCase();
  const prefix =
    source === 'SIMULATED_DEMO'
      ? 'Simulated alert: '
      : source === 'HEURISTIC_HAZARD'
        ? 'Possible surface hazard: '
        : '';

  if (normalized === 'person') return `${prefix}Person detected ${posPhrase}.`;
  if (['car', 'bus', 'truck', 'motorcycle'].includes(normalized)) {
    return `${prefix}Vehicle (${normalized}) detected ${posPhrase}.`;
  }
  if (normalized === 'bicycle') return `${prefix}Bicycle detected ${posPhrase}.`;
  if (normalized.includes('stair')) return `${prefix}Possible staircase ${posPhrase}.`;
  if (normalized.includes('pothole') || normalized.includes('drain')) {
    return `${prefix}${normalized} detected ${posPhrase}.`;
  }
  if (normalized.includes('ramp')) return `${prefix}Possible ramp ${posPhrase}.`;
  return `${prefix}Obstacle (${normalized}) detected ${posPhrase}.`;
}

interface CocoSsdModel {
  detect: (
    img: HTMLVideoElement | HTMLCanvasElement,
    maxNumBoxes?: number,
    minScore?: number
  ) => Promise<
    Array<{
      class: string;
      score: number;
      bbox: [number, number, number, number];
    }>
  >;
}

let cachedModel: CocoSsdModel | null = null;

export async function loadCocoSsdDetector(): Promise<{
  model: CocoSsdModel | null;
  status: VisionModelStatus;
}> {
  if (cachedModel) {
    return {
      model: cachedModel,
      status: { state: 'READY', message: 'TensorFlow.js COCO-SSD model ready' },
    };
  }
  try {
    const tf = await import('@tensorflow/tfjs');
    await tf.ready();
    const cocoSsd = await import('@tensorflow-models/coco-ssd');
    cachedModel = await cocoSsd.load({ base: 'lite_mobilenet_v2' });
    return {
      model: cachedModel,
      status: {
        state: 'READY',
        message: 'TensorFlow.js COCO-SSD model loaded',
        backendName: tf.getBackend(),
      },
    };
  } catch (err) {
    return {
      model: null,
      status: {
        state: 'UNAVAILABLE',
        message:
          err instanceof Error
            ? `AI vision model could not be loaded: ${err.message}`
            : 'AI vision model unavailable offline or on this device.',
      },
    };
  }
}

export async function detectWithCocoSsd(
  model: CocoSsdModel,
  video: HTMLVideoElement
): Promise<DetectedObstacle[]> {
  if (video.readyState < 2 || video.videoWidth === 0) return [];
  const predictions = await model.detect(video, 8, 0.45);
  return predictions
    .filter((p) => ACCESSIBILITY_RELEVANT_LABELS.has(p.class) || p.score >= 0.6)
    .map((p, idx) => {
      const position = computeRelativePosition(p.bbox, video.videoWidth);
      const severity: DetectedObstacle['severity'] = HIGH_PRIORITY_CLASSES.has(p.class)
        ? 'HIGH'
        : p.class === 'person' || p.score >= 0.72
          ? 'MEDIUM'
          : 'LOW';
      return {
        id: `tfjs-${Date.now()}-${idx}`,
        label: p.class,
        confidence: Number(p.score.toFixed(2)),
        bbox: p.bbox,
        position,
        severity,
        alertMessage: buildObstacleAlertMessage(p.class, position, 'TFJS_COCO_SSD'),
        source: 'TFJS_COCO_SSD' as const,
      };
    });
}

/**
 * Specialized ground-plane hazard analyzer (heuristic scan for horizontal stair-like edges
 * or dark depression anomalies such as potholes/open drains in the lower camera frame).
 * Clearly labeled HEURISTIC_HAZARD because standard RGB cameras lack a trained specialized ONNX/depth model.
 */
export function scanSpecializedGroundHazards(
  video: HTMLVideoElement
): DetectedObstacle[] {
  if (video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
    return [];
  }
  const sampleW = 160;
  const sampleH = 90;
  const offscreen = document.createElement('canvas');
  offscreen.width = sampleW;
  offscreen.height = sampleH;
  const ctx = offscreen.getContext('2d');
  if (!ctx) return [];

  ctx.drawImage(video, 0, 0, sampleW, sampleH);
  const imgData = ctx.getImageData(0, Math.floor(sampleH * 0.55), sampleW, Math.floor(sampleH * 0.45));
  const data = imgData.data;
  const rows = imgData.height;

  // Compute row-wise luminance gradient to spot strong repeated horizontal step/stair edges
  let strongHorizontalEdgeRows = 0;
  let darkDepressionPixels = 0;
  const rowAvgs: number[] = [];

  for (let y = 0; y < rows; y++) {
    let rowSum = 0;
    for (let x = 0; x < sampleW; x++) {
      const idx = (y * sampleW + x) * 4;
      const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
      rowSum += lum;
      if (lum < 26) darkDepressionPixels++;
    }
    rowAvgs.push(rowSum / sampleW);
  }

  for (let y = 1; y < rowAvgs.length; y++) {
    if (Math.abs(rowAvgs[y] - rowAvgs[y - 1]) > 14) {
      strongHorizontalEdgeRows++;
    }
  }

  const results: DetectedObstacle[] = [];
  const scaleX = video.videoWidth / sampleW;
  const scaleY = video.videoHeight / sampleH;

  if (strongHorizontalEdgeRows >= 6) {
    const bbox: [number, number, number, number] = [
      Math.round(sampleW * 0.2 * scaleX),
      Math.round(sampleH * 0.6 * scaleY),
      Math.round(sampleW * 0.6 * scaleX),
      Math.round(sampleH * 0.35 * scaleY),
    ];
    results.push({
      id: `hazard-stair-${Date.now()}`,
      label: 'possible stairs / step edges',
      confidence: 0.62,
      bbox,
      position: 'CENTER',
      severity: 'HIGH',
      alertMessage: buildObstacleAlertMessage('stairs', 'CENTER', 'HEURISTIC_HAZARD'),
      source: 'HEURISTIC_HAZARD',
    });
  } else if (darkDepressionPixels / (rows * sampleW) > 0.28) {
    const bbox: [number, number, number, number] = [
      Math.round(sampleW * 0.25 * scaleX),
      Math.round(sampleH * 0.65 * scaleY),
      Math.round(sampleW * 0.5 * scaleX),
      Math.round(sampleH * 0.28 * scaleY),
    ];
    results.push({
      id: `hazard-ground-${Date.now()}`,
      label: 'possible ground depression / drain',
      confidence: 0.56,
      bbox,
      position: 'CENTER',
      severity: 'MEDIUM',
      alertMessage: buildObstacleAlertMessage(
        'pothole or open drain',
        'CENTER',
        'HEURISTIC_HAZARD'
      ),
      source: 'HEURISTIC_HAZARD',
    });
  }

  return results;
}

/**
 * Honest demo detections used ONLY when Demo Mode is explicitly selected
 * or camera/model is unavailable. Clearly labeled SIMULATED_DEMO.
 */
export function generateSimulatedDemoDetections(
  width: number,
  height: number
): DetectedObstacle[] {
  const presets: Array<{
    label: string;
    confidence: number;
    severity: DetectedObstacle['severity'];
    relBox: [number, number, number, number];
  }> = [
    { label: 'person', confidence: 0.91, severity: 'MEDIUM', relBox: [0.42, 0.25, 0.18, 0.55] },
    { label: 'car', confidence: 0.89, severity: 'HIGH', relBox: [0.06, 0.42, 0.26, 0.36] },
    {
      label: 'possible stairway (demo)',
      confidence: 0.78,
      severity: 'HIGH',
      relBox: [0.36, 0.54, 0.28, 0.3],
    },
    { label: 'bench', confidence: 0.86, severity: 'LOW', relBox: [0.7, 0.5, 0.22, 0.28] },
  ];

  const pickA = presets[Math.floor(Date.now() / 4000) % presets.length];
  const pickB = presets[(Math.floor(Date.now() / 4000) + 1) % presets.length];

  return [pickA, pickB].map((p, i) => {
    const bbox: [number, number, number, number] = [
      Math.round(p.relBox[0] * width),
      Math.round(p.relBox[1] * height),
      Math.round(p.relBox[2] * width),
      Math.round(p.relBox[3] * height),
    ];
    const position = computeRelativePosition(bbox, width);
    return {
      id: `sim-${Date.now()}-${i}`,
      label: p.label,
      confidence: p.confidence,
      bbox,
      position,
      severity: p.severity,
      alertMessage: buildObstacleAlertMessage(p.label, position, 'SIMULATED_DEMO'),
      source: 'SIMULATED_DEMO',
    };
  });
}
