import Foundation

public enum MessageDirection: String, Codable, Sendable, Equatable {
    case incoming
    case outgoing
    case unknown
}

public struct ParsedBubble: Equatable, Sendable {
    public var direction: MessageDirection
    public var body: String
    public var raw: String

    public init(direction: MessageDirection, body: String, raw: String) {
        self.direction = direction
        self.body = body
        self.raw = raw
    }
}

public enum BubbleParser {
    private static let bidi: ClosedRange<UInt32> = 0x200E...0x200F
    private static let embed: ClosedRange<UInt32> = 0x202A...0x202E
    private static let isolate: ClosedRange<UInt32> = 0x2066...0x2069

    public static func stripBidi(_ text: String) -> String {
        String(text.unicodeScalars.filter { scalar in
            let v = scalar.value
            if bidi.contains(v) || embed.contains(v) || isolate.contains(v) { return false }
            return true
        })
    }

    public static func parse(
        raw: String,
        bubbleMidX: CGFloat? = nil,
        containerMidX: CGFloat? = nil
    ) -> ParsedBubble {
        let cleaned = stripBidi(raw).trimmingCharacters(in: .whitespacesAndNewlines)
        let (directionFromPrefix, remainder) = splitPrefix(cleaned)
        let body = stripMetadata(from: remainder)
        let direction = directionFromPrefix ?? directionFromCoordinates(
            bubbleMidX: bubbleMidX,
            containerMidX: containerMidX
        )
        return ParsedBubble(direction: direction, body: body, raw: cleaned)
    }

    private static func splitPrefix(_ text: String) -> (MessageDirection?, String) {
        let pairs: [(String, MessageDirection)] = [
            ("你的消息,", .outgoing),
            ("你的消息，", .outgoing),
            ("Your message,", .outgoing),
            ("Your message，", .outgoing),
            ("消息,", .incoming),
            ("消息，", .incoming),
            ("Message,", .incoming),
            ("Message，", .incoming)
        ]
        for (prefix, direction) in pairs {
            if text.hasPrefix(prefix) || text.lowercased().hasPrefix(prefix.lowercased()) {
                let rest = text.dropFirst(prefix.count)
                return (direction, String(rest).trimmingCharacters(in: .whitespacesAndNewlines))
            }
        }
        return (nil, text)
    }

    private static func directionFromCoordinates(bubbleMidX: CGFloat?, containerMidX: CGFloat?) -> MessageDirection {
        guard let bubbleMidX, let containerMidX, bubbleMidX != containerMidX else { return .unknown }
        return bubbleMidX < containerMidX ? .incoming : .outgoing
    }

    static func stripMetadata(from body: String) -> String {
        var text = body.trimmingCharacters(in: .whitespacesAndNewlines)
        let patterns = [
            #"[,，]\s*(已读|已送达|已发送|已播放|Read|Delivered|Sent|Played)\s*$"#,
            #"[,，]\s*(?:已发送给|发送给|发给|来自|由(?!于)|sent to|to(?![A-Za-z])|从|from)\s*[^,，]{1,80}?(?:收到|发来)?\s*$"#,
            #"[,，]\s*(?:收到|发来)\s*$"#,
            #"[,，]\s*(昨天|今天|前天|Yesterday|Today|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)(?:\s*(?:上午|下午|晚上))?\s*\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AaPp][Mm])?\s*$"#,
            #"[,，]\s*(?:上午|下午|晚上)?\s*\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AaPp][Mm])?\s*$"#,
            #"[,，]\s*\d{0,4}\s*年?\s*\d{1,2}\s*月\s*\d{1,2}\s*日(?:\s*(?:上午|下午|晚上)?\s*\d{1,2}:\d{2}(?::\d{2})?)?\s*$"#
        ]
        var guardCount = 0
        var changed = true
        while changed && guardCount < 8 {
            changed = false
            guardCount += 1
            for pattern in patterns {
                if let range = text.range(of: pattern, options: [.regularExpression, .caseInsensitive]) {
                    text.removeSubrange(range)
                    text = text.trimmingCharacters(in: .whitespacesAndNewlines)
                    changed = true
                }
            }
        }
        return text
    }
}
