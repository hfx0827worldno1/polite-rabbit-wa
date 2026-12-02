import Foundation

public enum ComposerText {
    /// Placeholder copy such as "撰写消息" is not user text. Never treat it as a draft.
    public static func meaningful(_ raw: String, placeholder: String? = nil, description: String? = nil) -> String {
        let cleaned = normalize(raw)
        if cleaned.isEmpty { return "" }
        let blocked = [placeholder, description, "撰写消息", "Type a message"]
            .compactMap { $0 }
            .map(normalize)
            .filter { !$0.isEmpty }
        if blocked.contains(where: { cleaned.caseInsensitiveCompare($0) == .orderedSame }) {
            return ""
        }
        return cleaned
    }

    private static func normalize(_ text: String) -> String {
        BubbleParser.stripBidi(text).trimmingCharacters(in: .whitespacesAndNewlines)
    }
}
