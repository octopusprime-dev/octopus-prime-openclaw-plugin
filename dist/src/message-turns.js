import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
export const MESSAGE_DEDUPE_WINDOW_MS = 3_600_000;
export function messageTurnKey(frame) {
    const scope = [frame.channel_id, frame.thread_id ?? null, frame.agent_id];
    let named;
    if (frame.message_id)
        named = ["message", frame.message_id, ...scope];
    else if (frame.ts !== undefined)
        named = ["sent", ...scope, frame.sender.id, frame.ts];
    else
        return undefined;
    return createHash("sha256").update(JSON.stringify(named)).digest("hex");
}
const attemptOf = (frame) => frame.attempt ?? 1;
export class MessageTurns {
    #db;
    #queueName;
    #now;
    constructor(options) {
        this.#queueName = options.queueName;
        this.#now = options.now ?? Date.now;
        this.#db = new DatabaseSync(options.path);
        this.#db.exec("PRAGMA busy_timeout=5000;");
        this.#db.exec(`
      CREATE TABLE IF NOT EXISTS message_turns (
        queue_name TEXT NOT NULL,
        message_key TEXT NOT NULL,
        event_id TEXT NOT NULL,
        attempt INTEGER NOT NULL,
        state TEXT NOT NULL CHECK (state IN ('queued','running','answered','ended')),
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (queue_name, message_key)
      );
    `);
    }
    close() {
        this.#db.close();
    }
    #row(key) {
        const row = this.#db.prepare("SELECT event_id, attempt, state, updated_at FROM message_turns WHERE queue_name = ? AND message_key = ?")
            .get(this.#queueName, key);
        return row && this.#now() - row.updated_at < MESSAGE_DEDUPE_WINDOW_MS ? row : undefined;
    }
    decide(frame, live) {
        const key = messageTurnKey(frame);
        if (!key)
            return { kind: "admit" };
        this.#db.prepare("DELETE FROM message_turns WHERE queue_name = ? AND updated_at <= ?")
            .run(this.#queueName, this.#now() - MESSAGE_DEDUPE_WINDOW_MS);
        const row = this.#row(key);
        if (!row)
            return { kind: "admit", key };
        const ended = row.state === "ended" || (row.state !== "answered" && live !== undefined && !live(row.event_id));
        if (row.event_id !== frame.event_id)
            return { kind: ended ? "admit" : "duplicate", key };
        if (attemptOf(frame) > row.attempt)
            return { kind: ended ? "rerun" : "duplicate", key };
        return { kind: ended ? "admit" : "duplicate", key };
    }
    queued(frame, key) {
        const at = this.#now();
        this.#db.prepare(`
      INSERT INTO message_turns (queue_name, message_key, event_id, attempt, state, updated_at)
      VALUES (?, ?, ?, ?, 'queued', ?)
      ON CONFLICT (queue_name, message_key) DO UPDATE SET
        event_id = excluded.event_id, attempt = excluded.attempt, state = 'queued', updated_at = excluded.updated_at
      WHERE message_turns.event_id <> excluded.event_id OR message_turns.attempt <> excluded.attempt
        OR message_turns.updated_at <= ?
    `).run(this.#queueName, key, frame.event_id, attemptOf(frame), at, at - MESSAGE_DEDUPE_WINDOW_MS);
    }
    mark(frame, state) {
        const key = messageTurnKey(frame);
        if (!key)
            return;
        const at = this.#now();
        if (state === "running") {
            this.#db.prepare(`
        INSERT INTO message_turns (queue_name, message_key, event_id, attempt, state, updated_at)
        VALUES (?, ?, ?, ?, 'running', ?)
        ON CONFLICT (queue_name, message_key) DO UPDATE SET
          event_id = excluded.event_id, attempt = excluded.attempt, state = 'running', updated_at = excluded.updated_at
      `).run(this.#queueName, key, frame.event_id, attemptOf(frame), at);
            return;
        }
        this.#db.prepare(`
      UPDATE message_turns SET state = ?, updated_at = ?
      WHERE queue_name = ? AND message_key = ? AND event_id = ? AND attempt = ?
    `).run(state, at, this.#queueName, key, frame.event_id, attemptOf(frame));
    }
}
