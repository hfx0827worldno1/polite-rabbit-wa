import AppKit
@preconcurrency import ApplicationServices
import Foundation
import WACompanionCore

private struct HitTarget {
    var id: String
    var frame: CGRect
}

private struct PasteboardArchive {
    struct Entry {
        var payloads: [NSPasteboard.PasteboardType: Data]
    }

    var entries: [Entry]

    static func capture() -> PasteboardArchive {
        let items = NSPasteboard.general.pasteboardItems ?? []
        let entries = items.map { item in
            var payloads: [NSPasteboard.PasteboardType: Data] = [:]
            for type in item.types {
                if let data = item.data(forType: type) {
                    payloads[type] = data
                }
            }
            return Entry(payloads: payloads)
        }
        return PasteboardArchive(entries: entries)
    }

    func restore() {
        let board = NSPasteboard.general
        board.clearContents()
        guard !entries.isEmpty else { return }
        let items = entries.map { entry in
            let item = NSPasteboardItem()
            for (type, data) in entry.payloads {
                item.setData(data, forType: type)
            }
            return item
        }
        board.writeObjects(items)
    }
}

private enum KeySynth {
    static func chord(_ keyCode: UInt16, _ flags: CGEventFlags) {
        guard SyntheticKey.isAllowedWriteback(keyCode) else { return }
        let source = CGEventSource(stateID: .hidSystemState)
        guard let down = CGEvent(keyboardEventSource: source, virtualKey: keyCode, keyDown: true),
              let up = CGEvent(keyboardEventSource: source, virtualKey: keyCode, keyDown: false) else { return }
        down.flags = flags
        up.flags = flags
        down.post(tap: .cghidEventTap)
        up.post(tap: .cghidEventTap)
    }
}

@MainActor
final class CompanionController: NSObject {
    static let shared = CompanionController()

    let model = CompanionModel()
    private let store = SettingsWindowController.shared.store
    private var service: TranslationService?
    private var timer: Timer?
    private var resumeTimer: Timer?
    private var tap: CFMachPort?
    private var mouseMonitor: Any?
    private var statusItem: NSStatusItem?
    private var sidebar: PanelHost<SidebarView>!
    private var hover: PanelHost<HoverCardView>!
    private var capsule: PanelHost<CapsuleView>!
    private var hits: [HitTarget] = []
    private var signature = ""
    private var translateTask: Task<Void, Never>?
    private var replacing = false
    private var lastTrigger: TimeInterval = 0
    private var lastRightOption: TimeInterval = 0
    private var hoverID: String?
    private var hoverToken = UUID()
    private var hideToken = UUID()
    private var capsuleToken = UUID()
    private var rateLimitedUntil = Date.distantPast
    private var observer: AXObserver?
    private var observedWindow: AXUIElement?
    private var polling = false

    func start() {
        store.onChange = { [weak self] in self?.applySettings() }
        applySettings()
        buildPanels()
        buildMenu()
        prepareService()
        requestPermissions()
        recheckPermissions()
        installMouseMonitor()
        observeWorkspace()
        let front = NSWorkspace.shared.frontmostApplication?.bundleIdentifier
        if front == "net.whatsapp.WhatsApp" {
            startPolling(reason: "launch")
        }
        if !KeychainStore.hasKey || !AXIsProcessTrusted() {
            SettingsWindowController.shared.show()
        }
    }

    private func prepareService() {
        let cache: TranslationCache
        if let existing = service {
            _ = existing
        }
        do {
            cache = try TranslationCache(databaseURL: AppPaths.cacheDatabase)
        } catch {
            model.banner = "本地缓存没有建起来"
            return
        }
        service = TranslationService(cache: cache, factory: {
            guard let key = KeychainStore.load() else { throw AppError.missingKey }
            let saved = SettingsDisk.load()
            guard let url = URL(string: saved.apiBaseURL), url.host != nil else { throw GeminiError.invalidURL }
            return GeminiTranslationProvider(transport: URLSessionTransport(), apiKey: key, baseURL: url)
        })
    }

    private func requestPermissions() {
        if !AXIsProcessTrusted() {
            let key = kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String
            let options = [key: true] as CFDictionary
            AXIsProcessTrustedWithOptions(options)
        }
    }

    func recheckPermissions() {
        guard AXIsProcessTrusted() else { return }
        if tap == nil {
            installHotkeyTap()
        }
        if model.banner == "需要辅助功能权限才能读取 WhatsApp" || model.banner == "快捷键需要辅助功能权限" {
            model.banner = nil
        }
    }

    private func buildPanels() {
        sidebar = PanelHost(
            root: SidebarView(
                model: model,
                onScope: { [weak self] scope in self?.setScope(scope) },
                onMode: { [weak self] mode in self?.setMode(mode) },
                onPause: { [weak self] in self?.togglePause(nil) },
                onSettings: { [weak self] in self?.openSettings(nil) },
                onWidth: { [weak self] width in self?.setWidth(width) },
                onCopy: { [weak self] text in self?.copyText(text) }
            ),
            material: .sidebar,
            size: NSSize(width: 320, height: 640)
        )
        hover = PanelHost(
            root: HoverCardView(model: model, onCopy: { [weak self] in
                self?.copyText(self?.model.hoverText ?? "")
            }),
            material: .popover,
            size: NSSize(width: 280, height: 120)
        )
        capsule = PanelHost(
            root: CapsuleView(model: model),
            material: .hudWindow,
            size: NSSize(width: 220, height: 28)
        )
        capsule.panel.ignoresMouseEvents = true
        capsule.panel.hasShadow = false
    }

    private func buildMenu() {
        let item = NSStatusBar.system.statusItem(withLength: 28)
        item.button?.image = Self.statusImage()
        item.button?.imagePosition = .imageOnly
        item.button?.toolTip = "礼貌兔兔"
        item.button?.setAccessibilityLabel("礼貌兔兔")
        let menu = NSMenu()
        menu.addItem(titleItem("设置…", #selector(openSettings(_:))))
        menu.addItem(titleItem("暂停 / 继续", #selector(togglePause(_:))))
        menu.addItem(titleItem("侧栏模式", #selector(useSidebar(_:))))
        menu.addItem(titleItem("悬停模式", #selector(useHover(_:))))
        menu.addItem(titleItem("仅翻译对方", #selector(useIncoming(_:))))
        menu.addItem(titleItem("双向翻译", #selector(useBoth(_:))))
        menu.addItem(.separator())
        menu.addItem(titleItem("打开辅助功能设置", #selector(openAccessibility(_:))))
        menu.addItem(titleItem("退出 礼貌兔兔", #selector(quit(_:))))
        item.menu = menu
        statusItem = item
    }

    private func titleItem(_ title: String, _ action: Selector) -> NSMenuItem {
        let item = NSMenuItem(title: title, action: action, keyEquivalent: "")
        item.target = self
        return item
    }

    private static func statusImage() -> NSImage {
        if let url = Bundle.main.url(forResource: "polite_rabbit_avatar", withExtension: "png"),
           let image = NSImage(contentsOf: url) {
            image.size = NSSize(width: 18, height: 18)
            image.isTemplate = false
            return image
        }
        let size = NSSize(width: 18, height: 18)
        let image = NSImage(size: size)
        image.lockFocus()
        NSColor(srgbRed: 0.145, green: 0.827, blue: 0.400, alpha: 1).setFill()
        NSBezierPath(roundedRect: NSRect(origin: .zero, size: size).insetBy(dx: 0.5, dy: 0.5), xRadius: 4, yRadius: 4).fill()
        let attributes: [NSAttributedString.Key: Any] = [
            .font: NSFont.systemFont(ofSize: 11, weight: .bold),
            .foregroundColor: NSColor.white
        ]
        let text = "译" as NSString
        let textSize = text.size(withAttributes: attributes)
        text.draw(
            at: NSPoint(x: (size.width - textSize.width) / 2, y: (size.height - textSize.height) / 2 - 0.5),
            withAttributes: attributes
        )
        image.unlockFocus()
        image.isTemplate = false
        return image
    }

    private func applySettings() {
        let settings = store.snapshot()
        model.readScope = settings.readScope
        model.displayMode = settings.displayMode
        model.paused = settings.paused
        model.sidebarWidth = CGFloat(settings.sidebarWidth)
        model.footer = settings.footer
        if case .working = model.capsule {
        } else if case .success = model.capsule {
        } else if case .failure = model.capsule {
        } else {
            model.capsule = .idle(settings.idleCapsule)
        }
        signature = ""
        if settings.displayMode == .hover {
            sidebar?.orderOut()
        }
    }

    private func setScope(_ scope: ReadScope) {
        store.readScope = scope
        store.persist()
    }

    private func setMode(_ mode: DisplayMode) {
        store.displayMode = mode
        store.persist()
        if mode == .hover {
            sidebar.orderOut()
            hideHover()
        }
    }

    private func setWidth(_ width: CGFloat) {
        let clamped = SidebarMetrics.clamp(width)
        store.sidebarWidth = Double(clamped)
        model.sidebarWidth = clamped
        SettingsDisk.save(store.snapshot())
    }

    @objc func togglePause(_ sender: Any?) {
        store.paused.toggle()
        store.persist()
    }

    @objc func openSettings(_ sender: Any?) {
        SettingsWindowController.shared.show()
    }

    @objc func useSidebar(_ sender: Any?) { setMode(.sidebar) }
    @objc func useHover(_ sender: Any?) { setMode(.hover) }
    @objc func useIncoming(_ sender: Any?) { setScope(.incomingOnly) }
    @objc func useBoth(_ sender: Any?) { setScope(.both) }

    @objc func openAccessibility(_ sender: Any?) {
        let urls = [
            "x-apple.systempreferences:com.apple.settings.PrivacySecurity.extension?Privacy_Accessibility",
            "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility"
        ]
        for raw in urls {
            if let url = URL(string: raw), NSWorkspace.shared.open(url) { return }
        }
    }

    @objc func quit(_ sender: Any?) {
        NSApp.terminate(nil)
    }

    private func observeWorkspace() {
        let center = NSWorkspace.shared.notificationCenter
        center.addObserver(forName: NSWorkspace.didActivateApplicationNotification, object: nil, queue: .main) { [weak self] note in
            let app = note.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication
            Task { @MainActor in
                if app?.bundleIdentifier == "net.whatsapp.WhatsApp" {
                    self?.startPolling(reason: "activate")
                }
            }
        }
        center.addObserver(forName: NSWorkspace.didDeactivateApplicationNotification, object: nil, queue: .main) { [weak self] note in
            let app = note.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication
            Task { @MainActor in
                if app?.bundleIdentifier == "net.whatsapp.WhatsApp" {
                    self?.stopPolling(reason: "background")
                }
            }
        }
    }

    private func startPolling(reason: String) {
        resumeTimer?.invalidate()
        resumeTimer = nil
        recheckPermissions()
        guard timer == nil else { return }
        polling = true
        TransitionLog.record("poll=start reason=\(reason)")
        let timer = Timer(timeInterval: 0.25, repeats: true) { [weak self] _ in
            Task { @MainActor in self?.tick() }
        }
        RunLoop.main.add(timer, forMode: .common)
        self.timer = timer
        tick()
    }

    private func stopPolling(reason: String) {
        let wasPolling = polling
        timer?.invalidate()
        timer = nil
        polling = false
        hideChrome()
        if wasPolling {
            TransitionLog.record("poll=stop reason=\(reason)")
        }
        if reason == "minimized" || reason == "closed" || reason == "no_permission" {
            scheduleResumeWatch()
        }
    }

    private func scheduleResumeWatch() {
        guard resumeTimer == nil else { return }
        let timer = Timer(timeInterval: 0.4, repeats: true) { [weak self] _ in
            Task { @MainActor in self?.resumeCheck() }
        }
        RunLoop.main.add(timer, forMode: .common)
        resumeTimer = timer
    }

    private func resumeCheck() {
        recheckPermissions()
        guard AXIsProcessTrusted() else { return }
        let front = NSWorkspace.shared.frontmostApplication?.bundleIdentifier == "net.whatsapp.WhatsApp"
        guard front, let snap = AXReader.snapshot(), !snap.minimized else { return }
        startPolling(reason: "resume")
    }

    private func hideChrome() {
        sidebar?.orderOut()
        hover?.orderOut()
        capsule?.orderOut()
        model.highlightedID = nil
    }

    private func tick() {
        let front = NSWorkspace.shared.frontmostApplication?.bundleIdentifier
        let running = AXReader.whatsAppApplication() != nil
        guard AXIsProcessTrusted() else {
            model.banner = "需要辅助功能权限才能读取 WhatsApp"
            stopPolling(reason: "no_permission")
            return
        }
        guard let snap = AXReader.snapshot() else {
            let decision = MonitorPolicy.decide(frontmostBundleID: front, whatsAppRunning: running, hasSceneWindow: false, minimized: false)
            if !decision.shouldPoll { stopPolling(reason: front == "net.whatsapp.WhatsApp" ? "closed" : "background") }
            return
        }
        bindObserverIfNeeded()
        let decision = MonitorPolicy.decide(frontmostBundleID: front, whatsAppRunning: running, hasSceneWindow: true, minimized: snap.minimized)
        if !decision.shouldPoll {
            stopPolling(reason: snap.minimized ? "minimized" : "background")
            return
        }
        follow(window: snap.windowFrame)
        render(snap)
        if let composer = snap.composerFrame {
            placeCapsule(near: composer)
        } else {
            capsule.orderOut()
        }
    }

    private func follow(window: CGRect) {
        guard let screen = AXGeometry.screen(containing: window) else { return }
        let place = SidebarLayout.place(window: window, visible: screen.visibleFrame, width: model.sidebarWidth)
        model.dockSide = place.side
        guard model.displayMode == .sidebar else {
            sidebar.orderOut()
            return
        }
        if sidebar.panel.frame.integral != place.frame.integral {
            sidebar.panel.setFrame(place.frame, display: true)
        }
        sidebar.orderFront()
    }

    private func render(_ snap: AXSnapshot) {
        let containerMid = snap.containerFrame?.midX ?? snap.windowFrame.midX
        var seen: [String: Int] = [:]
        var cards: [TranslateCard] = []
        var nextHits: [HitTarget] = []
        let ordered = snap.bubbles.sorted { $0.frame.maxY > $1.frame.maxY }
        for bubble in ordered {
            let parsed = BubbleParser.parse(raw: bubble.text, bubbleMidX: bubble.frame.midX, containerMidX: containerMid)
            guard MessageFilter.shouldTranslate(raw: parsed.raw, body: parsed.body) else { continue }
            if model.readScope == .incomingOnly && parsed.direction == .outgoing { continue }
            let base = "\(parsed.direction.rawValue)|\(CacheKey.normalize(parsed.body))"
            seen[base, default: 0] += 1
            let id = "\(base)#\(seen[base] ?? 1)"
            let previous = model.cards.first { $0.id == id }
            cards.append(TranslateCard(
                id: id,
                anchor: AnchorText.make(parsed.body),
                source: parsed.body,
                translation: previous?.translation,
                isLoading: previous?.translation == nil && !model.paused && previous?.note == nil,
                note: previous?.note,
                direction: parsed.direction
            ))
            nextHits.append(HitTarget(id: id, frame: bubble.frame))
        }
        hits = nextHits
        let nextSignature = cards.map(\.id).joined(separator: "|") + "|\(snap.chatTitle)|\(model.readScope.rawValue)|\(model.paused)"
        if cards != model.cards { model.cards = cards }
        guard nextSignature != signature else { return }
        signature = nextSignature
        guard !model.paused else {
            model.banner = "已暂停"
            return
        }
        if model.banner == "已暂停" { model.banner = nil }
        translate(cards)
    }

    private func translate(_ cards: [TranslateCard]) {
        translateTask?.cancel()
        let pending = cards.filter { $0.translation == nil }
        guard !pending.isEmpty else { return }
        if Date() < rateLimitedUntil {
            model.banner = UserFacingCopy.message(for: .rateLimited)
            return
        }
        guard service != nil else {
            model.banner = "本地缓存没有建起来"
            return
        }
        let settings = store.snapshot()
        let generation = signature
        guard let service else { return }
        let jobs = pending.map { (id: $0.id, source: $0.source) }
        translateTask = Task.detached {
            await withTaskGroup(of: Void.self) { group in
                for job in jobs {
                    group.addTask {
                        do {
                            let text = try await service.translate(
                                text: job.source,
                                direction: .enToZh,
                                model: settings.model,
                                prompt: settings.promptEnToZh
                            )
                            await MainActor.run {
                                guard CompanionController.shared.signature == generation else { return }
                                CompanionController.shared.model.fill(id: job.id, translation: text)
                                let banner = CompanionController.shared.model.banner
                                if banner == UserFacingCopy.missingKey || banner == UserFacingCopy.message(for: .rateLimited) {
                                    CompanionController.shared.model.banner = nil
                                }
                            }
                        } catch AppError.missingKey {
                            await MainActor.run {
                                CompanionController.shared.model.banner = UserFacingCopy.missingKey
                                CompanionController.shared.model.fail(id: job.id, note: "需要 API Key")
                            }
                        } catch let error as GeminiError {
                            await MainActor.run {
                                if error == .rateLimited {
                                    CompanionController.shared.rateLimitedUntil = Date().addingTimeInterval(60)
                                    Task { @MainActor in
                                        try? await Task.sleep(nanoseconds: 60_000_000_000)
                                        CompanionController.shared.rateLimitedUntil = .distantPast
                                        CompanionController.shared.signature = ""
                                    }
                                }
                                CompanionController.shared.model.banner = UserFacingCopy.message(for: error)
                                CompanionController.shared.model.fail(id: job.id, note: UserFacingCopy.message(for: error))
                            }
                        } catch {
                            await MainActor.run {
                                CompanionController.shared.model.fail(id: job.id, note: "这条暂时没翻译成")
                            }
                        }
                    }
                }
            }
        }
    }

    private func installMouseMonitor() {
        mouseMonitor = NSEvent.addGlobalMonitorForEvents(matching: [.mouseMoved, .leftMouseDragged]) { [weak self] _ in
            MainActor.assumeIsolated { self?.mouseMoved() }
        }
    }

    private func mouseMoved() {
        guard polling else { return }
        let location = NSEvent.mouseLocation
        if hover.panel.isVisible, hover.panel.frame.contains(location) {
            hideToken = UUID()
            return
        }
        let hit = hits.first { $0.frame.contains(location) }
        if model.displayMode == .sidebar {
            model.highlightedID = hit?.id
            return
        }
        guard let hit, !model.paused else {
            scheduleHoverHide()
            return
        }
        if hoverID != hit.id {
            hoverID = hit.id
            let token = UUID()
            hoverToken = token
            Task { @MainActor in
                try? await Task.sleep(nanoseconds: 150_000_000)
                guard self.hoverToken == token, self.hoverID == hit.id else { return }
                self.presentHover(id: hit.id)
            }
        }
    }

    private func presentHover(id: String) {
        guard let card = model.cards.first(where: { $0.id == id }),
              let bubble = hits.first(where: { $0.id == id })?.frame,
              let screen = AXGeometry.screen(containing: bubble) else { return }
        model.hoverText = card.translation ?? card.note ?? "翻译中…"
        let lines = min(8, max(2, Int(ceil(Double(max(model.hoverText.count, 8)) / 16.0))))
        let size = CGSize(width: 280, height: CGFloat(52 + lines * 22))
        let frame = HoverLayout.place(bubble: bubble, panel: size, visible: screen.visibleFrame)
        hover.panel.setFrame(frame, display: true)
        hover.orderFront()
    }

    private func scheduleHoverHide() {
        let token = UUID()
        hideToken = token
        hoverID = nil
        Task { @MainActor in
            try? await Task.sleep(nanoseconds: 120_000_000)
            guard self.hideToken == token else { return }
            let location = NSEvent.mouseLocation
            if self.hover.panel.frame.contains(location) { return }
            self.hideHover()
        }
    }

    private func hideHover() {
        hover?.orderOut()
        hoverID = nil
    }

    private func placeCapsule(near composer: CGRect) {
        let size = capsule.preferredSize(maxWidth: 460, maxHeight: 40)
        var frame = CGRect(x: composer.minX + 8, y: composer.maxY + 6, width: max(180, size.width), height: max(26, size.height))
        if let screen = AXGeometry.screen(containing: composer) {
            frame.origin.x = min(max(screen.visibleFrame.minX + 8, frame.origin.x), screen.visibleFrame.maxX - frame.width - 8)
        }
        capsule.panel.setFrame(frame, display: true)
        capsule.orderFront()
    }

    private func installHotkeyTap() {
        guard tap == nil, AXIsProcessTrusted() else { return }
        let mask = CGEventMask(1 << CGEventType.keyDown.rawValue) | CGEventMask(1 << CGEventType.flagsChanged.rawValue)
        let refcon = Unmanaged.passUnretained(self).toOpaque()
        guard let port = CGEvent.tapCreate(
            tap: .cgSessionEventTap,
            place: .headInsertEventTap,
            options: .defaultTap,
            eventsOfInterest: mask,
            callback: { _, type, event, userInfo in
                guard let userInfo else { return Unmanaged.passUnretained(event) }
                let controller = Unmanaged<CompanionController>.fromOpaque(userInfo).takeUnretainedValue()
                let keyCode = UInt16(event.getIntegerValueField(.keyboardEventKeycode))
                let flags = event.flags
                let autorepeat = event.getIntegerValueField(.keyboardEventAutorepeat)
                let consume = MainActor.assumeIsolated {
                    controller.decide(type: type, keyCode: keyCode, flags: flags, autorepeat: autorepeat)
                }
                return consume ? nil : Unmanaged.passUnretained(event)
            },
            userInfo: refcon
        ) else {
            model.banner = "快捷键需要辅助功能权限"
            return
        }
        tap = port
        let source = CFMachPortCreateRunLoopSource(kCFAllocatorDefault, port, 0)
        CFRunLoopAddSource(CFRunLoopGetMain(), source, .commonModes)
        CGEvent.tapEnable(tap: port, enable: true)
        Timer.scheduledTimer(withTimeInterval: 2, repeats: true) { [weak self] _ in
            Task { @MainActor in
                if let tap = self?.tap { CGEvent.tapEnable(tap: tap, enable: true) }
            }
        }
    }

    private func decide(type: CGEventType, keyCode: UInt16, flags: CGEventFlags, autorepeat: Int64) -> Bool {
        handle(type: type, keyCode: keyCode, flags: flags, autorepeat: autorepeat)
    }

    private func handle(type: CGEventType, keyCode: UInt16, flags: CGEventFlags, autorepeat: Int64) -> Bool {
        if type == .tapDisabledByTimeout {
            if let tap { CGEvent.tapEnable(tap: tap, enable: true) }
            return true
        }
        guard NSWorkspace.shared.frontmostApplication?.bundleIdentifier == "net.whatsapp.WhatsApp" else {
            return false
        }
        let settings = store.snapshot()
        if type == .flagsChanged {
            guard settings.hotkey == .doubleOption, keyCode == 61, flags.contains(.maskAlternate) else { return false }
            let now = ProcessInfo.processInfo.systemUptime
            if now - lastRightOption < 0.35 {
                lastRightOption = 0
                guard AXReader.focusedComposer().focused else { return false }
                fireRewrite()
            } else {
                lastRightOption = now
            }
            return false
        }
        guard type == .keyDown, autorepeat == 0 else {
            return false
        }
        let mods = flags.intersection([.maskShift, .maskControl, .maskAlternate, .maskCommand])
        let keyMatches: Bool
        switch settings.hotkey {
        case .optionEnter:
            keyMatches = (keyCode == 36 || keyCode == 76) && mods == .maskAlternate
        case .smartTab:
            keyMatches = keyCode == 48 && mods.isEmpty
        case .doubleOption:
            keyMatches = false
        case .custom:
            let custom = CGEventFlags(rawValue: settings.customFlags).intersection([.maskShift, .maskControl, .maskAlternate, .maskCommand])
            keyMatches = settings.customKeyCode != 0 && keyCode == settings.customKeyCode && mods == custom
        }
        guard keyMatches else { return false }
        let focus = AXReader.focusedComposer()
        guard focus.focused else { return false }
        if settings.hotkey == .smartTab, !HotkeyPolicy.shouldTriggerOnTab(focus.text) {
            return false
        }
        fireRewrite()
        return true
    }

    private func fireRewrite() {
        let now = ProcessInfo.processInfo.systemUptime
        guard now - lastTrigger > 0.4 else { return }
        lastTrigger = now
        guard !replacing else { return }
        replacing = true
        Task { [weak self] in
            await self?.rewriteComposer()
            self?.replacing = false
        }
    }

    private func rewriteComposer() async {
        guard NSWorkspace.shared.frontmostApplication?.bundleIdentifier == "net.whatsapp.WhatsApp" else { return }
        var focus = AXReader.focusedComposer()
        guard focus.focused else {
            showCapsuleFailure("请先点一下 WhatsApp 输入框")
            return
        }
        var text = focus.text.trimmingCharacters(in: .whitespacesAndNewlines)
        if text.isEmpty {
            text = await readComposerViaClipboard()
            focus = AXReader.focusedComposer()
            guard focus.focused else {
                showCapsuleFailure("焦点离开了输入框，没有替换")
                return
            }
        }
        let settings = store.snapshot()
        guard HotkeyPolicy.shouldRewriteComposer(text, polishEnglish: settings.polishEnglish) else {
            showCapsuleFailure(text.isEmpty ? "输入框是空的" : "已是英文，无需翻译")
            return
        }
        model.capsule = .working
        placeCapsuleIfPossible()
        guard let service else {
            showCapsuleFailure("本地缓存没有建起来")
            return
        }
        let translated: String
        do {
            translated = try await service.translate(
                text: text,
                direction: .zhToEn,
                model: settings.model,
                prompt: settings.promptZhToEn
            )
        } catch AppError.missingKey {
            showCapsuleFailure(UserFacingCopy.missingKey)
            return
        } catch let error as GeminiError {
            showCapsuleFailure(UserFacingCopy.message(for: error))
            return
        } catch {
            showCapsuleFailure("这条暂时没翻译成，请稍后再试")
            return
        }
        let wrote = await writeBack(translated)
        if wrote {
            model.capsule = .success
            placeCapsuleIfPossible()
            scheduleCapsuleReset(after: 1.5)
        } else {
            showCapsuleFailure("焦点离开了输入框，没有替换")
        }
    }

    private func readComposerViaClipboard() async -> String {
        let archive = PasteboardArchive.capture()
        KeySynth.chord(SyntheticKey.selectAll, .maskCommand)
        try? await Task.sleep(nanoseconds: 50_000_000)
        KeySynth.chord(SyntheticKey.copy, .maskCommand)
        try? await Task.sleep(nanoseconds: 80_000_000)
        let text = NSPasteboard.general.string(forType: .string) ?? ""
        archive.restore()
        return text.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private func writeBack(_ translation: String) async -> Bool {
        guard AXReader.focusedComposer().focused else { return false }
        let archive = PasteboardArchive.capture()
        let board = NSPasteboard.general
        board.clearContents()
        board.setString(translation, forType: .string)
        KeySynth.chord(SyntheticKey.selectAll, .maskCommand)
        try? await Task.sleep(nanoseconds: 45_000_000)
        guard AXReader.focusedComposer().focused else {
            archive.restore()
            return false
        }
        KeySynth.chord(SyntheticKey.paste, .maskCommand)
        try? await Task.sleep(nanoseconds: 250_000_000)
        archive.restore()
        return true
    }

    private func showCapsuleFailure(_ message: String) {
        model.capsule = .failure(message)
        placeCapsuleIfPossible()
        scheduleCapsuleReset(after: 2.2)
    }

    private func scheduleCapsuleReset(after seconds: Double) {
        let token = UUID()
        capsuleToken = token
        Task { @MainActor in
            try? await Task.sleep(nanoseconds: UInt64(seconds * 1_000_000_000))
            guard self.capsuleToken == token else { return }
            self.model.capsule = .idle(self.store.snapshot().idleCapsule)
        }
    }

    private func placeCapsuleIfPossible() {
        if let frame = AXReader.snapshot()?.composerFrame {
            placeCapsule(near: frame)
        }
    }

    private func copyText(_ text: String) {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString(trimmed, forType: .string)
    }

    private func bindObserverIfNeeded() {
        guard let window = AXReader.trackedWindow, let app = AXReader.whatsAppApplication() else { return }
        if let observedWindow, CFEqual(observedWindow, window) { return }
        if let observer {
            CFRunLoopRemoveSource(CFRunLoopGetMain(), AXObserverGetRunLoopSource(observer), .commonModes)
            self.observer = nil
        }
        var created: AXObserver?
        let refcon = Unmanaged.passUnretained(self).toOpaque()
        guard AXObserverCreate(app.processIdentifier, { _, _, notification, refcon in
            guard let refcon else { return }
            let name = notification as String
            let controller = Unmanaged<CompanionController>.fromOpaque(refcon).takeUnretainedValue()
            Task { @MainActor in controller.handleAX(name) }
        }, &created) == .success, let created else { return }
        let notes = [kAXWindowMiniaturizedNotification, kAXWindowDeminiaturizedNotification, kAXMovedNotification, kAXResizedNotification, kAXUIElementDestroyedNotification]
        for note in notes {
            AXObserverAddNotification(created, window, note as CFString, refcon)
        }
        CFRunLoopAddSource(CFRunLoopGetMain(), AXObserverGetRunLoopSource(created), .commonModes)
        observer = created
        observedWindow = window
    }

    private func handleAX(_ name: String) {
        if name == kAXWindowMiniaturizedNotification as String {
            stopPolling(reason: "minimized")
            return
        }
        if name == kAXUIElementDestroyedNotification as String {
            stopPolling(reason: "closed")
            return
        }
        if name == kAXWindowDeminiaturizedNotification as String {
            startPolling(reason: "deminiaturize")
            return
        }
        if polling, let snap = AXReader.snapshot() {
            follow(window: snap.windowFrame)
        }
    }
}
