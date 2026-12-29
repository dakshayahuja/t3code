import SwiftUI

@main
struct T3CodeWatchApp: App {
  @StateObject private var session = WatchSession()

  var body: some Scene {
    WindowGroup {
      NavigationStack {
        AgentListView(session: session)
      }
    }
  }
}
