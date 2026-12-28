/**
 * Dream 2.0 — BEAT DROP Track Library & Deterministic Chart Generator
 * 4 distinct, genuinely groovy electronic & chill tracks (92-136 BPM) with 4-bar chord progressions,
 * dynamic stems (drums, bass, chords, lead), and musical Tap + Hold beatmaps.
 */

export const BEAT_DROP_TRACKS = [
  {
    id: "sunday-breeze",
    title: "SUNDAY BREEZE",
    subtitle: "全齡舒緩 · 暖調晨光慢歌",
    genre: "Warm Chill",
    difficulty: "舒緩",
    stars: 1,
    bpm: 92,
    rootMidi: 60, // C major (warm all-white-key pentatonic feedback)
    accent: "#f4a261",
    secondary: "#ffe08a",
    totalBars: 16,
    mix: { kick: 0.62, snare: 0.42, hat: 0.45, chord: 0.85, bass: 0.72, lead: 0.82 },
    // Gentle half-time chill groove (16th-note patterns)
    kick:  [1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0],
    snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
    hat:   [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 2, 0],
    // 4-bar warm major progression: C -> Am -> F -> G
    chords: [
      [60, 64, 67],
      [57, 60, 64],
      [53, 57, 60],
      [55, 59, 62],
    ],
    // Spacious quarter-note warm bassline
    bassBars: [
      [48, 0, 0, 0, 48, 0, 0, 0, 48, 0, 0, 0, 52, 0, 50, 0],
      [45, 0, 0, 0, 45, 0, 0, 0, 45, 0, 0, 0, 48, 0, 47, 0],
      [41, 0, 0, 0, 41, 0, 0, 0, 41, 0, 0, 0, 45, 0, 43, 0],
      [43, 0, 0, 0, 43, 0, 0, 0, 43, 0, 0, 0, 47, 0, 43, 0],
    ],
    // Bright C-major pentatonic melody hook
    leadBars: [
      [72, 0, 0, 0, 76, 0, 0, 0, 74, 0, 0, 0, 72, 0, 0, 0],
      [69, 0, 0, 0, 72, 0, 0, 0, 76, 0, 0, 0, 74, 0, 0, 0],
      [72, 0, 0, 0, 77, 0, 0, 0, 76, 0, 0, 0, 72, 0, 0, 0],
      [74, 0, 0, 0, 76, 0, 0, 0, 79, 0, 0, 0, 76, 0, 0, 0],
    ],
    // Spacious all-ages beatmap: strictly quarter-note+ spacing (min gap 652ms), zero 8th-note clusters
    chartSections: [
      // Section A (bars 1-4): relaxed half-note breathing intro
      [
        { b: 0 }, { b: 2 }, { b: 4 }, { b: 6, hold: 1.5 },
        { b: 8 }, { b: 10 }, { b: 12 }, { b: 14, hold: 1.5 },
      ],
      // Section B (bars 5-8): steady walking quarter-notes
      [
        { b: 0 }, { b: 1 }, { b: 2 }, { b: 4 }, { b: 5 }, { b: 6, hold: 1.5 },
        { b: 8 }, { b: 9 }, { b: 10 }, { b: 12 }, { b: 13 }, { b: 14, hold: 1.5 },
      ],
      // Section C (bars 9-12): warm melodic phrasing with gentle holds
      [
        { b: 0 }, { b: 1 }, { b: 2, hold: 1.0 },
        { b: 4 }, { b: 5 }, { b: 6 }, { b: 7 },
        { b: 8 }, { b: 9 }, { b: 10, hold: 1.5 },
        { b: 12 }, { b: 13 }, { b: 14, hold: 1.5 },
      ],
      // Section D (bars 13-16): joyful steady finale
      [
        { b: 0 }, { b: 1 }, { b: 2 }, { b: 3 },
        { b: 4 }, { b: 5 }, { b: 6, hold: 1.5 },
        { b: 8 }, { b: 9 }, { b: 10 }, { b: 11 },
        { b: 12 }, { b: 13 }, { b: 14, hold: 2.0 },
      ],
    ],
  },
  {
    id: "neon-pulse",
    title: "NEON PULSE",
    subtitle: "輕鬆入門 · 復古合成波",
    genre: "Synthwave",
    difficulty: "入門",
    stars: 1,
    bpm: 116,
    rootMidi: 57, // A minor
    accent: "#00f5d4",
    secondary: "#7b61ff",
    totalBars: 16,
    // 16th-note drum patterns (length 16)
    kick:  [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
    snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
    hat:   [1, 0, 1, 0, 1, 0, 2, 0, 1, 0, 1, 0, 1, 0, 2, 0],
    // 4-bar chord progression: Am -> F -> C -> G
    chords: [
      [57, 60, 64],
      [53, 57, 60],
      [60, 64, 67],
      [55, 59, 62],
    ],
    // 4-bar rolling 8th-note synthwave bassline (MIDI, 0 = rest)
    bassBars: [
      [45, 0, 45, 0, 45, 0, 45, 0, 45, 0, 45, 0, 48, 0, 47, 0],
      [41, 0, 41, 0, 41, 0, 41, 0, 41, 0, 41, 0, 45, 0, 43, 0],
      [48, 0, 48, 0, 48, 0, 48, 0, 48, 0, 48, 0, 50, 0, 48, 0],
      [43, 0, 43, 0, 43, 0, 43, 0, 43, 0, 45, 0, 47, 0, 43, 0],
    ],
    // 4-bar catchy lead hook
    leadBars: [
      [69, 0, 0, 0, 72, 0, 76, 0, 0, 0, 74, 0, 72, 0, 0, 0],
      [69, 0, 0, 0, 72, 0, 77, 0, 0, 0, 76, 0, 72, 0, 0, 0],
      [72, 0, 0, 0, 76, 0, 79, 0, 0, 0, 76, 0, 74, 0, 0, 0],
      [71, 0, 0, 0, 74, 0, 76, 0, 79, 0, 76, 0, 74, 0, 71, 0],
    ],
    // Beatmap phrases per 4-bar block (beat offsets 0..15.75, optional holdBeats)
    chartSections: [
      // Section A (bars 1-4): gentle quarter notes
      [
        { b: 0 }, { b: 1 }, { b: 2 }, { b: 3 },
        { b: 4 }, { b: 5 }, { b: 6, hold: 1.5 },
        { b: 8 }, { b: 9 }, { b: 10 }, { b: 11 },
        { b: 12 }, { b: 13 }, { b: 14, hold: 1.5 },
      ],
      // Section B (bars 5-8): add playful 8th-note pairs
      [
        { b: 0 }, { b: 1 }, { b: 2 }, { b: 2.5 }, { b: 3 },
        { b: 4 }, { b: 5 }, { b: 6, hold: 1.5 },
        { b: 8 }, { b: 9 }, { b: 10 }, { b: 10.5 }, { b: 11 },
        { b: 12 }, { b: 13 }, { b: 14 }, { b: 15 },
      ],
      // Section C (bars 9-12): melodic groove
      [
        { b: 0 }, { b: 0.5 }, { b: 1 }, { b: 2 }, { b: 3 },
        { b: 4, hold: 1.0 }, { b: 5.5 }, { b: 6 }, { b: 7 },
        { b: 8 }, { b: 8.5 }, { b: 9 }, { b: 10 }, { b: 11 },
        { b: 12 }, { b: 13 }, { b: 14, hold: 1.5 },
      ],
      // Section D (bars 13-15): joyful finale
      [
        { b: 0 }, { b: 1 }, { b: 1.5 }, { b: 2 }, { b: 3 },
        { b: 4 }, { b: 5 }, { b: 5.5 }, { b: 6, hold: 1.5 },
        { b: 8 }, { b: 9 }, { b: 10 }, { b: 10.5 }, { b: 11 }, { b: 12, hold: 2.0 },
      ],
    ],
  },
  {
    id: "midnight-groove",
    title: "MIDNIGHT GROOVE",
    subtitle: "律動中級 · 都會電子浩室",
    genre: "Lo-Fi House",
    difficulty: "律動",
    stars: 2,
    bpm: 126,
    rootMidi: 62, // D minor
    accent: "#ff6b9d",
    secondary: "#ffd166",
    totalBars: 16,
    kick:  [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0],
    snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1],
    hat:   [0, 0, 2, 0, 0, 0, 2, 0, 0, 0, 2, 0, 0, 1, 2, 1],
    // Dm7 -> Bbmaj7 -> Gm7 -> A7
    chords: [
      [62, 65, 69, 72],
      [58, 62, 65, 69],
      [55, 58, 62, 65],
      [57, 61, 64, 67],
    ],
    bassBars: [
      [50, 0, 0, 50, 0, 0, 53, 0, 50, 0, 0, 48, 0, 50, 0, 0],
      [46, 0, 0, 46, 0, 0, 50, 0, 46, 0, 0, 45, 0, 46, 0, 0],
      [43, 0, 0, 43, 0, 0, 46, 0, 43, 0, 0, 45, 0, 46, 0, 0],
      [45, 0, 0, 45, 0, 0, 49, 0, 52, 0, 49, 0, 45, 0, 48, 0],
    ],
    leadBars: [
      [74, 0, 77, 0, 0, 74, 72, 0, 69, 0, 0, 72, 74, 0, 0, 0],
      [70, 0, 74, 0, 0, 77, 74, 0, 70, 0, 0, 69, 70, 0, 0, 0],
      [67, 0, 70, 0, 0, 74, 70, 0, 67, 0, 70, 0, 74, 0, 0, 0],
      [73, 0, 76, 0, 79, 0, 76, 0, 73, 0, 69, 0, 73, 0, 76, 0],
    ],
    chartSections: [
      [
        { b: 0 }, { b: 1 }, { b: 2 }, { b: 3 },
        { b: 4 }, { b: 5 }, { b: 5.5 }, { b: 6, hold: 1.5 },
        { b: 8 }, { b: 9 }, { b: 10 }, { b: 10.5 }, { b: 11 },
        { b: 12 }, { b: 13 }, { b: 14 }, { b: 14.5 }, { b: 15 },
      ],
      [
        { b: 0 }, { b: 0.75 }, { b: 1.5 }, { b: 2 }, { b: 3 },
        { b: 4 }, { b: 4.75 }, { b: 5.5 }, { b: 6, hold: 1.5 },
        { b: 8 }, { b: 8.75 }, { b: 9.5 }, { b: 10 }, { b: 11 },
        { b: 12 }, { b: 12.5 }, { b: 13 }, { b: 14, hold: 1.5 },
      ],
      [
        { b: 0 }, { b: 0.5 }, { b: 1 }, { b: 2 }, { b: 2.5 }, { b: 3 },
        { b: 4 }, { b: 5, hold: 1.0 }, { b: 6.5 }, { b: 7 },
        { b: 8 }, { b: 8.5 }, { b: 9 }, { b: 10 }, { b: 10.5 }, { b: 11 },
        { b: 12 }, { b: 13 }, { b: 13.5 }, { b: 14 }, { b: 15 },
      ],
      [
        { b: 0 }, { b: 0.75 }, { b: 1.5 }, { b: 2 }, { b: 2.5 }, { b: 3 },
        { b: 4, hold: 1.25 }, { b: 5.5 }, { b: 6 }, { b: 6.5 }, { b: 7 },
        { b: 8 }, { b: 8.5 }, { b: 9 }, { b: 10 }, { b: 11 }, { b: 12, hold: 2.0 },
      ],
    ],
  },
  {
    id: "hyper-nova",
    title: "HYPER NOVA",
    subtitle: "極速挑戰 · 未來低音電音",
    genre: "Future Bass",
    difficulty: "挑戰",
    stars: 3,
    bpm: 136,
    rootMidi: 65, // F minor
    accent: "#ffd166",
    secondary: "#ff4d6d",
    totalBars: 16,
    kick:  [1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0],
    snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
    hat:   [1, 1, 2, 1, 1, 1, 2, 1, 1, 1, 2, 1, 1, 1, 2, 1],
    // Fm -> Db -> Ab -> Eb
    chords: [
      [53, 56, 60, 65],
      [49, 53, 56, 61],
      [56, 60, 63, 68],
      [51, 55, 58, 63],
    ],
    bassBars: [
      [41, 0, 0, 41, 0, 0, 41, 0, 44, 0, 41, 0, 0, 41, 44, 0],
      [37, 0, 0, 37, 0, 0, 37, 0, 41, 0, 37, 0, 0, 37, 41, 0],
      [44, 0, 0, 44, 0, 0, 44, 0, 48, 0, 44, 0, 0, 44, 46, 0],
      [39, 0, 0, 39, 0, 0, 39, 0, 43, 0, 39, 0, 41, 0, 43, 0],
    ],
    leadBars: [
      [72, 0, 75, 77, 0, 75, 72, 0, 68, 0, 72, 0, 75, 0, 72, 0],
      [73, 0, 77, 80, 0, 77, 73, 0, 68, 0, 73, 0, 77, 0, 73, 0],
      [75, 0, 79, 80, 0, 79, 75, 0, 72, 0, 75, 0, 80, 0, 79, 0],
      [75, 0, 77, 79, 0, 75, 70, 0, 75, 0, 79, 0, 82, 0, 79, 0],
    ],
    chartSections: [
      [
        { b: 0 }, { b: 0.75 }, { b: 1.5 }, { b: 2 }, { b: 3 },
        { b: 4 }, { b: 4.5 }, { b: 5 }, { b: 6, hold: 1.25 },
        { b: 8 }, { b: 8.75 }, { b: 9.5 }, { b: 10 }, { b: 11 },
        { b: 12 }, { b: 12.5 }, { b: 13 }, { b: 13.5 }, { b: 14 }, { b: 15 },
      ],
      [
        { b: 0 }, { b: 0.5 }, { b: 1 }, { b: 1.5 }, { b: 2 }, { b: 3 },
        { b: 4, hold: 1.0 }, { b: 5.5 }, { b: 6 }, { b: 6.5 }, { b: 7 },
        { b: 8 }, { b: 8.5 }, { b: 9 }, { b: 9.5 }, { b: 10 }, { b: 11 },
        { b: 12 }, { b: 12.75 }, { b: 13.5 }, { b: 14, hold: 1.5 },
      ],
      [
        { b: 0 }, { b: 0.5 }, { b: 1 }, { b: 1.75 }, { b: 2.5 }, { b: 3 }, { b: 3.5 },
        { b: 4 }, { b: 4.5 }, { b: 5 }, { b: 6, hold: 1.25 },
        { b: 8 }, { b: 8.5 }, { b: 9 }, { b: 9.75 }, { b: 10.5 }, { b: 11 }, { b: 11.5 },
        { b: 12 }, { b: 12.5 }, { b: 13 }, { b: 13.5 }, { b: 14 }, { b: 14.5 }, { b: 15 },
      ],
      [
        { b: 0 }, { b: 0.5 }, { b: 1 }, { b: 1.5 }, { b: 2 }, { b: 2.5 }, { b: 3 },
        { b: 4, hold: 1.0 }, { b: 5.5 }, { b: 6 }, { b: 6.5 }, { b: 7 },
        { b: 8 }, { b: 8.5 }, { b: 9 }, { b: 9.5 }, { b: 10 }, { b: 10.5 }, { b: 11 }, { b: 12, hold: 2.0 },
      ],
    ],
  },
];

export function getTrackById(id) {
  return BEAT_DROP_TRACKS.find((t) => t.id === id) || BEAT_DROP_TRACKS[0];
}

export function buildTrackChart(track) {
  const secPerBeat = 60 / track.bpm;
  // Bar 0 (beats 0..3) is a clean 4-beat visual + drum count-in
  const countInBeats = 4;
  const notes = [];
  let idCounter = 1;

  for (let s = 0; s < track.chartSections.length; s++) {
    const sectionBaseBeat = countInBeats + s * 16;
    const items = track.chartSections[s];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const beat = sectionBaseBeat + item.b;
      const holdBeats = item.hold || 0;
      const endBeat = beat + holdBeats;
      notes.push({
        id: idCounter++,
        type: holdBeats > 0 ? "hold" : "tap",
        beat,
        timeSec: beat * secPerBeat,
        holdBeats,
        endBeat,
        endTimeSec: endBeat * secPerBeat,
        judged: false,
        result: null,
        holding: false,
        holdFinished: false,
        nextTickBeat: beat + 0.5,
      });
    }
  }

  notes.sort((a, b) => a.timeSec - b.timeSec);
  const totalBeats = countInBeats + track.totalBars * 4;
  const durationSec = totalBeats * secPerBeat;
  return { notes, secPerBeat, countInBeats, totalBeats, durationSec };
}
