import SwiftUI

struct AgentListView: View {
  @ObservedObject var session: WatchSession

  var body: some View {
    Group {
      if session.agents.isEmpty {
        Text("No agents running. Open T3 Code on your iPhone.")
          .multilineTextAlignment(.center)
      } else {
        List(session.agents) { agent in
          NavigationLink(value: agent.id) {
            AgentRow(agent: agent)
          }
        }
        .navigationDestination(for: String.self) { agentId in
          if let agent = session.agents.first(where: { $0.id == agentId }) {
            AgentDetailView(agent: agent, session: session)
          } else {
            Text("That agent finished.")
          }
        }
      }
    }
    .navigationTitle("T3 Code")
    .onAppear {
      session.refresh()
    }
  }
}

private struct AgentRow: View {
  let agent: WatchAgent

  var body: some View {
    HStack(spacing: 8) {
      Circle()
        .fill(phaseColor)
        .frame(width: 8, height: 8)
      VStack(alignment: .leading, spacing: 2) {
        Text(agent.threadTitle)
          .lineLimit(1)
        Text(agent.status)
          .font(.caption2)
          .foregroundStyle(phaseColor)
          .lineLimit(1)
      }
    }
  }

  private var phaseColor: Color {
    let channels = watchPhaseColor(for: agent.phase)
    return Color(red: channels.red, green: channels.green, blue: channels.blue)
  }
}

#Preview {
  NavigationStack {
    AgentListView(session: .preview)
  }
}
