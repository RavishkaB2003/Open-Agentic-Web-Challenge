export interface ISseClientSink {
  readonly clientId: string;
  writeFrame(chunk: string): boolean;
  getBufferedBytes(): number;
  onClientDisconnect(cb: () => void): void;
  end(): void;
}

export interface ISseBroker {
  assertCanSubscribe?(callerIpHmac: string): void;
  subscribe(sink: ISseClientSink, callerIpHmac: string, lastEventId: string | null): void;
  publish(eventName: string, payload: unknown): void;
  getActiveClientCount(): number;
  closeAll(): void;
}

export interface IPinHasher {
  hashPin(pin: string): Promise<{ pinSaltHex: string; pinHashHex: string }>;
  verifyPin(pin: string, pinSaltHex: string, expectedHashHex: string): Promise<boolean>;
}

export interface IClock {
  now(): Date;
  nowMs(): number;
}

export interface IIdGenerator {
  randomUuidV4(): string;
  randomBytes(length: number): Uint8Array;
}
