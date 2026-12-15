/** JSON-RPC 2.0 over `postMessage`, between the page and the window that frames it. */

interface Pending {
  resolve(value: unknown): void;
  reject(error: Error): void;
}

type NotificationHandler = (params: Record<string, unknown>) => void;

export class RpcChannel {
  private nextId = 1;
  private readonly pending = new Map<number, Pending>();
  private readonly handlers = new Map<string, NotificationHandler[]>();

  constructor(
    private readonly peer: Window,
    listenOn: Window,
  ) {
    listenOn.addEventListener("message", (event: MessageEvent) => {
      if (event.source !== this.peer) return; // only the framing window speaks here
      this.receive(event.data);
    });
  }

  /** A request to the host. With `timeoutMs`, it fails when no answer comes in time: a host may ignore a method. */
  request(method: string, params: Record<string, unknown>, timeoutMs?: number): Promise<unknown> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = timeoutMs === undefined ? undefined : setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`no answer to ${method} in ${Math.round(timeoutMs / 1000)} s`));
      }, timeoutMs);
      const done = () => clearTimeout(timer);
      this.pending.set(id, { resolve: (value) => { done(); resolve(value); }, reject: (error) => { done(); reject(error); } });
      this.peer.postMessage({ jsonrpc: "2.0", id, method, params }, "*");
    });
  }

  notify(method: string, params: Record<string, unknown> = {}): void {
    this.peer.postMessage({ jsonrpc: "2.0", method, params }, "*");
  }

  on(method: string, handler: NotificationHandler): void {
    this.handlers.set(method, [...(this.handlers.get(method) ?? []), handler]);
  }

  private receive(message: unknown): void {
    if (typeof message !== "object" || message === null) return;
    const msg = message as {
      jsonrpc?: unknown;
      id?: unknown;
      method?: unknown;
      params?: unknown;
      result?: unknown;
      error?: { message?: unknown };
    };
    if (msg.jsonrpc !== "2.0") return;
    if (typeof msg.method === "string") {
      if (msg.id !== undefined) {
        // A request from the host: `ping` and `ui/resource-teardown` need only an answer.
        const known = msg.method === "ping" || msg.method === "ui/resource-teardown";
        this.peer.postMessage(known
          ? { jsonrpc: "2.0", id: msg.id, result: {} }
          : { jsonrpc: "2.0", id: msg.id, error: { code: -32601, message: `method not found: ${msg.method}` } }, "*");
        return;
      }
      const params = typeof msg.params === "object" && msg.params !== null ? msg.params : {};
      for (const handler of this.handlers.get(msg.method) ?? []) handler(params as Record<string, unknown>);
      return;
    }
    if (typeof msg.id !== "number") return;
    const waiter = this.pending.get(msg.id);
    if (!waiter) return;
    this.pending.delete(msg.id);
    if (msg.error) {
      const text = typeof msg.error.message === "string" ? msg.error.message : "request failed";
      waiter.reject(new Error(text));
    } else {
      waiter.resolve(msg.result);
    }
  }
}
