import Combine
import Foundation
import WatchConnectivity

final class WatchSession: NSObject, ObservableObject {
  @Published var agents: [WatchAgent] = []
  @Published var status: String?
  @Published var reachable = false
  @Published var busy = false

  private let activatesSession: Bool

  override init() {
    activatesSession = true
    super.init()
    activate()
  }

  init(previewAgents: [WatchAgent]) {
    activatesSession = false
    agents = previewAgents
    reachable = true
    super.init()
  }

  static let preview = WatchSession(previewAgents: [
    WatchAgent(
      id: "env:ask",
      environmentId: "env",
      threadId: "ask",
      projectTitle: "App",
      threadTitle: "Ship the watch list",
      phase: .waitingForApproval,
      status: "Needs approval",
      detail: "main",
      updatedAt: "2026-10-28T00:00:00.000Z"
    ),
  ])

  func refresh() {
    guard activatesSession else { return }
    let session = WCSession.default
    guard session.activationState == .activated else {
      status = "Open T3 Code on your iPhone."
      return
    }
    reachable = session.isReachable
    apply(dictionary: session.receivedApplicationContext)
    guard session.isReachable else {
      status = "Open T3 Code on your iPhone."
      return
    }
    session.sendMessage(
      ["version": 1, "kind": "refresh"],
      replyHandler: { [weak self] reply in
        DispatchQueue.main.async {
          if let payload = reply["payload"] as? String {
            self?.apply(json: payload)
          }
        }
      },
      errorHandler: { [weak self] error in
        DispatchQueue.main.async {
          self?.status = error.localizedDescription
        }
      }
    )
  }

  func send(command: WatchCommand, agent: WatchAgent, text: String = String()) {
    guard activatesSession else { return }
    let session = WCSession.default
    guard session.activationState == .activated, session.isReachable else {
      reachable = false
      status = "Open T3 Code on your iPhone."
      return
    }
    busy = true
    status = nil
    let payload: [String: Any] = [
      "version": 1,
      "kind": "action",
      "id": UUID().uuidString,
      "action": command.rawValue,
      "environmentId": agent.environmentId,
      "threadId": agent.threadId,
      "text": text,
    ]
    session.sendMessage(
      payload,
      replyHandler: { [weak self] reply in
        DispatchQueue.main.async {
          self?.busy = false
          self?.status = reply["message"] as? String
        }
      },
      errorHandler: { [weak self] error in
        DispatchQueue.main.async {
          self?.busy = false
          self?.status = error.localizedDescription
        }
      }
    )
  }

  private func activate() {
    guard WCSession.isSupported() else { return }
    let session = WCSession.default
    session.delegate = self
    session.activate()
  }

  private func apply(dictionary: [String: Any]) {
    guard let payload = dictionary["payload"] as? String else { return }
    apply(json: payload)
  }

  private func apply(json: String) {
    guard let data = json.data(using: .utf8) else { return }
    do {
      let snapshot = try JSONDecoder().decode(WatchSnapshot.self, from: data)
      guard snapshot.version == 1, snapshot.kind == "snapshot" else { return }
      agents = snapshot.agents
      status = nil
    } catch {
      status = "The agent list could not be read."
    }
  }
}

extension WatchSession: WCSessionDelegate {
  func session(
    _ session: WCSession,
    activationDidCompleteWith activationState: WCSessionActivationState,
    error: Error?
  ) {
    DispatchQueue.main.async {
      self.reachable = session.isReachable
      self.apply(dictionary: session.receivedApplicationContext)
      if let error {
        self.status = error.localizedDescription
      } else if activationState == .activated {
        self.refresh()
      }
    }
  }

  func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
    DispatchQueue.main.async {
      self.apply(dictionary: applicationContext)
    }
  }

  func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
    DispatchQueue.main.async {
      self.reachable = session.isReachable
      self.apply(dictionary: message)
    }
  }

  func session(
    _ session: WCSession,
    didReceiveMessage message: [String: Any],
    replyHandler: @escaping ([String: Any]) -> Void
  ) {
    DispatchQueue.main.async {
      self.reachable = session.isReachable
      self.apply(dictionary: message)
      replyHandler(["ok": true])
    }
  }

  func sessionReachabilityDidChange(_ session: WCSession) {
    let isReachable = session.isReachable
    DispatchQueue.main.async {
      self.reachable = isReachable
      if isReachable {
        self.refresh()
      }
    }
  }
}
