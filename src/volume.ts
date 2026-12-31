import { call, callable, record } from "./api.ts";
import type { Report, Store, UnknownRecord, Webpack } from "./api.ts";

type Convert = (value: number) => unknown;

export class ParticipantVolume {
  private store?: Store;
  private actions?: UnknownRecord;
  private toPercent?: Convert;
  private toAmplitude?: Convert;

  constructor(
    private webpack: Webpack,
    private report: Report,
  ) {}

  start(store?: Store): void {
    this.stop();
    this.store = store;
    try {
      const actions = record(
        this.webpack.getModule(
          (value) => callable(record(value)?.setLocalVolume),
          { searchExports: true },
        ),
      );
      const conversions = record(
        this.webpack.getModule((value) => {
          const entries = Object.values(record(value) ?? {});
          return (
            entries.some(
              (entry) =>
                callable(entry) &&
                Function.prototype.toString.call(entry).includes("Math.log10"),
            ) &&
            entries.some(
              (entry) =>
                callable(entry) &&
                Function.prototype.toString.call(entry).includes("Math.pow(10"),
            )
          );
        }),
      );
      const entries = Object.values(conversions ?? {});
      const percent = entries.find(
        (entry) =>
          callable(entry) &&
          Function.prototype.toString.call(entry).includes("Math.log10"),
      );
      const amplitude = entries.find(
        (entry) =>
          callable(entry) &&
          Function.prototype.toString.call(entry).includes("Math.pow(10"),
      );
      if (
        !callable(store?.getLocalVolume) ||
        !callable(store?.addChangeListener) ||
        !callable(store?.removeChangeListener) ||
        !callable(actions?.setLocalVolume) ||
        !callable(percent) ||
        !callable(amplitude)
      )
        return;
      for (const expected of [0, 50, 100, 200]) {
        const raw = amplitude(expected);
        if (typeof raw !== "number" || !Number.isFinite(raw) || raw < 0) return;
        const converted = percent(raw);
        if (
          typeof converted !== "number" ||
          !Number.isFinite(converted) ||
          Math.abs(converted - expected) > 0.1
        )
          return;
      }
      this.actions = actions;
      this.toPercent = percent;
      this.toAmplitude = amplitude;
    } catch {
      this.report(
        "volume-discovery",
        "Discord's participant volume controls could not be discovered.",
      );
    }
  }

  stop(): void {
    this.store = undefined;
    this.actions = undefined;
    this.toPercent = undefined;
    this.toAmplitude = undefined;
  }

  get available(): boolean {
    return !!this.actions && !!this.toPercent && !!this.toAmplitude;
  }

  read(userId: string): number | null {
    if (!this.available || !this.toPercent) return null;
    try {
      const amplitude = call(this.store, "getLocalVolume", userId);
      if (
        typeof amplitude !== "number" ||
        !Number.isFinite(amplitude) ||
        amplitude < 0
      )
        return null;
      const result = this.toPercent(amplitude);
      return typeof result === "number" &&
        Number.isFinite(result) &&
        result >= 0 &&
        result <= 200
        ? Math.round(result)
        : null;
    } catch {
      this.report(
        "volume-read",
        "A participant's Discord volume could not be read.",
      );
      return null;
    }
  }

  set(userId: string, value: number): void {
    if (
      !this.available ||
      !this.toAmplitude ||
      !Number.isInteger(value) ||
      value < 0 ||
      value > 200
    ) {
      this.report(
        "volume-unavailable",
        "Participant volume could not be changed. Retry connection.",
      );
      return;
    }
    try {
      const amplitude = this.toAmplitude(value);
      if (
        typeof amplitude !== "number" ||
        !Number.isFinite(amplitude) ||
        amplitude < 0
      )
        throw new Error("Invalid volume conversion");
      call(this.actions, "setLocalVolume", userId, amplitude);
    } catch {
      this.report(
        "volume-write",
        "Discord could not change participant volume. Retry connection.",
      );
    }
  }
}
