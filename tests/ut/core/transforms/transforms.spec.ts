import { useEngineEnvironment } from "../../_support/engine";
import { describe, expect, test } from "bun:test";
import { testEnvironment } from "../../_support/engine";
import {
  CircleCollider,
  CollisionEngine,
  PointCollider,
  RectCollider,
} from "@snap-engine/core/collision";
import {
  circlesIntersect,
  distanceToRect,
  pointIntersectsCircle,
  pointIntersectsRect,
  rectIntersectsCircle,
  rectsIntersect,
} from "@snap-engine/core/geometry";
import { BaseObject, CoreObject, ElementObject } from "../../../../src/object";

useEngineEnvironment();

describe("allocation-free collision geometry", () => {
  const rect = { x: 10, y: 20, width: 30, height: 40 };

  test("point containment includes rectangle edges", () => {
    expect(pointIntersectsRect({ x: 10, y: 20 }, rect)).toBe(true);
    expect(pointIntersectsRect({ x: 40, y: 60 }, rect)).toBe(true);
    expect(pointIntersectsRect({ x: 40.01, y: 60 }, rect)).toBe(false);
  });

  test("point containment includes circle edges", () => {
    const circle = { x: 20, y: 30, radius: 10 };
    expect(pointIntersectsCircle({ x: 20, y: 30 }, circle)).toBe(true);
    expect(pointIntersectsCircle({ x: 30, y: 30 }, circle)).toBe(true);
    expect(pointIntersectsCircle({ x: 30.01, y: 30 }, circle)).toBe(false);
    expect(
      pointIntersectsCircle({ x: 20, y: 30 }, { ...circle, radius: -1 }),
    ).toBe(false);
  });

  test("circle collision includes tangency", () => {
    const circle = { x: 0, y: 0, radius: 5 };
    expect(circlesIntersect(circle, { x: 10, y: 0, radius: 5 })).toBe(true);
    expect(circlesIntersect(circle, { x: 10.01, y: 0, radius: 5 })).toBe(false);
  });

  test("rectangle and circle collision includes side and corner tangency", () => {
    expect(rectIntersectsCircle(rect, { x: 45, y: 30, radius: 5 })).toBe(true);
    expect(rectIntersectsCircle(rect, { x: 45.01, y: 30, radius: 5 })).toBe(
      false,
    );
    expect(rectIntersectsCircle(rect, { x: 43, y: 64, radius: 5 })).toBe(true);
    expect(rectIntersectsCircle(rect, { x: 43, y: 64, radius: 4.99 })).toBe(
      false,
    );
  });

  test("rectangle collision requires positive overlap", () => {
    expect(rectsIntersect(rect, { x: 39, y: 59, width: 5, height: 5 })).toBe(
      true,
    );
    expect(rectsIntersect(rect, { x: 40, y: 20, width: 5, height: 40 })).toBe(
      false,
    );
  });

  test("point distance is zero inside and euclidean outside", () => {
    expect(distanceToRect({ x: 25, y: 30 }, rect)).toBe(0);
    expect(distanceToRect({ x: 43, y: 64 }, rect)).toBe(5);
  });
});

function createEngine() {
  return testEnvironment().createEngine();
}

class TransformCounterObject extends BaseObject {
  transformChangeCount = 0;

  protected onTransformChange() {
    this.transformChangeCount++;
  }
}

function positionOf(transform: { x: number; y: number }) {
  return [transform.x, transform.y];
}

describe("BaseObject transforms", () => {
  test("keeps root world and local transforms in sync", () => {
    const engine = createEngine();
    for (const Kind of [CoreObject, BaseObject]) {
      const object = new Kind(engine);

      object.worldTransform = { x: 10, y: 20, scaleX: 2, scaleY: 3 };

      expect(positionOf(object.localTransform), Kind.name).toEqual([10, 20]);
      expect(object.localTransform.scaleX).toBe(2);
      expect(object.localTransform.scaleY).toBe(3);
      expect(object.transform.world).toBe(object.worldTransform);

      object.localTransform = { x: 30, y: 40 };
      expect(positionOf(object.worldTransform), Kind.name).toEqual([30, 40]);
    }
  });

  test("composes child transforms through parent position and scale", () => {
    const engine = createEngine();
    const parent = new BaseObject(engine);
    parent.hydrate();
    parent.worldTransform = { x: 100, y: 200, scaleX: 2, scaleY: 4 };

    const child = new BaseObject(engine, parent);
    child.hydrate();
    child.localTransform = { x: 10, y: 20, scaleX: 3, scaleY: 5 };

    expect(positionOf(child.worldTransform)).toEqual([120, 280]);
    expect(child.worldTransform.scaleX).toBe(6);
    expect(child.worldTransform.scaleY).toBe(20);
  });

  test("sets child local transform through world transform writes", () => {
    const engine = createEngine();
    const parent = new BaseObject(engine);
    parent.hydrate();
    parent.worldTransform = { x: 100, y: 200, scaleX: 2, scaleY: 4 };

    const child = new BaseObject(engine, parent);
    child.hydrate();
    child.worldTransform = { x: 140, y: 260, scaleX: 10, scaleY: 12 };

    expect(positionOf(child.localTransform)).toEqual([20, 15]);
    expect(child.localTransform.scaleX).toBe(5);
    expect(child.localTransform.scaleY).toBe(3);
  });

  test("preserves world transform on reparent", () => {
    const engine = createEngine();
    const parentA = new BaseObject(engine);
    parentA.hydrate();
    parentA.worldTransform = { x: 100, y: 100, scaleX: 2, scaleY: 2 };

    const parentB = new BaseObject(engine);
    parentB.hydrate();
    parentB.worldTransform = { x: -10, y: 20, scaleX: 5, scaleY: 10 };

    const child = new BaseObject(engine, parentA);
    child.hydrate();
    child.localTransform = { x: 10, y: 20, scaleX: 3, scaleY: 4 };

    const worldBefore = positionOf(child.worldTransform);
    const scaleBefore = [
      child.worldTransform.scaleX,
      child.worldTransform.scaleY,
    ];

    parentB.appendChild(child);

    expect(positionOf(child.worldTransform)).toEqual(worldBefore);
    expect(child.worldTransform.scaleX).toBe(scaleBefore[0]);
    expect(child.worldTransform.scaleY).toBe(scaleBefore[1]);
    expect(parentA.children).not.toContain(child);
    expect(parentB.children).toEqual([child]);
  });

  test("rejects cyclic parent relationships and duplicate appends", () => {
    const engine = createEngine();
    const parent = new BaseObject(engine);
    parent.hydrate();
    const child = new BaseObject(engine, parent);
    child.hydrate();

    parent.appendChild(child);
    parent.appendChild(child);

    expect(parent.children).toEqual([child]);
    expect(() => {
      child.appendChild(parent);
    }).toThrow("An object cannot be parented to one of its children.");
  });

  test("throws when world writes require a zero-scale inverse", () => {
    const engine = createEngine();
    const parent = new BaseObject(engine);
    parent.hydrate();
    parent.worldTransform = { scaleX: 0 };

    const child = new BaseObject(engine, parent);
    child.hydrate();

    expect(() => {
      child.worldTransform = { x: 10 };
    }).toThrow("Cannot set world transform under a zero-scale parent.");
  });

  test("updates descendant world transforms lazily when an ancestor moves", () => {
    const engine = createEngine();
    const grandparent = new BaseObject(engine);
    grandparent.hydrate();
    const parent = new BaseObject(engine, grandparent);
    parent.hydrate();
    const child = new BaseObject(engine, parent);
    child.hydrate();

    grandparent.worldTransform = { x: 10, y: 20, scaleX: 2, scaleY: 3 };
    parent.localTransform = { x: 5, y: 7, scaleX: 4, scaleY: 5 };
    child.localTransform = { x: 11, y: 13 };

    expect(positionOf(child.worldTransform)).toEqual([108, 236]);

    grandparent.worldTransform = { x: 100, y: 200 };

    expect(positionOf(parent.worldTransform)).toEqual([110, 221]);
    expect(positionOf(child.worldTransform)).toEqual([198, 416]);
  });

  test("does not recursively notify transform children on parent changes", () => {
    const engine = createEngine();
    const parent = new TransformCounterObject(engine);
    const child = new TransformCounterObject(engine, parent);

    parent.transformChangeCount = 0;
    child.transformChangeCount = 0;

    parent.worldTransform = { x: 10, y: 20 };

    expect(parent.transformChangeCount).toBe(1);
    expect(child.transformChangeCount).toBe(0);
    expect(positionOf(child.worldTransform)).toEqual([10, 20]);
  });
});

describe("Collider transforms", () => {
  test("uses the shared transform graph without entering public children", () => {
    const engine = createEngine();
    const parent = new BaseObject(engine);
    parent.hydrate();
    parent.worldTransform = { x: 100, y: 200, scaleX: 2, scaleY: 3 };

    const collider = new RectCollider(engine, parent, 10, 20, 30, 40);
    collider.hydrate();
    parent.addCollider(collider);

    expect(parent.children).toEqual([]);
    expect(parent.transformChildren).toContain(collider);
    expect(positionOf(collider.worldTransform)).toEqual([120, 260]);
    expect(collider.worldWidth).toBe(60);
    expect(collider.worldHeight).toBe(120);

    parent.worldTransform = { x: 150, y: 250 };

    expect(positionOf(collider.worldTransform)).toEqual([170, 310]);
  });

  test("keeps local collider mutations and world position writes compatible", () => {
    const engine = createEngine();
    const parent = new BaseObject(engine);
    parent.hydrate();
    parent.worldTransform = { x: 100, y: 200, scaleX: 2, scaleY: 4 };

    const collider = new RectCollider(engine, parent, 10, 20, 30, 40);
    collider.hydrate();

    collider.localTransform = { x: 15, y: 25 };

    expect(positionOf(collider.localTransform)).toEqual([15, 25]);
    expect(positionOf(collider.worldTransform)).toEqual([130, 300]);

    collider.worldTransform = { x: 160, y: 360 };

    expect(positionOf(collider.localTransform)).toEqual([30, 40]);
  });

  test("reparenting colliders preserves local offsets", () => {
    const engine = createEngine();
    const parentA = new BaseObject(engine);
    parentA.hydrate();
    parentA.worldTransform = { x: 100, y: 100, scaleX: 2, scaleY: 2 };

    const parentB = new BaseObject(engine);
    parentB.hydrate();
    parentB.worldTransform = { x: -10, y: 20, scaleX: 5, scaleY: 10 };

    const collider = new RectCollider(engine, parentA, 10, 20, 30, 40);
    collider.hydrate();

    collider.parent = parentB;

    expect(collider.parent).toBe(parentB);
    expect(positionOf(collider.localTransform)).toEqual([10, 20]);
    expect(positionOf(collider.worldTransform)).toEqual([40, 220]);
    expect(parentA.transformChildren).not.toContain(collider);
    expect(parentB.transformChildren).toContain(collider);
  });

  test("detects collisions across collider shapes after parent transforms", () => {
    const engine = createEngine();
    const collisionEngine = new CollisionEngine();
    const rectParent = new BaseObject(engine);
    rectParent.hydrate();
    const circleParent = new BaseObject(engine);
    circleParent.hydrate();
    const pointParent = new BaseObject(engine);
    pointParent.hydrate();

    rectParent.worldTransform = { x: 10, y: 10 };
    circleParent.worldTransform = { x: 40, y: 40 };
    pointParent.worldTransform = { x: 20, y: 20 };

    const rect = new RectCollider(engine, rectParent, 0, 0, 40, 40);
    rect.hydrate();
    const circle = new CircleCollider(engine, circleParent, 0, 0, 15);
    circle.hydrate();
    const point = new PointCollider(engine, pointParent, 0, 0);
    point.hydrate();

    expect(collisionEngine.isIntersecting(rect, circle)).toBe(true);
    expect(collisionEngine.isIntersecting(rect, point)).toBe(true);
    expect(collisionEngine.isIntersecting(circle, point)).toBe(false);
    expect(collisionEngine.isIntersecting(circle, circle)).toBe(false);
  });

  test("queryPoint returns every live hit in registration order", () => {
    const engine = createEngine();
    const collisionEngine = new CollisionEngine();
    const rectParent = new BaseObject(engine);
    rectParent.hydrate();
    const circleParent = new BaseObject(engine);
    circleParent.hydrate();
    const pointParent = new BaseObject(engine);
    pointParent.hydrate();
    const rect = new RectCollider(engine, rectParent, 0, 0, 20, 20);
    rect.hydrate();
    const circle = new CircleCollider(engine, circleParent, 10, 10, 8);
    circle.hydrate();
    const point = new PointCollider(engine, pointParent, 10, 10);
    point.hydrate();

    collisionEngine.addCollider(rect);
    collisionEngine.addCollider(circle);
    collisionEngine.addCollider(point);
    expect(collisionEngine.queryPoint({ x: 10, y: 10 })).toEqual([
      rect,
      circle,
      point,
    ]);

    circleParent.worldTransform = { x: 100, y: 100 };
    expect(collisionEngine.queryPoint({ x: 10, y: 10 })).toEqual([rect, point]);

    collisionEngine.removeCollider(rect.id);
    expect(collisionEngine.queryPoint({ x: 10, y: 10 })).toEqual([point]);
  });

  test("emits begin, collide, and end callbacks after transform updates", () => {
    const engine = createEngine();
    const collisionEngine = new CollisionEngine();
    const parentA = new BaseObject(engine);
    parentA.hydrate();
    const parentB = new BaseObject(engine);
    parentB.hydrate();
    const rectA = new RectCollider(engine, parentA, 0, 0, 50, 50);
    rectA.hydrate();
    const rectB = new RectCollider(engine, parentB, 25, 25, 50, 50);
    rectB.hydrate();
    let beginCount = 0;
    let collideCount = 0;
    let endCount = 0;

    rectA.event.collider.contactStarted = () => {
      beginCount++;
    };
    rectA.event.collider.contactDetected = () => {
      collideCount++;
    };
    rectA.event.collider.contactEnded = () => {
      endCount++;
    };

    collisionEngine.addCollider(rectA);
    collisionEngine.addCollider(rectB);

    collisionEngine.detectCollisions();
    collisionEngine.detectCollisions();
    rectB.worldTransform = { x: 100, y: 100 };
    collisionEngine.detectCollisions();

    expect(beginCount).toBe(1);
    expect(collideCount).toBe(2);
    expect(endCount).toBe(1);
    expect(rectA.collisionCount).toBe(0);
  });

  test("updates collider bounds after parent and local transform changes", () => {
    const engine = createEngine();
    const parent = new BaseObject(engine);
    parent.hydrate();
    const collider = new RectCollider(engine, parent, 10, 20, 30, 40);
    collider.hydrate();

    parent.worldTransform = { x: 100, y: 200, scaleX: 2, scaleY: 3 };

    expect(collider.worldLeft).toBe(120);
    expect(collider.worldRight).toBe(180);
    expect(collider.worldTop).toBe(260);
    expect(collider.worldBottom).toBe(380);

    parent.worldTransform = { x: 150, y: 250 };
    collider.localTransform = { x: 20, y: 30 };
    collider.width = 50;
    collider.height = 60;

    expect(collider.worldLeft).toBe(190);
    expect(collider.worldRight).toBe(290);
    expect(collider.worldTop).toBe(340);
    expect(collider.worldBottom).toBe(520);
  });

  test("updates circle radius bounds after radius and parent scale changes", () => {
    const engine = createEngine();
    const parent = new BaseObject(engine);
    parent.hydrate();
    const collider = new CircleCollider(engine, parent, 10, 20, 15);
    collider.hydrate();

    parent.worldTransform = { x: 100, y: 200, scaleX: 2, scaleY: 3 };

    expect(positionOf(collider.worldTransform)).toEqual([120, 260]);
    expect(collider.worldRadius).toBe(45);
    expect(collider.worldLeft).toBe(75);
    expect(collider.worldRight).toBe(165);

    collider.radius = 10;
    parent.worldTransform = { scaleY: 4 };

    expect(positionOf(collider.worldTransform)).toEqual([120, 280]);
    expect(collider.worldRadius).toBe(40);
    expect(collider.worldTop).toBe(240);
    expect(collider.worldBottom).toBe(320);
  });

  test("world bounds anchor x/y at the top-left corner for every shape", () => {
    const engine = createEngine();
    const parent = new BaseObject(engine);
    parent.hydrate();
    const circle = new CircleCollider(engine, parent, 10, 20, 15);
    circle.hydrate();
    const mirrored = new RectCollider(engine, parent, 0, 0, 30, 40);
    mirrored.hydrate();
    parent.worldTransform = { x: 100, y: 200, scaleX: -1, scaleY: 1 };

    expect(circle.worldBoundsSnapshot).toEqual({
      x: 75,
      y: 205,
      width: 30,
      height: 30,
      left: 75,
      top: 205,
      right: 105,
      bottom: 235,
      center: { x: 90, y: 220 },
      radius: 15,
    });
    const rect = mirrored.worldBoundsSnapshot;
    expect([rect.x, rect.y, rect.width, rect.height]).toEqual([
      70, 200, 30, 40,
    ]);
    expect(rect.center).toEqual({ x: 85, y: 220 });
  });
});

// Spies writeTransform so the cascade can be tested without a real DOM element
// (writeTransform throws when #element is unset).
class WriteSpyObject extends ElementObject {
  writeCount = 0;
  writeTransform() {
    this.writeCount++;
  }
}

describe("ElementObject writeTransformRecursive", () => {
  test("cascades the write to direct-mode children, skipping none-mode and colliders", () => {
    const engine = createEngine();
    const parent = new WriteSpyObject(engine);
    parent.hydrate();
    const directChild = new WriteSpyObject(engine);
    directChild.hydrate();
    const directGrandchild = new WriteSpyObject(engine);
    directGrandchild.hydrate();
    const noneChild = new WriteSpyObject(engine);
    noneChild.hydrate();
    const noneGrandchild = new WriteSpyObject(engine);
    noneGrandchild.hydrate();
    parent.appendChild(directChild);
    directChild.appendChild(directGrandchild);
    parent.appendChild(noneChild);
    noneChild.appendChild(noneGrandchild);
    noneChild.transformMode = "none";
    const collider = new RectCollider(engine, parent, 0, 0, 10, 10);
    collider.hydrate();
    parent.addCollider(collider);

    expect(parent.transformChildren).toContain(directChild);
    expect(parent.transformChildren).toContain(noneChild);
    expect(parent.transformChildren).toContain(collider);

    engine.global.currentStage = "WRITE_2";
    parent.writeTransformRecursive();

    expect(parent.writeCount).toBe(1);
    expect(directChild.writeCount).toBe(1);
    expect(directGrandchild.writeCount).toBe(1);
    // A none-mode child is pruned together with its subtree.
    expect(noneChild.writeCount).toBe(0);
    expect(noneGrandchild.writeCount).toBe(0);
  });

  test("throws when invoked during a read stage", () => {
    const engine = createEngine();
    const parent = new WriteSpyObject(engine);
    parent.hydrate();
    engine.global.currentStage = "READ_1";
    expect(() => parent.writeTransformRecursive()).toThrow(/prohibited/);
  });

  // Pointer handlers run at IDLE, and committing geometry synchronously on
  // pointerup is a supported pattern. Style writes only invalidate layout, so
  // this matches writeTransform/writeDom; only recursive READS force layout.
  test("permits a synchronous write at IDLE, matching writeTransform", () => {
    const engine = createEngine();
    const parent = new WriteSpyObject(engine);
    parent.hydrate();
    const child = new WriteSpyObject(engine);
    child.hydrate();
    parent.appendChild(child);

    engine.global.currentStage = "IDLE";
    expect(() => parent.writeTransformRecursive()).not.toThrow();
    expect(parent.writeCount).toBe(1);
    expect(child.writeCount).toBe(1);
  });
});

describe("Collider.containsWorldPoint", () => {
  test("circle: tests distance to the world center, and follows its parent", () => {
    const engine = createEngine();
    const parent = new BaseObject(engine);
    parent.hydrate();
    parent.worldTransform = { x: 100, y: 200 };
    const circle = new CircleCollider(engine, parent, 0, 0, 15);
    circle.hydrate();
    parent.addCollider(circle);

    expect(circle.containsWorldPoint(100, 200)).toBe(true); // center
    expect(circle.containsWorldPoint(110, 200)).toBe(true); // dist 10 <= 15
    expect(circle.containsWorldPoint(120, 200)).toBe(false); // dist 20 > 15

    // No collision sweep has run; moving the parent still updates the test
    // synchronously (epoch-invalidated bounds).
    parent.worldTransform = { x: 300, y: 300 };
    expect(circle.containsWorldPoint(300, 300)).toBe(true);
    expect(circle.containsWorldPoint(100, 200)).toBe(false);
  });

  test("rect: tests the world bounds box", () => {
    const engine = createEngine();
    const parent = new BaseObject(engine);
    parent.hydrate();
    parent.worldTransform = { x: 100, y: 200 };
    const rect = new RectCollider(engine, parent, 10, 20, 30, 40);
    rect.hydrate();
    parent.addCollider(rect);
    // World box: left 110, top 220, right 140, bottom 260.
    expect(rect.containsWorldPoint(120, 240)).toBe(true);
    expect(rect.containsWorldPoint(110, 220)).toBe(true); // corner inclusive
    expect(rect.containsWorldPoint(200, 240)).toBe(false);
    expect(rect.containsWorldPoint(120, 300)).toBe(false);
  });
});

test("direct transform properties preserve local and world notification semantics", () => {
  const environment = testEnvironment();
  class ObservedObject extends BaseObject {
    changes = 0;
    protected override onTransformChange(): void {
      this.changes++;
    }
  }
  const object = new ObservedObject(environment.createEngine());
  object.hydrate();
  const collider = new RectCollider(object.engine, object, 0, 0, 20, 10);
  object.addCollider(collider);
  expect(collider.worldBoundsSnapshot).toMatchObject({
    x: 0,
    y: 0,
    width: 20,
    height: 10,
  });
  const originalChanges = object.changes;
  object.transform.local = { x: 10, y: 20, scaleX: 2, scaleY: 3 };
  expect(object.changes).toBe(originalChanges);
  expect(collider.worldBoundsSnapshot).toMatchObject({
    x: 10,
    y: 20,
    width: 40,
    height: 30,
  });
  object.transform.world = { x: 30, y: 40, scaleX: 1, scaleY: 1 };
  expect(object.changes).toBe(originalChanges + 1);
  expect(object.localTransform).toEqual({ x: 30, y: 40, scaleX: 1, scaleY: 1 });
  expect(collider.worldBoundsSnapshot).toMatchObject({
    x: 30,
    y: 40,
    width: 20,
    height: 10,
  });
});
