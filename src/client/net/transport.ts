/** Everything above this interface is unaware of WebSocket, so another transport can replace it. */
export interface Transport {
  send(data: string | ArrayBuffer): void;
  close(): void;
}

export interface TransportEvents {
  onOpen(): void;
  onMessage(data: string | ArrayBuffer): void;
  onClose(code: number): void;
}

export function openWebSocket(url: string, events: TransportEvents): Transport {
  const ws = new WebSocket(url);
  ws.binaryType = 'arraybuffer';
  let done = false;
  const finish = (code: number): void => {
    if (done) return;
    done = true;
    events.onClose(code);
  };
  ws.onopen = () => events.onOpen();
  ws.onmessage = (e: MessageEvent<string | ArrayBuffer>) => {
    if (!done) events.onMessage(e.data);
  };
  ws.onclose = (e) => finish(e.code);
  return {
    send: (data) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(data);
    },
    close: () => {
      done = true;
      ws.close();
    },
  };
}
