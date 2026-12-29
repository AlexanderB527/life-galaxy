package ru.lifegalaxy.app;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.content.FileProvider;
import androidx.core.content.pm.PackageInfoCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Manual APK updater for Life Galaxy.
 * Downloads a release asset from GitHub into the app cache and hands it to the
 * Android system installer via FileProvider. No user data leaves the device.
 */
@CapacitorPlugin(name = "LifeGalaxyUpdater")
public class UpdaterPlugin extends Plugin {
    private static final int CONNECT_TIMEOUT_MS = 15000;
    private static final int READ_TIMEOUT_MS = 30000;
    private static final int MAX_REDIRECTS = 5;
    private static final long MAX_APK_BYTES = 250L * 1024 * 1024;
    private final AtomicBoolean downloading = new AtomicBoolean(false);

    @PluginMethod
    public void getAppVersion(PluginCall call) {
        try {
            Context context = getContext();
            PackageInfo info = context.getPackageManager().getPackageInfo(context.getPackageName(), 0);
            JSObject result = new JSObject();
            result.put("versionName", info.versionName == null ? "" : info.versionName);
            result.put("versionCode", PackageInfoCompat.getLongVersionCode(info));
            call.resolve(result);
        } catch (Exception e) {
            call.reject("Не удалось определить версию приложения", e);
        }
    }

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        final String rawUrl = call.getString("url");
        final String rawFileName = call.getString("fileName", "life-galaxy-update.apk");

        if (rawUrl == null || !isAllowedUrl(rawUrl)) {
            call.reject("Недопустимый адрес загрузки обновления", "INVALID_URL");
            return;
        }
        if (!downloading.compareAndSet(false, true)) {
            call.reject("Загрузка обновления уже выполняется", "BUSY");
            return;
        }

        final Context context = getContext();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !context.getPackageManager().canRequestPackageInstalls()) {
            downloading.set(false);
            try {
                Intent settings = new Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + context.getPackageName())
                );
                getActivity().startActivity(settings);
                JSObject result = new JSObject();
                result.put("status", "permission_required");
                call.resolve(result);
            } catch (Exception e) {
                call.reject("Не удалось открыть настройки разрешения установки", e);
            }
            return;
        }

        final String fileName = sanitizeFileName(rawFileName);
        new Thread(() -> {
            HttpURLConnection connection = null;
            File tempFile = null;
            try {
                File dir = new File(context.getCacheDir(), "updates");
                if (!dir.exists() && !dir.mkdirs()) {
                    throw new IllegalStateException("Не удалось создать папку для загрузки");
                }
                File[] oldFiles = dir.listFiles();
                if (oldFiles != null) {
                    for (File old : oldFiles) {
                        //noinspection ResultOfMethodCallIgnored
                        old.delete();
                    }
                }
                File apkFile = new File(dir, fileName);
                tempFile = new File(dir, fileName + ".part");

                String currentUrl = rawUrl;
                for (int redirects = 0; redirects <= MAX_REDIRECTS; redirects++) {
                    if (!isAllowedUrl(currentUrl)) {
                        throw new IllegalStateException("Сервер перенаправил загрузку на недопустимый адрес");
                    }
                    connection = (HttpURLConnection) new URL(currentUrl).openConnection();
                    connection.setInstanceFollowRedirects(false);
                    connection.setConnectTimeout(CONNECT_TIMEOUT_MS);
                    connection.setReadTimeout(READ_TIMEOUT_MS);
                    connection.setRequestProperty("User-Agent", "LifeGalaxy-Updater");
                    connection.setRequestProperty("Accept", "application/octet-stream");
                    int code = connection.getResponseCode();
                    if (code == HttpURLConnection.HTTP_MOVED_PERM
                        || code == HttpURLConnection.HTTP_MOVED_TEMP
                        || code == HttpURLConnection.HTTP_SEE_OTHER
                        || code == 307
                        || code == 308) {
                        String location = connection.getHeaderField("Location");
                        connection.disconnect();
                        connection = null;
                        if (location == null || location.isEmpty()) {
                            throw new IllegalStateException("Сервер не указал адрес перенаправления");
                        }
                        if (redirects == MAX_REDIRECTS) {
                            throw new IllegalStateException("Слишком много перенаправлений");
                        }
                        currentUrl = new URL(new URL(currentUrl), location).toString();
                        continue;
                    }
                    if (code != HttpURLConnection.HTTP_OK) {
                        throw new IllegalStateException("Сервер загрузки вернул код " + code);
                    }
                    break;
                }
                if (connection == null) {
                    throw new IllegalStateException("Не удалось подключиться к серверу загрузки");
                }

                long total = connection.getContentLengthLong();
                if (total > MAX_APK_BYTES) {
                    throw new IllegalStateException("Файл обновления слишком большой");
                }
                long downloaded = 0;
                int lastPercent = -1;
                byte[] buffer = new byte[16384];
                try (InputStream in = connection.getInputStream(); FileOutputStream out = new FileOutputStream(tempFile)) {
                    int read;
                    while ((read = in.read(buffer)) != -1) {
                        downloaded += read;
                        if (downloaded > MAX_APK_BYTES) {
                            throw new IllegalStateException("Файл обновления слишком большой");
                        }
                        out.write(buffer, 0, read);
                        if (total > 0) {
                            int percent = (int) Math.min(100, (downloaded * 100) / total);
                            if (percent != lastPercent) {
                                lastPercent = percent;
                                emitProgress(percent, downloaded, total);
                            }
                        }
                    }
                    out.flush();
                } finally {
                    connection.disconnect();
                    connection = null;
                }
                if (downloaded <= 0) {
                    throw new IllegalStateException("Загруженный файл пуст");
                }
                //noinspection ResultOfMethodCallIgnored
                tempFile.renameTo(apkFile);
                if (!apkFile.exists() || apkFile.length() != downloaded) {
                    throw new IllegalStateException("Не удалось сохранить файл обновления");
                }
                tempFile = null;
                emitProgress(100, downloaded, total > 0 ? total : downloaded);
                openInstaller(apkFile, call);
            } catch (Exception e) {
                if (connection != null) {
                    connection.disconnect();
                }
                if (tempFile != null) {
                    //noinspection ResultOfMethodCallIgnored
                    tempFile.delete();
                }
                downloading.set(false);
                String message = e.getMessage() != null ? e.getMessage() : "Не удалось скачать обновление";
                runOnUi(() -> call.reject(message, e));
            }
        }, "life-galaxy-updater").start();
    }

    private void emitProgress(int percent, long bytes, long total) {
        JSObject data = new JSObject();
        data.put("percent", percent);
        data.put("bytes", bytes);
        data.put("total", total);
        runOnUi(() -> notifyListeners("downloadProgress", data));
    }

    private void openInstaller(File apkFile, PluginCall call) {
        runOnUi(() -> {
            try {
                Context context = getContext();
                Uri apkUri = FileProvider.getUriForFile(context, context.getPackageName() + ".fileprovider", apkFile);
                Intent intent = new Intent(Intent.ACTION_VIEW);
                intent.setDataAndType(apkUri, "application/vnd.android.package-archive");
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                getActivity().startActivity(intent);
                downloading.set(false);
                JSObject result = new JSObject();
                result.put("status", "installer_opened");
                call.resolve(result);
            } catch (Exception e) {
                downloading.set(false);
                call.reject("Не удалось открыть установщик Android", e);
            }
        });
    }

    private void runOnUi(Runnable action) {
        if (getActivity() != null) {
            getActivity().runOnUiThread(action);
        } else {
            action.run();
        }
    }

    private String sanitizeFileName(String name) {
        String safe = name == null ? "" : name.replaceAll("[^A-Za-z0-9._-]", "_");
        if (safe.isEmpty() || safe.equals(".") || safe.equals("..")) {
            safe = "life-galaxy-update";
        }
        if (!safe.toLowerCase().endsWith(".apk")) {
            safe += ".apk";
        }
        return safe;
    }

    private boolean isAllowedUrl(String url) {
        try {
            Uri uri = Uri.parse(url);
            String scheme = uri.getScheme();
            String host = uri.getHost();
            if (scheme == null || host == null || !"https".equalsIgnoreCase(scheme)) {
                return false;
            }
            String lowerHost = host.toLowerCase();
            return lowerHost.equals("github.com") || lowerHost.endsWith(".githubusercontent.com");
        } catch (Exception e) {
            return false;
        }
    }
}
