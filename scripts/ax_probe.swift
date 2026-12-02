#!/usr/bin/env swift
import ApplicationServices
import AppKit
import Foundation

// Phase 0 / T3 read-only AX probe.
// Prints structure only. Message bodies are redacted.

struct ProbeError: Error, CustomStringConvertible {
    let description: String
}

func axCopy(_ element: AXUIElement, _ attr: String) -> CFTypeRef? {
    var value: CFTypeRef?
    let err = AXUIElementCopyAttributeValue(element, attr as CFString, &value)
    if err != .success { return nil }
    return value
}

func axString(_ element: AXUIElement, _ attr: String) -> String? {
    axCopy(element, attr) as? String
}

func axFrame(_ element: AXUIElement) -> CGRect? {
    guard let posVal = axCopy(element, kAXPositionAttribute),
          let sizeVal = axCopy(element, kAXSizeAttribute) else { return nil }
    var point = CGPoint.zero
    var size = CGSize.zero
    guard AXValueGetValue(posVal as! AXValue, .cgPoint, &point),
          AXValueGetValue(sizeVal as! AXValue, .cgSize, &size) else { return nil }
    return CGRect(origin: point, size: size)
}

func redact(_ raw: String?) -> String {
    guard let raw, !raw.isEmpty else { return "∅" }
    let scalars = raw.unicodeScalars
    let han = scalars.filter { (0x4E00...0x9FFF).contains($0.value) }.count
    let latin = scalars.filter { CharacterSet.letters.contains($0) && !((0x4E00...0x9FFF).contains($0.value)) }.count
    let marks = scalars.filter { (0x200E...0x200F).contains($0.value) || (0x202A...0x202E).contains($0.value) }.count
    let prefix: String
    let stripped = String(scalars.filter {
        !((0x200E...0x200F).contains($0.value) || (0x202A...0x202E).contains($0.value) || (0x2066...0x2069).contains($0.value))
    }).trimmingCharacters(in: .whitespacesAndNewlines)
    if stripped.hasPrefix("你的消息") { prefix = "PREFIX:你的消息" }
    else if stripped.hasPrefix("Your message") || stripped.lowercased().hasPrefix("your message") { prefix = "PREFIX:Your message" }
    else if stripped.hasPrefix("消息") { prefix = "PREFIX:消息" }
    else if stripped.hasPrefix("Message") || stripped.lowercased().hasPrefix("message") { prefix = "PREFIX:Message" }
    else if stripped.hasPrefix("照片") { prefix = "PREFIX:照片" }
    else if stripped.hasPrefix("视频") { prefix = "PREFIX:视频" }
    else if stripped.hasPrefix("语音") { prefix = "PREFIX:语音" }
    else if stripped.hasPrefix("贴纸") { prefix = "PREFIX:贴纸" }
    else if stripped.hasPrefix("正在等待") { prefix = "PREFIX:正在等待" }
    else if stripped.contains("端到端加密") { prefix = "PREFIX:端到端加密" }
    else { prefix = "PREFIX:other" }
    let head = stripped.prefix(12).map { ch -> Character in
        if ch.isLetter || ch.isNumber { return "·" }
        return ch
    }
    return "\(prefix) len=\(raw.count) han=\(han) latin=\(latin) bidi=\(marks) head=\"\(String(head))\""
}

func describe(_ element: AXUIElement, depth: Int, interesting: Bool) {
    let role = axString(element, kAXRoleAttribute) ?? "?"
    let ident = axString(element, kAXIdentifierAttribute) ?? ""
    let sub = axString(element, kAXSubroleAttribute) ?? ""
    let frame = axFrame(element)
    let frameText = frame.map { String(format: "(%.0f,%.0f %.0fx%.0f)", $0.origin.x, $0.origin.y, $0.width, $0.height) } ?? "-"
    let value = redact(axString(element, kAXValueAttribute))
    let desc = redact(axString(element, kAXDescriptionAttribute))
    let title = redact(axString(element, kAXTitleAttribute))
    let pad = String(repeating: "  ", count: depth)
    let marker = interesting ? "*" : " "
    print("\(marker)\(pad)\(role) id=\(ident.isEmpty ? "-" : ident) sub=\(sub.isEmpty ? "-" : sub) frame=\(frameText)")
    print(" \(pad)  value=\(value)")
    print(" \(pad)  desc=\(desc) title=\(title)")
}

let watchIDs: Set<String> = [
    "SceneWindow",
    "NavigationBar_HeaderViewButton",
    "ChatMessagesTableView",
    "WAMessageBubbleTableViewCell",
    "ChatBar_ComposerTextView"
]

func isInteresting(_ element: AXUIElement) -> Bool {
    let ident = axString(element, kAXIdentifierAttribute) ?? ""
    if watchIDs.contains(ident) { return true }
    let role = axString(element, kAXRoleAttribute) ?? ""
    if role == kAXWindowRole { return true }
    return false
}

func walk(_ element: AXUIElement, depth: Int, hits: inout [String: Int]) {
    let ident = axString(element, kAXIdentifierAttribute) ?? ""
    if watchIDs.contains(ident) {
        hits[ident, default: 0] += 1
    }
    let interesting = isInteresting(element)
    if interesting || depth <= 2 {
        describe(element, depth: depth, interesting: interesting || watchIDs.contains(ident))
    }
    if depth >= 12 { return }
    var children: CFTypeRef?
    let err = AXUIElementCopyAttributeValue(element, kAXChildrenAttribute as CFString, &children)
    guard err == .success, let arr = children as? [AXUIElement] else { return }
    for child in arr {
        walk(child, depth: depth + 1, hits: &hits)
    }
}

let trusted = AXIsProcessTrusted()
print("ax_trusted=\(trusted)")
guard trusted else {
    fputs("AX_NOT_TRUSTED: 当前进程没有辅助功能权限。请在系统设置 > 隐私与安全性 > 辅助功能中允许运行本探针的终端 / Cursor。\n", stderr)
    exit(2)
}

let apps = NSWorkspace.shared.runningApplications
guard let wa = apps.first(where: { $0.bundleIdentifier == "net.whatsapp.WhatsApp" }) else {
    fputs("WHATSAPP_NOT_RUNNING\n", stderr)
    exit(3)
}
print("whatsapp_pid=\(wa.processIdentifier) active=\(wa.isActive) hidden=\(wa.isHidden)")

let appEl = AXUIElementCreateApplication(wa.processIdentifier)
let start = CFAbsoluteTimeGetCurrent()
var hits: [String: Int] = [:]
walk(appEl, depth: 0, hits: &hits)
let ms = (CFAbsoluteTimeGetCurrent() - start) * 1000
print("---")
print(String(format: "walk_ms=%.2f", ms))
for key in ["SceneWindow", "NavigationBar_HeaderViewButton", "ChatMessagesTableView", "WAMessageBubbleTableViewCell", "ChatBar_ComposerTextView"] {
    print("hit \(key)=\(hits[key] ?? 0)")
}
if ms > 20 {
    fputs(String(format: "WALK_SLOW ms=%.2f\n", ms), stderr)
}
let required = ["SceneWindow", "ChatMessagesTableView", "WAMessageBubbleTableViewCell", "ChatBar_ComposerTextView"]
let missing = required.filter { (hits[$0] ?? 0) == 0 }
if !missing.isEmpty {
    fputs("MISSING \(missing.joined(separator: ","))\n", stderr)
    exit(4)
}
exit(0)
