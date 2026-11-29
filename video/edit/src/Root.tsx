import React from "react";
import { Composition, Still } from "remotion";
import { Demo, FPS, totalFrames } from "./Composition";
import { Thumbnail } from "./Thumbnail";

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition id="BoloGuideDemo" component={Demo} durationInFrames={totalFrames} fps={FPS} width={1920} height={1080} />
      <Still id="Thumbnail" component={Thumbnail} width={1280} height={720} />
    </>
  );
};
