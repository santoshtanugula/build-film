/** The bridge to the IDE, and the questions `src/lib.rs` answers. */

interface OpenIDEA {
  theme: { dark: boolean } | null;
  postMessage: (message: string) => void;
  onMessage: (fn: (message: string) => void) => void;
  saveFile: (file: {
    name: string;
    data: Uint8Array;
    filters?: Array<{ name: string; extensions: string[] }>;
  }) => Promise<unknown>;
  openFile: (options: {
    filters?: Array<{ name: string; extensions: string[] }>;
  }) => Promise<{ name: string; data: Uint8Array } | null>;
}

export const ide = (window as unknown as { openidea: OpenIDEA }).openidea;

type Ask =
  | { op: "project" }
  | { op: "patch"; range?: string }
  | { op: "text"; path: string }
  | { op: "image"; path: string };

const waiting = new Map<number, { resolve: (value: never) => void; reject: (error: Error) => void }>();
let last = 0;

ide.onMessage((message) => {
  const reply = (typeof message === "string" ? JSON.parse(message) : message) as {
    id: number;
    value?: unknown;
    error?: string;
  };
  const own = waiting.get(reply.id);
  waiting.delete(reply.id);
  if (reply.error === undefined) own?.resolve(reply.value as never);
  else own?.reject(new Error(reply.error));
});

export function ask<T>(question: Ask): Promise<T> {
  const id = ++last;
  return new Promise<T>((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    ide.postMessage(JSON.stringify({ id, ...question }));
  });
}
