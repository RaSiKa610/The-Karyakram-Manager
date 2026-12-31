// Minimal surface of the installed pg client used by the notification listener.
declare module 'pg' {
  export class Client {
    constructor(options: { connectionString: string; connectionTimeoutMillis: number });
    connect(): Promise<void>;
    query(sql: string): Promise<unknown>;
    end(): Promise<void>;
    on(event: 'notification', listener: (msg: { payload?: string }) => void): this;
    on(event: 'error' | 'end', listener: () => void): this;
  }
}
