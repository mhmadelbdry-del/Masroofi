package com.masareefy.app;

import android.Manifest;
import android.content.ContentValues;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * Saves the backup file where he can find it: the Downloads folder, in a
 * «مصاريفي» subfolder. On Android 10 and later this needs no permission at all;
 * on older phones it asks for the one write permission and, if he says no,
 * answers with a plain message instead of failing silently.
 */
@CapacitorPlugin(
        name = "Backup",
        permissions = {
                @Permission(alias = "storage", strings = { Manifest.permission.WRITE_EXTERNAL_STORAGE })
        }
)
public class BackupPlugin extends Plugin {

    @PluginMethod
    public void save(PluginCall call) {
        String content = call.getString("content");
        if (content == null) {
            call.reject("مفيش بيانات تتحفظ");
            return;
        }
        String filename = call.getString("filename", "masareefy.csv");

        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q
                && getPermissionState("storage") != PermissionState.GRANTED) {
            requestPermissionForAlias("storage", call, "storagePermitted");
            return;
        }
        write(call, filename, content);
    }

    @PermissionCallback
    private void storagePermitted(PluginCall call) {
        if (getPermissionState("storage") != PermissionState.GRANTED) {
            call.reject("من غير إذن التخزين مش هقدر أحفظ الملف في التنزيلات");
            return;
        }
        String content = call.getString("content");
        if (content == null) {
            call.reject("مفيش بيانات تتحفظ");
            return;
        }
        write(call, call.getString("filename", "masareefy.csv"), content);
    }

    private void write(PluginCall call, String filename, String content) {
        try {
            byte[] bytes = content.getBytes(StandardCharsets.UTF_8);
            String where;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentValues values = new ContentValues();
                values.put(MediaStore.Downloads.DISPLAY_NAME, filename);
                values.put(MediaStore.Downloads.MIME_TYPE, "text/csv");
                values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/مصاريفي");
                Uri uri = getContext().getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri == null) {
                    call.reject("مش قادر أفتح ملف في التنزيلات");
                    return;
                }
                OutputStream out = getContext().getContentResolver().openOutputStream(uri);
                if (out == null) {
                    call.reject("مش قادر أكتب الملف");
                    return;
                }
                out.write(bytes);
                out.close();
                where = uri.toString();
            } else {
                File dir = new File(
                        Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "مصاريفي");
                if (!dir.exists() && !dir.mkdirs()) {
                    call.reject("مش قادر أعمل مجلد التنزيلات");
                    return;
                }
                File file = new File(dir, filename);
                FileOutputStream out = new FileOutputStream(file);
                out.write(bytes);
                out.close();
                where = file.getAbsolutePath();
            }
            JSObject result = new JSObject();
            result.put("uri", where);
            call.resolve(result);
        } catch (Throwable error) {
            String message = error.getMessage();
            call.reject(message == null || message.isEmpty() ? "تعذر حفظ الملف" : message);
        }
    }
}
