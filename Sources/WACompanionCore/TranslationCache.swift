import Foundation
import SQLite3

public enum CacheError: Error, Equatable {
    case openFailed(String)
    case execFailed(String)
}

public actor TranslationCache {
    nonisolated(unsafe) private var db: OpaquePointer?
    private let capacity: Int

    public init(databaseURL: URL, capacity: Int = 10_000) throws {
        self.capacity = capacity
        let folder = databaseURL.deletingLastPathComponent()
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        var handle: OpaquePointer?
        let flags = SQLITE_OPEN_CREATE | SQLITE_OPEN_READWRITE | SQLITE_OPEN_FULLMUTEX
        let rc = sqlite3_open_v2(databaseURL.path, &handle, flags, nil)
        guard rc == SQLITE_OK, let handle else {
            throw CacheError.openFailed(String(cString: sqlite3_errstr(rc)))
        }
        self.db = handle
        try Self.bootstrap(handle)
    }

    private static func bootstrap(_ db: OpaquePointer) throws {
        func exec(_ sql: String) throws {
            var error: UnsafeMutablePointer<CChar>?
            let rc = sqlite3_exec(db, sql, nil, nil, &error)
            if rc != SQLITE_OK {
                let message = error.map { String(cString: $0) } ?? "sqlite"
                sqlite3_free(error)
                throw CacheError.execFailed(message)
            }
        }
        try exec("PRAGMA journal_mode=WAL;")
        try exec("PRAGMA synchronous=NORMAL;")
        try exec(
            """
            CREATE TABLE IF NOT EXISTS translations (
              cache_key TEXT PRIMARY KEY,
              source_text TEXT NOT NULL,
              translated_text TEXT NOT NULL,
              direction TEXT NOT NULL,
              model_name TEXT NOT NULL,
              last_access INTEGER NOT NULL
            );
            """
        )
        try exec("CREATE INDEX IF NOT EXISTS idx_translations_access ON translations(last_access);")
    }

    deinit {
        if let db {
            sqlite3_close(db)
        }
    }

    public func lookup(_ key: String) throws -> String? {
        guard let db else { return nil }
        let sql = "SELECT translated_text FROM translations WHERE cache_key = ? LIMIT 1;"
        var stmt: OpaquePointer?
        guard sqlite3_prepare_v2(db, sql, -1, &stmt, nil) == SQLITE_OK else {
            throw CacheError.execFailed(lastError)
        }
        defer { sqlite3_finalize(stmt) }
        bind(stmt, 1, key)
        let step = sqlite3_step(stmt)
        guard step == SQLITE_ROW else { return nil }
        guard let cString = sqlite3_column_text(stmt, 0) else { return nil }
        let value = String(cString: cString)
        try touch(key)
        return value
    }

    public func store(key: String, source: String, result: String, direction: String, model: String) throws {
        guard let db else { return }
        let sql = """
        INSERT INTO translations (cache_key, source_text, translated_text, direction, model_name, last_access)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(cache_key) DO UPDATE SET
          translated_text = excluded.translated_text,
          last_access = excluded.last_access;
        """
        var stmt: OpaquePointer?
        guard sqlite3_prepare_v2(db, sql, -1, &stmt, nil) == SQLITE_OK else {
            throw CacheError.execFailed(lastError)
        }
        defer { sqlite3_finalize(stmt) }
        let now = Int64(Date().timeIntervalSince1970 * 1000)
        bind(stmt, 1, key)
        bind(stmt, 2, source)
        bind(stmt, 3, result)
        bind(stmt, 4, direction)
        bind(stmt, 5, model)
        sqlite3_bind_int64(stmt, 6, now)
        guard sqlite3_step(stmt) == SQLITE_DONE else {
            throw CacheError.execFailed(lastError)
        }
        try evictIfNeeded()
    }

    private func touch(_ key: String) throws {
        guard let db else { return }
        let sql = "UPDATE translations SET last_access = ? WHERE cache_key = ?;"
        var stmt: OpaquePointer?
        guard sqlite3_prepare_v2(db, sql, -1, &stmt, nil) == SQLITE_OK else { return }
        defer { sqlite3_finalize(stmt) }
        sqlite3_bind_int64(stmt, 1, Int64(Date().timeIntervalSince1970 * 1000))
        bind(stmt, 2, key)
        sqlite3_step(stmt)
    }

    private func evictIfNeeded() throws {
        guard let db else { return }
        var stmt: OpaquePointer?
        guard sqlite3_prepare_v2(db, "SELECT COUNT(*) FROM translations;", -1, &stmt, nil) == SQLITE_OK else { return }
        defer { sqlite3_finalize(stmt) }
        guard sqlite3_step(stmt) == SQLITE_ROW else { return }
        let count = Int(sqlite3_column_int(stmt, 0))
        let extra = count - capacity
        guard extra > 0 else { return }
        try exec(
            """
            DELETE FROM translations WHERE cache_key IN (
              SELECT cache_key FROM translations ORDER BY last_access ASC LIMIT \(extra)
            );
            """
        )
    }

    private func exec(_ sql: String) throws {
        guard let db else { return }
        var error: UnsafeMutablePointer<CChar>?
        let rc = sqlite3_exec(db, sql, nil, nil, &error)
        if rc != SQLITE_OK {
            let message = error.map { String(cString: $0) } ?? lastError
            sqlite3_free(error)
            throw CacheError.execFailed(message)
        }
    }

    private var lastError: String {
        guard let db else { return "closed" }
        return String(cString: sqlite3_errmsg(db))
    }

    private func bind(_ stmt: OpaquePointer?, _ index: Int32, _ text: String) {
        let transient = unsafeBitCast(-1, to: sqlite3_destructor_type.self)
        _ = text.withCString { pointer in
            sqlite3_bind_text(stmt, index, pointer, -1, transient)
        }
    }
}
