import { BaseObject, ElementObject } from "@snap-engine/core";
import type { pointerMoveProp } from "@snap-engine/core";

class Background extends ElementObject {
  _tileSize: number = 40;

  constructor(engine: any, parent: BaseObject | null) {
    super(engine, parent);
    this.event.global.pointerMove = this.moveBackground;
    this.style = {
      position: "absolute",
      top: "0",
      left: "0",
      backgroundSize: `${this._tileSize}px ${this._tileSize}px`,
    };
  }

  /** Sizes the background after its camera and host are active. */
  protected override hydrateResources(): void {
    super.hydrateResources();
    this.moveBackground();
  }

  moveBackground(_?: pointerMoveProp) {
    const x = this.engine.camera?.cameraPositionX ?? 0;
    const y = this.engine.camera?.cameraPositionY ?? 0;
    const width =
      (this.engine.camera?.cameraWidth ??
        this.engine.containerElement?.clientWidth ??
        0) * 5;
    const height =
      (this.engine.camera?.cameraHeight ??
        this.engine.containerElement?.clientHeight ??
        0) * 5;
    this.worldTransform = {
      x: Math.floor(x! / this._tileSize) * this._tileSize - width / 2,
      y: Math.floor(y! / this._tileSize) * this._tileSize - height / 2,
    };
    this.style = {
      width: `${width}px`,
      height: `${height}px`,
    };
    this.schedule(() => this.writeDom(), {
      stage: "WRITE_1",
      queueId: "WRITE_1",
    });
  }
}

export { Background };
