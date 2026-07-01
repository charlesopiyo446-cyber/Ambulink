package com.ambulink.modules;

import android.content.ContentValues;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import com.facebook.react.bridge.Arguments;
import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.bridge.ReadableMap;
import com.facebook.react.bridge.WritableArray;
import com.facebook.react.bridge.WritableMap;

public class SQLiteModule extends ReactContextBaseJavaModule {
    private static final String MODULE_NAME = "SQLiteModule";
    private static final String DB_NAME = "ambulink.db";
    private static final int DB_VERSION = 1;

    private final ReactApplicationContext reactContext;
    private SQLiteDatabase database;

    public SQLiteModule(ReactApplicationContext reactContext) {
        super(reactContext);
        this.reactContext = reactContext;
    }

    private synchronized SQLiteDatabase getDatabase() {
        if (database == null || !database.isOpen()) {
            SQLiteOpenHelper helper = new SQLiteOpenHelper(reactContext, DB_NAME, null, DB_VERSION) {
                @Override
                public void onCreate(SQLiteDatabase db) {
                    db.execSQL(
                        "CREATE TABLE IF NOT EXISTS offline_queue (" +
                        "id INTEGER PRIMARY KEY AUTOINCREMENT, " +
                        "type TEXT NOT NULL, " +
                        "data TEXT NOT NULL, " +
                        "timestamp INTEGER NOT NULL, " +
                        "retries INTEGER DEFAULT 0)"
                    );
                }

                @Override
                public void onUpgrade(SQLiteDatabase db, int oldVersion, int newVersion) {
                    db.execSQL("DROP TABLE IF EXISTS offline_queue");
                    onCreate(db);
                }
            };
            database = helper.getWritableDatabase();
        }
        return database;
    }

    @Override
    public String getName() {
        return MODULE_NAME;
    }

    @ReactMethod
    public void insertRequest(String payload, Promise promise) {
        try {
            ContentValues values = new ContentValues();
            values.put("type", "emergency");
            values.put("data", payload);
            values.put("timestamp", System.currentTimeMillis());
            values.put("retries", 0);

            long id = getDatabase().insert("offline_queue", null, values);
            promise.resolve((int) id);
        } catch (Exception e) {
            promise.reject("ERROR", e.getMessage());
        }
    }

    @ReactMethod
    public void getQueuedRequests(Promise promise) {
        try {
            WritableArray array = Arguments.createArray();
            Cursor cursor = getDatabase().query(
                "offline_queue",
                null,
                null,
                null,
                null,
                null,
                "timestamp ASC"
            );

            while (cursor.moveToNext()) {
                WritableMap map = Arguments.createMap();
                map.putInt("id", cursor.getInt(cursor.getColumnIndexOrThrow("id")));
                map.putString("type", cursor.getString(cursor.getColumnIndexOrThrow("type")));
                map.putString("data", cursor.getString(cursor.getColumnIndexOrThrow("data")));
                map.putDouble("created_at", cursor.getLong(cursor.getColumnIndexOrThrow("timestamp")));
                array.pushMap(map);
            }
            cursor.close();

            promise.resolve(array);
        } catch (Exception e) {
            promise.reject("ERROR", e.getMessage());
        }
    }

    @ReactMethod
    public void deleteRequest(int id, Promise promise) {
        try {
            int deleted = getDatabase().delete("offline_queue", "id = ?", new String[]{String.valueOf(id)});
            promise.resolve(deleted > 0);
        } catch (Exception e) {
            promise.reject("ERROR", e.getMessage());
        }
    }
}
