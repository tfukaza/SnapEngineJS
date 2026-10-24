import { freezePoint } from "@snap-engine/core/geometry";
import type {
  dragEndProp,
  dragProp,
  dragStartProp,
} from "@snap-engine/core";
import type { ResolvedDropTarget } from "../algorithm";
import type { DragSessionController } from "./session";

export class PointerDragController {
  readonly inputType = "pointer" as const;
  readonly pointerId: number;
  readonly start: Readonly<{ x: number; y: number }>;
  readonly #session: DragSessionController;

  #pointer: Readonly<{ x: number; y: number }>;
  #preparedTarget: ResolvedDropTarget | null = null;
  #applyingScheduledMove = false;

  /** Capture one pointer's immutable starting world coordinates for this session. */
  constructor(
    session: DragSessionController,
    prop: dragStartProp,
  ) {
    this.#session = session;
    this.pointerId = prop.pointerId;
    this.start = freezePoint(prop.start);
    this.#pointer = this.start;
    Object.freeze(this);
  }

  /** Return the latest immutable world-space position accepted from the owning pointer. */
  get pointer(): Readonly<{ x: number; y: number }> {
    return this.#pointer;
  }

  /** @internal True while the scheduled final pointer move owns placement. */
  get applyingScheduledMove(): boolean {
    return this.#applyingScheduledMove;
  }

  /** Check whether an event belongs to the pointer that initiated this controller. */
  ownsPointer(pointerId: number): boolean {
    return pointerId === this.pointerId;
  }

  /** Capture an owning pointer's world position; unrelated pointer input is ignored. */
  updatePointer(prop: dragProp): boolean {
    if (!this.ownsPointer(prop.pointerId)) {
      return false;
    }

    this.#pointer = freezePoint(prop.position);
    return true;
  }

  /**
   * Coalesce placement preparation in READ_1 and representation updates in WRITE_1.
   * A successful release may still apply its queued final move before the drop commits.
   */
  move(prop: dragProp): void {
    if (!this.ownsPointer(prop.pointerId)) return;

    const session = this.#session;
    const item = session.primaryItem;
    const queueId = `drag-${item.id}`;

    item.schedule(
      () => {
        if (!this.#acceptsScheduledMove) return;
        let completed = false;
        try {
          this.updatePointer(prop);
          session.visualPointer = this.pointer;
          if (session.strategy.lifecycle.placementOccupiesFlowSlots) {
            this.#preparedTarget = session.resolvePointerTarget();
            session.prepareTarget(this.#preparedTarget);
          } else {
            session.stageTargetVisual();
          }
          completed = true;
        } finally {
          if (!completed) session.scheduleErrorFinalizer();
        }
      },
      { stage: "READ_1", queueId: `${queueId}-read` },
    );

    item.schedule(
      async () => {
        if (!this.#acceptsScheduledMove) return;
        let completed = false;
        try {
          this.updatePointer(prop);
          session.visualPointer = this.pointer;
          this.#applyingScheduledMove = true;
          try {
            const target = session.strategy.lifecycle
              .placementOccupiesFlowSlots
              ? this.#preparedTarget
              : session.resolvePointerTarget();
            await session.applyTarget(target, true);
            session.strategy.lifecycle.dragMove(session);
          } finally {
            this.#applyingScheduledMove = false;
          }
          completed = true;
        } finally {
          if (!completed) session.scheduleErrorFinalizer();
        }
      },
      { stage: "WRITE_1", queueId },
    );

    session.root.queueReadTree("READ_2", queueId);
  }

  /**
   * End only the owning pointer stream, canceling pending or canceled gestures
   * and beginning a single drop for an active release.
   */
  end(prop: dragEndProp): void {
    if (!this.ownsPointer(prop.pointerId)) return;

    const session = this.#session;
    if (prop.cancelled || session.phase === "pending") {
      session.cancel();
      return;
    }
    if (session.phase !== "active") return;

    session.beginDrop();
  }

  /** Keep the final queued move eligible during a successful drop, excluding cancellation. */
  get #acceptsScheduledMove(): boolean {
    const session = this.#session;
    return (
      session.phase === "active" ||
      (session.phase === "dropping" && !session.cancelled)
    );
  }
}
