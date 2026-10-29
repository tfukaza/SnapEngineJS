import { expect, test } from "bun:test";
import { BaseObject } from "@snap-engine/core";
import { testEnvironment, useEngineEnvironment } from "../../_support/engine";

useEngineEnvironment();

test("task replacement is scoped to its object and stage, and cancellation can be restored", async () => {
  const environment = testEnvironment();
  const engine = environment.createEngine();
  const first = new BaseObject(engine);
  const second = new BaseObject(engine);
  first.hydrate();
  second.hydrate();
  const calls: string[] = [];
  const owners: BaseObject[] = [];
  const superseded = first.schedule(
    () => {
      calls.push("superseded");
    },
    { stage: "READ_1", taskId: "shared" },
  );
  first.schedule(
    () => {
      calls.push("replacement");
    },
    { stage: "READ_1", taskId: "shared" },
  );
  superseded.cancel();
  second.schedule(
    () => {
      calls.push("other-object");
    },
    { stage: "READ_1", taskId: "shared" },
  );
  first.schedule(
    () => {
      calls.push("write");
    },
    { stage: "WRITE_1", taskId: "shared" },
  );
  const restored = first.schedule(
    () => {
      calls.push("canceled");
    },
    { stage: "READ_1" },
  );
  restored.cancel();
  restored.addCallback(function (this: BaseObject) {
    owners.push(this);
    calls.push("restored");
  });
  restored.addCallback(function (this: BaseObject) {
    owners.push(this);
    calls.push("appended");
  });

  await environment.runFrame();

  expect(calls).toEqual([
    "replacement",
    "restored",
    "appended",
    "other-object",
    "write",
  ]);
  expect(owners).toEqual([first, first]);
});

test("work queued during a stage defers that stage but can join a later stage", async () => {
  const environment = testEnvironment();
  const object = new BaseObject(environment.createEngine());
  object.hydrate();
  const calls: string[] = [];
  object.schedule(
    () => {
      calls.push("read");
      object.schedule(
        () => {
          calls.push("next-read");
        },
        { stage: "READ_1" },
      );
      object.schedule(
        () => {
          calls.push("write");
        },
        { stage: "WRITE_1" },
      );
    },
    { stage: "READ_1" },
  );

  await environment.runFrame();
  expect(calls).toEqual(["read", "write"]);
  await environment.runFrame();
  expect(calls).toEqual(["read", "write", "next-read"]);
});
