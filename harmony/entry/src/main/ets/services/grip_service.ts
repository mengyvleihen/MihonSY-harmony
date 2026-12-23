/**
 * 智感握姿 (smart grip) integration via Multimodal Awareness Kit.
 *
 * The system reports which hand is holding the device (`holdingHandChanged`). The floating
 * bottom dock uses this to slide to the holding-hand side so the thumb can reach every tab.
 * Devices without the sensor / without HarmonyOS 6+ return error 801: we degrade silently to
 * a centered dock. Permission `ohos.permission.DETECT_GESTURE` is user_grant and requested
 * lazily when the feature is first enabled.
 */
import { motion } from '@kit.MultimodalAwarenessKit';
import { abilityAccessCtrl, common, Permissions } from '@kit.AbilityKit';
import { appContext } from './app_context';

/** Which side the dock should hug: 'left' | 'right' | 'center'. */
export type GripSide = string;

export type GripListener = (side: GripSide) => void;

const GRIP_PERMISSION: Permissions = 'ohos.permission.DETECT_GESTURE';
const MOTION_PERMISSION: Permissions = 'ohos.permission.ACTIVITY_MOTION';

let active: boolean = false;
let listener: GripListener | null = null;
let lastSide: GripSide = 'center';
let lastNote: string = '';

const onHoldingHandChanged = (status: motion.HoldingHandStatus): void => {
  let side: GripSide = 'center';
  if (status === motion.HoldingHandStatus.LEFT_HAND_HELD) {
    side = 'left';
  } else if (status === motion.HoldingHandStatus.RIGHT_HAND_HELD) {
    side = 'right';
  } else if (status === motion.HoldingHandStatus.BOTH_HANDS_HELD) {
    side = 'center';
  } else if (status === motion.HoldingHandStatus.NOT_HELD) {
    side = 'center';
  } else {
    // UNKNOWN_STATUS (sensor warming up): keep the last stable side to avoid jitter.
    return;
  }
  lastSide = side;
  if (listener !== null) {
    listener(side);
  }
};

/** Whether this device exposes the motion awareness capability at all. */
export function isGripSupported(): boolean {
  try {
    return canIUse('SystemCapability.MultimodalAwareness.Motion');
  } catch (e) {
    return false;
  }
}

export function isGripActive(): boolean {
  return active;
}

export function lastGripNote(): string {
  return lastNote;
}

/** Asks the user for the motion permission (no-op when already granted). Resolves granted. */
export async function requestGripPermission(): Promise<boolean> {
  try {
    const at = abilityAccessCtrl.createAtManager();
    const ctx = appContext() as common.UIAbilityContext;
    const res = await at.requestPermissionsFromUser(ctx, [GRIP_PERMISSION, MOTION_PERMISSION]);
    const results: number[] = res.authResults;
    return results.length > 0 && results[0] === abilityAccessCtrl.GrantStatus.PERMISSION_GRANTED;
  } catch (e) {
    return false;
  }
}

/**
 * Starts watching the holding hand. Returns '' on success or a short human readable reason
 * (the dock then stays centered). Safe to call repeatedly.
 */
export async function startGrip(cb: GripListener): Promise<string> {
  listener = cb;
  if (!isGripSupported()) {
    lastNote = '当前设备不支持智感握姿';
    return lastNote;
  }
  if (active) {
    cb(lastSide);
    return '';
  }
  const granted = await requestGripPermission();
  if (!granted) {
    lastNote = '未授予动作感知权限，浮动栏保持居中';
    return lastNote;
  }
  try {
    motion.off('holdingHandChanged', onHoldingHandChanged);
  } catch (e) {
    // ignore: nothing subscribed yet
  }
  try {
    motion.on('holdingHandChanged', onHoldingHandChanged);
    active = true;
    lastNote = '';
    cb(lastSide);
    return '';
  } catch (e) {
    active = false;
    lastNote = '智感握姿不可用（设备返回 ' + String((e as Error).message) + '）';
    return lastNote;
  }
}

/** Stops watching; call from the page's aboutToDisappear. */
export function stopGrip(): void {
  if (!active) {
    return;
  }
  try {
    motion.off('holdingHandChanged', onHoldingHandChanged);
  } catch (e) {
    // ignore
  }
  active = false;
}
