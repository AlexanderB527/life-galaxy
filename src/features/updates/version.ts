import packageJson from '../../../package.json';

/**
 * Single source of truth for the app version: the `version` field in package.json.
 * - The Android build derives versionName/versionCode from package.json (android/app/build.gradle).
 * - The release workflow refuses to build when the git tag is not `v<package.json version>`.
 */
export const APP_VERSION: string = packageJson.version;

export function getCurrentVersion(): string {
  return APP_VERSION;
}
