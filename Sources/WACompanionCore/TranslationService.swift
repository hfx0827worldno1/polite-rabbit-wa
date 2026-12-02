import Foundation

public protocol TranslationProvider: Sendable {
    func translate(text: String, systemPrompt: String, model: String) async throws -> String
}

public struct GeminiTranslationProvider: TranslationProvider {
    public var transport: any HTTPSending
    public var apiKey: String
    public var baseURL: URL

    public init(transport: any HTTPSending, apiKey: String, baseURL: URL) {
        self.transport = transport
        self.apiKey = apiKey
        self.baseURL = baseURL
    }

    public func translate(text: String, systemPrompt: String, model: String) async throws -> String {
        try await GeminiClient.send(
            transport: transport,
            apiKey: apiKey,
            baseURL: baseURL,
            model: model,
            systemPrompt: systemPrompt,
            text: text
        )
    }
}

private actor RequestGate {
    private var inflight = 0
    private var waiters: [CheckedContinuation<Void, Never>] = []

    func acquire() async {
        if inflight < 2 {
            inflight += 1
            return
        }
        await withCheckedContinuation { waiters.append($0) }
    }

    func release() {
        if waiters.isEmpty {
            inflight = max(0, inflight - 1)
        } else {
            waiters.removeFirst().resume()
        }
    }
}

private actor InflightTasks {
    private var tasks: [String: Task<String, Error>] = [:]

    func run(key: String, operation: @Sendable @escaping () async throws -> String) async throws -> String {
        if let existing = tasks[key] {
            return try await existing.value
        }
        let task = Task.detached { try await operation() }
        tasks[key] = task
        do {
            let value = try await task.value
            tasks[key] = nil
            return value
        } catch {
            tasks[key] = nil
            throw error
        }
    }
}

public final class TranslationService: @unchecked Sendable {
    private let cache: TranslationCache
    private let factory: @Sendable () throws -> any TranslationProvider
    private let gate = RequestGate()
    private let inflight = InflightTasks()

    public init(cache: TranslationCache, factory: @escaping @Sendable () throws -> any TranslationProvider) {
        self.cache = cache
        self.factory = factory
    }

    public func translate(
        text: String,
        direction: TranslationDirection,
        model: String,
        prompt: String
    ) async throws -> String {
        let key = CacheKey.make(direction: direction, source: text, model: model, prompt: prompt)
        if let cached = try await cache.lookup(key) {
            return cached
        }
        return try await inflight.run(key: key) { [cache, factory, gate] in
            if let cached = try await cache.lookup(key) { return cached }
            let provider = try factory()
            await gate.acquire()
            var requested = false
            do {
                if let cached = try await cache.lookup(key) {
                    await gate.release()
                    return cached
                }
                requested = true
                let translated = try await provider.translate(text: text, systemPrompt: prompt, model: model)
                try await cache.store(
                    key: key,
                    source: CacheKey.normalize(text),
                    result: translated,
                    direction: direction.rawValue,
                    model: model
                )
                try? await Task.sleep(nanoseconds: 350_000_000)
                await gate.release()
                return translated
            } catch {
                if requested {
                    try? await Task.sleep(nanoseconds: 350_000_000)
                }
                await gate.release()
                throw error
            }
        }
    }
}

public enum UserFacingCopy {
    public static func message(for error: GeminiError) -> String {
        switch error {
        case .invalidKey:
            return "API Key 无效，请核对是否完整复制了 Google AI Studio 密钥"
        case .regionBlocked:
            return "当前代理节点地区不被 Gemini 支持，请切美区或日区节点"
        case .rateLimited:
            return "免费额度暂时限流，稍后自动恢复"
        case .network(let detail):
            return detail.isEmpty ? "网络不太稳定，翻译没成功" : "网络连接失败：\(detail)"
        case .rejected(let status, let detail):
            return detail.isEmpty ? "接口拒绝（HTTP \(status)），请检查模型名与 Key" : "接口拒绝（HTTP \(status)）：\(detail)"
        case .emptyResult, .invalidURL, .thinkingUnsupported:
            return "这条暂时没翻译成，请稍后再试"
        }
    }

    public static let missingKey = "未配置 API Key，请先在设置中填写"
}
