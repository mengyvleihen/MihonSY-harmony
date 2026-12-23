import { AbilityConstant, UIAbility, Want } from '@kit.AbilityKit';
import { window } from '@kit.ArkUI';
import { setAppContext } from '../services/app_context';
import { initPrefs, getCopyApiDomain, getCopyWebDomain, getCopyResolution, getString, KEY } from '../services/prefs';
import * as db from '../services/db';
import { initRepos } from '../services/repo_service';
import { configureCopySource } from '../services/source_service';
import { onAppStart, onSyncEvent } from '../services/sync_service';

export default class EntryAbility extends UIAbility {
  onCreate(want: Want, launchParam: AbilityConstant.LaunchParam): void {
    setAppContext(this.context);
    initPrefs();
  }

  onWindowStageCreate(windowStage: window.WindowStage): void {
    this.bootstrap()
      .then(() => {
        windowStage.loadContent('pages/Index', (err) => {
          if (err.code !== 0) {
            return;
          }
        });
      })
      .catch(() => {
        windowStage.loadContent('pages/Index');
      });
  }

  onForeground(): void {
    // App resume trigger (light channels or full sync per the trigger switches).
    onSyncEvent('appResume').catch(() => {
      // sync failures are surfaced on the Sync page
    });
  }

  private async bootstrap(): Promise<void> {
    await db.initDatabase();
    await initRepos();
    configureCopySource({
      apiDomain: (): string => getCopyApiDomain(),
      webDomain: (): string => getCopyWebDomain(),
      resolution: (): string => getCopyResolution(),
      latestMode: (): string => getString(KEY.copyLatestMode, 'latest_update'),
    });
    // Fire-and-forget: the app-start sync trigger runs in the background.
    onAppStart().catch(() => {
      // sync failures are surfaced on the Sync page
    });
  }
}
