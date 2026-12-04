import CoreGraphics
import CoreGraphics
import Foundation

public enum EngineDefaults {
    public static let model = "gemini-3.5-flash-lite"
    public static let baseURL = "https://generativelanguage.googleapis.com"
    public static let promptEnToZh = "You are a bilingual assistant for a cross-border e-commerce operator chatting on WhatsApp. Translate the English message into natural, concise, everyday Simplified Chinese (大白话). Keep brand names, numbers, prices, and product specs accurate. Output ONLY the Chinese translation, with no quotes, labels, or explanations."
    public static let legacyPromptZhToEn = "You are a native American English speaker chatting casually and professionally on WhatsApp with US TikTok creators and partners. Translate the Chinese text into natural, friendly, concise American English. Avoid robotic textbook phrasing. Keep numbers, prices, and product specs exact. Output ONLY the English translation, with no quotes, labels, or explanations."
    public static let promptZhToEn = "You are a native West Coast (California) American English speaker chatting on WhatsApp with US TikTok creators, partners, and friends. Translate the Chinese text into natural, warm, laid-back, concise West Coast American English. Match the speaker's tone: approachable business-casual for work/creators, relaxed and idiomatic for casual banter. Use normal capitalization and punctuation, natural contractions, and authentic everyday phrasing (e.g., \"for sure\", \"all good\", \"no rush\", \"sounds good\", \"super\", \"lead with that\", \"hop on a quick call\") only when it fits naturally—never forced or cringey. Preserve the exact meaning, numbers, prices, dates, and product specs—never invent extra facts or emojis not in the Chinese. Output ONLY the English translation, with no quotes, labels, or explanations."

    /// Upgrade only the previous built-in prompt. A hand-edited prompt stays as saved.
    public static func migratePromptZhToEn(_ stored: String) -> String {
        stored == legacyPromptZhToEn ? promptZhToEn : stored
    }
    public static let keychainService = "com.politerabbit.wa-companion"
    public static let keychainAccount = "gemini-api-key"
    public static let bundleID = "com.politerabbit.wa-companion"

    public static func modelLabel(_ model: String) -> String {
        if model.contains("3.8") { return "Gemini 3.8" }
        if model.contains("3.6") { return "Gemini 3.6" }
        if model.contains("3.5") { return "Gemini 3.5" }
        return model
    }
}

public enum HotkeyChoice: String, Codable, Sendable, CaseIterable {
    case optionEnter
    case smartTab
    case doubleOption
    case custom

    public var menuTitle: String {
        switch self {
        case .optionEnter: return "Option + Enter"
        case .smartTab: return "单按 Tab（仅含中文时）"
        case .doubleOption: return "双击右侧 Option"
        case .custom: return "自定义组合键"
        }
    }

    public var symbol: String {
        switch self {
        case .optionEnter: return "⌥↩"
        case .smartTab: return "Tab"
        case .doubleOption: return "双击⌥"
        case .custom: return "自定义"
        }
    }
}

public enum ReadScope: String, Codable, Sendable {
    case incomingOnly
    case both
}

public enum DisplayMode: String, Codable, Sendable {
    case sidebar
    case hover
}

public enum TranslationDirection: String, Sendable {
    case enToZh = "en-zh"
    case zhToEn = "zh-en"
}

public enum SidebarMetrics {
    public static let defaultWidth: CGFloat = 320
    public static let minWidth: CGFloat = 280
    public static let maxWidth: CGFloat = 420
    public static let gap: CGFloat = 2

    public static func clamp(_ width: CGFloat) -> CGFloat {
        min(maxWidth, max(minWidth, width))
    }
}

public enum DockSide: String, Sendable {
    case right
    case left
    case insideRight
}

public struct SidebarPlacement: Equatable, Sendable {
    public var frame: CGRect
    public var side: DockSide

    public init(frame: CGRect, side: DockSide) {
        self.frame = frame
        self.side = side
    }
}

public enum SidebarLayout {
    /// All rectangles are in the same coordinate space (AppKit, origin bottom-left).
    public static func place(window: CGRect, visible: CGRect, width: CGFloat) -> SidebarPlacement {
        let preferred = SidebarMetrics.clamp(width)
        let gap = SidebarMetrics.gap
        let height = window.height
        let y = window.minY
        let availRight = visible.maxX - (window.maxX + gap)
        if availRight >= preferred {
            return SidebarPlacement(
                frame: CGRect(x: window.maxX + gap, y: y, width: preferred, height: height),
                side: .right
            )
        }
        if availRight >= 240 {
            return SidebarPlacement(
                frame: CGRect(x: window.maxX + gap, y: y, width: availRight, height: height),
                side: .right
            )
        }
        let innerW = min(preferred, 300)
        let x = max(window.minX, min(window.maxX - innerW - 8, visible.maxX - innerW - 4))
        return SidebarPlacement(
            frame: CGRect(x: x, y: y, width: innerW, height: height),
            side: .insideRight
        )
    }
}

public enum HoverLayout {
    /// Prefer the free space to the right of the bubble. Otherwise place above, then below.
    /// Never covers the bubble rectangle.
    public static func place(bubble: CGRect, panel: CGSize, visible: CGRect) -> CGRect {
        let margin: CGFloat = 10
        var size = panel
        size.width = min(300, max(180, size.width))
        let roomRight = visible.maxX - (bubble.maxX + margin)
        if roomRight >= min(260, size.width) {
            var frame = CGRect(
                x: bubble.maxX + margin,
                y: bubble.midY - size.height / 2,
                width: min(size.width, roomRight),
                height: size.height
            )
            frame.origin.y = min(max(frame.origin.y, visible.minY + 4), visible.maxY - frame.height - 4)
            return frame
        }
        let width = min(size.width, visible.width - 16)
        let x = min(max(visible.minX + 8, bubble.minX), visible.maxX - width - 8)
        let aboveY = bubble.maxY + 8
        if aboveY + size.height <= visible.maxY - 4 {
            return CGRect(x: x, y: aboveY, width: width, height: size.height)
        }
        let belowY = max(visible.minY + 4, bubble.minY - size.height - 8)
        return CGRect(x: x, y: belowY, width: width, height: size.height)
    }
}

public struct MonitorDecision: Equatable, Sendable {
    public var shouldPoll: Bool
    public var shouldShowChrome: Bool

    public init(shouldPoll: Bool, shouldShowChrome: Bool) {
        self.shouldPoll = shouldPoll
        self.shouldShowChrome = shouldShowChrome
    }
}

public enum MonitorPolicy {
    public static func decide(
        frontmostBundleID: String?,
        whatsAppRunning: Bool,
        hasSceneWindow: Bool,
        minimized: Bool
    ) -> MonitorDecision {
        let front = frontmostBundleID == "net.whatsapp.WhatsApp"
        let live = whatsAppRunning && front && hasSceneWindow && !minimized
        return MonitorDecision(shouldPoll: live, shouldShowChrome: live)
    }
}

public enum SyntheticKey {
    public static let selectAll: UInt16 = 0
    public static let copy: UInt16 = 8
    public static let paste: UInt16 = 9
    /// Return and keypad Enter. The write-back path must never post these.
    public static let forbiddenSendKeyCodes: Set<UInt16> = [36, 76]

    public static func isAllowedWriteback(_ code: UInt16) -> Bool {
        !forbiddenSendKeyCodes.contains(code)
    }

    public static var writebackSequence: [UInt16] {
        [selectAll, paste]
    }
}

public enum HotkeyPolicy {
    public static func containsHan(_ text: String) -> Bool {
        text.unicodeScalars.contains { (0x4E00...0x9FFF).contains($0.value) }
    }

    public static func shouldTriggerOnTab(_ text: String) -> Bool {
        containsHan(text)
    }

    /// Pure English is left untouched unless the user explicitly asked to polish it.
    public static func shouldRewriteComposer(_ text: String, polishEnglish: Bool) -> Bool {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.isEmpty { return false }
        if !containsHan(trimmed) && !polishEnglish { return false }
        return true
    }
}
