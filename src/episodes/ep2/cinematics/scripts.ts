import { dialogueScript, type CinematicScript } from "@/shared/cinematics/timeline";
export const SOPHAL_SCENE = dialogueScript("ep2-sophal", "Sophal’s room", [
  ["Sora", "Sok’s map led me here. You kept my great-grandfather’s box."],
  ["Monk Sophal", "Yay Mey brought it in 1912. The spirit gave it back full of dirt."],
  ["Monk Sophal", "That meant the deal was accepted. Sok asked for it last year. I told him no."],
  ["Sora", "And tonight?"],
  [
    "Monk Sophal",
    "Tonight it belongs to the named person. Only the named person can break a seal.",
  ],
  [
    "Monk Sophal",
    "The spirit cares about the truth most of all. Remember that when the old memory returns.",
  ],
  [
    "Monk Sophal",
    "The hungry dead cannot see. They listen to dry leaves under your feet, and to your breath.",
  ],
  [
    "Monk Sophal",
    "Crouch on the moss. Hold your breath only for a short time. The lamp cover closes without using a match.",
  ],
  [
    "Monk Sophal",
    "Find the four silver flowers. Leave food for your family’s dead. Save the rice for them.",
  ],
  [
    "Monk Sophal",
    "Throw empty bowls to lead the hungry dead away. There is oil on my table. Rest here when you need to.",
  ],
  ["Monk Sophal", "Take this thread. Keep it safe. You will need it on the last night."],
]);
export const HARVEST_SCENE: CinematicScript = {
  id: "ep2-harvest",
  title: "The harvest · 1909",
  duration: 24,
  cues: [
    { at: 1, duration: 5, speaker: "Chea", text: "Before the hunger came, we had this." },
    {
      at: 8,
      duration: 6,
      speaker: "Chea",
      text: "The rice was picked. My children laughed by the fire.",
    },
    {
      at: 17,
      duration: 5.5,
      speaker: "Chea",
      text: "I thought a full rice barn meant we were safe.",
    },
  ],
};
export const FAMINE_SCENE: CinematicScript = {
  id: "ep2-famine",
  title: "The same village · 1910",
  duration: 14,
  cues: [
    { at: 1, duration: 5, speaker: "Chea", text: "One bad season. That was all it took." },
    {
      at: 7,
      duration: 6,
      speaker: "Chea",
      text: "No rice. No medicine. The coughing did not stop when the sun came up.",
    },
  ],
};
export const BARGAIN_SCENE = dialogueScript("ep2-bargain", "The forest shrine · 1910", [
  ["Chea", "My hands are shaking. This silver box is all I have left."],
  ["The Spirit", "What do you want, Chea?"],
]);
export const COLLAPSE_SCENE: CinematicScript = {
  id: "ep2-collapse",
  title: "The library",
  duration: 8,
  cues: [
    { at: 0.5, duration: 3, speaker: "Sora", text: "The page… I was inside the page." },
    {
      at: 4,
      duration: 3.6,
      speaker: "Sora",
      text: "The roof is breaking! Across the bridge. Back to Chea’s stupa.",
    },
  ],
};
export const DAWN_SCENE: CinematicScript = {
  id: "ep2-dawn",
  title: "The dawn offering · 4:00 AM",
  duration: 14,
  cues: [
    { at: 1, duration: 4, speaker: "Sora", text: "I give the dirt back to you." },
    {
      at: 6,
      duration: 6.5,
      speaker: "Sora",
      text: "I will not leave your names buried with that promise.",
    },
  ],
};
export const PHOTO_SCENE = dialogueScript("ep2-photograph", "Inside the box", [
  ["Sora", "Uncle Sok. Wearing a doctor’s white coat."],
  ["Sora", "Tonle Sap clinic. Nineteen twenty."],
  ["Sora", "Mother? You were…"],
  ["Sora", "The second mark. Three nights left."],
]);
