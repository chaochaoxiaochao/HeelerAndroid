import XCTest

final class Reference: XCTestCase {
    let app = XCUIApplication(bundleIdentifier: "dev.bybee.heeler")
    var output: URL!

    func button(_ cn: String, _ en: String) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label == %@ OR label == %@", cn, en)).firstMatch
    }

    @discardableResult
    func visit(_ el: XCUIElement, _ state: String) throws -> Bool {
        guard el.waitForExistence(timeout: 4), el.isHittable else {
            print("REF MISSING \(state)")
            return false
        }
        print("REF TAP \(state) \(el.label.prefix(64)) \(el.frame)")
        el.tap()
        try shot(state)
        return true
    }

    func shot(_ name: String) throws {
        Thread.sleep(forTimeInterval: 0.85)
        let tree = app.debugDescription
        try tree.write(to: output.appendingPathComponent(name + ".txt"), atomically: true, encoding: .utf8)
        try XCUIScreen.main.screenshot().pngRepresentation.write(to: output.appendingPathComponent(name + ".png"))
        let keys = app.keyboards.count
        let actions = app.buttons.allElementsBoundByIndex.filter { !$0.label.isEmpty }.prefix(22).map {
            String($0.label.prefix(23)) + " " + NSStringFromCGRect($0.frame)
        }
        print("REF SCREEN \(name) keyboards=\(keys) size=\(app.frame.size) actions=\(actions)")
    }

    func tab(_ cn: String, _ en: String) -> XCUIElement {
        app.tabBars.buttons.matching(NSPredicate(format:"label == %@ OR label == %@", cn, en)).firstMatch
    }

    func testReference() throws {
        let folder = try XCTUnwrap(ProcessInfo.processInfo.environment["DRIVER_DIR"])
        output = URL(fileURLWithPath: folder)
        app.activate()
        let row = app.descendants(matching: .any).matching(
            NSPredicate(format: "label CONTAINS[c] 'ios-polish' OR label CONTAINS[c] 'Polish the Attach'")).firstMatch
        _ = row.waitForExistence(timeout: 15)
        try shot("01-agents")
        if try visit(row, "02-agent") {
            if try visit(button("隐藏输入框","Hide Composer"), "03-direct") {
                try visit(button("显示键盘","Show keyboard"), "04-keyboard")
                if try visit(button("显示输入框","Show Composer"), "05-draft") {
                    if app.keyboards.count > 0 {
                        app.typeText("test123")
                        try shot("06-text")
                    }
                    try visit(button("收起键盘","Dismiss keyboard"), "07-dismiss")
                }
            }
            if try visit(button("显示对话","Show Chat"), "08-chat") {
                try visit(button("显示 Agent 终端","Show Agent Terminal"), "09-return")
            }
            let back = app.navigationBars.buttons.firstMatch
            if back.exists && back.isHittable && !app.tabBars.firstMatch.exists {
                back.tap()
            }
            if !app.tabBars.firstMatch.waitForExistence(timeout: 2) {
                app.swipeRight()
            }
        }
        try visit(tab("终端", "Terminals"), "10-terminals")
        try visit(tab("用量", "Usage"), "11-usage")
        try visit(tab("主机", "Hosts"), "12-hosts")
        if try visit(tab("设置", "Settings"), "13-settings") {
            if try visit(button("外观","Appearance"), "14-appearance") {
                app.navigationBars.buttons.firstMatch.tap()
            }
            try visit(button("Agent 列表字段", "Agent List Fields"), "15-fields")
        }
    }
}
