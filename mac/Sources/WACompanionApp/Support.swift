import AppKit
import Foundation
import Security
import WACompanionCore

enum AppPaths {
    static var support: URL {
        let url = FileManager.default.homeDirectoryForCurrentUser
            .appendingPathComponent("Library/Application Support/WA-Companion", isDirectory: true)
        try? FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
        return url
    }

    static var cacheDatabase: URL { support.appendingPathComponent("cache.sqlite") }
    static var monitorLog: URL { support.appendingPathComponent("monitor.log") }
}

enum TransitionLog {
    static func record(_ line: String) {
        let ms = Int(Date().timeIntervalSince1970 * 1000)
        let row = "\(ms) \(line)\n"
        let url = AppPaths.monitorLog
        guard let data = row.data(using: .utf8) else { return }
        if !FileManager.default.fileExists(atPath: url.path) {
            try? data.write(to: url)
            return
        }
        if let attrs = try? FileManager.default.attributesOfItem(atPath: url.path),
           let size = attrs[.size] as? Int, size > 200_000 {
            try? data.write(to: url)
            return
        }
        if let handle = try? FileHandle(forWritingTo: url) {
            defer { try? handle.close() }
            _ = try? handle.seekToEnd()
            try? handle.write(contentsOf: data)
        }
    }
}

enum KeychainStore {
    static func save(_ secret: String) -> Bool {
        let trimmed = secret.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return false }
        delete()
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: EngineDefaults.keychainService,
            kSecAttrAccount as String: EngineDefaults.keychainAccount,
            kSecValueData as String: Data(trimmed.utf8),
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        ]
        return SecItemAdd(query as CFDictionary, nil) == errSecSuccess
    }

    static func load() -> String? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: EngineDefaults.keychainService,
            kSecAttrAccount as String: EngineDefaults.keychainAccount,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne
        ]
        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        guard status == errSecSuccess, let data = item as? Data, let text = String(data: data, encoding: .utf8) else {
            return nil
        }
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.isEmpty ? nil : trimmed
    }

    static func delete() {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: EngineDefaults.keychainService,
            kSecAttrAccount as String: EngineDefaults.keychainAccount
        ]
        SecItemDelete(query as CFDictionary)
    }

    static var hasKey: Bool { load() != nil }
}

struct PersistedSettings: Codable, Equatable, Sendable {
    var readScope: ReadScope = .incomingOnly
    var displayMode: DisplayMode = .sidebar
    var paused = false
    var hotkey: HotkeyChoice = .optionEnter
    var model: String = EngineDefaults.model
    var apiBaseURL: String = EngineDefaults.baseURL
    var promptEnToZh: String = EngineDefaults.promptEnToZh
    var promptZhToEn: String = EngineDefaults.promptZhToEn
    var sidebarWidth: Double = 320
    var customKeyCode: UInt16 = 0
    var customFlags: UInt64 = 0
    var customDisplay: String = ""
    var polishEnglish = false

    var footer: String {
        let key: String
        switch hotkey {
        case .custom: key = customDisplay.isEmpty ? "自定义" : customDisplay
        default: key = hotkey.symbol
        }
        return "\(key) 输入框中译英 · \(EngineDefaults.modelLabel(model))"
    }

    var idleCapsule: String {
        let key: String
        switch hotkey {
        case .custom: key = customDisplay.isEmpty ? "自定义" : customDisplay
        default: key = hotkey.symbol
        }
        return "中文 → 美式口语 · \(key)"
    }
}

enum SettingsDisk {
    private static let key = "persisted-settings-v1"

    static func load() -> PersistedSettings {
        let defaults = UserDefaults.standard
        guard let data = defaults.data(forKey: key),
              let decoded = try? JSONDecoder().decode(PersistedSettings.self, from: data) else {
            return PersistedSettings()
        }
        var value = decoded
        if value.model.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            value.model = EngineDefaults.model
        }
        if URL(string: value.apiBaseURL)?.host == nil {
            value.apiBaseURL = EngineDefaults.baseURL
        }
        value.sidebarWidth = Double(SidebarMetrics.clamp(CGFloat(value.sidebarWidth)))
        let migratedPrompt = EngineDefaults.migratePromptZhToEn(value.promptZhToEn)
        if migratedPrompt != value.promptZhToEn {
            value.promptZhToEn = migratedPrompt
            save(value)
        }
        return value
    }

    static func save(_ settings: PersistedSettings) {
        var value = settings
        if value.model.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            value.model = EngineDefaults.model
        }
        value.sidebarWidth = Double(SidebarMetrics.clamp(CGFloat(value.sidebarWidth)))
        if let data = try? JSONEncoder().encode(value) {
            UserDefaults.standard.set(data, forKey: key)
        }
    }
}

struct TranslateCard: Identifiable, Equatable, Sendable {
    var id: String
    var anchor: String
    var source: String
    var translation: String?
    var isLoading: Bool
    var note: String?
    var direction: MessageDirection
}

enum CapsuleState: Equatable {
    case hidden
    case idle(String)
    case working
    case success
    case failure(String)
}

@MainActor
final class CompanionModel: ObservableObject {
    @Published var cards: [TranslateCard] = []
    @Published var highlightedID: String?
    @Published var banner: String?
    @Published var footer: String = PersistedSettings().footer
    @Published var readScope: ReadScope = .incomingOnly
    @Published var displayMode: DisplayMode = .sidebar
    @Published var paused = false
    @Published var dockSide: DockSide = .right
    @Published var sidebarWidth: CGFloat = 320
    @Published var capsule: CapsuleState = .idle(PersistedSettings().idleCapsule)
    @Published var hoverText: String = ""
    @Published var hoverTitle: String = "礼貌兔兔 · 悬停翻译"

    func fill(id: String, translation: String) {
        guard let index = cards.firstIndex(where: { $0.id == id }) else { return }
        cards[index].translation = translation
        cards[index].isLoading = false
        cards[index].note = nil
    }

    func fail(id: String, note: String) {
        guard let index = cards.firstIndex(where: { $0.id == id }) else { return }
        cards[index].isLoading = false
        cards[index].note = note
    }
}

enum AppError: Error {
    case missingKey
}

enum AnchorText {
    static func make(_ source: String) -> String {
        let line = source.replacingOccurrences(of: "\n", with: " ")
        let collapsed = line.split(whereSeparator: { $0.isWhitespace }).joined(separator: " ")
        if collapsed.count <= 42 { return collapsed }
        return String(collapsed.prefix(40)) + "…"
    }
}

enum Redaction {
    static func summary(_ raw: String?) -> String {
        guard let raw, !raw.isEmpty else { return "empty" }
        let scalars = raw.unicodeScalars
        let han = scalars.filter { (0x4E00...0x9FFF).contains($0.value) }.count
        let latin = scalars.filter { CharacterSet.letters.contains($0) && $0.value < 128 }.count
        let bidi = scalars.filter { (0x200E...0x200F).contains($0.value) || (0x202A...0x202E).contains($0.value) }.count
        let stripped = BubbleParser.stripBidi(raw).trimmingCharacters(in: .whitespacesAndNewlines)
        let prefix: String
        if stripped.hasPrefix("你的消息") { prefix = "你的消息" }
        else if stripped.lowercased().hasPrefix("your message") { prefix = "Your message" }
        else if stripped.hasPrefix("消息") { prefix = "消息" }
        else if stripped.lowercased().hasPrefix("message") { prefix = "Message" }
        else if stripped.hasPrefix("照片") { prefix = "照片" }
        else if stripped.hasPrefix("视频") { prefix = "视频" }
        else if stripped.hasPrefix("语音") { prefix = "语音" }
        else if stripped.hasPrefix("贴纸") { prefix = "贴纸" }
        else if stripped.hasPrefix("正在等待") { prefix = "正在等待" }
        else if stripped.contains("端到端加密") { prefix = "端到端加密" }
        else { prefix = "other" }
        return "prefix=\(prefix) len=\(raw.count) han=\(han) latin=\(latin) bidi=\(bidi) skeleton=\(skeleton(raw))"
    }

    static func skeleton(_ raw: String) -> String {
        let mapped = raw.unicodeScalars.map { scalar -> Character in
            if (0x4E00...0x9FFF).contains(scalar.value) { return "汉" }
            if CharacterSet.letters.contains(scalar) { return "A" }
            if CharacterSet.decimalDigits.contains(scalar) { return "0" }
            if (0x200E...0x200F).contains(scalar.value) || (0x202A...0x202E).contains(scalar.value) || (0x2066...0x2069).contains(scalar.value) {
                return "·"
            }
            return Character(scalar)
        }
        return String(mapped.prefix(160))
    }
}
