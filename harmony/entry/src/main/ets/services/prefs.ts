/** Preferences wrapper (synchronous reads, debounced-flush writes). */
import { preferences } from '@kit.ArkData';
import { appContext } from './app_context';
import {
  defaultEnhancementPrefs,
  defaultTriggerOptions,
  defaultWebtoonPrefs,
  defaultSyncSections,
  EnhancementPrefs,
  SyncTriggerOptions,
  WebtoonPrefs,
  WebDavConfig,
} from '../core/models';

const STORE = 'mihonsy_prefs';

let pref: preferences.Preferences | null = null;

export function initPrefs(): void {
  if (pref === null) {
    pref = preferences.getPreferencesSync(appContext(), { name: STORE });
  }
}

function store(): preferences.Preferences {
  if (pref === null) {
    initPrefs();
  }
  return pref as preferences.Preferences;
}

export const KEY = {
  theme: 'theme_mode',
  contentPref: 'content_pref',
  enhanceMode: 'enhance_mode',
  enhanceScale: 'enhance_scale',
  denoiseLevel: 'denoise_level',
  badgeEnabled: 'badge_enabled',
  wtTap: 'wt_tap_scroll',
  wtDuration: 'wt_scroll_duration',
  wtRatio: 'wt_ratio_detection',
  preloadPages: 'preload_pages',
  preloadScreens: 'preload_screens',
  preloadNext: 'preload_next_chapter',
  wtOriginal: 'wt_original_resolution',
  showBookmarksTab: 'show_bookmarks_tab',
  defaultViewer: 'default_viewer',
  syncSections: 'sync_sections',
  syncTriggers: 'sync_triggers',
  syncWebdav: 'sync_webdav',
  syncLastFull: 'sync_last_full',
  copyApiDomain: 'copy_api_domain',
  copyWebDomain: 'copy_web_domain',
  copyResolution: 'copy_resolution',
  copyLatestMode: 'copy_latest_mode',
  appStartSyncDone: 'app_start_sync_done',
  historyClearedAt: 'history_cleared_at',
  syncDeviceId: 'sync_device_id',
  libraryUpdateAt: 'library_update_at',
  onlyDownloaded: 'only_downloaded',
  incognito: 'incognito_mode',
  smartGrip: 'smart_grip',
  publicDownloadDir: 'public_download_dir',
  downloadsExported: 'downloads_exported',
  downloadQueue: 'download_queue',
};

/** Reading history is skipped while incognito mode is on. */
export function isIncognito(): boolean {
  return getBool(KEY.incognito, false);
}

/** Library shows only entries with offline-downloaded chapters. */
export function onlyDownloaded(): boolean {
  return getBool(KEY.onlyDownloaded, false);
}

/** Floating dock follows the holding hand via 智感握姿 (enabled by default). */
export function smartGripEnabled(): boolean {
  return getBool(KEY.smartGrip, true);
}

export function getString(key: string, def: string): string {
  const v = store().getSync(key, def);
  return typeof v === 'string' ? (v as string) : def;
}

export function setString(key: string, value: string): void {
  store().putSync(key, value);
  store().flush();
}

export function getNumber(key: string, def: number): number {
  const v = store().getSync(key, def);
  return typeof v === 'number' ? (v as number) : def;
}

export function setNumber(key: string, value: number): void {
  store().putSync(key, value);
  store().flush();
}

export function getBool(key: string, def: boolean): boolean {
  const v = store().getSync(key, def);
  return typeof v === 'boolean' ? (v as boolean) : def;
}

export function setBool(key: string, value: boolean): void {
  store().putSync(key, value);
  store().flush();
}

/* ------------------------- typed settings accessors ------------------------- */

export function getEnhancementPrefs(): EnhancementPrefs {
  const def = defaultEnhancementPrefs();
  return {
    mode: getNumber(KEY.enhanceMode, def.mode),
    scalePercent: getNumber(KEY.enhanceScale, def.scalePercent),
    denoiseLevel: getNumber(KEY.denoiseLevel, def.denoiseLevel),
    badgeEnabled: getBool(KEY.badgeEnabled, def.badgeEnabled),
  };
}

export function setEnhancementPrefs(p: EnhancementPrefs): void {
  setNumber(KEY.enhanceMode, p.mode);
  setNumber(KEY.enhanceScale, p.scalePercent);
  setNumber(KEY.denoiseLevel, p.denoiseLevel);
  setBool(KEY.badgeEnabled, p.badgeEnabled);
}

export function setEnhancementMode(mode: number): void {
  setNumber(KEY.enhanceMode, mode);
}

export function setEnhancementScale(scalePercent: number): void {
  setNumber(KEY.enhanceScale, scalePercent);
}

export function setDenoiseLevel(level: number): void {
  setNumber(KEY.denoiseLevel, level);
}

export function setBadgeEnabled(enabled: boolean): void {
  setBool(KEY.badgeEnabled, enabled);
}

export function getWebtoonPrefs(): WebtoonPrefs {
  const def = defaultWebtoonPrefs();
  return {
    tapScroll: getString(KEY.wtTap, def.tapScroll),
    scrollDurationMs: getNumber(KEY.wtDuration, def.scrollDurationMs),
    ratioDetection: getBool(KEY.wtRatio, def.ratioDetection),
    preloadPages: getNumber(KEY.preloadPages, def.preloadPages),
    preloadScreens: getNumber(KEY.preloadScreens, def.preloadScreens),
    preloadNextChapter: getBool(KEY.preloadNext, def.preloadNextChapter),
    originalResolution: getBool(KEY.wtOriginal, def.originalResolution),
  };
}

export function setWebtoonPrefs(p: WebtoonPrefs): void {
  setString(KEY.wtTap, p.tapScroll);
  setNumber(KEY.wtDuration, p.scrollDurationMs);
  setBool(KEY.wtRatio, p.ratioDetection);
  setNumber(KEY.preloadPages, p.preloadPages);
  setNumber(KEY.preloadScreens, p.preloadScreens);
  setBool(KEY.preloadNext, p.preloadNextChapter);
  setBool(KEY.wtOriginal, p.originalResolution);
}

export function getSyncSections(): Record<string, boolean> {
  const raw = getString(KEY.syncSections, '');
  if (raw === '') {
    return defaultSyncSections();
  }
  try {
    return JSON.parse(raw) as Record<string, boolean>;
  } catch (e) {
    return defaultSyncSections();
  }
}

export function setSyncSections(sections: Record<string, boolean>): void {
  setString(KEY.syncSections, JSON.stringify(sections));
}

export function getSyncTriggers(): SyncTriggerOptions {
  const raw = getString(KEY.syncTriggers, '');
  if (raw === '') {
    return defaultTriggerOptions();
  }
  try {
    const parsed = JSON.parse(raw) as SyncTriggerOptions;
    const def = defaultTriggerOptions();
    return {
      syncOnChapterRead: parsed.syncOnChapterRead === true,
      syncOnChapterOpen: parsed.syncOnChapterOpen === true,
      syncOnLibrary: parsed.syncOnLibrary === true,
      syncOnAppStart: parsed.syncOnAppStart === undefined ? def.syncOnAppStart : parsed.syncOnAppStart === true,
      syncOnAppResume: parsed.syncOnAppResume === undefined ? def.syncOnAppResume : parsed.syncOnAppResume === true,
      fullSyncOnAppStart: parsed.fullSyncOnAppStart === true,
      fullSyncOnAppResume: parsed.fullSyncOnAppResume === true,
    };
  } catch (e) {
    return defaultTriggerOptions();
  }
}

export function setSyncTriggers(t: SyncTriggerOptions): void {
  setString(KEY.syncTriggers, JSON.stringify(t));
}

export function getWebdav(): WebDavConfig {
  const raw = getString(KEY.syncWebdav, '');
  if (raw === '') {
    return { url: '', username: '', password: '', trustAllCerts: false };
  }
  try {
    return JSON.parse(raw) as WebDavConfig;
  } catch (e) {
    return { url: '', username: '', password: '', trustAllCerts: false };
  }
}

export function setWebdav(c: WebDavConfig): void {
  setString(KEY.syncWebdav, JSON.stringify(c));
}

export function getContentPref(): number {
  return getNumber(KEY.contentPref, 1);
}

export function setContentPref(v: number): void {
  setNumber(KEY.contentPref, v);
}

export function getCopyApiDomain(): string {
  return getString(KEY.copyApiDomain, 'api.copy4000.com');
}

export function getCopyWebDomain(): string {
  return getString(KEY.copyWebDomain, 'www.copy5000.com');
}

export function getCopyResolution(): string {
  return getString(KEY.copyResolution, '1500');
}

export function setCopyResolution(v: string): void {
  setString(KEY.copyResolution, v);
}
