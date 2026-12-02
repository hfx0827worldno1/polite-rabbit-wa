import CoreGraphics
import Foundation
import Testing
@testable import WACompanionCore

@Test func incomingPrefixStripsTimestampAndSender() {
    let raw = "\u{200E}消息, Hello..., 年12月1日 14:28, \u{200E}从xxx"
    let parsed = BubbleParser.parse(raw: raw)
    #expect(parsed.direction == .incoming)
    #expect(parsed.body == "Hello...")
    #expect(!parsed.body.contains("14:28"))
    #expect(!parsed.body.contains("从xxx"))
    #expect(!parsed.body.contains("年12月"))
    #expect(!parsed.body.contains("\u{200E}"))
}

@Test func outgoingPrefixStripsReadReceipt() {
    let raw = "\u{200E}你的消息, Okay..., 14:30, \u{200E}已读"
    let parsed = BubbleParser.parse(raw: raw)
    #expect(parsed.direction == .outgoing)
    #expect(parsed.body == "Okay...")
    #expect(!parsed.body.contains("已读"))
    #expect(!parsed.body.contains("14:30"))
}

@Test func emptyComposerPlaceholderIsNotText() {
    #expect(ComposerText.meaningful("", placeholder: "撰写消息", description: "\u{200E}撰写消息") == "")
    #expect(ComposerText.meaningful("\u{200E}撰写消息", placeholder: nil, description: "\u{200E}撰写消息") == "")
    #expect(ComposerText.meaningful("Type a message", description: "Type a message") == "")
    #expect(ComposerText.meaningful("type a message") == "")
    #expect(ComposerText.meaningful("\u{200E}撰写消息，今晚发样品", description: "\u{200E}撰写消息") == "撰写消息，今晚发样品")
}

@Test func outgoingSentToSuffixAndIncomingReceivedSuffix() {
    let outgoing = BubbleParser.parse(raw: "\u{200E}你的消息, Hello there, 年11月28日 14:28, \u{200E}已发送给alex_demo, \u{200E}已读")
    #expect(outgoing.direction == .outgoing)
    #expect(outgoing.body == "Hello there")
    #expect(!outgoing.body.contains("alex_demo"))
    #expect(!outgoing.body.contains("14:28"))
    #expect(!outgoing.body.contains("已读"))
    #expect(!outgoing.body.contains("已发送给"))

    let incoming = BubbleParser.parse(raw: "\u{200E}消息, Can you send it?, 年11月28日 14:28, \u{200E}从alex_demo收到")
    #expect(incoming.direction == .incoming)
    #expect(incoming.body == "Can you send it?")
    #expect(!incoming.body.contains("alex_demo"))
    #expect(!incoming.body.contains("14:28"))
    #expect(!incoming.body.contains("收到"))
}

@Test func englishPrefixesAndCoordinateFallback() {
    let incoming = BubbleParser.parse(raw: "\u{200F}Message, Ship the samples today, 2:14 PM, from Alex")
    #expect(incoming.direction == .incoming)
    #expect(incoming.body == "Ship the samples today")

    let outgoing = BubbleParser.parse(raw: "Your message, On it, 2:16 PM, Read")
    #expect(outgoing.direction == .outgoing)
    #expect(outgoing.body == "On it")

    let left = BubbleParser.parse(raw: "Hello there", bubbleMidX: 120, containerMidX: 400)
    #expect(left.direction == .incoming)
    let right = BubbleParser.parse(raw: "Hello there", bubbleMidX: 680, containerMidX: 400)
    #expect(right.direction == .outgoing)
}

@Test func embeddedBidiDoesNotSurvive() {
    let raw = "\u{202A}消息,\u{202C} Hello \u{200E}team, 14:01, 已送达"
    let parsed = BubbleParser.parse(raw: raw)
    #expect(parsed.direction == .incoming)
    #expect(parsed.body == "Hello team")
    #expect(!parsed.body.unicodeScalars.contains { (0x200E...0x202E).contains($0.value) })
}

@Test func skipsMediaWaitingChineseURLEmojiAndNumbers() {
    #expect(!shouldTranslate("照片, sunset"))
    #expect(!shouldTranslate("正在等待此消息，这可能需要一段时间"))
    #expect(!shouldTranslate("端到端加密"))
    #expect(!shouldTranslate("今天晚上吃什么"))
    #expect(!shouldTranslate("https://example.com/order/1"))
    #expect(!shouldTranslate("😀👍"))
    #expect(!shouldTranslate("88392011"))
    #expect(!shouldTranslate("价格 OK 吗"))
}

@Test func keepsRealEnglish() {
    #expect(shouldTranslate("Hey! Just got the cast iron grill pan sample today"))
    #expect(shouldTranslate("Please send 20 units by Thursday"))
}

private func shouldTranslate(_ raw: String) -> Bool {
    let parsed = BubbleParser.parse(raw: raw)
    return MessageFilter.shouldTranslate(raw: parsed.raw, body: parsed.body)
}

@Test func smartTabOnlyWhenChinesePresent() {
    #expect(!HotkeyPolicy.shouldTriggerOnTab(""))
    #expect(!HotkeyPolicy.shouldTriggerOnTab("   "))
    #expect(!HotkeyPolicy.shouldTriggerOnTab("hello, this is english"))
    #expect(HotkeyPolicy.shouldTriggerOnTab("这个样品质感很好，我们周四之前能寄出"))
    #expect(HotkeyPolicy.shouldTriggerOnTab("ok 好"))
    #expect(!HotkeyPolicy.shouldRewriteComposer("Totally oven-safe.", polishEnglish: false))
    #expect(HotkeyPolicy.shouldRewriteComposer("这个样品质感很好", polishEnglish: false))
    #expect(!HotkeyPolicy.shouldRewriteComposer("   ", polishEnglish: true))
}

@Test func writebackNeverSends() {
    #expect(SyntheticKey.writebackSequence == [SyntheticKey.selectAll, SyntheticKey.paste])
    for code in SyntheticKey.writebackSequence {
        #expect(SyntheticKey.isAllowedWriteback(code))
    }
    #expect(!SyntheticKey.isAllowedWriteback(36))
    #expect(!SyntheticKey.isAllowedWriteback(76))
    #expect(EngineDefaults.model == "gemini-3.5-flash-lite")
    #expect(!EngineDefaults.model.contains("2.5"))
}

@Test func sidebarStaysOnTheRightAndNeverCrossesLeft() {
    let visible = CGRect(x: 0, y: 0, width: 1440, height: 900)
    let open = CGRect(x: 200, y: 100, width: 800, height: 600)
    let right = SidebarLayout.place(window: open, visible: visible, width: 320)
    #expect(right.side == .right)
    #expect(right.frame == CGRect(x: 1002, y: 100, width: 320, height: 600))
    #expect(right.frame.minX >= open.minX)

    let cramped = CGRect(x: 858, y: 80, width: 320, height: 500)
    let shrunk = SidebarLayout.place(window: cramped, visible: visible, width: 320)
    #expect(shrunk.side == .right)
    #expect(shrunk.frame == CGRect(x: 1180, y: 80, width: 260, height: 500))
    #expect(shrunk.frame.minX >= cramped.minX)

    let flush = CGRect(x: 1100, y: 80, width: 320, height: 500)
    let inside = SidebarLayout.place(window: flush, visible: visible, width: 320)
    #expect(inside.side == .insideRight)
    #expect(inside.frame == CGRect(x: 1112, y: 80, width: 300, height: 500))
    #expect(inside.frame.minX >= flush.minX)

    let full = CGRect(x: 0, y: 0, width: 1440, height: 860)
    let fullscreen = SidebarLayout.place(window: full, visible: visible, width: 320)
    #expect(fullscreen.side == .insideRight)
    #expect(fullscreen.frame.minX >= full.minX)
    #expect(fullscreen.frame.maxX <= visible.maxX)
    #expect(right.side != .left && shrunk.side != .left && inside.side != .left && fullscreen.side != .left)
}

@Test func westCoastPromptReplacesOnlyThePreviousDefault() {
    #expect(EngineDefaults.promptZhToEn.contains("West Coast (California)"))
    #expect(EngineDefaults.migratePromptZhToEn(EngineDefaults.legacyPromptZhToEn) == EngineDefaults.promptZhToEn)
    #expect(EngineDefaults.migratePromptZhToEn("keep my own wording") == "keep my own wording")
}

@Test func hoverAvoidsCoveringBubble() {
    let visible = CGRect(x: 0, y: 0, width: 1440, height: 900)
    let bubble = CGRect(x: 100, y: 200, width: 220, height: 60)
    let right = HoverLayout.place(bubble: bubble, panel: CGSize(width: 280, height: 90), visible: visible)
    #expect(abs(right.minX - 330) < 0.1)
    #expect(!right.intersects(bubble))

    let wide = CGRect(x: 80, y: 200, width: 1200, height: 70)
    let stacked = HoverLayout.place(bubble: wide, panel: CGSize(width: 280, height: 90), visible: visible)
    #expect(!stacked.intersects(wide))
    #expect(stacked.minY >= wide.maxY - 0.1)
}

@Test func monitorStopsWhenBackgroundMinimizedOrClosed() {
    let live = MonitorPolicy.decide(frontmostBundleID: "net.whatsapp.WhatsApp", whatsAppRunning: true, hasSceneWindow: true, minimized: false)
    #expect(live.shouldPoll)
    #expect(live.shouldShowChrome)
    let back = MonitorPolicy.decide(frontmostBundleID: "com.google.Chrome", whatsAppRunning: true, hasSceneWindow: true, minimized: false)
    #expect(!back.shouldPoll)
    let mini = MonitorPolicy.decide(frontmostBundleID: "net.whatsapp.WhatsApp", whatsAppRunning: true, hasSceneWindow: true, minimized: true)
    #expect(!mini.shouldPoll)
    let closed = MonitorPolicy.decide(frontmostBundleID: "net.whatsapp.WhatsApp", whatsAppRunning: true, hasSceneWindow: false, minimized: false)
    #expect(!closed.shouldPoll)
    let quit = MonitorPolicy.decide(frontmostBundleID: "net.whatsapp.WhatsApp", whatsAppRunning: false, hasSceneWindow: false, minimized: false)
    #expect(!quit.shouldPoll)
}

@Test func requestUsesHeaderKeyAndOmitsLegacyThinkingBudgetOnGemini35() async throws {
    let ok = Data(#"{"candidates":[{"content":{"parts":[{"text":"\"没问题，周四前寄出\""}]}}]}"#.utf8)
    let transport = ScriptedTransport([(200, ok)])
    let text = try await GeminiClient.send(
        transport: transport,
        apiKey: "AQ.unit-test-key",
        baseURL: URL(string: "https://generativelanguage.googleapis.com")!,
        model: EngineDefaults.model,
        systemPrompt: EngineDefaults.promptEnToZh,
        text: "Please ship it"
    )
    #expect(text == "没问题，周四前寄出")
    #expect(transport.requests.count == 1)
    let first = try #require(transport.requests.first)
    let firstURL = try #require(first.url?.absoluteString)
    #expect(firstURL.contains("generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent"))
    #expect(!firstURL.contains("AQ.unit-test-key"))
    #expect(first.value(forHTTPHeaderField: "x-goog-api-key") == "AQ.unit-test-key")
    #expect(first.url?.query == nil)
    let firstJSON = try jsonObject(first.httpBody)
    let generation = try #require(firstJSON["generationConfig"] as? [String: Any])
    #expect(generation["temperature"] as? Double == 0.2)
    #expect(generation["thinkingConfig"] == nil)

    let rejected = Data(#"{"error":{"status":"INVALID_ARGUMENT","message":"Request contains an invalid argument."}}"#.utf8)
    let legacyTransport = ScriptedTransport([(400, rejected), (200, ok)])
    let legacyText = try await GeminiClient.send(
        transport: legacyTransport,
        apiKey: "unit-test-key",
        baseURL: URL(string: "https://generativelanguage.googleapis.com")!,
        model: "gemini-2.5-flash-lite",
        systemPrompt: EngineDefaults.promptEnToZh,
        text: "Please ship it"
    )
    #expect(legacyText == "没问题，周四前寄出")
    #expect(legacyTransport.requests.count == 2)
    let retryJSON = try jsonObject(legacyTransport.requests.last?.httpBody)
    let retryGen = try #require(retryJSON["generationConfig"] as? [String: Any])
    #expect(retryGen["thinkingConfig"] == nil)
}

@Test func rateLimitDoesNotLoop() async {
    let transport = ScriptedTransport([(429, Data(#"{"error":"rate"}"#.utf8))])
    await #expect(throws: GeminiError.rateLimited) {
        try await GeminiClient.send(
            transport: transport,
            apiKey: "unit-test-key",
            baseURL: URL(string: "https://generativelanguage.googleapis.com")!,
            model: EngineDefaults.model,
            systemPrompt: "p",
            text: "hi"
        )
    }
    #expect(transport.requests.count == 1)
    #expect(UserFacingCopy.message(for: .rateLimited) == "免费额度暂时限流，稍后自动恢复")
}

@Test func apiKeyInvalid400AndRegionBlockAreClassifiedCleanly() async {
    let badKeyBody = Data(#"{"error":{"code":400,"message":"API key not valid. Please pass a valid API key.","status":"INVALID_ARGUMENT","details":[{"reason":"API_KEY_INVALID"}]}}"#.utf8)
    let badKeyTransport = ScriptedTransport([(400, badKeyBody)])
    await #expect(throws: GeminiError.invalidKey) {
        try await GeminiClient.send(
            transport: badKeyTransport,
            apiKey: "bad-key",
            baseURL: URL(string: "https://generativelanguage.googleapis.com")!,
            model: EngineDefaults.model,
            systemPrompt: "p",
            text: "hi"
        )
    }
    #expect(badKeyTransport.requests.count == 1)

    let regionBody = Data(#"{"error":{"code":400,"message":"User location is not supported for the API use.","status":"FAILED_PRECONDITION"}}"#.utf8)
    let regionTransport = ScriptedTransport([(400, regionBody)])
    await #expect(throws: GeminiError.regionBlocked) {
        try await GeminiClient.send(
            transport: regionTransport,
            apiKey: "unit-key",
            baseURL: URL(string: "https://generativelanguage.googleapis.com")!,
            model: EngineDefaults.model,
            systemPrompt: "p",
            text: "hi"
        )
    }
    #expect(regionTransport.requests.count == 1)
}

private func jsonObject(_ data: Data?) throws -> [String: Any] {
    let data = try #require(data)
    let object = try JSONSerialization.jsonObject(with: data)
    return try #require(object as? [String: Any])
}

final class ScriptedTransport: HTTPSending, @unchecked Sendable {
    private let lock = NSLock()
    private(set) var requests: [URLRequest] = []
    private var scripts: [(Int, Data)]

    init(_ scripts: [(Int, Data)]) {
        self.scripts = scripts
    }

    func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        let script = record(request)
        let response = HTTPURLResponse(url: request.url!, statusCode: script.0, httpVersion: nil, headerFields: nil)!
        return (script.1, response)
    }

    private func record(_ request: URLRequest) -> (Int, Data) {
        lock.lock()
        defer { lock.unlock() }
        requests.append(request)
        let index = requests.count - 1
        return scripts[min(index, scripts.count - 1)]
    }
}

final class CountingProvider: TranslationProvider, @unchecked Sendable {
    private let lock = NSLock()
    private(set) var calls = 0

    func translate(text: String, systemPrompt: String, model: String) async throws -> String {
        bump()
        return "中文:\(text)"
    }

    private func bump() {
        lock.lock()
        calls += 1
        lock.unlock()
    }
}

@Test func secondTranslateHitsSQLiteOnce() async throws {
    let dir = FileManager.default.temporaryDirectory.appendingPathComponent("wa-cache-\(UUID().uuidString)", isDirectory: true)
    let cache = try TranslationCache(databaseURL: dir.appendingPathComponent("cache.sqlite"), capacity: 10_000)
    let provider = CountingProvider()
    let service = TranslationService(cache: cache, factory: { provider })
    let first = try await service.translate(text: "Hello there", direction: .enToZh, model: EngineDefaults.model, prompt: "prompt-a")
    let second = try await service.translate(text: "Hello   there", direction: .enToZh, model: EngineDefaults.model, prompt: "prompt-a")
    #expect(first == "中文:Hello there")
    #expect(second == first)
    #expect(provider.calls == 1)
}
