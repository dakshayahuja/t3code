import Foundation

enum WatchPhase: String, Codable, Hashable {
  case starting
  case running
  case waitingForApproval = "waiting_for_approval"
  case waitingForInput = "waiting_for_input"
  case failed
  case completed
}

enum WatchCommand: String {
  case approve
  case decline
  case stop
  case reply
}

struct WatchAgent: Identifiable, Codable, Hashable {
  let id: String
  let environmentId: String
  let threadId: String
  let projectTitle: String
  let threadTitle: String
  let phase: WatchPhase
  let status: String
  let detail: String
  let updatedAt: String
}

struct WatchSnapshot: Decodable {
  let version: Int
  let kind: String
  let agents: [WatchAgent]
}

func watchPhaseColor(for phase: WatchPhase) -> (red: Double, green: Double, blue: Double) {
  switch phase {
  case .waitingForApproval:
    return (0.99, 0.83, 0.30)
  case .waitingForInput:
    return (0.65, 0.71, 0.99)
  case .failed:
    return (0.99, 0.65, 0.65)
  case .completed:
    return (0.43, 0.91, 0.72)
  case .starting, .running:
    return (0.49, 0.83, 0.99)
  }
}
