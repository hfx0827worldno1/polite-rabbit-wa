import Foundation

public enum MessageFilter {
    public static func shouldTranslate(raw: String, body: String) -> Bool {
        let stripped = BubbleParser.stripBidi(raw).trimmingCharacters(in: .whitespacesAndNewlines)
        let text = body.trimmingCharacters(in: .whitespacesAndNewlines)
        if text.isEmpty || stripped.isEmpty { return false }
        if hasSkipPrefix(stripped) || hasSkipPrefix(text) { return false }
        if isOnlyURLs(text) { return false }
        if isPureEmojiOrSymbols(text) { return false }
        if isMostlyDigits(text) { return false }

        let han = hanziCount(text)
        let words = englishWordCount(text)
        if words == 0 { return false }
        let measurable = text.unicodeScalars.filter { !CharacterSet.whitespacesAndNewlines.contains($0) }.count
        let ratio = Double(han) / Double(max(measurable, 1))
        if ratio > 0.5 && words < 2 { return false }
        return true
    }

    private static func hasSkipPrefix(_ text: String) -> Bool {
        let heads = [
            "照片", "视频", "语音消息", "语音,", "语音，", "贴纸", "动图", "文档",
            "联系人", "位置", "正在等待此消息", "端到端加密", "这条消息已删除", "你已删除",
            "Photo", "Video", "Voice message", "Sticker", "GIF", "Waiting for this message",
            "end-to-end encrypted", "This message was deleted"
        ]
        let lower = text.lowercased()
        for head in heads {
            if text.hasPrefix(head) || lower.hasPrefix(head.lowercased()) { return true }
        }
        return false
    }

    private static func hanziCount(_ text: String) -> Int {
        text.unicodeScalars.reduce(into: 0) { count, scalar in
            if (0x4E00...0x9FFF).contains(scalar.value) { count += 1 }
        }
    }

    private static func englishWordCount(_ text: String) -> Int {
        guard let regex = try? NSRegularExpression(pattern: "[A-Za-z]+", options: []) else { return 0 }
        let range = NSRange(text.startIndex..<text.endIndex, in: text)
        return regex.numberOfMatches(in: text, options: [], range: range)
    }

    private static func isOnlyURLs(_ text: String) -> Bool {
        let parts = text.split(whereSeparator: { $0.isWhitespace || $0 == "，" || $0 == "," })
        if parts.isEmpty { return false }
        return parts.allSatisfy { part in
            let s = String(part).trimmingCharacters(in: .punctuationCharacters)
            return s.hasPrefix("http://") || s.hasPrefix("https://") || s.lowercased().hasPrefix("www.")
        }
    }

    private static func isPureEmojiOrSymbols(_ text: String) -> Bool {
        let meaningful = text.unicodeScalars.contains { scalar in
            if CharacterSet.letters.contains(scalar) { return true }
            if CharacterSet.decimalDigits.contains(scalar) { return true }
            if (0x4E00...0x9FFF).contains(scalar.value) { return true }
            return false
        }
        return !meaningful
    }

    private static func isMostlyDigits(_ text: String) -> Bool {
        let scalars = Array(text.unicodeScalars)
        guard !scalars.isEmpty else { return false }
        let digits = scalars.filter { CharacterSet.decimalDigits.contains($0) }.count
        let letters = scalars.filter { CharacterSet.letters.contains($0) || (0x4E00...0x9FFF).contains($0.value) }.count
        if letters > 0 && englishWordCount(text) >= 2 { return false }
        return digits > 0 && Double(digits) / Double(scalars.count) > 0.5 && englishWordCount(text) < 2
    }
}
