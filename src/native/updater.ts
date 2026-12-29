import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export interface AppVersionInfo {
  versionName: string;
  versionCode: number;
}

export interface DownloadProgress {
  percent: number;
  bytes: number;
  total: number;
}

export interface DownloadResult {
  status: 'installer_opened' | 'permission_required';
}

export interface UpdaterPlugin {
  getAppVersion(): Promise<AppVersionInfo>;
  downloadAndInstall(options: { url: string; fileName: string }): Promise<DownloadResult>;
  addListener(eventName: 'downloadProgress', listener: (data: DownloadProgress) => void): Promise<PluginListenerHandle>;
  removeAllListeners(): Promise<void>;
}

// Native implementation lives in android/app/src/main/java/ru/lifegalaxy/app/UpdaterPlugin.java
export const Updater = registerPlugin<UpdaterPlugin>('LifeGalaxyUpdater');

export function isAndroidNative(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}
