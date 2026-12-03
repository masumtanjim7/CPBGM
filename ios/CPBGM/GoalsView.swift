import SwiftUI

struct GoalsView: View {
    let goals: [Goal]
    let currency: Currency
    let save: ([Goal]) -> Bool

    @State private var editor: Goal?

    var body: some View {
        List {
            if goals.isEmpty {
                Text("Add a savings goal to track your progress.").foregroundStyle(.secondary)
            }
            ForEach(goals) { goal in
                Button {
                    editor = goal
                } label: {
                    VStack(alignment: .leading) {
                        Text(goal.name).font(.headline)
                        ProgressView(value: Double(min(goal.saved, goal.target)), total: Double(goal.target)) {
                            Text("Savings progress")
                        } currentValueLabel: {
                            Text("\(currency.format(goal.saved)) of \(currency.format(goal.target))")
                        }
                    }
                }
                .buttonStyle(.plain)
            }
            .onDelete { offsets in
                var updated = goals
                updated.remove(atOffsets: offsets)
                _ = save(updated)
            }
        }
        .navigationTitle("Savings Goals (\(currency.code))")
        .toolbar {
            Button("Add savings goal", systemImage: "plus") {
                editor = Goal(name: "", target: 0, saved: 0)
            }
        }
        .sheet(item: $editor) { goal in
            GoalEditor(goal: goal, currency: currency) { edited in
                var updated = goals
                if let index = updated.firstIndex(where: { $0.id == edited.id }) {
                    updated[index] = edited
                } else {
                    updated.append(edited)
                }
                return save(updated)
            }
        }
    }
}

private struct GoalEditor: View {
    @Environment(\.dismiss) private var dismiss
    @State private var name: String
    @State private var target: String
    @State private var saved: String
    let goal: Goal
    let currency: Currency
    let save: (Goal) -> Bool

    init(goal: Goal, currency: Currency, save: @escaping (Goal) -> Bool) {
        self.goal = goal
        self.currency = currency
        self.save = save
        _name = State(initialValue: goal.name)
        _target = State(initialValue: goal.target == 0 ? "" : currency.input(goal.target))
        _saved = State(initialValue: currency.input(goal.saved))
    }

    private var edited: Goal? {
        let title = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !title.isEmpty, let target = currency.minorUnits(target), target > 0,
              let saved = currency.minorUnits(saved) else { return nil }
        return Goal(id: goal.id, name: title, target: target, saved: saved)
    }

    var body: some View {
        NavigationStack {
            Form {
                TextField("Goal name", text: $name)
                TextField("Target in \(currency.code)", text: $target).keyboardType(.decimalPad)
                TextField("Saved in \(currency.code)", text: $saved).keyboardType(.decimalPad)
            }
            .navigationTitle(goal.target == 0 ? "New Goal" : "Edit Goal")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") {
                        if let edited, save(edited) { dismiss() }
                    }
                    .disabled(edited == nil)
                }
            }
        }
    }
}
