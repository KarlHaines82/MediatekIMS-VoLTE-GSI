"use strict";

/*
 * MediaTek IMS Dashboard
 *
 * Uses the KernelSU-compatible native JavaScript bridge directly.
 * All commands are fixed, read-only commands. No user input is passed
 * to the shell.
 */

const $ = (id) => document.getElementById(id);

const refreshButton = $("refresh");

const STATUS_FIELDS = {
  ims: {
    // Exact boolean-style fields seen in some Android diagnostic dumps.
    fields: [
      "mIsImsRegistered",
      "isImsRegistered",
      "imsRegistered"
    ],
    yes: "Registered",
    no: "Not registered"
  },

  volte: {
    fields: [
      "mIsVolteAvailable",
      "isVolteAvailable",
      "volteAvailable"
    ],
    yes: "Available",
    no: "Not available"
  },

  vowifi: {
    fields: [
      "mIsVowifiAvailable",
      "isVowifiAvailable",
      "vowifiAvailable",
      "mIsWifiCallingAvailable",
      "isWifiCallingAvailable"
    ],
    yes: "Available",
    no: "Not available"
  }
};

/*
 * The async native bridge invokes a named function on window with
 * (errno, stdout, stderr), matching the KernelSU bridge convention.
 */
function runCommand(command) {
  return new Promise((resolve, reject) => {
    if (!window.ksu || typeof window.ksu.exec !== "function") {
      reject(new Error("KernelSU-compatible bridge unavailable"));
      return;
    }

    const callbackName =
      "__imsDashboard_" +
      Date.now() +
      "_" +
      Math.random().toString(36).slice(2);

    let settled = false;

    const timeout = setTimeout(() => {
      if (settled) return;

      settled = true;
      delete window[callbackName];
      reject(new Error("Diagnostic command timed out"));
    }, 20000);

    window[callbackName] = (errno, stdout, stderr) => {
      if (settled) return;

      settled = true;
      clearTimeout(timeout);
      delete window[callbackName];

      resolve({
        errno: Number(errno),
        stdout: String(stdout || ""),
        stderr: String(stderr || "")
      });
    };

    try {
      window.ksu.exec(command, "{}", callbackName);
    } catch (error) {
      if (settled) return;

      settled = true;
      clearTimeout(timeout);
      delete window[callbackName];
      reject(error);
    }
  });
}

function setText(id, value) {
  $(id).textContent = value;
}

function setStatus(key, kind, value, badgeText) {
  setText(`${key}-value`, value);

  const badge = $(`${key}-badge`);
  badge.className = `badge ${kind}`;
  badge.textContent = badgeText;
}

function setAllUnknown(message = "Unavailable") {
  for (const key of Object.keys(STATUS_FIELDS)) {
    setStatus(key, "unknown", message, "UNKNOWN");
  }
}

function setAllChecking() {
  for (const key of Object.keys(STATUS_FIELDS)) {
    setStatus(key, "unknown", "Checking…", "CHECKING");
  }
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/*
 * Only accept explicit true/false values from known field names.
 * Conflicting values may represent multiple SIMs or different
 * diagnostic sections, so never reduce them to a single yes/no.
 */
function readBooleanStatus(dump, fieldNames) {
  const names = fieldNames.map(escapeRegExp).join("|");

  const expression = new RegExp(
    "(?:^|[^a-zA-Z0-9_])(?:" +
      names +
      ")\\s*[:=]\\s*(true|false)\\b",
    "gim"
  );

  const matches = new Set();
  let match;

  while ((match = expression.exec(dump)) !== null) {
    matches.add(match[1].toLowerCase() === "true");
  }

  if (matches.size === 0) return "unknown";
  if (matches.size > 1) return "mixed";

  return matches.has(true) ? "yes" : "no";
}

function renderServiceStatus(key, dump) {
  const definition = STATUS_FIELDS[key];
  const state = readBooleanStatus(dump, definition.fields);

  if (state === "yes") {
    setStatus(key, "good", definition.yes, "REPORTED");
  } else if (state === "no") {
    setStatus(key, "off", definition.no, "REPORTED");
  } else if (state === "mixed") {
    setStatus(key, "unknown", "Mixed reports", "MIXED");
  } else {
    setStatus(key, "unknown", "Unavailable", "UNKNOWN");
  }
}

function readModuleVersion() {
  try {
    if (!window.ksu || typeof window.ksu.moduleInfo !== "function") {
      return "Unavailable";
    }

    const raw = window.ksu.moduleInfo();
    const info = typeof raw === "string" ? JSON.parse(raw) : raw;

    if (!info || typeof info !== "object") {
      return "Unavailable";
    }

    return String(info.version || info.versionName || "Unavailable");
  } catch {
    return "Unavailable";
  }
}

function parseProperties(output) {
  const result = {};

  for (const line of output.split(/\r?\n/)) {
    const separator = line.indexOf("=");

    if (separator === -1) continue;

    const key = line.slice(0, separator).trim();
    const value = line.slice(separator + 1).trim();

    if (key && value) {
      result[key] = value;
    }
  }

  return result;
}

async function refresh() {
  refreshButton.disabled = true;
  refreshButton.classList.add("loading");

  setAllChecking();
  setText("diagnostics", "Checking…");
  setText("environment", "Checking environment");
  setText("updated", "Refreshing…");
  setText("module-version", readModuleVersion());

  if (!window.ksu || typeof window.ksu.exec !== "function") {
    setAllUnknown();
    setText("environment", "Bridge unavailable");
    setText("diagnostics", "Not accessible");
    setText("updated", "Open in a compatible manager");
    refreshButton.disabled = false;
    refreshButton.classList.remove("loading");
    return;
  }

  setText("environment", "Native bridge connected");

  /*
   * The properties are non-sensitive device/version labels.
   * Diagnostic dumps stay on the device and are not displayed or sent
   * anywhere. We inspect only the known boolean fields listed above.
   */
  const propertiesCommand = [
    "printf 'manufacturer='",
    "getprop ro.product.manufacturer",
    "printf 'model='",
    "getprop ro.product.model",
    "printf 'android='",
    "getprop ro.build.version.release"
  ].join("; ");

  const diagnosticsCommand = [
    "dumpsys ims 2>/dev/null",
    "dumpsys telephony.registry 2>/dev/null",
    "dumpsys telephony 2>/dev/null"
  ].join("; ");

  try {
    const [propertiesResult, diagnosticsResult] = await Promise.all([
      runCommand(propertiesCommand),
      runCommand(diagnosticsCommand)
    ]);

    const properties = parseProperties(propertiesResult.stdout);

    const deviceName = [
      properties.manufacturer,
      properties.model
    ].filter(Boolean).join(" ");

    setText("device", deviceName || "Unavailable");
    setText("android", properties.android || "Unavailable");

    const dump = diagnosticsResult.stdout;

    if (!dump.trim()) {
      setAllUnknown();
      setText("diagnostics", "No output available");
    } else {
      for (const key of Object.keys(STATUS_FIELDS)) {
        renderServiceStatus(key, dump);
      }

      setText("diagnostics", "Snapshot collected");
    }

    setText(
      "updated",
      "Updated " +
        new Date().toLocaleTimeString([], {
          hour: "numeric",
          minute: "2-digit"
        })
    );
  } catch (error) {
    setAllUnknown();
    setText("diagnostics", "Could not collect");
    setText("updated", "Refresh failed");
    setText("environment", "Bridge error");
  } finally {
    refreshButton.disabled = false;
    refreshButton.classList.remove("loading");
  }
}

refreshButton.addEventListener("click", refresh);
document.addEventListener("DOMContentLoaded", refresh);
