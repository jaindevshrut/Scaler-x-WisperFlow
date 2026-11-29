import React from "react";
import { Composition } from "remotion";
import { Demo, FPS, totalFrames } from "./Composition";

export const RemotionRoot: React.FC = () => {
  return <Composition id="BoloGuideDemo" component={Demo} durationInFrames={totalFrames} fps={FPS} width={1920} height={1080} />;
};
