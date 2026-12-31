import UIKit
#if canImport(DeclaredAgeRange)
import DeclaredAgeRange
#endif

/// In regions where the law asks for it, the App Store tells which age group a player belongs to. Everywhere else the game asks by itself.
enum AgeCheck {
    @MainActor
    static func ask(in controller: UIViewController) async -> [String: Int]? {
        #if canImport(DeclaredAgeRange)
        if #available(iOS 26.2, *) {
            do {
                guard try await AgeRangeService.shared.isEligibleForAgeFeatures else { return nil }
                let answer = try await AgeRangeService.shared.requestAgeRange(ageGates: 13, 16, 18, in: controller)
                guard case let .sharing(range) = answer else { return nil }
                guard let lowest = range.lowerBound else { return ["min": 0, "max": 12] }
                return range.upperBound.map { ["min": lowest, "max": $0] } ?? ["min": lowest]
            } catch {
                return nil
            }
        }
        #endif
        return nil
    }
}
