import type { Connection, Participant } from "./voice.ts";

export class CallSession {
  private channelId: string | null = null;
  private since: number | null = null;
  private sequence = 0;
  private people = new Map<string, number>();

  clear(): void {
    this.channelId = null;
    this.since = null;
    this.sequence = 0;
    this.people.clear();
  }

  update(
    connection: Connection,
    channelId: string | null,
    participants: Participant[] | null,
    now = Date.now(),
  ): { connectedSince: number | null; participants: Participant[] | null } {
    if (connection === "disconnected") this.clear();
    else {
      if (channelId && this.channelId && channelId !== this.channelId)
        this.clear();
      if (channelId) this.channelId = channelId;
      if (connection === "connected" && this.since === null) this.since = now;
    }
    if (participants) {
      const current = new Set(participants.map((person) => person.id));
      for (const id of this.people.keys()) {
        if (!current.has(id)) this.people.delete(id);
      }
      for (const person of participants) {
        if (!this.people.has(person.id))
          this.people.set(person.id, ++this.sequence);
      }
    }
    return {
      connectedSince: this.since,
      participants: participants
        ? [...participants].sort((a, b) => {
            return this.people.get(a.id)! - this.people.get(b.id)!;
          })
        : null,
    };
  }
}
