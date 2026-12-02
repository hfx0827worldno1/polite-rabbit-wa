import CryptoKit
import Foundation

public enum CacheKey {
    public static func normalize(_ text: String) -> String {
        let stripped = BubbleParser.stripBidi(text)
        let folded = stripped.precomposedStringWithCanonicalMapping
        let pieces = folded.split(whereSeparator: { $0.isWhitespace }).map(String.init)
        return pieces.joined(separator: " ")
    }

    public static func promptHash(_ prompt: String) -> String {
        hex(SHA256.hash(data: Data(prompt.utf8)))
    }

    public static func make(direction: TranslationDirection, source: String, model: String, prompt: String) -> String {
        let preimage = "\(direction.rawValue)|\(normalize(source))|\(model)|\(promptHash(prompt))"
        return hex(SHA256.hash(data: Data(preimage.utf8)))
    }

    public static func hex(_ digest: SHA256Digest) -> String {
        digest.map { String(format: "%02x", $0) }.joined()
    }
}
