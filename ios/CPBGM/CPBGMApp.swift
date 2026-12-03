import SwiftUI

@main
struct CPBGMApp: App {
    var body: some Scene {
        WindowGroup {
            LedgerRoot()
                .environment(\.locale, Locale(identifier: "en"))
        }
    }
}

private struct LedgerRoot: View {
    @State private var book: LedgerBook?
    @State private var storage: LedgerFile?
    @State private var errorMessage: String?
    @State private var confirmErase = false
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        Group {
            if let book {
                let currency = Currency(code: book.selectedCode)
                let ledger = book.selectedLedger
                TabView {
                    NavigationStack {
                        MonthlyLedger(ledger: ledger, currency: currency) { updated in
                            save(updated, in: currency.code)
                        }
                        .id(currency.code)
                    }
                    .tabItem { Label("Ledger", systemImage: "list.bullet.rectangle") }

                    NavigationStack {
                        GoalsView(goals: ledger.goals, currency: currency) { goals in
                            var updated = ledger
                            updated.goals = goals
                            return save(updated, in: currency.code)
                        }
                        .id(currency.code)
                    }
                    .tabItem { Label("Goals", systemImage: "target") }

                    NavigationStack {
                        Form {
                            Section {
                                NavigationLink {
                                    CurrencyPicker(selectedCode: currency.code, select: select)
                                } label: {
                                    LabeledContent("Currency", value: currency.code)
                                }
                            } footer: {
                                Text("Each currency has its own entries, budget, and goals.")
                            }
                            Section("Privacy") {
                                NavigationLink("Privacy Policy") {
                                    List {
                                        Text("CPBGM stores entries, notes, budgets, and savings goals on this device. Ledger data is excluded from device backups.")
                                        Text("CPBGM has no account or analytics. It does not collect or share your ledger data.")
                                        Text("To remove your ledger, use Erase ledger data in Settings or remove the app.")
                                        Text("For privacy questions, use the developer contact details on the CPBGM App Store listing.")
                                    }
                                    .navigationTitle("Privacy Policy")
                                }
                            }
                            Button("Erase ledger data", role: .destructive) { confirmErase = true }
                        }
                        .navigationTitle("Settings")
                    }
                    .tabItem { Label("Settings", systemImage: "gearshape") }
                }
            } else {
                ContentUnavailableView {
                    Label("Ledger unavailable", systemImage: "lock")
                } description: {
                    Text("Unlock your device and try opening the ledger again.")
                } actions: {
                    Button("Try Again", action: load)
                }
            }
        }
        .task { load() }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active && book == nil { load() }
        }
        .alert("Unable to update ledger", isPresented: Binding(
            get: { errorMessage != nil },
            set: { if !$0 { errorMessage = nil } }
        )) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(errorMessage ?? "")
        }
        .confirmationDialog("Erase all entries, budgets, and goals in every currency?", isPresented: $confirmErase, titleVisibility: .visible) {
            Button("Erase ledger data", role: .destructive, action: erase)
        }
    }

    private func load() {
        do {
            let file = try LedgerFile()
            book = try file.load()
            storage = file
        } catch {
            book = nil
        }
    }

    private func select(_ code: String) -> Bool {
        guard var updated = book else { return false }
        guard updated.selectedCode != code else { return true }
        updated.selectedCode = code
        return persist(updated)
    }

    private func save(_ ledger: Ledger, in code: String) -> Bool {
        guard var updated = book, updated.selectedCode == code else { return false }
        updated.ledgers[code] = ledger
        return persist(updated)
    }

    private func persist(_ updated: LedgerBook) -> Bool {
        guard let storage else { return false }
        do {
            try storage.save(updated)
            book = updated
            return true
        } catch {
            errorMessage = "Your changes could not be saved. Try again while your device is unlocked."
            return false
        }
    }

    private func erase() {
        do {
            try storage?.erase()
            book = LedgerBook()
        } catch {
            errorMessage = "Your ledger could not be erased. Try again while your device is unlocked."
        }
    }
}

private struct CurrencyPicker: View {
    let selectedCode: String
    let select: (String) -> Bool

    @Environment(\.dismiss) private var dismiss
    @Environment(\.locale) private var locale
    @State private var query = ""

    var body: some View {
        let search = query.trimmingCharacters(in: .whitespacesAndNewlines)
        let matches = Currency.codes.map { Currency(code: $0, locale: locale) }.filter {
            search.isEmpty || $0.code.localizedCaseInsensitiveContains(search)
                || $0.name.localizedStandardContains(search)
        }
        List(matches, id: \.code) { currency in
            Button {
                if select(currency.code) { dismiss() }
            } label: {
                HStack {
                    VStack(alignment: .leading) {
                        Text(currency.code).font(.headline)
                        Text(currency.name).foregroundStyle(.secondary)
                    }
                    Spacer()
                    if currency.code == selectedCode {
                        Image(systemName: "checkmark")
                            .accessibilityLabel("Selected")
                    }
                }
            }
        }
        .overlay {
            if matches.isEmpty { ContentUnavailableView.search(text: search) }
        }
        .navigationTitle("Currency")
        .searchable(text: $query, prompt: "Currency name or code")
    }
}
