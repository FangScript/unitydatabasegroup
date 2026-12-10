import { EventEmitter } from "node:events";

export type CmsEventType =
  | "lead.created"
  | "lead.updated"
  | "content.created"
  | "content.updated"
  | "content.published"
  | "content.unpublished"
  | "content.deleted"
  | "media.uploaded"
  | "user.updated"
  | "chatbot.knowledge.updated"
  | "settings.updated";

export type CmsEventPayload = {
  type: CmsEventType;
  ts: number;
};

const PUBLIC_SAFE_EVENTS = new Set<CmsEventType>([
  "content.published",
  "content.unpublished",
  "content.deleted",
  "chatbot.knowledge.updated",
  "settings.updated",
]);

const emitter = new EventEmitter();
emitter.setMaxListeners(100);

export function emitCmsUpdate(type: CmsEventType): void {
  emitter.emit("update", { type, ts: Date.now() } satisfies CmsEventPayload);
}

export function isPublicSafeEvent(type: CmsEventType): boolean {
  return PUBLIC_SAFE_EVENTS.has(type);
}

export function subscribeCmsUpdates(listener: (payload: CmsEventPayload) => void): () => void {
  emitter.on("update", listener);
  return () => {
    emitter.off("update", listener);
  };
}
