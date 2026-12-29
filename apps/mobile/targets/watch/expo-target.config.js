const path = require("path");

/** @type {import("@bacons/apple-targets/app.plugin").ConfigFunction} */
module.exports = (config) => {
  const icon =
    typeof config.icon === "string"
      ? path.relative(__dirname, path.resolve(__dirname, "../..", config.icon))
      : undefined;
  return {
    type: "watch",
    name: "T3CodeWatch",
    displayName: config.name || "T3 Code",
    bundleIdentifier: ".watch",
    deploymentTarget: "11.0",
    frameworks: ["SwiftUI", "WatchConnectivity"],
    ...(icon ? { icon } : {}),
  };
};
