import Foundation

enum EntryKind: String, Codable, CaseIterable, Identifiable {
    case expense = "Expense"
    case income = "Income"

    var id: Self { self }
}

enum SpendingCategory: String, Codable, CaseIterable, Identifiable {
    case food = "Food", travel = "Travel", rent = "Rent", shopping = "Shopping"
    case bills = "Bills", health = "Health", education = "Education", other = "Other"

    var id: Self { self }
}

struct Entry: Codable, Identifiable {
    var id = UUID()
    var date: Date
    var kind: EntryKind
    var category: SpendingCategory
    var amount: Int64
    var note: String
}

struct Goal: Codable, Identifiable {
    var id = UUID()
    var name: String
    var target: Int64
    var saved: Int64
}

struct Ledger: Codable {
    var entries: [Entry] = []
    var budgets: [String: Int64] = [:]
    var goals: [Goal] = []

    static func monthKey(_ date: Date) -> String {
        let parts = Calendar(identifier: .gregorian).dateComponents([.year, .month], from: date)
        return "\(parts.year ?? 0)-\(parts.month ?? 0)"
    }
}

struct Currency {
    // ISO 4217 List One, SIX, 2026-09-17. Codes with no defined minor unit are omitted.
    private static let codesByFractionDigits: [(Int, String)] = [
        (0, """
        BIF CLP DJF GNF ISK JPY KMF KRW PYG RWF UGX UYI VND VUV XAF XOF XPF
        """),
        (2, """
        AED AFN ALL AMD AOA ARS AUD AWG AZN BAM BBD BDT BMD BND BOB BOV BRL BSD BTN BWP
        BYN BZD CAD CDF CHE CHF CHW CNY COP COU CRC CUP CVE CZK DKK DOP DZD EGP ERN ETB
        EUR FJD FKP GBP GEL GHS GIP GMD GTQ GYD HKD HNL HTG HUF IDR ILS INR IRR JMD KES
        KGS KHR KPW KYD KZT LAK LBP LKR LRD LSL MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR
        MWK MXN MXV MYR MZN NAD NGN NIO NOK NPR NZD PAB PEN PGK PHP PKR PLN QAR RON RSD
        RUB SAR SBD SCR SDG SEK SGD SHP SLE SOS SRD SSP STN SVC SYP SZL THB TJS TMT TOP
        TRY TTD TWD TZS UAH USD USN UYU UZS VED VES WST XAD XCD XCG YER ZAR ZMW ZWG
        """),
        (3, """
        BHD IQD JOD KWD LYD OMR TND
        """),
        (4, """
        CLF UYW
        """),
    ]
    private static let fractionDigitsByCode = Dictionary(uniqueKeysWithValues:
        codesByFractionDigits.flatMap { digits, codes in
            codes.split(whereSeparator: { $0.isWhitespace }).map { (String($0), digits) }
        }
    )

    static let codes = fractionDigitsByCode.keys.sorted()

    static func preferredCode(for locale: Locale = .current) -> String {
        if let code = locale.currency?.identifier, fractionDigitsByCode[code] != nil { return code }
        return "USD"
    }

    let code: String
    var locale: Locale = .current

    var name: String { locale.localizedString(forCurrencyCode: code) ?? code }

    private var fractionDigits: Int { Self.fractionDigitsByCode[code] ?? 2 }

    private var scale: Int64 {
        (0..<fractionDigits).reduce(Int64(1)) { scale, _ in scale * 10 }
    }

    func minorUnits(_ input: String) -> Int64? {
        let separator = locale.decimalSeparator ?? "."
        let value = input.trimmingCharacters(in: .whitespacesAndNewlines)
        let parts = value.components(separatedBy: separator)
        guard (1...2).contains(parts.count),
              (1...9).contains(parts[0].count),
              let whole = digits(parts[0]) else { return nil }
        if parts.count == 1 { return whole * scale }
        let fraction = parts[1]
        guard !fraction.isEmpty, fraction.count <= fractionDigits,
              let fractionalValue = digits(fraction) else { return nil }
        let padding = (fraction.count..<fractionDigits).reduce(Int64(1)) { scale, _ in scale * 10 }
        return whole * scale + fractionalValue * padding
    }

    private func digits(_ value: String) -> Int64? {
        var number: Int64 = 0
        for character in value {
            guard character.unicodeScalars.count == 1,
                  character.unicodeScalars.first?.properties.numericType == .decimal,
                  let digit = character.wholeNumberValue else { return nil }
            number = number * 10 + Int64(digit)
        }
        return number
    }

    func format(_ amount: Int64) -> String {
        (Decimal(amount) / Decimal(scale)).formatted(
            .currency(code: code).precision(.fractionLength(fractionDigits)).locale(locale)
        )
    }

    func input(_ amount: Int64) -> String {
        (Decimal(amount) / Decimal(scale)).formatted(
            .number.grouping(.never).precision(.fractionLength(fractionDigits)).locale(locale)
        )
    }
}

struct LedgerBook: Codable {
    var selectedCode = Currency.preferredCode()
    var ledgers: [String: Ledger] = [:]

    var selectedLedger: Ledger { ledgers[selectedCode] ?? Ledger() }
}

struct LedgerFile {
    let url: URL

    init() throws {
        let parent = try FileManager.default.url(for: .applicationSupportDirectory,
                                                 in: .userDomainMask, appropriateFor: nil, create: true)
        var directory = parent.appendingPathComponent("CPBGM", isDirectory: true)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        var preferences = URLResourceValues()
        preferences.isExcludedFromBackup = true
        try directory.setResourceValues(preferences)
        url = directory.appendingPathComponent("ledger.json")
    }

    func load() throws -> LedgerBook {
        do {
            return try Self.decode(Data(contentsOf: url))
        } catch let error as CocoaError where error.code == .fileReadNoSuchFile {
            return LedgerBook()
        }
    }

    static func decode(_ data: Data) throws -> LedgerBook {
        let decoder = JSONDecoder()
        do {
            return try decoder.decode(LedgerBook.self, from: data)
        } catch DecodingError.keyNotFound(let key, _) where key.stringValue == "selectedCode" {
            let ledger = try decoder.decode(Ledger.self, from: data)
            // Earlier builds stored INR amounts in paise.
            return LedgerBook(selectedCode: "INR", ledgers: ["INR": ledger])
        }
    }

    func save(_ ledger: LedgerBook) throws {
        try JSONEncoder().encode(ledger).write(to: url, options: [.atomic, .completeFileProtection])
    }

    func erase() throws {
        do {
            try FileManager.default.removeItem(at: url)
        } catch let error as CocoaError where error.code == .fileNoSuchFile {
            // An empty ledger has no file to remove.
        }
    }
}
