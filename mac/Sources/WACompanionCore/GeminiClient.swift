import Foundation

public enum GeminiError: Error, Equatable {
    case invalidURL
    case network(String)
    case rateLimited
    case invalidKey
    case regionBlocked
    case thinkingUnsupported
    case emptyResult
    case rejected(status: Int, detail: String)
}

public protocol HTTPSending: Sendable {
    func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse)
}

public struct URLSessionTransport: HTTPSending {
    public init() {}

    public func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        let (data, response) = try await URLSession.shared.data(for: request)
        guard let http = response as? HTTPURLResponse else { throw GeminiError.network("无效响应") }
        return (data, http)
    }
}

public enum GeminiClient {
    public static func send(
        transport: any HTTPSending,
        apiKey: String,
        baseURL: URL,
        model: String,
        systemPrompt: String,
        text: String,
        timeout: TimeInterval = 12
    ) async throws -> String {
        var includeThinking = shouldSendLegacyThinkingBudget(model: model)
        var didGenericRetry = false
        while true {
            let request = try makeRequest(
                apiKey: apiKey,
                baseURL: baseURL,
                model: model,
                systemPrompt: systemPrompt,
                text: text,
                includeThinking: includeThinking,
                timeout: timeout
            )
            let data: Data
            let http: HTTPURLResponse
            do {
                (data, http) = try await transport.send(request)
            } catch let error as GeminiError {
                throw error
            } catch {
                if !didGenericRetry {
                    didGenericRetry = true
                    continue
                }
                throw GeminiError.network(sanitizeDetail(error.localizedDescription))
            }

            switch http.statusCode {
            case 200..<300:
                return try parse(data)
            case 429:
                throw GeminiError.rateLimited
            case 401, 403:
                let detail = extractErrorMessage(from: data)
                if detail.localizedCaseInsensitiveContains("location") || detail.localizedCaseInsensitiveContains("region") {
                    throw GeminiError.regionBlocked
                }
                throw GeminiError.invalidKey
            case 400:
                let rawBody = String(data: data, encoding: .utf8) ?? ""
                let detail = extractErrorMessage(from: data)
                if rawBody.localizedCaseInsensitiveContains("API_KEY_INVALID")
                    || detail.localizedCaseInsensitiveContains("API key not valid") {
                    throw GeminiError.invalidKey
                }
                if rawBody.localizedCaseInsensitiveContains("location is not supported")
                    || detail.localizedCaseInsensitiveContains("location is not supported") {
                    throw GeminiError.regionBlocked
                }
                if includeThinking {
                    includeThinking = false
                    continue
                }
                throw GeminiError.rejected(status: 400, detail: detail)
            default:
                let detail = extractErrorMessage(from: data)
                if !didGenericRetry && http.statusCode >= 500 {
                    didGenericRetry = true
                    continue
                }
                throw GeminiError.rejected(status: http.statusCode, detail: detail)
            }
        }
    }

    static func shouldSendLegacyThinkingBudget(model: String) -> Bool {
        model.lowercased().contains("2.5")
    }

    static func extractErrorMessage(from data: Data) -> String {
        if let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
           let err = obj["error"] as? [String: Any] {
            let status = err["status"] as? String ?? ""
            let msg = err["message"] as? String ?? ""
            let joined = [status, msg].filter { !$0.isEmpty }.joined(separator: ": ")
            if !joined.isEmpty { return sanitizeDetail(joined) }
        }
        let fallback = String(data: data, encoding: .utf8)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        return sanitizeDetail(fallback)
    }

    static func sanitizeDetail(_ text: String) -> String {
        var scrubbed = text.replacingOccurrences(of: #"AIza[0-9A-Za-z_\-]{10,}"#, with: "[REDACTED_KEY]", options: .regularExpression)
        scrubbed = scrubbed.replacingOccurrences(of: #"AQ\.[0-9A-Za-z._\-]{10,}"#, with: "[REDACTED_KEY]", options: .regularExpression)
        let compact = scrubbed.replacingOccurrences(of: "\n", with: " ").trimmingCharacters(in: .whitespacesAndNewlines)
        if compact.count <= 140 { return compact }
        return String(compact.prefix(138)) + "…"
    }

    public static func makeRequest(
        apiKey: String,
        baseURL: URL,
        model: String,
        systemPrompt: String,
        text: String,
        includeThinking: Bool,
        timeout: TimeInterval
    ) throws -> URLRequest {
        let trimmedBase = baseURL.absoluteString.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        let urlString = "\(trimmedBase)/v1beta/models/\(model):generateContent"
        guard let url = URL(string: urlString), url.host != nil else { throw GeminiError.invalidURL }
        if url.absoluteString.contains(apiKey) { throw GeminiError.invalidURL }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.timeoutInterval = timeout
        request.setValue(apiKey, forHTTPHeaderField: "x-goog-api-key")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        let body = RequestBody(
            systemInstruction: .init(parts: [.init(text: systemPrompt)]),
            contents: [.init(role: "user", parts: [.init(text: text)])],
            generationConfig: .init(
                temperature: 0.2,
                thinkingConfig: includeThinking ? .init(thinkingBudget: 0) : nil
            )
        )
        request.httpBody = try JSONEncoder().encode(body)
        return request
    }

    static func parse(_ data: Data) throws -> String {
        let decoded = try JSONDecoder().decode(ResponseBody.self, from: data)
        let parts = decoded.candidates?.flatMap { $0.content?.parts ?? [] } ?? []
        let nonThought = parts.filter { $0.thought != true }.compactMap(\.text)
        let fallback = parts.compactMap(\.text)
        let text = (nonThought.isEmpty ? fallback : nonThought)
            .joined(separator: "\n")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        let cleaned = unwrap(text)
        if cleaned.isEmpty { throw GeminiError.emptyResult }
        return cleaned
    }

    static func unwrap(_ text: String) -> String {
        var value = text.trimmingCharacters(in: .whitespacesAndNewlines)
        if value.hasPrefix("```") {
            value = value.replacingOccurrences(of: "```", with: "")
            if let newline = value.firstIndex(of: "\n"), value.distance(from: value.startIndex, to: newline) < 16 {
                value = String(value[value.index(after: newline)...])
            }
            value = value.trimmingCharacters(in: .whitespacesAndNewlines)
        }
        let pairs: [(String, String)] = [("\"", "\""), ("“", "”"), ("'", "'")]
        for (open, close) in pairs where value.hasPrefix(open) && value.hasSuffix(close) && value.count >= open.count + close.count + 1 {
            value = String(value.dropFirst(open.count).dropLast(close.count)).trimmingCharacters(in: .whitespacesAndNewlines)
        }
        return value
    }
}

private struct RequestBody: Encodable {
    struct Part: Encodable { let text: String }
    struct System: Encodable { let parts: [Part] }
    struct Content: Encodable { let role: String; let parts: [Part] }
    struct Thinking: Encodable { let thinkingBudget: Int }
    struct Generation: Encodable {
        let temperature: Double
        let thinkingConfig: Thinking?
    }

    let systemInstruction: System
    let contents: [Content]
    let generationConfig: Generation
}

private struct ResponseBody: Decodable {
    struct Candidate: Decodable {
        struct Content: Decodable {
            struct Part: Decodable {
                let text: String?
                let thought: Bool?
            }
            let parts: [Part]?
        }
        let content: Content?
    }
    let candidates: [Candidate]?
}
