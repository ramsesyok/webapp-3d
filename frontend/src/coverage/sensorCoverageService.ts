// useSensors が取得したJSONを検証し、2D・3Dの描画とパネルが共有する設定に整形する。
// 取得方法や描画環境を問わず呼び出せるよう、JSON文字列または読み込み済みの値を受け付ける。

/** 経度・緯度は度、高さはWGS 84楕円体からのメートル。 */
export interface SensorPosition {
  longitude: number;
  latitude: number;
  height: number;
}

/** 描画色の各チャンネルは0〜1。alpha は0が透明、1が不透明。 */
export interface SensorCoverageColor {
  red: number;
  green: number;
  blue: number;
  alpha: number;
}

/** 検証後のセンサー1件分。id は一覧の行と3Dの描画オブジェクトを識別する。 */
export interface SensorCoverageConfig {
  id: string;
  name?: string;
  position: SensorPosition;
  /** 探知距離（m）。3Dでは球面の半径になる。 */
  range: number;
  /** 北を0度とする時計回りの中心方位。 */
  bearing: number;
  /** 水平・垂直方向の開き角（度）。それぞれ中心の両側に半分ずつ広がる。 */
  azimuthAngle: number;
  elevationAngle: number;
  /** 3Dの覆域に適用する姿勢角（度）。 */
  pitch: number;
  roll: number;
  color: SensorCoverageColor;
  showOutline: boolean;
  /** 輪郭線の画面上の太さ（px）。省略時の見た目は各描画側で決める。 */
  outlineWidth?: number;
  outlineColor?: SensorCoverageColor;
}

export interface SensorCoverageJson {
  sensors: SensorCoverageConfig[];
}

export class SensorCoverageValidationError extends Error {
  readonly detail?: unknown;

  constructor(message: string, detail?: unknown) {
    super(message);
    this.name = 'SensorCoverageValidationError';
    this.detail = detail;
  }
}

const DEFAULT_COLOR: SensorCoverageColor = {
  red: 0.0,
  green: 0.6,
  blue: 1.0,
  alpha: 0.35,
};

/** JSONの構文エラーを、パネルで表示できるメッセージに変換する。 */
export function parseSensorCoverageJson(text: string): SensorCoverageJson {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    throw new SensorCoverageValidationError('JSONの形式が不正です。', e);
  }
  return validateSensorCoverageJson(raw);
}

/** 読み込み済みの値を検証する。行の識別と3D覆域の差し替えに使う id は一意にする。 */
export function validateSensorCoverageJson(data: unknown): SensorCoverageJson {
  if (!isRecord(data) || !Array.isArray(data['sensors'])) {
    throw new SensorCoverageValidationError('sensors 配列が含まれていません。');
  }

  const sensors: SensorCoverageConfig[] = [];
  const ids = new Set<string>();

  for (const [index, value] of data['sensors'].entries()) {
    const sensor = validateSensor(value, index);
    if (ids.has(sensor.id)) {
      throw new SensorCoverageValidationError(`sensors[${index}].id が重複しています: ${sensor.id}`);
    }
    ids.add(sensor.id);
    sensors.push(sensor);
  }

  return { sensors };
}

function validateSensor(value: unknown, index: number): SensorCoverageConfig {
  if (!isRecord(value)) {
    throw new SensorCoverageValidationError(`sensors[${index}] がオブジェクトではありません。`);
  }

  const id = readString(value, 'id', index);
  const position = readPosition(value['position'], index);
  const range = readPositiveNumber(value, 'range', index);
  const bearing = readFiniteNumber(value, 'bearing', index);
  const azimuthAngle = readAngle(value, 'azimuthAngle', index, 0, 360);
  const elevationAngle = readAngle(value, 'elevationAngle', index, 0, 180);
  // 省略できる姿勢角は0度、輪郭の表示はオンを既定値とする。
  const pitch = readOptionalNumber(value, 'pitch', 0);
  const roll = readOptionalNumber(value, 'roll', 0);
  const color = readColor(value['color']);
  const showOutline = typeof value['showOutline'] === 'boolean' ? value['showOutline'] : true;
  const outlineWidth = value['outlineWidth'] === undefined ? undefined : readFiniteNumber(value, 'outlineWidth', index);
  if (outlineWidth !== undefined && outlineWidth < 1) {
    throw new SensorCoverageValidationError(`sensors[${index}].outlineWidth は 1 以上の数値で指定してください。`);
  }
  const outlineColor = readOutlineColor(value['outlineColor'], index);
  const name = typeof value['name'] === 'string' ? value['name'] : undefined;

  return {
    id,
    ...(name ? { name } : {}),
    position,
    range,
    bearing,
    azimuthAngle,
    elevationAngle,
    pitch,
    roll,
    color,
    showOutline,
    ...(outlineWidth === undefined ? {} : { outlineWidth }),
    ...(outlineColor === undefined ? {} : { outlineColor }),
  };
}

function readPosition(value: unknown, index: number): SensorPosition {
  if (!isRecord(value)) {
    throw new SensorCoverageValidationError(`sensors[${index}].position が不正です。`);
  }

  const longitude = readFiniteNumber(value, 'longitude', index, 'position');
  const latitude = readFiniteNumber(value, 'latitude', index, 'position');
  const height = readFiniteNumber(value, 'height', index, 'position');

  if (longitude < -180 || longitude > 180) {
    throw new SensorCoverageValidationError(`sensors[${index}].position.longitude は -180〜180 の範囲で指定してください。`);
  }
  if (latitude < -90 || latitude > 90) {
    throw new SensorCoverageValidationError(`sensors[${index}].position.latitude は -90〜90 の範囲で指定してください。`);
  }

  return { longitude, latitude, height };
}

/** 塗り色は既定値で補完し、各値を描画で使う0〜1に収める。 */
function readColor(value: unknown): SensorCoverageColor {
  if (!isRecord(value)) return DEFAULT_COLOR;
  return {
    red: clamp01(readOptionalNumber(value, 'red', DEFAULT_COLOR.red)),
    green: clamp01(readOptionalNumber(value, 'green', DEFAULT_COLOR.green)),
    blue: clamp01(readOptionalNumber(value, 'blue', DEFAULT_COLOR.blue)),
    alpha: clamp01(readOptionalNumber(value, 'alpha', DEFAULT_COLOR.alpha)),
  };
}

/** 輪郭色の省略は描画側で扱う。明示された色はRGBを必須とし、alpha は1で補う。 */
function readOutlineColor(value: unknown, index: number): SensorCoverageColor | undefined {
  if (value === undefined) return undefined;
  if (!isRecord(value)) {
    throw new SensorCoverageValidationError(`sensors[${index}].outlineColor は色のオブジェクトで指定してください。`);
  }
  const color = {
    red: readFiniteNumber(value, 'red', index, 'outlineColor'),
    green: readFiniteNumber(value, 'green', index, 'outlineColor'),
    blue: readFiniteNumber(value, 'blue', index, 'outlineColor'),
    alpha: value['alpha'] === undefined ? 1 : readFiniteNumber(value, 'alpha', index, 'outlineColor'),
  };
  if (Object.values(color).some((channel) => channel < 0 || channel > 1)) {
    throw new SensorCoverageValidationError(`sensors[${index}].outlineColor の各成分は 0〜1 で指定してください。`);
  }
  return color;
}

function readString(value: Record<string, unknown>, key: string, index: number): string {
  const raw = value[key];
  if (typeof raw !== 'string' || raw.trim() === '') {
    throw new SensorCoverageValidationError(`sensors[${index}].${key} は空でない文字列で指定してください。`);
  }
  return raw;
}

function readPositiveNumber(value: Record<string, unknown>, key: string, index: number): number {
  const number = readFiniteNumber(value, key, index);
  if (number <= 0) {
    throw new SensorCoverageValidationError(`sensors[${index}].${key} は 0 より大きい数値で指定してください。`);
  }
  return number;
}

function readAngle(
  value: Record<string, unknown>,
  key: string,
  index: number,
  minExclusive: number,
  maxInclusive: number
): number {
  const number = readFiniteNumber(value, key, index);
  if (number <= minExclusive || number > maxInclusive) {
    throw new SensorCoverageValidationError(`sensors[${index}].${key} は ${minExclusive} より大きく ${maxInclusive} 以下で指定してください。`);
  }
  return number;
}

function readFiniteNumber(
  value: Record<string, unknown>,
  key: string,
  index: number,
  parent?: string
): number {
  const raw = value[key];
  const label = parent ? `${parent}.${key}` : key;
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    throw new SensorCoverageValidationError(`sensors[${index}].${label} は有限の数値で指定してください。`);
  }
  return raw;
}

function readOptionalNumber(value: Record<string, unknown>, key: string, fallback: number): number {
  const raw = value[key];
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : fallback;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object';
}
