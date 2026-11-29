// YouTube thumbnail (1280x720). The phone is a frame from the recorded take: the guide's ring on Android's real Settings.
import React from "react";
import { AbsoluteFill, Img, staticFile } from "remotion";

const INK = "#1d2433", SAFFRON = "#f57c00";
const FONT = '-apple-system, "Helvetica Neue", "Kohinoor Devanagari", "Noto Sans Devanagari", sans-serif';

export const Thumbnail: React.FC = () => (
  <AbsoluteFill style={{ background: INK, color: "#fff", fontFamily: FONT }}>
    <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 18, background: SAFFRON }} />
    <div style={{ position: "absolute", left: 80, top: 70, width: 720 }}>
      <div style={{ display: "inline-block", background: SAFFRON, borderRadius: 40, padding: "10px 26px", fontSize: 30, fontWeight: 800 }}>VOICE-FIRST · FOR INDIA’S ELDERS</div>
      <div style={{ fontSize: 124, fontWeight: 800, lineHeight: 1.0, marginTop: 40, whiteSpace: "nowrap" }}>Just say it.</div>
      <div style={{ fontSize: 66, fontWeight: 800, marginTop: 26 }}>
        बोलो गाइड <span style={{ color: SAFFRON }}>Bolo Guide</span>
      </div>
      <div style={{ display: "inline-flex", alignItems: "center", gap: 18, background: "#fff", color: INK, borderRadius: 30, padding: "18px 34px", fontSize: 54, fontWeight: 800, marginTop: 44 }}>
        <span style={{ fontSize: 50 }}>🎤</span>“अक्षर बड़े करो”
      </div>
    </div>
    <Img src={staticFile("thumb-phone.jpg")} style={{ position: "absolute", right: 104, top: 30, height: 660, borderRadius: 42, rotate: "4deg", boxShadow: "0 30px 80px rgba(0,0,0,.55)" }} />
  </AbsoluteFill>
);
