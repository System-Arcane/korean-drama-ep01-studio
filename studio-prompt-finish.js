(() => {
  "use strict";
  const holdSeconds = 1;
  const korean = Object.freeze({
    audio: "지정된 대사와 장면 속 생활음만 들린다. 전 구간 BGM 없음.",
    pace: "인물들은 빠르게 말하지 않는다. 자연스러운 쉼을 두고 여유 있게 말한다.",
    heading: "마지막 컷 마무리",
    hold: Object.freeze([
      "마지막 대사와 주요 동작이 끝난 뒤, 같은 구도에서 약 1초 더 이어간다.",
      "인물이 화면에 보이면 상대를 보던 시선을 유지하고, 말을 마치며 생긴 작은 미소가 자연스럽게 잦아든다.",
      "호흡과 눈 깜빡임은 평소처럼 자연스럽게 이어진다.",
      "카메라는 고정하고, 그 작은 반응이 끝난 뒤 컷한다.",
      "추가 대사나 장면 전환 없이 마무리한다.",
      "소품 인서트에서는 원래 화면에 보이던 손과 소품의 끝 상태를 그대로 유지한다.",
    ]),
  });

  function englishAudio({ hasDialogue }) {
    return hasDialogue
      ? "Use only the specified dialogue and natural sounds from the scene. No BGM throughout. Let the characters speak at an unhurried, natural pace, with their normal pauses and breathing."
      : "Use only natural sounds from the scene. No BGM throughout. Keep the shot free of dialogue.";
  }

  function englishHold({ from, to }) {
    return from + "–" + to + "s — FINAL HOLD. Once the final line and main action end, continue in the same framing for about one second. In a face shot, maintain the established eyeline and let the small smile from the line settle naturally. Keep breathing and blinking at their normal rhythm. In a prop insert, hold the hands and prop in their final position. Keep the camera locked until the reaction ends. End the shot without added dialogue or a scene change.";
  }

  const koreanRules = [
    korean.audio,
    korean.pace,
    korean.heading + "\n" + korean.hold.join("\n"),
    "마무리는 마지막 컷 내부에서 진행한다. 지정된 대사와 주요 동작의 속도를 유지하고, 생성 길이가 부족하면 같은 컷의 마지막 상태에서 이어 생성하여 약 1초를 채운다. 대본에 지정된 암전이나 제목은 여운이 끝난 뒤 후편집한다.",
  ];
  const api = Object.freeze({ holdSeconds, korean, koreanRules, englishAudio, englishHold });
  globalThis.StudioPromptFinish = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
