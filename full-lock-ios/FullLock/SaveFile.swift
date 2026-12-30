import Foundation
import Security

/// A second copy of what the game keeps in the web view's storage. If the system ever clears that storage, the garage comes back from here.
enum SaveFile {
    private static let keys = ["fulllock.v1", "fulllock.account"]
    private static let queue = DispatchQueue(label: "game.garage", qos: .utility)
    private static let folder: URL = {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("Garage", isDirectory: true)
        try? FileManager.default.createDirectory(at: base, withIntermediateDirectories: true)
        return base
    }()

    private static func file(_ key: String) -> URL { folder.appendingPathComponent(key + ".json") }

    static func keep(_ text: String, for key: String) {
        guard keys.contains(key) else { return }
        queue.async {
            if text.isEmpty { try? FileManager.default.removeItem(at: file(key)) } else { try? Data(text.utf8).write(to: file(key), options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication]) }
        }
    }

    /// Runs before the game does and only fills in what is missing.
    static func restoreScript() -> String {
        keys.compactMap { key -> String? in
            guard let data = try? Data(contentsOf: file(key)), !data.isEmpty, let text = String(data: data, encoding: .utf8), let encoded = try? JSONEncoder().encode([key, text]), let pair = String(data: encoded, encoding: .utf8) else { return nil }
            return "(function (p) { try { if (localStorage.getItem(p[0]) === null) localStorage.setItem(p[0], p[1]); } catch (e) {} })(\(pair));"
        }.joined(separator: "\n")
    }

    static func forget() {
        queue.sync { for key in keys { try? FileManager.default.removeItem(at: file(key)) } }
        Vault.set(nil)
    }
}

/// The long key to a player's account, in the keychain of this device. It is neither synced nor part of a backup for other devices.
enum Vault {
    private static let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "fulllock.account", kSecAttrAccount as String: "player"]

    static func get() -> String? {
        var item: CFTypeRef?
        let ask = query.merging([kSecReturnData as String: true, kSecMatchLimit as String: kSecMatchLimitOne]) { $1 }
        guard SecItemCopyMatching(ask as CFDictionary, &item) == errSecSuccess, let data = item as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    static func set(_ value: String?) {
        SecItemDelete(query as CFDictionary)
        guard let value, !value.isEmpty else { return }
        SecItemAdd(query.merging([kSecValueData as String: Data(value.utf8), kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]) { $1 } as CFDictionary, nil)
    }
}
