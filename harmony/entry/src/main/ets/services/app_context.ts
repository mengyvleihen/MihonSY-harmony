/** Holds the UIAbility context for services that need a sandbox path or database. */
import { common } from '@kit.AbilityKit';

let abilityContext: common.UIAbilityContext | null = null;

export function setAppContext(ctx: common.UIAbilityContext): void {
  abilityContext = ctx;
}

export function appContext(): common.UIAbilityContext {
  if (abilityContext === null) {
    throw new Error('应用上下文尚未初始化');
  }
  return abilityContext;
}

export function filesDir(): string {
  return appContext().filesDir;
}

export function cacheDir(): string {
  return appContext().cacheDir;
}
