import ExpoModulesCore

@ExpoModule("T3Watch")
public final class T3WatchModule: Module {
  public func definition() -> ModuleDefinition {
    Name("T3Watch")
    Events("action", "refresh")

    OnCreate {
      WatchPhoneSession.shared.bind(self)
    }

    Function("start") {
      WatchPhoneSession.shared.bind(self)
    }

    Function("publishSnapshot") { (json: String) in
      WatchPhoneSession.shared.publishFromAnyQueue(json: json)
    }

    Function("completeAction") { (id: String, ok: Bool, message: String) in
      WatchPhoneSession.shared.completeFromAnyQueue(id: id, ok: ok, message: message)
    }
  }
}
