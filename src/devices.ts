import { $, el } from "./dom";
import { day, time } from "./format";
import { state } from "./state";

function wifi(rssi?: number): string | undefined {
  if (rssi == null) return undefined;
  const word = rssi >= -60 ? "Strong" : rssi >= -70 ? "Fair" : "Weak";
  return `${word} (${rssi} dBm)`;
}

export function renderDevices(): void {
  if (!state.devices.length) {
    $("devices").replaceChildren(el("p", { className: "quiet", textContent: "No phone is set up on this line." }));
    return;
  }
  $("devices").replaceChildren(...state.devices.flatMap((device) => {
    const t = device.telemetry || {};
    const when = (d?: string) => d && `${day(d)}, ${time(d)}`;
    const facts = {
      Connection: device.device_status === "online" ? "Online" : device.device_status,
      "Wi-Fi": wifi(t.wifi_rssi),
      "Last connected": when(t.last_connect_at),
      "Last dropped": when(t.last_disconnect_at),
      Firmware: t.firmware_version,
      "Last report": when(t.last_updated_at),
    };
    return [
      el("strong", { textContent: device.name || "Phone" }),
      el("dl", {}, ...Object.entries(facts).filter(([, v]) => v).flatMap(([k, v]) =>
        [el("dt", { textContent: k }), el("dd", { textContent: v })])),
    ];
  }));
}
