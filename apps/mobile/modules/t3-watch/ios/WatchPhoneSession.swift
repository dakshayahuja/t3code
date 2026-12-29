import Foundation
import WatchConnectivity

private struct PendingWatchReply {
  let reply: ([String: Any]) -> Void
  let timeout: DispatchWorkItem
}

final class WatchPhoneSession: NSObject {
  static let shared = WatchPhoneSession()

  private weak var module: T3WatchModule?
  private var latestPayload = #"{"version":1,"kind":"snapshot","updatedAt":"","agents":[]}"#
  private var pending: [String: PendingWatchReply] = [:]
  private var didActivate = false

  func bind(_ module: T3WatchModule) {
    DispatchQueue.main.async {
      self.module = module
      guard WCSession.isSupported() else { return }
      let session = WCSession.default
      session.delegate = self
      guard !self.didActivate else { return }
      self.didActivate = true
      session.activate()
    }
  }

  func publishFromAnyQueue(json: String) {
    DispatchQueue.main.async {
      self.publish(json: json)
    }
  }

  func completeFromAnyQueue(id: String, ok: Bool, message: String) {
    DispatchQueue.main.async {
      self.finish(id: id, ok: ok, message: message)
    }
  }

  private func publish(json: String) {
    latestPayload = json
    guard WCSession.isSupported() else { return }
    let session = WCSession.default
    guard session.activationState == .activated else { return }
    do {
      try session.updateApplicationContext(["payload": json])
    } catch {
      // The next snapshot replaces a context that was too large or not ready.
    }
    guard session.isReachable else { return }
    session.sendMessage(["payload": json], replyHandler: nil, errorHandler: { _ in })
  }

  private func handle(message: [String: Any], replyHandler: @escaping ([String: Any]) -> Void) {
    let kind = message["kind"] as? String
    if kind == "refresh" {
      replyHandler(["ok": true, "message": "Updated.", "payload": latestPayload])
      module?.sendEvent("refresh", [:])
      return
    }
    guard kind == "action", let id = message["id"] as? String, let payload = jsonString(from: message) else {
      replyHandler(["ok": false, "message": "That action was not understood."])
      return
    }
    let timeout = DispatchWorkItem { [weak self] in
      self?.finish(id: id, ok: false, message: "The iPhone app did not answer.")
    }
    pending[id] = PendingWatchReply(reply: replyHandler, timeout: timeout)
    DispatchQueue.main.asyncAfter(deadline: .now() + 8, execute: timeout)
    module?.sendEvent("action", ["id": id, "payload": payload])
  }

  private func finish(id: String, ok: Bool, message: String) {
    guard let pendingReply = pending.removeValue(forKey: id) else { return }
    pendingReply.timeout.cancel()
    pendingReply.reply(["ok": ok, "message": message])
  }

  private func jsonString(from message: [String: Any]) -> String? {
    guard JSONSerialization.isValidJSONObject(message),
          let data = try? JSONSerialization.data(withJSONObject: message),
          let text = String(data: data, encoding: .utf8) else {
      return nil
    }
    return text
  }
}

extension WatchPhoneSession: WCSessionDelegate {
  func session(
    _ session: WCSession,
    activationDidCompleteWith activationState: WCSessionActivationState,
    error: Error?
  ) {
    DispatchQueue.main.async {
      if error != nil {
        self.didActivate = false
      } else if activationState == .activated {
        // Snapshots published before activation were only cached.
        self.publish(json: self.latestPayload)
      }
    }
  }

  func sessionWatchStateDidChange(_ session: WCSession) {
    DispatchQueue.main.async {
      // Installing the watch app or re-pairing needs a fresh application context.
      self.publish(json: self.latestPayload)
    }
  }

  func sessionDidBecomeInactive(_ session: WCSession) {
    // iOS requires this callback. The watch keeps its last snapshot until the session reactivates.
    _ = session
  }

  func sessionDidDeactivate(_ session: WCSession) {
    DispatchQueue.main.async {
      self.didActivate = true
      session.activate()
    }
  }

  func session(
    _ session: WCSession,
    didReceiveMessage message: [String: Any],
    replyHandler: @escaping ([String: Any]) -> Void
  ) {
    DispatchQueue.main.async {
      self.handle(message: message, replyHandler: replyHandler)
    }
  }
}
