import AppKit
import ApplicationServices
import Foundation
import WACompanionCore

struct AXBubble {
    var text: String
    var frame: CGRect
}

struct AXSnapshot {
    var windowFrame: CGRect
    var minimized: Bool
    var chatTitle: String
    var containerFrame: CGRect?
    var bubbles: [AXBubble]
    var composerFrame: CGRect?
    var composerFocused: Bool
    var composerText: String
}

enum AXGeometry {
    static func appKitFrame(axOrigin: CGPoint, size: CGSize) -> CGRect {
        let primary = NSScreen.screens.first { $0.frame.origin == .zero } ?? NSScreen.screens.first
        let height = primary?.frame.height ?? 0
        return CGRect(x: axOrigin.x, y: height - axOrigin.y - size.height, width: size.width, height: size.height)
    }

    static func screen(containing frame: CGRect) -> NSScreen? {
        let screens = NSScreen.screens
        return screens.max { lhs, rhs in
            area(lhs.visibleFrame.intersection(frame)) < area(rhs.visibleFrame.intersection(frame))
        } ?? screens.first
    }

    private static func area(_ rect: CGRect) -> CGFloat {
        max(0, rect.width) * max(0, rect.height)
    }
}

@MainActor
enum AXReader {
    private static let windowID = "SceneWindow"
    private static let headerID = "NavigationBar_HeaderViewButton"
    private static let containerID = "ChatMessagesTableView"
    private static let bubbleID = "WAMessageBubbleTableViewCell"
    private static let composerID = "ChatBar_ComposerTextView"

    static func whatsAppApplication() -> NSRunningApplication? {
        NSRunningApplication.runningApplications(withBundleIdentifier: "net.whatsapp.WhatsApp").first
    }

    static func snapshot() -> AXSnapshot? {
        guard AXIsProcessTrusted(), let app = applicationElement() else { return nil }
        AXUIElementSetMessagingTimeout(app, 0.25)
        guard let window = findWindow(app) else { return nil }
        trackedWindow = window
        guard let windowFrame = frame(of: window) else { return nil }
        var nodes: [AXUIElement] = []
        var budget = 2500
        walk(window, into: &nodes, depth: 0, budget: &budget)
        let container = nodes.first { identifier($0) == containerID }
        let containerFrame = container.flatMap { frame(of: $0) }
        let bubbles = nodes.compactMap { element -> AXBubble? in
            guard identifier(element) == bubbleID, let bubbleFrame = frame(of: element) else { return nil }
            if let containerFrame, bubbleFrame.intersection(containerFrame).height < 8 { return nil }
            let text = bestText(element)
            guard !text.isEmpty else { return nil }
            return AXBubble(text: text, frame: bubbleFrame)
        }
        let composer = nodes.first { identifier($0) == composerID } ?? nodes.first { looksLikeComposer($0) }
        let header = nodes.first { identifier($0) == headerID }
        let focused = focusedElement(app)
        let composerFocused = focused.map { element in
            if let composer, CFEqual(element, composer) { return true }
            return isComposer(element)
        } ?? false
        let composerText = composer.map { deepString($0) } ?? ""
        return AXSnapshot(
            windowFrame: windowFrame,
            minimized: boolAttr(window, kAXMinimizedAttribute),
            chatTitle: header.map { bestText($0) } ?? "",
            containerFrame: containerFrame,
            bubbles: bubbles,
            composerFrame: composer.flatMap { frame(of: $0) },
            composerFocused: composerFocused,
            composerText: composerText
        )
    }

    static func composerState() -> (focused: Bool, text: String, frame: CGRect?) {
        guard let snap = snapshot() else { return (false, "", nil) }
        return (snap.composerFocused, snap.composerText, snap.composerFrame)
    }

    static func focusedComposer() -> (focused: Bool, text: String) {
        guard AXIsProcessTrusted(), let app = applicationElement() else { return (false, "") }
        AXUIElementSetMessagingTimeout(app, 0.1)
        guard let focused = focusedElement(app), isComposer(focused) else { return (false, "") }
        return (true, deepString(focused))
    }

    static var trackedWindow: AXUIElement?

    static func probeReport() -> (code: Int32, text: String) {
        let trusted = AXIsProcessTrusted()
        var lines: [String] = ["ax_trusted=\(trusted)"]
        guard trusted else {
            lines.append("AX_NOT_TRUSTED")
            return (2, lines.joined(separator: "\n"))
        }
        guard let running = whatsAppApplication() else {
            lines.append("WHATSAPP_NOT_RUNNING")
            return (3, lines.joined(separator: "\n"))
        }
        lines.append("whatsapp_pid=\(running.processIdentifier) active=\(running.isActive) hidden=\(running.isHidden)")
        guard let app = applicationElement() else {
            lines.append("NO_APP_ELEMENT")
            return (4, lines.joined(separator: "\n"))
        }
        AXUIElementSetMessagingTimeout(app, 1.0)
        guard let window = findWindow(app) else {
            lines.append("MISSING \(windowID)")
            return (4, lines.joined(separator: "\n"))
        }
        let start = CFAbsoluteTimeGetCurrent()
        var nodes: [AXUIElement] = []
        var budget = 2500
        walk(window, into: &nodes, depth: 0, budget: &budget)
        let ms = (CFAbsoluteTimeGetCurrent() - start) * 1000
        var counts: [String: Int] = [:]
        var roles: [String: Int] = [:]
        for node in nodes {
            let ident = identifier(node)
            if !ident.isEmpty { counts[ident, default: 0] += 1 }
            roles[string(node, kAXRoleAttribute) ?? "?", default: 0] += 1
            if ident == windowID || ident == headerID || ident == containerID || ident == bubbleID || ident == composerID || (string(node, kAXRoleAttribute) == kAXWindowRole) {
                lines.append(describe(node))
            }
        }
        lines.append(String(format: "walk_ms=%.2f nodes=%d", ms, nodes.count))
        let interesting = counts.keys.sorted()
        lines.append("identifiers=\(interesting.joined(separator: ","))")
        for key in [windowID, headerID, containerID, bubbleID, composerID] {
            lines.append("hit \(key)=\(counts[key] ?? 0)")
        }
        lines.append("roles=\(roles.keys.sorted().map { "\($0):\(roles[$0] ?? 0)" }.joined(separator: ","))")
        let required = [windowID, containerID, bubbleID, composerID]
        let missing = required.filter { (counts[$0] ?? 0) == 0 }
        if ms > 20 {
            lines.append(String(format: "WALK_SLOW ms=%.2f", ms))
        }
        if !missing.isEmpty {
            lines.append("MISSING \(missing.joined(separator: ","))")
            return (4, lines.joined(separator: "\n"))
        }
        return (0, lines.joined(separator: "\n"))
    }

    private static func describe(_ element: AXUIElement) -> String {
        let role = string(element, kAXRoleAttribute) ?? "?"
        let ident = identifier(element)
        let frameText = frame(of: element).map { String(format: "appkit(%.0f,%.0f %.0fx%.0f)", $0.origin.x, $0.origin.y, $0.width, $0.height) } ?? "-"
        let names = attributeNames(element).joined(separator: "|")
        let value = Redaction.summary(string(element, kAXValueAttribute))
        let desc = Redaction.summary(string(element, kAXDescriptionAttribute))
        let title = Redaction.summary(string(element, kAXTitleAttribute))
        return "NODE role=\(role) id=\(ident.isEmpty ? "-" : ident) frame=\(frameText) attrs=\(names)\n  value=\(value)\n  desc=\(desc)\n  title=\(title)"
    }

    private static func applicationElement() -> AXUIElement? {
        guard let app = whatsAppApplication() else { return nil }
        return AXUIElementCreateApplication(app.processIdentifier)
    }

    private static func findWindow(_ app: AXUIElement) -> AXUIElement? {
        let windows = elements(copy(app, kAXWindowsAttribute))
        if let matched = windows.first(where: { identifier($0) == windowID }) { return matched }
        for window in windows where string(window, kAXRoleAttribute) == kAXWindowRole || identifier(window).isEmpty {
            var nodes: [AXUIElement] = []
            var budget = 40
            walk(window, into: &nodes, depth: 0, budget: &budget)
            if let matched = nodes.first(where: { identifier($0) == windowID }) { return matched }
        }
        return windows.first { string($0, kAXRoleAttribute) == kAXWindowRole && !boolAttr($0, kAXMinimizedAttribute) }
    }

    private static func walk(_ element: AXUIElement, into list: inout [AXUIElement], depth: Int, budget: inout Int) {
        guard budget > 0, depth < 16 else { return }
        budget -= 1
        list.append(element)
        for child in elements(copy(element, kAXChildrenAttribute)) {
            walk(child, into: &list, depth: depth + 1, budget: &budget)
        }
    }

    private static func deepString(_ element: AXUIElement) -> String {
        let placeholder = string(element, kAXPlaceholderValueAttribute)
        let description = string(element, kAXDescriptionAttribute)
        let value = ComposerText.meaningful(string(element, kAXValueAttribute) ?? "", placeholder: placeholder, description: description)
        if !value.isEmpty { return value }
        return ComposerText.meaningful(rangeString(element) ?? "", placeholder: placeholder, description: description)
    }

    private static func rangeString(_ element: AXUIElement) -> String? {
        var countValue: CFTypeRef?
        AXUIElementCopyAttributeValue(element, kAXNumberOfCharactersAttribute as CFString, &countValue)
        let count = (countValue as? NSNumber)?.intValue ?? (countValue as? Int) ?? 0
        guard count > 0 else { return nil }
        var cfRange = CFRange(location: 0, length: count)
        guard let range = AXValueCreate(.cfRange, &cfRange) else { return nil }
        var out: CFTypeRef?
        guard AXUIElementCopyParameterizedAttributeValue(element, kAXStringForRangeParameterizedAttribute as CFString, range, &out) == .success,
              let text = out as? String else { return nil }
        return text
    }

    private static func bestText(_ element: AXUIElement) -> String {
        var parts: [String] = []
        for name in [kAXValueAttribute, kAXDescriptionAttribute, kAXTitleAttribute] {
            if let text = string(element, name)?.trimmingCharacters(in: .whitespacesAndNewlines), !text.isEmpty {
                parts.append(text)
            }
        }
        if parts.isEmpty {
            for child in elements(copy(element, kAXChildrenAttribute)) {
                let childText = bestText(child)
                if !childText.isEmpty { parts.append(childText) }
            }
        }
        if let prefixed = parts.first(where: { BubbleParser.parse(raw: $0).direction != .unknown }) {
            return prefixed
        }
        return parts.max(by: { $0.count < $1.count }) ?? ""
    }

    private static func isComposer(_ element: AXUIElement) -> Bool {
        var current: AXUIElement? = element
        for _ in 0..<8 {
            guard let node = current else { return false }
            if identifier(node) == composerID || looksLikeComposer(node) { return true }
            current = parent(node)
        }
        return false
    }

    private static func looksLikeComposer(_ element: AXUIElement) -> Bool {
        guard string(element, kAXRoleAttribute) == kAXTextAreaRole || string(element, kAXRoleAttribute) == "AXTextArea" else { return false }
        let blob = [string(element, kAXDescriptionAttribute), string(element, kAXTitleAttribute), string(element, kAXPlaceholderValueAttribute)]
            .compactMap { $0 }
            .joined(separator: " ")
        return blob.contains("撰写消息") || blob.localizedCaseInsensitiveContains("Type a message") || blob.contains("Type a message")
    }

    private static func focusedElement(_ app: AXUIElement) -> AXUIElement? {
        element(copy(app, kAXFocusedUIElementAttribute))
    }

    private static func parent(_ node: AXUIElement) -> AXUIElement? {
        Self.element(copy(node, kAXParentAttribute))
    }

    private static func frame(of element: AXUIElement) -> CGRect? {
        guard let pos = copy(element, kAXPositionAttribute), let size = copy(element, kAXSizeAttribute) else { return nil }
        guard CFGetTypeID(pos) == AXValueGetTypeID(), CFGetTypeID(size) == AXValueGetTypeID() else { return nil }
        var point = CGPoint.zero
        var cgSize = CGSize.zero
        let posValue = unsafeDowncast(pos, to: AXValue.self)
        let sizeValue = unsafeDowncast(size, to: AXValue.self)
        guard AXValueGetValue(posValue, .cgPoint, &point),
              AXValueGetValue(sizeValue, .cgSize, &cgSize) else { return nil }
        return AXGeometry.appKitFrame(axOrigin: point, size: cgSize)
    }

    private static func identifier(_ element: AXUIElement) -> String {
        string(element, kAXIdentifierAttribute) ?? ""
    }

    private static func boolAttr(_ element: AXUIElement, _ name: String) -> Bool {
        (copy(element, name) as? Bool) ?? false
    }

    private static func string(_ element: AXUIElement, _ name: String) -> String? {
        copy(element, name) as? String
    }

    private static func attributeNames(_ element: AXUIElement) -> [String] {
        var names: CFArray?
        guard AXUIElementCopyAttributeNames(element, &names) == .success, let names else { return [] }
        return (names as? [String]) ?? []
    }

    private static func copy(_ element: AXUIElement, _ name: String) -> CFTypeRef? {
        var value: CFTypeRef?
        let error = AXUIElementCopyAttributeValue(element, name as CFString, &value)
        return error == .success ? value : nil
    }

    private static func elements(_ value: CFTypeRef?) -> [AXUIElement] {
        guard let value else { return [] }
        if let list = value as? [AXUIElement] { return list }
        if let array = value as? NSArray {
            return array.compactMap { item in
                guard let item = item as AnyObject?, CFGetTypeID(item) == AXUIElementGetTypeID() else { return nil }
                return (item as! AXUIElement)
            }
        }
        return []
    }

    private static func element(_ value: CFTypeRef?) -> AXUIElement? {
        guard let value else { return nil }
        guard CFGetTypeID(value) == AXUIElementGetTypeID() else { return nil }
        return (value as! AXUIElement)
    }
}
