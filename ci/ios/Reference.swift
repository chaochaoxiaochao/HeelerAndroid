import XCTest

final class Reference: XCTestCase {
    let app = XCUIApplication(bundleIdentifier: "dev.bybee.heeler")
    var output: URL!

    func element(_ cn: String, _ en: String) -> XCUIElement {
        app.descendants(matching: .any).matching(
            NSPredicate(format: "label == %@ OR label == %@", cn, en)).firstMatch
    }

    @discardableResult
    func visit(_ el: XCUIElement, _ state: String) throws -> Bool {
        guard el.waitForExistence(timeout: 3), el.isHittable else {
            print("REF MISSING \(state)")
            return false
        }
        print("REF TAP \(state) \(el.label.prefix(64)) \(el.frame)")
        el.tap()
        try shot(state)
        return true
    }

    func shot(_ name: String) throws {
        Thread.sleep(forTimeInterval: 1)
        let tree = app.debugDescription
        try tree.write(to: output.appendingPathComponent(name + ".txt"), atomically: true, encoding: .utf8)
        try XCUIScreen.main.screenshot().pngRepresentation.write(to: output.appendingPathComponent(name + ".png"))
        print("REF SCREEN \(name) keyboards=\(app.keyboards.count) size=\(app.frame.size)")
    }

    func tab(_ cn: String, _ en: String, _ state: String, _ x: Double) throws {
        let target = app.tabBars.buttons.matching(NSPredicate(format:"label == %@ OR label == %@", cn, en)).firstMatch
        if try visit(target, state) { return }
        print("REF TAB BY POSITION \(state)")
        app.coordinate(withNormalizedOffset: CGVector(dx: x, dy: 0.942)).tap()
        try shot(state)
    }

    func back() {
        let back = app.navigationBars.buttons.firstMatch
        if back.exists && back.isHittable {
            back.tap()
        } else {
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.005, dy: 0.52))
                .press(forDuration: 0.1, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.86, dy: 0.52)))
        }
        Thread.sleep(forTimeInterval: 1)
    }

    func startDemo() {
        app.launchArguments = ["--demo-screenshots", "-AppleLanguages", "(zh-Hans)", "-AppleLocale", "zh_CN"]
        app.launch()
        _ = app.tabBars.firstMatch.waitForExistence(timeout: 8)
        Thread.sleep(forTimeInterval: 2)
    }

    func buttonStarting(_ prefix: String) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH[c] %@", prefix)).firstMatch
    }

    func customAppearance() throws {
        let increment = app.buttons["settings.chat.textSize-Increment"]
        guard increment.waitForExistence(timeout: 3), increment.isHittable else {
            try shot("20-missing-stepper")
            return
        }
        increment.tap()
        for (title, name, id) in [("深色模式", "Dracula", "20a-dark"), ("浅色模式", "Vesper", "20b-light")] {
            let slot = buttonStarting(title)
            guard slot.waitForExistence(timeout: 3), slot.isHittable else { break }
            slot.tap()
            let choice = buttonStarting(name)
            if choice.waitForExistence(timeout: 4) {
                if !choice.isHittable { app.swipeUp() }
                if choice.isHittable { choice.tap() }
            }
            try shot(id)
            back()
        }
        try shot("20-custom")
    }

    func compareUsage() throws {
        let scope = element("用量范围", "Usage scope")
        guard try visit(scope, "21-hosts") else { return }
        // Match menu entries by their leading text. The tiles in the report
        // start with a percentage, and must not be mistaken for menu items.
        func select(_ label: String, _ state: String) throws -> Bool {
            let matches = app.descendants(matching: .any).matching(
                NSPredicate(format: "label BEGINSWITH[c] %@", label))
            for row in matches.allElementsBoundByIndex where row.isHittable {
                if row.frame.midY < app.frame.height * 0.50 {
                    row.tap()
                    try shot(state)
                    return true
                }
            }
            return false
        }
        guard try select("Build Server", "22-single") else { return }
        if scope.waitForExistence(timeout: 3), scope.isHittable {
            scope.tap()
            Thread.sleep(forTimeInterval: 1)
            _ = try select("所有主机", "23-all")
        }
    }

    func testReference() throws {
        continueAfterFailure = true
        let folder = try XCTUnwrap(ProcessInfo.processInfo.environment["DRIVER_DIR"])
        output = URL(fileURLWithPath: folder)
        startDemo()
        let row = app.descendants(matching: .any).matching(
            NSPredicate(format: "label CONTAINS[c] 'ios-polish' OR label CONTAINS[c] 'Polish the Attach'")).firstMatch
        _ = row.waitForExistence(timeout: 7)
        try shot("01-agents")
        if try !visit(row, "02-agent") {
            print("REF ROW BY POSITION")
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.43, dy: 0.42)).tap()
            try shot("02-agent")
        }
        let hide = element("收起键盘","Dismiss keyboard")
        let keyboard = element("显示键盘","Show keyboard")
        let write = element("显示输入框","Show Composer")
        let direct = element("隐藏输入框","Hide Composer")
        if direct.exists { try visit(direct, "02b-to-direct") }
        if hide.exists { try visit(hide, "03-direct") }
        else { try shot("03-direct") }
        if keyboard.exists { try visit(keyboard, "04-keyboard") }
        else if hide.exists { try shot("04-keyboard") }
        if try visit(element("显示工具键盘","Show tools keyboard"), "16-keypad") {
            try visit(element("快捷短语","Snippets"), "17-snippets")
            try visit(element("技能","Skills"), "18-skills")
            try visit(element("控制键","Control Keys"), "16b-controls")
            try visit(element("显示 iOS 键盘","Show iOS keyboard"), "04b-system")
        }
        if try visit(write, "05-draft") {
            if app.keyboards.count > 0 {
                app.typeText("test123")
                try shot("06-text")
            }
            try visit(hide, "07-dismiss")
        }
        if try visit(element("显示对话","Show Chat"), "08-chat") {
            try visit(element("显示 Agent 终端","Show Agent Terminal"), "09-return")
        }
        // A fresh launch keeps the tab sequence independent of the Agent's navigation stack.
        startDemo()
        try tab("终端", "Terminals", "10-terminals", 0.35)
        try tab("用量", "Usage", "11-usage", 0.5)
        try tab("主机", "Hosts", "12-hosts", 0.66)
        let host = app.descendants(matching: .any).matching(NSPredicate(format:"label CONTAINS[c] 'Studio Mac'")).firstMatch
        if try visit(host, "19-host-detail") { back() }
        if !app.tabBars.firstMatch.exists { startDemo() }
        try tab("设置", "Settings", "13-settings", 0.82)
        if try visit(element("外观","Appearance"), "14-appearance") { back() }
        if try visit(element("Agent 列表字段", "Agent List Fields"), "15-fields") { back() }
        if try visit(element("外观","Appearance"), "20-initial") {
            try customAppearance()
            back()
        }
        try tab("用量", "Usage", "21-initial", 0.5)
        try compareUsage()
    }
}
