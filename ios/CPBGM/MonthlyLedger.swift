import SwiftUI

struct MonthlyLedger: View {
    let ledger: Ledger
    let currency: Currency
    let save: (Ledger) -> Bool

    @State private var month = Date()
    @State private var editor: Entry?
    @State private var budget = ""
    @State private var showsBudget = false

    private var entries: [Entry] {
        let key = Ledger.monthKey(month)
        return ledger.entries.filter { Ledger.monthKey($0.date) == key }
            .sorted { $0.date > $1.date }
    }

    private var budgetKey: String { Ledger.monthKey(month) }

    var body: some View {
        let visibleEntries = entries
        let income = total(.income, entries: visibleEntries)
        let expenses = total(.expense, entries: visibleEntries)
        List {
            Section {
                HStack {
                    monthButton(-1, label: "Previous month", symbol: "chevron.left")
                    Spacer()
                    Text(month.formatted(.dateTime.month(.wide).year().locale(Locale(identifier: "en")))).font(.headline)
                    Spacer()
                    monthButton(1, label: "Next month", symbol: "chevron.right")
                }
                LabeledContent("Income", value: currency.format(income))
                LabeledContent("Expenses", value: currency.format(expenses))
                LabeledContent("Balance", value: currency.format(income - expenses))
            } header: {
                Text(currency.code)
            }
            Section("Monthly budget") {
                if let limit = ledger.budgets[budgetKey] {
                    LabeledContent("Budget", value: currency.format(limit))
                    LabeledContent(expenses > limit ? "Over budget" : "Remaining",
                                   value: currency.format(abs(limit - expenses)))
                }
                Button(ledger.budgets[budgetKey] == nil ? "Set Budget" : "Edit Budget") {
                    budget = ledger.budgets[budgetKey].map(currency.input) ?? ""
                    showsBudget = true
                }
            }
            Section("Transactions") {
                if visibleEntries.isEmpty {
                    Text("No transactions this month.").foregroundStyle(.secondary)
                }
                ForEach(visibleEntries) { entry in
                    Button {
                        editor = entry
                    } label: {
                        VStack(alignment: .leading) {
                            LabeledContent(entry.kind == .income ? entry.kind.rawValue : entry.category.rawValue,
                                           value: currency.format(entry.amount))
                            Text(entry.date.formatted(.dateTime.day().month(.abbreviated).year().locale(Locale(identifier: "en"))))
                                .font(.subheadline)
                                .foregroundStyle(.secondary)
                            if !entry.note.isEmpty { Text(entry.note) }
                        }
                    }
                    .buttonStyle(.plain)
                }
                .onDelete { offsets in
                    let ids = Set(offsets.map { visibleEntries[$0].id })
                    var updated = ledger
                    updated.entries.removeAll { ids.contains($0.id) }
                    _ = save(updated)
                }
            }
        }
        .navigationTitle("CPBGM")
        .toolbar {
            Button("Add transaction", systemImage: "plus") {
                editor = Entry(date: month, kind: .expense, category: .food, amount: 0, note: "")
            }
        }
        .sheet(item: $editor) { entry in
            EntryEditor(entry: entry, currency: currency) { edited in
                var updated = ledger
                if let index = updated.entries.firstIndex(where: { $0.id == edited.id }) {
                    updated.entries[index] = edited
                } else {
                    updated.entries.append(edited)
                }
                return save(updated)
            }
        }
        .alert("Monthly budget", isPresented: $showsBudget) {
            TextField("Amount in \(currency.code)", text: $budget).keyboardType(.decimalPad)
            Button("Save") {
                guard let amount = currency.minorUnits(budget), amount > 0 else { return }
                var updated = ledger
                updated.budgets[budgetKey] = amount
                _ = save(updated)
            }
            .disabled((currency.minorUnits(budget) ?? 0) <= 0)
            if ledger.budgets[budgetKey] != nil {
                Button("Remove Budget", role: .destructive) {
                    var updated = ledger
                    updated.budgets.removeValue(forKey: budgetKey)
                    _ = save(updated)
                }
            }
            Button("Cancel", role: .cancel) {}
        }
    }

    private func monthButton(_ offset: Int, label: String, symbol: String) -> some View {
        Button {
            let calendar = Calendar(identifier: .gregorian)
            guard let start = calendar.dateInterval(of: .month, for: month)?.start,
                  let next = calendar.date(byAdding: .month, value: offset, to: start) else { return }
            month = next
        } label: {
            Image(systemName: symbol).frame(minWidth: 44, minHeight: 44)
        }
        .buttonStyle(.borderless)
        .accessibilityLabel(Text(label))
    }

    private func total(_ kind: EntryKind, entries: [Entry]) -> Int64 {
        entries.lazy.filter { $0.kind == kind }.reduce(0) { $0 + $1.amount }
    }
}

private struct EntryEditor: View {
    @Environment(\.dismiss) private var dismiss
    @State private var entry: Entry
    @State private var amount: String
    let currency: Currency
    let save: (Entry) -> Bool

    init(entry: Entry, currency: Currency, save: @escaping (Entry) -> Bool) {
        _entry = State(initialValue: entry)
        _amount = State(initialValue: entry.amount == 0 ? "" : currency.input(entry.amount))
        self.currency = currency
        self.save = save
    }

    var body: some View {
        NavigationStack {
            Form {
                Picker("Type", selection: $entry.kind) {
                    ForEach(EntryKind.allCases) { Text($0.rawValue).tag($0) }
                }
                if entry.kind == .expense {
                    Picker("Category", selection: $entry.category) {
                        ForEach(SpendingCategory.allCases) { Text($0.rawValue).tag($0) }
                    }
                }
                TextField("Amount in \(currency.code)", text: $amount).keyboardType(.decimalPad)
                DatePicker("Date", selection: $entry.date, displayedComponents: .date)
                TextField("Note (optional)", text: $entry.note)
            }
            .navigationTitle(entry.amount == 0 ? "New Transaction" : "Edit Transaction")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") {
                        guard let value = currency.minorUnits(amount), value > 0 else { return }
                        var updated = entry
                        updated.amount = value
                        if save(updated) { dismiss() }
                    }
                    .disabled((currency.minorUnits(amount) ?? 0) <= 0)
                }
            }
        }
    }
}
