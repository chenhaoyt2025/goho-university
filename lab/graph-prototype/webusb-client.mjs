import { decodeJsonMessage, encodeMessage, MessageAssembler, WEBUSB_PROTOCOL } from "./webusb-protocol.mjs";

export const GOHO_USB_IDS = Object.freeze({ vendorId: 0x0483, productId: 0x5740, boardId: "GOHO-H743" });
export const GOHO_GRAPH_PRODUCT_NAME = "GOHO Graph Prototype";
export const GOHO_GRAPH_APP_ID = 16;
const STAGE_RETRY_DELAYS_MS = Object.freeze([10, 20]);
const RESPONSE_FOR = new Map(Object.entries(WEBUSB_PROTOCOL.request).map(([name, request]) => [request, WEBUSB_PROTOCOL.response[name]]));
const COMMAND_NAME = new Map(Object.entries(WEBUSB_PROTOCOL.request).map(([name, value]) => [value, name.toUpperCase()]));

function classifyRequestError(message = "") {
  if (/CRC/i.test(message)) return "crc_error";
  if (/timed out/i.test(message)) return "timeout";
  if (/GOHO device error/i.test(message)) return "device_rejected";
  if (/disconnected|closed/i.test(message)) return "disconnect";
  if (/frame|fragment|transaction ID|response type|JSON/i.test(message)) return "protocol_error";
  return "transport_error";
}

function findVendorInterfaces(configuration) {
  const matches = [];
  for (const iface of configuration?.interfaces || []) {
    for (const alternate of iface.alternates || []) {
      const endpoints = alternate.endpoints || [];
      const out = endpoints.find((endpoint) => endpoint.type === "bulk" && endpoint.direction === "out" && endpoint.endpointNumber === 5);
      const input = endpoints.find((endpoint) => endpoint.type === "bulk" && endpoint.direction === "in" && endpoint.endpointNumber === 5);
      if (alternate.interfaceClass === 0xff && out && input) {
        matches.push({ interfaceNumber: iface.interfaceNumber, alternateSetting: alternate.alternateSetting, outEndpoint: out.endpointNumber, inEndpoint: input.endpointNumber });
        break;
      }
    }
  }
  return matches;
}

function findVendorInterface(configuration) {
  const matches = findVendorInterfaces(configuration);
  return matches.length === 1 ? matches[0] : null;
}

function waitWithTimeout(promise, ms, operation) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`${operation} timed out after ${ms} ms.`)), ms); })
  ]).finally(() => clearTimeout(timer));
}

export class WebUSBTransport {
  constructor(device, endpointInfo) {
    this.device = device;
    this.endpointInfo = endpointInfo;
    this.closed = false;
    this.onDisconnect = null;
    this._disconnectHandler = (event) => {
      if (event.device === this.device) {
        this.closed = true;
        this.onDisconnect?.();
      }
    };
    globalThis.navigator?.usb?.addEventListener("disconnect", this._disconnectHandler);
  }

  static async requestDevice() {
    if (!globalThis.isSecureContext || !navigator.usb) throw new Error("WebUSB is unavailable. Use a supported browser on HTTPS or localhost.");
    return navigator.usb.requestDevice({ filters: [{ vendorId: GOHO_USB_IDS.vendorId, productId: GOHO_USB_IDS.productId }] });
  }

  static async getGrantedDevices() {
    if (!navigator.usb?.getDevices) return [];
    return (await navigator.usb.getDevices()).filter((device) => device.vendorId === GOHO_USB_IDS.vendorId && device.productId === GOHO_USB_IDS.productId);
  }

  static async open(device) {
    if (device.vendorId !== GOHO_USB_IDS.vendorId || device.productId !== GOHO_USB_IDS.productId) {
      throw new Error("Selected USB device does not match the GOHO Graph Prototype USB vendor and product IDs.");
    }
    if (device.productName !== GOHO_GRAPH_PRODUCT_NAME) {
      throw new Error(`Selected USB product is '${device.productName || "unknown"}'. Only '${GOHO_GRAPH_PRODUCT_NAME}' is accepted.`);
    }
    const openedHere = !device.opened;
    let endpointInfo = null;
    let claimed = false;
    try {
      if (openedHere) await device.open();
      const scanConfiguration = (configuration) => {
        const interfaces = findVendorInterfaces(configuration);
        if (interfaces.length > 1) throw new Error("GOHO Graph Prototype must expose exactly one vendor bulk interface.");
        return interfaces[0] || null;
      };
      endpointInfo = scanConfiguration(device.configuration);
      if (!endpointInfo) {
        const configurations = device.configurations || [];
        for (const configuration of configurations) {
          if (device.configuration?.configurationValue !== configuration.configurationValue) await device.selectConfiguration(configuration.configurationValue);
          endpointInfo = scanConfiguration(device.configuration);
          if (endpointInfo) break;
        }
      }
      if (!endpointInfo) throw new Error("GOHO Graph Prototype vendor bulk interface (endpoint number 5 OUT/IN) was not found in the selected configuration.");
      await device.claimInterface(endpointInfo.interfaceNumber);
      claimed = true;
      if (endpointInfo.alternateSetting !== 0) await device.selectAlternateInterface(endpointInfo.interfaceNumber, endpointInfo.alternateSetting);
      return new WebUSBTransport(device, endpointInfo);
    } catch (error) {
      if (claimed) { try { await device.releaseInterface(endpointInfo.interfaceNumber); } catch { /* ignore descriptor or unplug cleanup */ } }
      if (openedHere && device.opened) { try { await device.close(); } catch { /* already closed */ } }
      throw error;
    }
  }

  async write(frame) {
    if (this.closed) throw new Error("USB device is disconnected.");
    const result = await this.device.transferOut(this.endpointInfo.outEndpoint, frame);
    if (result.status !== "ok") throw new Error(`USB bulk OUT failed: ${result.status}.`);
  }

  async read(timeoutMs = 1500) {
    if (this.closed) throw new Error("USB device is disconnected.");
    const result = await waitWithTimeout(this.device.transferIn(this.endpointInfo.inEndpoint, 64), timeoutMs, "USB bulk IN");
    if (result.status !== "ok" || !result.data) throw new Error(`USB bulk IN failed: ${result.status || "empty transfer"}.`);
    return new Uint8Array(result.data.buffer, result.data.byteOffset, result.data.byteLength).slice();
  }

  async close() {
    globalThis.navigator?.usb?.removeEventListener("disconnect", this._disconnectHandler);
    const device = this.device;
    this.closed = true;
    try { if (device.opened && device.configuration) await device.releaseInterface(this.endpointInfo.interfaceNumber); } catch { /* release may fail after physical unplug */ }
    try { if (device.opened) await device.close(); } catch { /* already closed by browser */ }
  }
}

export class GraphProtocolClient {
  constructor(transport, { timeoutMs = 1500, onEvent = null } = {}) {
    this.transport = transport;
    this.timeoutMs = timeoutMs;
    this.onEvent = onEvent;
    this.transactionId = 0;
    this.queue = Promise.resolve();
    this.pendingParameters = new Map();
    this.lastControlStateEventAt = -Infinity;
  }

  request(command, payload = {}) {
    const execute = async () => {
      const startedAt = Date.now();
      const trace = {};
      try { return await this.#request(command, payload, startedAt, trace); }
      catch (error) {
        this.#recordRequest(command, startedAt, { ...trace, outcome: "error", error: error.message });
        if (/timed out|CRC|fragment|transaction ID|frame|response type/i.test(error.message) && !this.transport.closed) {
          await this.transport.close?.();
          this.transport.onDisconnect?.();
        }
        throw error;
      }
    };
    const result = this.queue.then(execute, execute);
    this.queue = result.catch(() => {});
    return result;
  }

  #recordRequest(command, startedAt, result) {
    const completedAt = Date.now();
    if (command === WEBUSB_PROTOCOL.request.controlState && result.outcome === "ok") {
      if (completedAt - this.lastControlStateEventAt < 1000) return;
      this.lastControlStateEventAt = completedAt;
    }
    try {
      this.onEvent?.({
        type: "webusb-request",
        command: COMMAND_NAME.get(command) || `0x${command.toString(16)}`,
        command_type: command,
        transaction_id: result.transactionId ?? null,
        started_at: new Date(startedAt).toISOString(),
        completed_at: new Date(completedAt).toISOString(),
        duration_ms: Math.max(0, completedAt - startedAt),
        outcome: result.outcome,
        error_kind: result.error ? classifyRequestError(result.error) : null,
        request_frames: result.requestFrames ?? null,
        response_frames: result.responseFrames ?? null,
        request_bytes: result.requestBytes ?? null,
        response_bytes: result.responseBytes ?? null,
        error: result.error ? String(result.error).slice(0, 240) : null
      });
    } catch { /* Diagnostics must not affect transport behavior. */ }
  }

  async #request(command, payload, startedAt, trace) {
    const expected = RESPONSE_FOR.get(command);
    if (expected === undefined) throw new Error(`Unsupported GOHO WebUSB command 0x${command.toString(16)}.`);
    this.transactionId = (this.transactionId + 1) & 0xffff;
    const transactionId = this.transactionId;
    trace.transactionId = transactionId;
    const assembler = new MessageAssembler();
    const requestFrames = encodeMessage(command, transactionId, payload);
    trace.requestFrames = requestFrames.length;
    let requestBytes = 0;
    for (const frame of requestFrames) {
      requestBytes += frame.byteLength;
      await this.transport.write(frame);
    }
    const deadline = Date.now() + this.timeoutMs;
    trace.requestBytes = requestBytes;
    let responseFrames = 0;
    let responseBytes = 0;
    while (Date.now() < deadline) {
      const frame = await this.transport.read(Math.max(1, deadline - Date.now()));
      responseFrames += 1;
      responseBytes += frame.byteLength;
      trace.responseFrames = responseFrames;
      trace.responseBytes = responseBytes;
      const response = assembler.push(frame);
      if (!response) continue;
      if (response.transactionId !== transactionId) throw new Error("GOHO response transaction ID did not match the request.");
      const body = decodeJsonMessage(response);
      if (response.type === WEBUSB_PROTOCOL.response.error) throw new Error(`GOHO device error: ${body.error || body.detail || "unknown_error"}.`);
      if (response.type !== expected) throw new Error(`Unexpected GOHO response type 0x${response.type.toString(16)}.`);
      this.#recordRequest(command, startedAt, { outcome: "ok", transactionId, requestFrames: requestFrames.length, responseFrames, requestBytes, responseBytes });
      return body;
    }
    throw new Error(`GOHO command 0x${command.toString(16)} timed out.`);
  }

  async hello() {
    const identity = await this.request(WEBUSB_PROTOCOL.request.hello, {});
    if (identity.board_id !== GOHO_USB_IDS.boardId) throw new Error(`USB device is not a supported GOHO board (board_id: ${identity.board_id || "unknown"}).`);
    if (identity.protocol_version !== WEBUSB_PROTOCOL.version) throw new Error(`GOHO protocol mismatch: device ${identity.protocol_version}, web ${WEBUSB_PROTOCOL.version}.`);
    if (identity.app?.name !== GOHO_GRAPH_PRODUCT_NAME || identity.app?.product_id !== GOHO_GRAPH_APP_ID) {
      throw new Error(`GOHO HELLO identity mismatch. Expected app '${GOHO_GRAPH_PRODUCT_NAME}' (product_id ${GOHO_GRAPH_APP_ID}).`);
    }
    return identity;
  }

  capabilities() { return this.request(WEBUSB_PROTOCOL.request.capabilities, {}); }
  getConfig() { return this.request(WEBUSB_PROTOCOL.request.getConfig, {}); }
  validateConfig(config) { return this.request(WEBUSB_PROTOCOL.request.validateConfig, { config }); }
  applyConfig(config) { return this.#requestStaged(WEBUSB_PROTOCOL.request.applyConfig, { config }); }
  saveConfig() { return this.request(WEBUSB_PROTOCOL.request.saveConfig, {}); }

  async #requestStaged(command, payload) {
    for (let attempt = 0; ; attempt += 1) {
      try { return await this.request(command, payload); }
      catch (error) {
        const isAudioBusy = /GOHO device error:\s*audio_busy(?:\.|$)/i.test(error.message || "");
        const delayMs = STAGE_RETRY_DELAYS_MS[attempt];
        if (!isAudioBusy || delayMs === undefined) throw error;
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }

  setParameter(nodeId, protocolParameterKey, value) {
    if (typeof nodeId !== "string" || !/^[A-Za-z0-9._-]{1,23}$/.test(nodeId)
      || typeof protocolParameterKey !== "string" || !/^[a-z][a-z0-9_]{0,63}$/.test(protocolParameterKey)
      || !Number.isFinite(value)) {
      return Promise.reject(new Error("WebUSB v1 SET_PARAMETER requires a node ID, a short protocol parameter key, and a finite value."));
    }
    const key = `${nodeId}\u0000${protocolParameterKey}`;
    let entry = this.pendingParameters.get(key);
    if (!entry) {
      entry = { latestValue: value, dirty: true, running: false, waiters: [] };
      this.pendingParameters.set(key, entry);
    } else {
      entry.latestValue = value;
      entry.dirty = true;
    }
    const result = new Promise((resolve, reject) => entry.waiters.push({ resolve, reject }));
    if (!entry.running) {
      entry.running = true;
      queueMicrotask(() => void this.#flushParameterWrites(key, entry));
    }
    return result;
  }

  async #flushParameterWrites(key, entry) {
    try {
      while (entry.dirty) {
        const value = entry.latestValue;
        entry.dirty = false;
        let response;
        try {
          response = await this.#requestStaged(WEBUSB_PROTOCOL.request.setParameter, {
            node_id: key.split("\u0000")[0],
            parameter_id: key.split("\u0000")[1],
            value
          });
        } catch (error) {
          for (const waiter of entry.waiters.splice(0)) waiter.reject(error);
          entry.dirty = false;
          return;
        }
        if (!entry.dirty) {
          for (const waiter of entry.waiters.splice(0)) waiter.resolve(response);
        }
      }
    } finally {
      entry.running = false;
      if (this.pendingParameters.get(key) === entry) this.pendingParameters.delete(key);
    }
  }
  getControlState() { return this.request(WEBUSB_PROTOCOL.request.controlState, {}); }
}

export function findGohoVendorInterface(configuration) { return findVendorInterface(configuration); }
export function findGohoVendorInterfaces(configuration) { return findVendorInterfaces(configuration); }
