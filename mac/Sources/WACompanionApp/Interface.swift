import AppKit
import ServiceManagement
import SwiftUI
import WACompanionCore

extension Color {
    static let waGreen = Color(red: 37.0 / 255.0, green: 211.0 / 255.0, blue: 102.0 / 255.0)
}

struct SidebarView: View {
    @ObservedObject var model: CompanionModel
    var onScope: (ReadScope) -> Void
    var onMode: (DisplayMode) -> Void
    var onPause: () -> Void
    var onSettings: () -> Void
    var onWidth: (CGFloat) -> Void
    var onCopy: (String) -> Void

    @State private var dragOrigin: CGFloat?

    var body: some View {
        ZStack(alignment: handleAlignment) {
            VStack(spacing: 0) {
                header
                if let banner = model.banner {
                    Text(banner)
                        .font(.system(size: 11))
                        .foregroundStyle(.primary)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 6)
                        .background(Color.waGreen.opacity(0.14))
                }
                cards
                footer
            }
            widthHandle
        }
        .background(Color.clear)
    }

    private var handleAlignment: Alignment {
        model.dockSide == .right ? .trailing : .leading
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 6) {
                rabbitAvatar
                Text("礼貌兔兔")
                    .font(.system(size: 13, weight: .semibold))
                Spacer(minLength: 8)
                Button(action: onPause) {
                    Image(systemName: model.paused ? "play.fill" : "pause.fill")
                        .font(.system(size: 11, weight: .semibold))
                        .foregroundStyle(.secondary)
                        .frame(width: 22, height: 22)
                }
                .buttonStyle(.plain)
                .help(model.paused ? "继续伴读" : "暂停伴读")
                Button(action: onSettings) {
                    Image(systemName: "gearshape")
                        .font(.system(size: 13, weight: .regular))
                        .foregroundStyle(.secondary)
                        .frame(width: 22, height: 22)
                }
                .buttonStyle(.plain)
                .help("设置")
            }
            HStack(spacing: 8) {
                CapsulePair(
                    labels: ["仅对方", "双向"],
                    selected: model.readScope == .incomingOnly ? 0 : 1,
                    onSelect: { onScope($0 == 0 ? .incomingOnly : .both) }
                )
                CapsulePair(
                    labels: ["侧栏", "悬停"],
                    selected: model.displayMode == .sidebar ? 0 : 1,
                    onSelect: { onMode($0 == 0 ? .sidebar : .hover) }
                )
            }
        }
        .padding(.horizontal, 12)
        .padding(.top, 12)
        .padding(.bottom, 8)
    }

    private var rabbitAvatar: some View {
        Group {
            if let url = Bundle.main.url(forResource: "polite_rabbit_avatar", withExtension: "png"),
               let image = NSImage(contentsOf: url) {
                Image(nsImage: image)
                    .resizable()
                    .interpolation(.high)
                    .frame(width: 20, height: 20)
            } else {
                Circle().fill(Color.waGreen).frame(width: 8, height: 8)
            }
        }
    }

    private var cards: some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(spacing: 10) {
                    if model.cards.isEmpty {
                        Text(model.paused ? "已暂停" : "这一屏没有要翻译的英文")
                            .font(.system(size: 12))
                            .foregroundStyle(.secondary)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(.top, 8)
                    } else {
                        ForEach(model.cards) { card in
                            MessageCard(card: card, highlighted: model.highlightedID == card.id, onCopy: {
                                if let text = card.translation { onCopy(text) }
                            })
                            .id(card.id)
                        }
                    }
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 4)
            }
            .onChange(of: model.cards.last?.id) { _, id in
                scrollToLatest(id, proxy: proxy)
            }
            .onChange(of: model.cards.count) { _, _ in
                scrollToLatest(model.cards.last?.id, proxy: proxy)
            }
        }
    }

    private func scrollToLatest(_ id: String?, proxy: ScrollViewProxy) {
        guard let id else { return }
        withAnimation(.easeOut(duration: 0.25)) {
            proxy.scrollTo(id, anchor: .bottom)
        }
    }

    private var footer: some View {
        Text(model.footer)
            .font(.system(size: 11))
            .foregroundStyle(.secondary)
            .lineLimit(1)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 12)
            .frame(height: 32)
    }

    private var widthHandle: some View {
        Rectangle()
            .fill(Color.primary.opacity(0.001))
            .frame(width: 8)
            .contentShape(Rectangle())
            .gesture(
                DragGesture(minimumDistance: 1)
                    .onChanged { value in
                        if dragOrigin == nil { dragOrigin = model.sidebarWidth }
                        let origin = dragOrigin ?? model.sidebarWidth
                        let delta = model.dockSide == .right ? value.translation.width : -value.translation.width
                        onWidth(origin + delta)
                    }
                    .onEnded { _ in dragOrigin = nil }
            )
            .onHover { hovering in
                if hovering { NSCursor.resizeLeftRight.push() } else { NSCursor.pop() }
            }
    }
}

struct CapsulePair: View {
    var labels: [String]
    var selected: Int
    var onSelect: (Int) -> Void

    var body: some View {
        HStack(spacing: 0) {
            ForEach(labels.indices, id: \.self) { index in
                Button(action: { onSelect(index) }) {
                    Text(labels[index])
                        .font(.system(size: 12, weight: selected == index ? .semibold : .regular))
                        .foregroundStyle(Color.primary)
                        .lineLimit(1)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 4)
                        .background {
                            if selected == index {
                                Capsule().fill(cardFill.opacity(0.95))
                            }
                        }
                }
                .buttonStyle(.plain)
            }
        }
        .padding(2)
        .background(Capsule().fill(Color.primary.opacity(0.06)))
    }
}

struct MessageCard: View {
    var card: TranslateCard
    var highlighted: Bool
    var onCopy: () -> Void
    @State private var hovering = false

    var body: some View {
        HStack(alignment: .top, spacing: 8) {
            RoundedRectangle(cornerRadius: 1.5)
                .fill(highlighted ? Color.waGreen : Color.clear)
                .frame(width: 3)
            VStack(alignment: .leading, spacing: 4) {
                Text("“ \(card.anchor)")
                    .font(.system(size: 11))
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
                    .frame(maxWidth: .infinity, alignment: .leading)
                bodyText
            }
            if hovering, card.translation != nil {
                CopyFeedbackButton(pointSize: 11, action: onCopy)
            }
        }
        .padding(.vertical, 8)
        .padding(.trailing, 10)
        .padding(.leading, 8)
        .background(
            RoundedRectangle(cornerRadius: 10, style: .continuous)
                .fill(highlighted ? Color.waGreen.opacity(0.10) : cardFill)
                .shadow(color: Color.black.opacity(0.06), radius: 5, y: 1)
        )
        .overlay(
            RoundedRectangle(cornerRadius: 10, style: .continuous)
                .stroke(highlighted ? Color.waGreen.opacity(0.7) : Color.primary.opacity(0.06), lineWidth: highlighted ? 1 : 0.5)
        )
        .onHover { hovering = $0 }
    }

    @ViewBuilder
    private var bodyText: some View {
        if let translation = card.translation {
            Text(translation)
                .font(.system(size: 13.5))
                .foregroundStyle(.primary)
                .lineSpacing(4)
                .textSelection(.enabled)
                .frame(maxWidth: .infinity, alignment: .leading)
        } else if card.isLoading {
            HStack(spacing: 6) {
                ProgressView().controlSize(.small)
                Text("翻译中…")
                    .font(.system(size: 13.5))
                    .foregroundStyle(.secondary)
            }
        } else {
            Text(card.note ?? " ")
                .font(.system(size: 13.5))
                .foregroundStyle(.secondary)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}

private struct CopyFeedbackButton: View {
    var pointSize: CGFloat
    var action: () -> Void
    @State private var copied = false
    @State private var token = 0

    var body: some View {
        Button(action: flash) {
            Image(systemName: copied ? "checkmark" : "doc.on.doc")
                .font(.system(size: pointSize))
                .foregroundStyle(copied ? Color.waGreen : Color.secondary)
        }
        .buttonStyle(.plain)
        .help(copied ? "已复制" : "复制中文")
    }

    private func flash() {
        action()
        token += 1
        let current = token
        copied = true
        Task {
            try? await Task.sleep(nanoseconds: 1_200_000_000)
            if token == current { copied = false }
        }
    }
}

private var cardFill: Color {
    Color(nsColor: NSColor(name: nil) { appearance in
        let dark = appearance.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua
        return dark ? NSColor.white.withAlphaComponent(0.08) : NSColor.white.withAlphaComponent(0.85)
    })
}

struct HoverCardView: View {
    @ObservedObject var model: CompanionModel
    var onCopy: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 6) {
                Circle().fill(Color.waGreen).frame(width: 8, height: 8)
                Text(model.hoverTitle)
                    .font(.system(size: 12, weight: .semibold))
                Spacer(minLength: 8)
                CopyFeedbackButton(pointSize: 12, action: onCopy)
            }
            Text(model.hoverText.isEmpty ? "翻译中…" : model.hoverText)
                .font(.system(size: 13.5))
                .foregroundStyle(.primary)
                .lineSpacing(4)
                .textSelection(.enabled)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(12)
        .frame(width: 280, alignment: .leading)
        .background(Color.clear)
    }
}

struct CapsuleView: View {
    @ObservedObject var model: CompanionModel

    var body: some View {
        HStack(spacing: 6) {
            switch model.capsule {
            case .working:
                ProgressView().controlSize(.small)
                Text("正在转为美式口语…")
            case .success:
                Text("已替换为美式英文 · 回车发送 / ⌘Z 撤回")
            case .failure(let message):
                Text(message)
            case .idle(let message):
                Text(message)
            case .hidden:
                EmptyView()
            }
        }
        .font(.system(size: 11))
        .foregroundStyle(.secondary)
        .lineLimit(1)
        .padding(.horizontal, 10)
        .padding(.vertical, 5)
        .background(.ultraThinMaterial, in: Capsule())
        .fixedSize()
    }
}

struct SettingsView: View {
    @ObservedObject var store: SettingsStore
    @State private var keyDraft = ""
    @State private var status = ""
    @State private var verifying = false
    @State private var accessibilityTrusted = AXIsProcessTrusted()
    @State private var launchAtLogin = (SMAppService.mainApp.status == .enabled)
    @State private var launchNote = ""

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text("礼貌兔兔设置")
                    .font(.system(size: 18, weight: .semibold))
                permissionSection
                launchSection
                keySection
                modelSection
                hotkeySection
                promptSection
                Text("Key 只进钥匙串，不会写进配置文件。翻译不会自动按回车发送。")
                    .font(.system(size: 11))
                    .foregroundStyle(.secondary)
            }
            .padding(20)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .frame(minWidth: 520, minHeight: 640)
        .onAppear {
            refreshPermissionStatus()
            launchAtLogin = SMAppService.mainApp.status == .enabled
        }
        .onChange(of: store.model) { _, _ in store.persist() }
        .onChange(of: store.apiBaseURL) { _, _ in store.persist() }
        .onChange(of: store.hotkey) { _, _ in store.persist() }
        .onChange(of: store.promptEnToZh) { _, _ in store.persist() }
        .onChange(of: store.promptZhToEn) { _, _ in store.persist() }
        .onChange(of: store.polishEnglish) { _, _ in store.persist() }
        .onChange(of: store.customDisplay) { _, _ in store.persist() }
    }

    private var permissionSection: some View {
        GroupBox("权限与状态自检") {
            VStack(alignment: .leading, spacing: 8) {
                Text(accessibilityTrusted ? "辅助功能：已授权，可以读取 WhatsApp" : "辅助功能：未授权，菜单栏图标被挡住时也可以从这里打开系统设置")
                Text(store.hasKey ? "API Key：已保存在钥匙串" : "API Key：还没保存")
                    .foregroundStyle(store.hasKey ? Color.primary : Color.secondary)
                HStack {
                    Button("打开辅助功能设置") {
                        CompanionController.shared.openAccessibility(nil)
                    }
                    Button("重新检测") {
                        refreshPermissionStatus()
                        CompanionController.shared.recheckPermissions()
                    }
                }
            }
            .font(.system(size: 12))
            .padding(8)
        }
    }

    private var launchSection: some View {
        GroupBox("启动") {
            VStack(alignment: .leading, spacing: 8) {
                Toggle("开机自动启动", isOn: Binding(
                    get: { launchAtLogin },
                    set: { setLaunchAtLogin($0) }
                ))
                if !launchNote.isEmpty {
                    Text(launchNote)
                        .font(.system(size: 11))
                        .foregroundStyle(.secondary)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .padding(8)
        }
    }

    private func setLaunchAtLogin(_ enabled: Bool) {
        do {
            if enabled {
                if SMAppService.mainApp.status != .enabled {
                    try SMAppService.mainApp.register()
                }
            } else if SMAppService.mainApp.status == .enabled {
                try SMAppService.mainApp.unregister()
            }
            launchAtLogin = SMAppService.mainApp.status == .enabled
            launchNote = ""
        } catch {
            launchAtLogin = SMAppService.mainApp.status == .enabled
            launchNote = "开机启动没有改成，可以稍后再试"
        }
    }

    private func refreshPermissionStatus() {
        accessibilityTrusted = AXIsProcessTrusted()
        store.hasKey = KeychainStore.hasKey
    }

    private var keySection: some View {
        GroupBox("Gemini API Key") {
            VStack(alignment: .leading, spacing: 8) {
                SecureField(store.hasKey ? "已保存在钥匙串，输入新 Key 可替换" : "粘贴免费 Gemini API Key（支持 Cmd+V）", text: $keyDraft)
                    .textFieldStyle(.roundedBorder)
                let trimmedCount = keyDraft.trimmingCharacters(in: .whitespacesAndNewlines).count
                if trimmedCount > 0 {
                    let normalLength = trimmedCount == 39 || trimmedCount == 53
                    Text(normalLength ? "当前已输入 \(trimmedCount) 位（格式长度正常）" : "当前已输入 \(trimmedCount) 位（常见为 53 位新版 Key 或 39 位标准 Key）")
                        .font(.system(size: 11))
                        .foregroundStyle(normalLength ? Color.secondary : Color.orange)
                }
                HStack {
                    Button("保存到钥匙串") { saveKey() }
                    Button(verifying ? "验证中…" : "验证连通性") { verify() }
                        .disabled(verifying)
                    Button("清除") {
                        KeychainStore.delete()
                        keyDraft = ""
                        store.hasKey = KeychainStore.hasKey
                        status = "已从钥匙串清除"
                    }
                }
                if !status.isEmpty {
                    Text(status)
                        .font(.system(size: 12))
                        .foregroundStyle(.secondary)
                        .textSelection(.enabled)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .padding(8)
        }
    }

    private var modelSection: some View {
        GroupBox("模型") {
            VStack(alignment: .leading, spacing: 8) {
                TextField("模型名", text: $store.model)
                    .textFieldStyle(.roundedBorder)
                HStack {
                    Button("gemini-3.5-flash-lite") { store.model = "gemini-3.5-flash-lite" }
                    Button("gemini-3.6-flash") { store.model = "gemini-3.6-flash" }
                    Button("gemini-3.8-flash") { store.model = "gemini-3.8-flash" }
                }
                TextField("API Base URL", text: $store.apiBaseURL)
                    .textFieldStyle(.roundedBorder)
                Text("默认 gemini-3.5-flash-lite（原生极速低延迟）。Key 放在请求头里，不会拼进网址。")
                    .font(.system(size: 11))
                    .foregroundStyle(.secondary)
            }
            .padding(8)
        }
    }

    private var hotkeySection: some View {
        GroupBox("输入框中译英快捷键") {
            VStack(alignment: .leading, spacing: 8) {
                Picker("快捷键", selection: $store.hotkey) {
                    ForEach(HotkeyChoice.allCases, id: \.self) { choice in
                        Text(choice.menuTitle).tag(choice)
                    }
                }
                .pickerStyle(.radioGroup)
                HStack {
                    Button(store.recordingHotkey ? "请按下组合键…" : "录制自定义组合键") {
                        store.recordingHotkey = true
                    }
                    Text(store.customDisplay.isEmpty ? "尚未录制" : store.customDisplay)
                        .foregroundStyle(.secondary)
                }
                Toggle("纯英文也润色（默认关闭）", isOn: $store.polishEnglish)
            }
            .padding(8)
        }
    }

    private var promptSection: some View {
        GroupBox("提示词") {
            VStack(alignment: .leading, spacing: 8) {
                Text("英文 → 中文")
                    .font(.system(size: 12, weight: .semibold))
                TextEditor(text: $store.promptEnToZh)
                    .font(.system(size: 12))
                    .frame(height: 70)
                    .overlay(RoundedRectangle(cornerRadius: 6).stroke(Color.primary.opacity(0.12)))
                Text("中文 → 美式英文")
                    .font(.system(size: 12, weight: .semibold))
                TextEditor(text: $store.promptZhToEn)
                    .font(.system(size: 12))
                    .frame(height: 70)
                    .overlay(RoundedRectangle(cornerRadius: 6).stroke(Color.primary.opacity(0.12)))
                Button("恢复默认提示词") {
                    store.promptEnToZh = EngineDefaults.promptEnToZh
                    store.promptZhToEn = EngineDefaults.promptZhToEn
                }
            }
            .padding(8)
        }
    }

    private func saveKey() {
        let draft = keyDraft.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !draft.isEmpty else {
            status = store.hasKey ? "钥匙串里已经有 Key" : "先粘贴 Key"
            return
        }
        if KeychainStore.save(draft) {
            keyDraft = ""
            store.hasKey = true
            status = "已保存到钥匙串"
            store.touch()
        } else {
            status = "钥匙串没有写成，请重试"
        }
    }

    private func verify() {
        let typed = keyDraft.trimmingCharacters(in: .whitespacesAndNewlines)
        let key = typed.isEmpty ? KeychainStore.load() : typed
        guard let key else {
            status = UserFacingCopy.missingKey
            return
        }
        verifying = true
        status = "正在验证…"
        let model = store.model
        let base = store.apiBaseURL
        Task {
            let result = await SettingsVerifier.check(apiKey: key, model: model, baseURL: base)
            verifying = false
            status = result
            if result == "连接成功", !typed.isEmpty, KeychainStore.save(typed) {
                keyDraft = ""
                store.hasKey = true
                store.touch()
            }
        }
    }
}

enum SettingsVerifier {
    static func check(apiKey: String, model: String, baseURL: String) async -> String {
        guard let url = URL(string: baseURL), url.host != nil else { return "API 地址看起来不对" }
        let provider = GeminiTranslationProvider(transport: URLSessionTransport(), apiKey: apiKey, baseURL: url)
        do {
            _ = try await provider.translate(text: "ping", systemPrompt: "Reply with the single word OK.", model: model)
            return "连接成功"
        } catch let error as GeminiError {
            return UserFacingCopy.message(for: error)
        } catch {
            return "异常：\(error.localizedDescription)"
        }
    }
}

@MainActor
final class SettingsStore: ObservableObject {
    @Published var readScope: ReadScope
    @Published var displayMode: DisplayMode
    @Published var paused: Bool
    @Published var hotkey: HotkeyChoice
    @Published var model: String
    @Published var apiBaseURL: String
    @Published var promptEnToZh: String
    @Published var promptZhToEn: String
    @Published var sidebarWidth: Double
    @Published var customKeyCode: UInt16
    @Published var customFlags: UInt64
    @Published var customDisplay: String
    @Published var polishEnglish: Bool
    @Published var hasKey: Bool
    @Published var recordingHotkey = false
    var onChange: (() -> Void)?
    private var applying = false

    init() {
        let saved = SettingsDisk.load()
        readScope = saved.readScope
        displayMode = saved.displayMode
        paused = saved.paused
        hotkey = saved.hotkey
        model = saved.model
        apiBaseURL = saved.apiBaseURL
        promptEnToZh = saved.promptEnToZh
        promptZhToEn = saved.promptZhToEn
        sidebarWidth = saved.sidebarWidth
        customKeyCode = saved.customKeyCode
        customFlags = saved.customFlags
        customDisplay = saved.customDisplay
        polishEnglish = saved.polishEnglish
        hasKey = KeychainStore.hasKey
    }

    func snapshot() -> PersistedSettings {
        var value = PersistedSettings()
        value.readScope = readScope
        value.displayMode = displayMode
        value.paused = paused
        value.hotkey = hotkey
        value.model = model.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? EngineDefaults.model : model
        value.apiBaseURL = URL(string: apiBaseURL)?.host == nil ? EngineDefaults.baseURL : apiBaseURL
        value.promptEnToZh = promptEnToZh
        value.promptZhToEn = promptZhToEn
        value.sidebarWidth = Double(SidebarMetrics.clamp(CGFloat(sidebarWidth)))
        value.customKeyCode = customKeyCode
        value.customFlags = customFlags
        value.customDisplay = customDisplay
        value.polishEnglish = polishEnglish
        return value
    }

    func apply(_ settings: PersistedSettings) {
        applying = true
        readScope = settings.readScope
        displayMode = settings.displayMode
        paused = settings.paused
        hotkey = settings.hotkey
        model = settings.model
        apiBaseURL = settings.apiBaseURL
        promptEnToZh = settings.promptEnToZh
        promptZhToEn = settings.promptZhToEn
        sidebarWidth = settings.sidebarWidth
        customKeyCode = settings.customKeyCode
        customFlags = settings.customFlags
        customDisplay = settings.customDisplay
        polishEnglish = settings.polishEnglish
        applying = false
    }

    func persist() {
        guard !applying else { return }
        SettingsDisk.save(snapshot())
        onChange?()
    }

    func touch() { onChange?() }
}

@MainActor
final class SettingsWindowController: NSObject, NSWindowDelegate {
    static let shared = SettingsWindowController()
    private var window: NSWindow?
    private var monitor: Any?
    let store = SettingsStore()

    func show() {
        if window == nil {
            let host = NSHostingController(rootView: SettingsView(store: store))
            let window = NSWindow(contentViewController: host)
            window.title = "礼貌兔兔设置"
            window.styleMask = [.titled, .closable, .miniaturizable]
            window.setContentSize(NSSize(width: 560, height: 680))
            window.isReleasedWhenClosed = false
            window.delegate = self
            self.window = window
        }
        store.hasKey = KeychainStore.hasKey
        NSApp.activate(ignoringOtherApps: true)
        window?.center()
        window?.makeKeyAndOrderFront(nil)
        installMonitor()
    }

    func windowWillClose(_ notification: Notification) {
        store.recordingHotkey = false
        store.persist()
    }

    private func installMonitor() {
        guard monitor == nil else { return }
        monitor = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { [weak self] event in
            guard let self, self.store.recordingHotkey else { return event }
            return self.capture(event)
        }
    }

    private func capture(_ event: NSEvent) -> NSEvent? {
        if event.keyCode == 53 {
            store.recordingHotkey = false
            return nil
        }
        let mods = event.modifierFlags.intersection(.deviceIndependentFlagsMask)
        if mods.intersection([.command, .option, .shift, .control]).isEmpty && event.charactersIgnoringModifiers == nil {
            return nil
        }
        store.customKeyCode = event.keyCode
        store.customFlags = cgFlags(mods).rawValue
        store.customDisplay = display(mods, event)
        store.hotkey = .custom
        store.recordingHotkey = false
        store.persist()
        return nil
    }

    private func cgFlags(_ flags: NSEvent.ModifierFlags) -> CGEventFlags {
        var value = CGEventFlags()
        if flags.contains(.command) { value.insert(.maskCommand) }
        if flags.contains(.shift) { value.insert(.maskShift) }
        if flags.contains(.option) { value.insert(.maskAlternate) }
        if flags.contains(.control) { value.insert(.maskControl) }
        return value
    }

    private func display(_ flags: NSEvent.ModifierFlags, _ event: NSEvent) -> String {
        var text = ""
        if flags.contains(.control) { text += "⌃" }
        if flags.contains(.option) { text += "⌥" }
        if flags.contains(.shift) { text += "⇧" }
        if flags.contains(.command) { text += "⌘" }
        let glyph = (event.charactersIgnoringModifiers ?? "").uppercased()
        if glyph.isEmpty {
            text += "#\(event.keyCode)"
        } else {
            text += glyph
        }
        return text
    }
}

final class QuietPanel: NSPanel {
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
}

@MainActor
final class PanelHost<Content: View> {
    let panel: QuietPanel
    private let effect: NSVisualEffectView
    private let hosting: NSHostingView<Content>

    init(root: Content, material: NSVisualEffectView.Material, size: NSSize) {
        let panel = QuietPanel(
            contentRect: NSRect(origin: .zero, size: size),
            styleMask: [.borderless, .nonactivatingPanel, .fullSizeContentView],
            backing: .buffered,
            defer: false
        )
        panel.level = .floating
        panel.isFloatingPanel = true
        panel.hidesOnDeactivate = false
        panel.isReleasedWhenClosed = false
        panel.becomesKeyOnlyIfNeeded = false
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .ignoresCycle]
        panel.isMovable = false
        panel.titleVisibility = .hidden
        panel.titlebarAppearsTransparent = true
        panel.isOpaque = false
        panel.backgroundColor = .clear
        panel.hasShadow = true
        panel.animationBehavior = .none

        let effect = NSVisualEffectView(frame: NSRect(origin: .zero, size: size))
        effect.material = material
        effect.blendingMode = .behindWindow
        effect.state = .active
        effect.wantsLayer = true
        effect.layer?.cornerRadius = 12
        effect.layer?.masksToBounds = true
        effect.layer?.borderWidth = 0.5
        effect.layer?.borderColor = NSColor.separatorColor.withAlphaComponent(0.6).cgColor
        effect.autoresizingMask = [.width, .height]

        let hosting = NSHostingView(rootView: root)
        hosting.translatesAutoresizingMaskIntoConstraints = false
        hosting.wantsLayer = true
        hosting.layer?.backgroundColor = NSColor.clear.cgColor
        effect.addSubview(hosting)
        NSLayoutConstraint.activate([
            hosting.leadingAnchor.constraint(equalTo: effect.leadingAnchor),
            hosting.trailingAnchor.constraint(equalTo: effect.trailingAnchor),
            hosting.topAnchor.constraint(equalTo: effect.topAnchor),
            hosting.bottomAnchor.constraint(equalTo: effect.bottomAnchor)
        ])
        panel.contentView = effect
        self.panel = panel
        self.effect = effect
        self.hosting = hosting
    }

    func update(_ root: Content) {
        hosting.rootView = root
    }

    func preferredSize(maxWidth: CGFloat, maxHeight: CGFloat) -> NSSize {
        hosting.frame.size.width = maxWidth
        hosting.layoutSubtreeIfNeeded()
        let fit = hosting.fittingSize
        return NSSize(width: min(maxWidth, max(160, fit.width)), height: min(maxHeight, max(28, fit.height)))
    }

    func orderOut() { panel.orderOut(nil) }

    func orderFront() { panel.orderFrontRegardless() }
}
