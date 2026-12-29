# Apple Watch companion development

> **Abandoned on December 30, 2026.** This branch is an archive and nobody is working on it.
>
> - The simulator build works. The app was never run on a physical iPhone and Apple Watch, so live sync and watch actions are unproven.
> - Upstream closed two similar pull requests (#26701, #48703) because the watch app had no maintainer approval.
> - Upstream plans to replace `apps/mobile` with `apps/mobile-nitro`, so the phone bridge would need porting.
>
> The status and next steps below are kept as they stood on October 28.

Grok, Codex, and Claude worked on this in sequence on October 27–28, 2026. Read **Status** and **Next session** first. Everything after **Reference** is background and a dated log.

## Status (end of October 28)

| Area                                                               | State                                | Evidence                                                                                                                                             |
| ------------------------------------------------------------------ | ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Watch SwiftUI app (list, detail, Approve / Decline / Reply / Stop) | Built                                | Watch target compiles for the simulator, and the sample-data UI test passed (`Passed-UI-Test.xcresult`)                                              |
| Phone bridge (Expo module + TS protocol/actions)                   | Built                                | 4 protocol unit tests pass, and mobile typecheck passes                                                                                              |
| Full iPhone app with embedded watch app                            | Built                                | `BUILD SUCCEEDED` on the iOS simulator. Not rebuilt since the native fix below                                                                       |
| Real companion launches on the paired watch simulator              | Passed                               | `Companion-Launch-Test.xcresult`                                                                                                                     |
| Phone connects to the isolated T3 server                           | Passed                               | The environment `server` appeared in the app                                                                                                         |
| Live phone → watch sync                                            | **Can't be tested in the simulator** | iOS 27.0/27.1 simulator runtimes lack the `appconduitd` daemon, so the phone never sees the watch app as installed (see the Oct 28 root-cause entry) |
| Watch actions reach the server                                     | **Not tested**                       | Needs physical devices                                                                                                                               |
| Personal Team build includes the watch app                         | Config verified                      | `expo config` resolves with `@bacons/apple-targets`. No device build yet                                                                             |

Uncommitted changes since the last full build:

- `apps/mobile/modules/t3-watch/ios/WatchPhoneSession.swift`: re-publishes the cached snapshot after activation and on `sessionWatchStateDidChange`.
- `apps/mobile/app.config.ts`: Personal Team builds now keep the watch target.
- `apps/mobile/README.md`: describes the above.

Nothing is running. The simulators, server, and Metro were stopped on October 28. Nothing is committed or pushed. The branch is `watchos-companion`.

## Next session: physical-device test

Devices: an iPhone 14 Pro on iOS 27.0.1, paired with an Apple Watch Series 11 on watchOS 27.0. Mac: Xcode 27.1 (`27A9275`).

### A. User steps (Claude cannot do these)

1. Xcode → Settings → Accounts → add an Apple ID. This creates a free Personal Team. As of Oct 28, `security find-identity -v -p codesigning` shows 0 identities.
2. Connect the iPhone by USB, unlock it, and tap **Trust**.
3. On the iPhone: Settings → Privacy & Security → **Developer Mode** → on, then restart.
4. On the Watch: keep it on its charger and unlocked, near the phone. Once Xcode has seen the iPhone, turn on Developer Mode in the Watch's Settings → Privacy & Security.
5. Decide the bundle ID. The default plan uses `com.dakshay.t3code.dev`, which makes the watch app `com.dakshay.t3code.dev.watch`.

Free Personal Team limits: apps stop opening after 7 days and need reinstalling, at most 3 free-signed apps per device (the phone and watch apps count separately), and push notifications and Sign in with Apple are off.

### B. Preflight (Claude)

```bash
xcrun devicectl list devices            # expect iPhone 14 Pro and Apple Watch as "available"
security find-identity -v -p codesigning # expect an "Apple Development" identity
ipconfig getifaddr en0                   # Mac LAN IP, needed by the phone to reach the server
```

The phone and the Mac must be on the same Wi-Fi.

### C. Build and install

The native fingerprint changed, so a full rebuild is required. From `apps/mobile`:

```bash
T3CODE_IOS_PERSONAL_TEAM=1 \
T3CODE_IOS_PERSONAL_TEAM_BUNDLE_ID=com.dakshay.t3code.dev \
vp run ios:dev -- --device <iphone-udid>   # UDID from `xcrun devicectl list devices`
```

If Xcode reports a signing error: open `apps/mobile/ios/*.xcworkspace`, pick your Personal Team under Signing & Capabilities for **both** the phone target and `T3CodeWatch`, and rebuild. `app.config.ts` hard-codes `appleTeamId: "ARK85ZXQ4Z"` (T3 Tools), which a Personal Team cannot use. If prebuild keeps putting it back, add a Personal Team override for `appleTeamId`, not a manual project edit.

After installing, confirm the watch app is present: on the iPhone, open the Watch app → T3 Code → Install if needed.

### D. Server and pairing

From the repository root, bind to the LAN so the phone can reach it:

```bash
T3CODE_DEV_SEED=0 vp run dev:server -- --host 0.0.0.0 --port 13773 \
  --home-dir /Users/dakshayahuja/Desktop/t3code/.t3/watch-integration
```

Then pair with `.agents/skills/test-t3-mobile/scripts/pair-client.sh 13773 <base-dir> http://<mac-lan-ip>:13773 ...`. Never record the credential. The disposable project is `/Users/dakshayahuja/Desktop/t3code-watch-verification/test-project`.

Metro for the dev client: `vp run dev:client` in `apps/mobile`. It runs with `--lan`, so the phone reaches it over Wi-Fi.

### E. Test checklist

Keep the iPhone app open in the foreground unless a step says otherwise. Record the result of each step in the log below.

1. [ ] The watch app opens and shows "No agents running…" while no agent is active.
2. [ ] Start a thread that asks a free-text question → it appears on the watch as **Needs a reply** within a few seconds.
3. [ ] **Reply** by dictation or scribble → the answer arrives in the thread on the phone, and the watch shows the phone's result message.
4. [ ] Start a thread that triggers a command approval → the watch shows **Needs approval** at the top of the list.
5. [ ] **Approve** → the agent continues. Repeat with a new approval and **Decline** → the agent stops that action.
6. [ ] A running thread shows **Working**. **Stop** → it stops on the phone.
7. [ ] Background the phone app, then act from the watch → expect "Open T3 Code on your iPhone." or "The iPhone app did not answer." (8 s timeout), with no crash.
8. [ ] Kill the server, then act from the watch → the failed-command message appears on the watch.
9. [ ] Relaunch the watch app with the phone app already open → the list fills right away (checks the activation re-publish fix).

If the list stays empty, capture both sides:
`log stream --predicate 'subsystem == "com.apple.wcd"'` through Console.app with the device selected. Look for `appInstalled`, `reachable`, and `WatchAppNotInstalled`.

### F. Before publishing

1. Run the changed-file checks: `vp run lint:mobile`, the protocol tests, and typecheck.
2. Review the full diff.
3. Commit on `watchos-companion` only after the user approves. Don't push or open a PR without asking.

## Reference

### Repository and saved work

The local repository is [t3code](/Users/dakshayahuja/Desktop/t3code). The active branch is `watchos-companion`. The starting commit is `4914cdd98f3d15ab2ddef34f0af70d3d68a2d8e5`.

The upstream remote is `https://github.com/pingdotgg/t3code.git`. No GitHub fork or pull request exists from this work. The implementation remains uncommitted. Moving the repository preserved tracked changes, untracked files, dependencies, and Git history.

The old scratch location is a symbolic link to the Desktop repository. A symbolic link points another path to the same files. This link preserves existing references from this T3 session and older test projects.

The separate [verification folder](/Users/dakshayahuja/Desktop/t3code-watch-verification) contains the XcodeGen project definition, preview host, UI test, and development log. XcodeGen creates an Xcode project from that definition. This folder also contains [the passing result bundle](/Users/dakshayahuja/Desktop/t3code-watch-verification/Passed-UI-Test.xcresult). Open the result bundle with Xcode to inspect the test report.

### Current implementation

The watch app uses SwiftUI. The existing iPhone app remains an Expo and React Native app. The watch uses WatchConnectivity to exchange messages with the iPhone. WatchConnectivity is Apple's communication service between a paired phone and watch.

The phone owns the server connection and authorization. The watch does not sign in or open a server connection. Actions require the iPhone app to be reachable. The phone publishes a snapshot, which is a small copy of current agent state.

The watch lists up to eight agents. It puts approval requests first and also shows active, waiting, and failed work. An agent detail page presents actions for its current state. Available actions include Approve, Decline, Reply, and Stop. The reply field uses the input methods that watchOS provides.

The phone bridge parses each action, applies the phone connection's permissions, and calls existing mobile commands. The native bridge returns a result or a timeout message. This behavior exists in source but does not yet have a complete paired-device test.

### Main source files

| Area                | Files                                                                                                  | Purpose                                                                                          |
| ------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| Watch interface     | [Watch sources](/Users/dakshayahuja/Desktop/t3code/apps/mobile/targets/watch)                          | App entry point, agent list, agent details, reply field, models, and WatchConnectivity session.  |
| Phone native module | [T3Watch module](/Users/dakshayahuja/Desktop/t3code/apps/mobile/modules/t3-watch)                      | Connects Swift WatchConnectivity callbacks to Expo events.                                       |
| Phone protocol      | [watchProtocol.ts](/Users/dakshayahuja/Desktop/t3code/apps/mobile/src/features/watch/watchProtocol.ts) | Builds snapshots and parses watch actions.                                                       |
| Phone actions       | [watchActions.ts](/Users/dakshayahuja/Desktop/t3code/apps/mobile/src/features/watch/watchActions.ts)   | Sends approval, decline, reply, and stop commands through existing mobile services.              |
| Phone subscriptions | [watchBridge.ts](/Users/dakshayahuja/Desktop/t3code/apps/mobile/src/features/watch/watchBridge.ts)     | Publishes state changes and handles native events.                                               |
| App integration     | [App.tsx](/Users/dakshayahuja/Desktop/t3code/apps/mobile/src/App.tsx)                                  | Installs the bridge when the app starts.                                                         |
| Target generation   | [app.config.ts](/Users/dakshayahuja/Desktop/t3code/apps/mobile/app.config.ts)                          | Adds the watch target through `@bacons/apple-targets`.                                           |
| Dependency changes  | [package.json](/Users/dakshayahuja/Desktop/t3code/apps/mobile/package.json)                            | Adds the target plugin and local native module dependency. The repository lockfile also changed. |
| Native lint         | [.swiftlint.yml](/Users/dakshayahuja/Desktop/t3code/apps/mobile/.swiftlint.yml)                        | Includes the new watch sources.                                                                  |
| Mobile instructions | [README.md](/Users/dakshayahuja/Desktop/t3code/apps/mobile/README.md)                                  | Describes the watch companion and Personal Team behavior.                                        |

### Installation and troubleshooting record

The initial machine had Command Line Tools but no full Xcode installation. Earlier `mas` installation attempts downloaded Xcode but failed before installation finished. Later logs showed a root-owned App Store cache folder and permission errors from `storedownloadd`.

Codex started a direct download from the Apple CDN URL recorded in the App Store logs. The user then started the download in the App Store. Codex stopped the duplicate download through its captured terminal session. The incomplete direct-download file remains at `/tmp/Xcode-27.1.pkg`. Do not use that partial file as an installer.

The user's App Store attempt used a different cache folder and installed Xcode successfully. The installed version is Xcode 27.1, build `27A9275`. The initial simulator build found a missing CoreSimulator framework. Xcode's first-launch installation added the required system components.

The earlier installation script resumed after Xcode appeared and downloaded the watchOS runtime. The installed runtime is watchOS 27.0, build `24R362`. Its runtime identifier is `com.apple.CoreSimulator.SimRuntime.watchOS-27-0`.

An initial `sudo -n xcode-select --switch` attempt failed because authentication was required. Later, `xcode-select -p` returned `/Applications/Xcode.app/Contents/Developer`. The global tool selection is now correct. No further switch command is required in the current state.

The computer-control tool failed to connect during App Store inspection. A later Device Hub attempt timed out. These tool errors did not prevent command-line builds or the Xcode UI test.

### Test evidence and limits

| Test                            | Result                                | What it establishes                                                                                |
| ------------------------------- | ------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Watch protocol unit tests       | Four passed                           | Snapshot selection, status mapping, and action parsing behave as asserted by the tests.            |
| Mobile TypeScript               | Passed                                | The mobile package typecheck accepts the implementation.                                           |
| Watch app simulator build       | Passed                                | The production watch Swift sources compile for the simulator SDK.                                  |
| Preview and UI-test build       | Passed                                | The isolated preview target and its UI test compile.                                               |
| Simulator UI test               | One passed, zero failed, zero skipped | The sample agent appears, navigation opens its details, and Approve and Decline buttons exist.     |
| Complete iPhone workspace build | Passed                                | The Expo-generated development iPhone app builds with the watch target and native bridge included. |

The UI test ran on Apple Watch Series 12 (46mm), watchOS 27.0. Its simulator identifier is `2861FE1C-2836-4006-B2A6-DA0285BF2BBB`. Xcode reported no runtime warnings in the passing result summary.

The first UI run failed during installation. The isolated preview target lacked `WKWatchOnly = YES`. Codex added this key only to the temporary preview target, regenerated the project, and reran the test successfully.

The preview target uses sample data and disables real watch actions. The test does not prove approval delivery, decline delivery, stop delivery, dictated replies, or state updates through a paired iPhone. The complete generated iPhone workspace now builds successfully. Its paired communication remains untested. No app was installed on a physical Apple Watch.

The root-level test invocation failed because unrelated web dependencies were missing. Running the focused tests from the mobile package passed. No repository-wide test suite ran.

### Repeat the completed tests

Run the following commands on this Mac. The repository includes a local Vite+ executable, so a global `vp` command is unnecessary. The paths below use the Desktop checkout.

Run the protocol tests and mobile typecheck:

```bash
cd /Users/dakshayahuja/Desktop/t3code/apps/mobile
../../node_modules/.bin/vp test run src/features/watch/watchProtocol.test.ts --project unit
../../node_modules/.bin/vp run typecheck
```

Regenerate the isolated Xcode project after changes to its definition:

```bash
/opt/homebrew/bin/xcodegen generate --spec /Users/dakshayahuja/Desktop/t3code-watch-verification/project.yml
```

Compile the actual watch target:

```bash
env DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer xcodebuild \
  -project /Users/dakshayahuja/Desktop/t3code-watch-verification/T3CodeWatch.xcodeproj \
  -scheme T3CodeWatch \
  -sdk watchsimulator \
  -configuration Debug \
  -derivedDataPath /tmp/t3-watch-build \
  CODE_SIGNING_ALLOWED=NO build -quiet
```

Run the sample-data UI test. Each run needs a new result path because Xcode refuses to overwrite an existing result bundle.

```bash
env DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer xcodebuild \
  -project /Users/dakshayahuja/Desktop/t3code-watch-verification/T3CodeWatch.xcodeproj \
  -scheme T3CodeWatchPreview \
  -destination 'platform=watchOS Simulator,id=2861FE1C-2836-4006-B2A6-DA0285BF2BBB' \
  -derivedDataPath /tmp/t3-watch-build \
  -resultBundlePath /tmp/t3-watch-ui-results-next \
  CODE_SIGNING_ALLOWED=NO test -quiet
```

Read the saved successful result summary:

```bash
env DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer xcrun xcresulttool get test-results summary \
  --path /Users/dakshayahuja/Desktop/t3code-watch-verification/Passed-UI-Test.xcresult
```

### Remaining work (superseded — see "Next session" at the top)

1. Use the completed iPhone build after an authorized simulator model is available.
2. Pair an iPhone simulator with a watch simulator for communication tests.
3. Connect the iPhone app to a test T3 Code server.
4. Test live state updates and every watch action against that server.
5. Test unreachable-phone behavior and failed commands.
6. Test the complete app on a physical paired iPhone and Apple Watch.
7. Run the required changed-file checks before publishing.
8. Review the final changes before any commit, push, fork publication, or pull request.

The current Expo configuration skips the watch target for Personal Team builds. Use the normal team configuration to test the embedded target. Review signing, bundle identifiers, and capabilities before a physical-device build. The standalone preview test does not exercise signing or companion embedding.

### Desktop relocation record

Codex moved the full repository to the Desktop at the user's request. Codex preserved a symbolic link at the original scratch path. Codex copied the test project and passing result bundle into the separate Desktop verification folder.

Codex updated the verification folder's `watch` link to the Desktop source directory and regenerated its Xcode project. The separate verification artifacts are outside the Git repository. This handoff document is inside the repository because the user explicitly requested local documentation.

After relocation, Codex compiled the actual watch target from the Desktop verification project successfully. Codex also read the copied result bundle successfully. It still reports one passed UI test and zero failures. `git diff --check` passed, and the branch remains `watchos-companion`.

Future work must append a dated entry with the action, command, result, and remaining blocker. Update this document when a test changes the current status. Do not record passwords, tokens, pairing URLs, or other secrets.

## Development log

Dated entries, oldest first. Append new entries at the end.

### October 28: paired simulator integration

The user authorized the full iPhone and watch simulator test. Codex loaded the repository's `test-t3-mobile` skill. The initial inventory found only the watchOS runtime, no iPhone simulator devices, no generated iOS project, and no CocoaPods executable.

Started `xcodebuild -downloadPlatform iOS` to install the iOS 27.1 simulator runtime. Started `brew install cocoapods` for the native dependency manager. Started Expo iOS prebuild with `APP_VARIANT=development`, `EXPO_NO_GIT_STATUS=1`, and `--no-install` to inspect the generated companion target before compilation.

These setup steps are in progress. The complete paired-device integration remains untested. No live T3 data or server was changed.

Expo prebuild generated `T3CodeWatch`, its Embed Watch Content phase, and the development companion identifier `com.t3tools.t3code.dev`. The initial icon generation failed because the plugin joined an absolute icon path onto the target directory. Codex changed the target configuration to supply a relative icon path. Repeated prebuild completed without that warning.

CocoaPods 1.17.0_1 installed successfully through Homebrew. `pod install --silent` then stopped because `react-native-enriched-markdown` lacked its native RaTeX assets. The installed JavaScript dependencies did not include all required native setup artifacts. Started the repository's prescribed `vp install` before retrying CocoaPods.

`vp install` completed successfully and restored the native grammar and RaTeX assets. CocoaPods installation is now retrying. Started the isolated development server with `T3CODE_DEV_SEED=0`, `--no-seed`, and the explicit home `/Users/dakshayahuja/Desktop/t3code/.t3/watch-integration`. The server listens on port `13773`, and the web development port is `5733`. Pairing credentials are intentionally excluded from this record.

The CocoaPods retry completed successfully. It emitted module-setting warnings for the existing widget and phone targets. Those warnings are not a successful build result. The native Device Hub control tool connected successfully during this continuation. The iOS runtime download reached 86 percent while dependencies finished.

iOS 27.1 installed but offers only the iPhone Duo model. The shared Device tools do not expose that model. Xcode continued with an iOS 27.0 runtime download for standard iPhone simulators. No incompatible simulator was created.

Started `vp run mobile:install ios --prepare` with the repository executable on `PATH` and `T3_NATIVE_CLIENT_CACHE=off`. This prepares the native client without requiring a device. Shared-cache reads and uploads are disabled for this run. The build helper owns the generated native build and its local artifact.

The helper regenerated the development iOS project, installed its pods, and started the full `T3CodeDev` workspace build for `generic/platform=iOS Simulator`. The dependency graph includes `T3Watch` and the embedded watch application. Build output is still in progress, so this is not yet an integrated build success.

The iOS 27.0 runtime download reached 99.5 percent. Native compilation progressed through the phone application's React Native dependencies. The isolated test server remains running for the connection test. No paired action result exists yet.

Both iOS runtime installations completed. Standard iPhone devices appeared in Xcode's inventory, but the shared Device tool initially listed only iPhone Duo. The tool then opened iPhone Duo successfully. This corrects the earlier provisional conclusion that Duo was unavailable to the tool. The simulator ID is `7C72C288-0FCE-4C40-80B2-9418FE0AB29E`.

Started the returned `agent-device snapshot -i` command with the exact device, configuration, and session flags to initialize its automation runner. The full phone build continues separately. Metro was briefly started on port 8089, then stopped so the native client installation can finish before Metro starts for testing.

The first snapshot reported `SESSION_NOT_FOUND` because no app session was open. Opened `com.apple.Preferences` with the returned device flags. The Apple runner built successfully, and a later snapshot returned the Settings interface. Device control now works. No iPhone account sign-in or settings changes occurred.

The native Device Hub pairing window later returned `noWindowsAvailable` and then `timeoutReached`. Pairing remains pending. The automated phone build continues through Expo and authentication UI dependencies without a reported compiler failure so far.

The full native build completed successfully: `BUILD SUCCEEDED`. The helper reported `Client ready for ios (build)`. This is the first successful integrated phone build with the embedded watch target. Started the same helper again with the open Duo simulator ID to install the locally cached client. The paired action tests still remain pending.

The helper installed the client on Duo from the local cache in ten seconds. The user then requested iPhone 18 and clarified that this means the standard model, not Pro. Codex closed and shut down Duo. No application integration test ran on Duo. Codex is checking Xcode's exact model inventory before continuing. Do not substitute Duo, Pro, Pro Max, or a renamed older device for standard iPhone 18.

The read-only model inventory command `xcrun simctl list devicetypes` lists `iPhone 18 Pro` and `iPhone 18 Pro Max`, but no standard `iPhone 18`. This is the current blocker. No replacement model is authorized. The full integrated build succeeded, but live phone-to-watch tests did not run. Stopped the temporary server after identifying this blocker. Metro is stopped, and Duo is shut down.

To resume, this Mac needs an Apple-provided simulator definition for standard iPhone 18, or the user must select another supported model. Keep the successful native build in the local artifact cache. Do not claim that the paired actions passed based on the build or the sample-data UI test.

### October 28: iPhone 18 Pro authorized

The user authorized iPhone 18 Pro. The default Pro device existed in `simctl` but was absent from both Device Hub's sidebar and T3's Device tool. Codex opened Device Hub, selected Add Device, selected iPhone, changed the runtime to iOS 27.0, and created an actual iPhone 18 Pro simulator.

The new device appears in the shared Device inventory with ID `ADFACA66-57D0-41F9-90DA-BF9C71320C0A`. The UI tool returned `noWindowsAvailable` after Create, but the subsequent inventory confirms successful creation and boot. This resolves discovery for the requested model. Duo remains shut down.

Opened the Pro with `device_open` and used its returned launcher and target flags. The native client helper installed the cached development app successfully in 51 seconds. Restarted the isolated server with the same explicit home and port 13773. Started Metro on port 8089 after native installation completed. Opened the development-client URL on the Pro.

Device Hub and Xcode window inspection still intermittently return `timeoutReached`. Pairing is not complete. The exact device selection is now correct, and no further Duo testing is authorized or running.

Metro failed before startup because the license generator found missing notices in four transitive build-tool packages: `@bacons/xcode`, `@expo/plist`, `@react-native/normalize-colors`, and `eastasianwidth`. Codex traced these packages to `@bacons/apple-targets`. The plugin only generates native projects and is not imported by the running app. Moved it from runtime dependencies to development dependencies and updated the lockfile. This corrects package classification instead of fabricating missing notices or bypassing the generator.

The first development-client deep link required a system confirmation. Accepted that Open prompt through `agent-device alert accept`. The phone app's server connection is still untested because Metro did not start successfully yet.

After the dependency classification fix, the native-client helper reports the existing Pro installation as compatible with the unchanged native fingerprint. Metro then started successfully on port 8089. Reopened the app's development-client URL on the Pro. The automation runner is building for this simulator. The first shared screenshot request failed, so no app screen result is claimed yet.

The Pro automation runner completed and returned the real Chats interface. All four watch protocol tests passed again after the package classification change. Logs confirmed that WatchConnectivity initialized, but the phone had no paired watch at that point.

Resetting the native UI tool session restored Device Hub's controls. Selected Done in the inspector, selected Pair Apple Watch on the Pro, and selected Apple Watch Series 12 (46mm). `xcrun simctl list pairs` now reports an active pair with the authorized Pro and watch. The watch is still stopped until the next launch.

Ran the repository's mobile pairing helper against port 13773 and the explicit isolated home. It minted a fresh credential and opened the app's existing Add Environment route without printing the credential. The phone-to-server connection result is still being inspected.

The app now shows the isolated environment named `server` in its project chooser. This confirms the phone connected. Created a disposable Git folder at `/Users/dakshayahuja/Desktop/t3code-watch-verification/test-project` for subsequent integration work.

Updated the separate verification project's real companion target to use the development phone and watch bundle identifiers. Added a separate `CompanionUITests` target for actual-session launch testing. The sample preview target remains separate. Started an Xcode UI test on the paired watch. This first companion test only asserts that the empty-state interface launches. It does not assert message delivery or action execution.

The real-companion launch test passed: one test, zero failures, zero skipped, and no reported runtime warnings. Saved its result as `Companion-Launch-Test.xcresult` in the Desktop verification folder. Xcode stopped the watch at test teardown, so the pair is disconnected after the run. This test proves companion installation and launch, not watch action delivery.

Added the disposable project through the phone's existing Local folder flow. Opened a new thread using the app's default provider and model. Submitted a short integration prompt that requests one free-text question and prohibits file edits, commands, and external service access. This is test work in the isolated environment. It is not a change to the watch feature or the live T3 environment.

The phone created `Apple Watch Integration Test` and displayed the requested free-text question. Added an actual-companion UI test that waits for that thread and requires an enabled Reply button. Its first run failed. The saved result is `Live-Thread-Sync-Test.xcresult`.

Source inspection found that the watch's first refresh can occur before session activation. Neither the activation callback nor the reachability callback requested another refresh. Added refresh calls after successful activation and when reachability becomes true. The same failing integration test is running again. This is a candidate fix until the result confirms live synchronization.

The failure attachments identify a rewritten Xcode UI-test app bundle, rather than only the production companion identifier. This is a separate test-harness issue. Changed the live test to use `XCUIApplication(bundleIdentifier: "com.t3tools.t3code.dev.watch")` explicitly and to stop on the first failed assertion.

The activation rerun stalled in Xcode test cleanup and did not produce a reliable pass. Interrupted it, then terminated only the xcodebuild process whose PID appeared in that test session's own output. A subsequent run targets the exact real watch bundle and limits test execution to 60 seconds. No watch message-delivery result is established yet.

### October 28: live sync root cause (Claude continuation)

Claude resumed after the Codex usage limit. The pair `7881D179` was active and connected. The isolated server on port 13773 and Metro on port 8089 were still running. The phone showed `Apple Watch Integration Test` waiting for a free-text answer.

Captured `com.apple.wcd` logs from both simulators while launching the real watch app. The watch activated, became reachable, and sent its `refresh` messages with `kNoErr`. The phone received them and sent replies. The watch never logged a received response. Phone logs reported `appInstalled: NO` and `updateApplicationContext ... failed due to WCErrorCodeWatchAppNotInstalled`.

Reinstalling the phone app, installing the exact embedded `Watch/T3CodeWatch.app`, and rebooting both simulators did not change this. Phone `wcd` logs show the cause: `fetchInstalledApplicationsForPairedDevice due to NSXPCConnectionInvalid`. The lookup of `com.apple.appconduitd.device-connection` fails with `xpc_error=[3: No such process]`, and the log ends with `initial set up failed`.

Inspection of both installed iOS simulator runtimes (27.0 build 24A434 and 27.1 build 24A94425) found `AppConduit.framework` but no `appconduitd` launch daemon. On this Xcode 27.1 installation, the phone simulator cannot learn that a watch app is installed. Phone-to-watch replies and application context therefore cannot be verified in the simulator. This is an environment limit. It is not evidence that the app code works or fails.

Code fix from the same review: the phone's `WatchPhoneSession` cached snapshots published before WCSession activation but never sent them afterward. It also ignored `sessionWatchStateDidChange`. Both callbacks now publish `latestPayload`. Verified with `swiftc -typecheck` against the iOS simulator SDK, using a stub for the Expo module type, and with `git diff --check`. The full phone build was not rerun after this change.

Remaining: test on a physical paired iPhone and Apple Watch, or on a future simulator runtime that ships `appconduitd`. The phone app must be rebuilt first because the native fingerprint changed.

### October 28: physical-device preparation

Stopped the isolated server (13773), Metro (8089), the automation runner, and both simulators at the user's request.

The user wants to test on an iPhone 14 Pro (iOS 27.0.1) paired with an Apple Watch Series 11 (watchOS 27.0). `xcrun devicectl list devices` shows no physical devices yet. `security find-identity -v -p codesigning` reports 0 valid identities. The config hard-codes T3 Tools' team `ARK85ZXQ4Z`, so this user must use the Personal Team build.

Personal Team builds previously skipped `@bacons/apple-targets`, which dropped the watch app. The watch target has no App Group, push, or Sign in with Apple entitlement, so it is now included in Personal Team builds. Widgets and share-extension display tweaks stay excluded. Verified by resolving `expo config --type prebuild` with `T3CODE_IOS_PERSONAL_TEAM=1` and `T3CODE_IOS_PERSONAL_TEAM_BUNDLE_ID=com.dakshay.t3code.dev`: only `@bacons/apple-targets` remains among the target plugins. The mobile typecheck passed. The README now describes this.

Blocked on user steps: sign in to Xcode with an Apple ID, connect and trust the iPhone, and enable Developer Mode on the iPhone and the Watch.
