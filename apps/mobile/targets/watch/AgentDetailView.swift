import SwiftUI

struct AgentDetailView: View {
  let agent: WatchAgent
  @ObservedObject var session: WatchSession
  @State private var showingReply = false

  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 8) {
        Text(agent.threadTitle)
          .font(.headline)
        Text(agent.projectTitle)
          .font(.caption)
          .foregroundStyle(.secondary)
        Text(agent.status)
          .foregroundStyle(phaseColor)
        if !agent.detail.isEmpty {
          Text(agent.detail)
            .font(.footnote)
        }
        if !session.reachable {
          Text("Open T3 Code on your iPhone.")
            .font(.footnote)
        }
        if let status = session.status {
          Text(status)
            .font(.footnote)
        }
        actionButtons
      }
      .frame(maxWidth: .infinity, alignment: .leading)
    }
    .navigationTitle(agent.projectTitle)
    .sheet(isPresented: $showingReply) {
      ReplyComposer { text in
        session.send(command: .reply, agent: agent, text: text)
      }
    }
  }

  @ViewBuilder
  private var actionButtons: some View {
    if agent.phase == .waitingForApproval {
      Button("Approve") {
        session.send(command: .approve, agent: agent)
      }
      .buttonStyle(.borderedProminent)
      .disabled(controlsDisabled)
      Button("Decline") {
        session.send(command: .decline, agent: agent)
      }
      .disabled(controlsDisabled)
    }
    if agent.phase == .waitingForInput || agent.phase == .running || agent.phase == .starting {
      Button("Reply") {
        showingReply = true
      }
      .disabled(controlsDisabled)
    }
    if agent.phase == .running || agent.phase == .starting {
      Button("Stop") {
        session.send(command: .stop, agent: agent)
      }
      .disabled(controlsDisabled)
    }
  }

  private var controlsDisabled: Bool {
    !session.reachable || session.busy
  }

  private var phaseColor: Color {
    let channels = watchPhaseColor(for: agent.phase)
    return Color(red: channels.red, green: channels.green, blue: channels.blue)
  }
}

private struct ReplyComposer: View {
  @Environment(\.dismiss) private var dismiss
  @State private var text = String()
  let onSend: (String) -> Void

  var body: some View {
    VStack {
      TextField("Reply", text: $text)
        .onSubmit(send)
      Button("Send", action: send)
        .buttonStyle(.borderedProminent)
        .disabled(trimmedText.isEmpty)
    }
  }

  private var trimmedText: String {
    text.trimmingCharacters(in: .whitespacesAndNewlines)
  }

  private func send() {
    guard !trimmedText.isEmpty else { return }
    onSend(trimmedText)
    dismiss()
  }
}
