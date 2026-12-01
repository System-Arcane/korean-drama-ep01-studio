(() => {
  "use strict";

  const actorColors = {
    "트랑": "#c86d45",
    "나디아": "#527c73",
    "루카스": "#5277a4",
    "아델": "#956c95",
    "김 선생님": "#586c7c",
    "정 선생님": "#5b6e81",
    "시우": "#476b9b",
    "준영": "#7e8556",
  };

  function applyState(mark, changes, transient) {
    for (const [key, value] of Object.entries(changes || {})) {
      if (!transient.includes(key)) mark[key] = value;
    }
  }

  function sceneCuts(spec, byNumber, covered) {
    const actors = new Map(Object.entries(spec.actors).map(([name, mark], index) => [name, {
      pose: "standing", facing: 0, visible: true, ...mark,
      id: spec.id + "-actor-" + (index + 1), name, color: actorColors[name] || mark.color,
    }]));
    const props = new Map(Object.entries(spec.props).map(([key, mark]) => [key, {
      visible: true, z: 0, ...mark, id: spec.id + "-" + key,
    }]));
    const cuts = [];
    for (const stage of spec.shots) {
      const shot = byNumber.get(stage.n);
      if (!shot || shot.parent !== spec.id || covered.has(shot.id)) {
        throw new Error("3화 프리비즈와 콘티의 컷 번호가 일치하지 않습니다.");
      }
      covered.add(shot.id);
      const lines = shot.conti.dialogue.map(line => ({
        speaker: line.speaker, text: line.display_text || line.text, offScreen: Boolean(line.off_screen),
      }));
      const cast = [...actors.values()].map(mark => {
        const before = { ...mark };
        const next = stage.actors?.[mark.name] || {};
        applyState(mark, next, ["activity", "gesture", "bend", "startDelay", "endAt", "armTarget"]);
        const activity = next.activity || (lines.some(line => line.speaker === mark.name && !line.offScreen) ? "speaking" : "idle");
        return { ...mark, activity: next.gesture ? activity + " " + next.gesture : activity,
          fromX: before.x, fromY: before.y, fromFacing: before.facing, fromPose: before.pose, fromVisible: before.visible,
          startDelay: next.startDelay, endAt: next.endAt, bend: next.bend, armTarget: actors.get(next.armTarget)?.id };
      });
      const placed = [...props].map(([key, mark]) => {
        const before = { ...mark };
        const next = stage.props?.[key] || {};
        applyState(mark, next, ["startDelay", "endAt", "releaseAt", "fall", "arcHeight", "stateAt"]);
        return { ...mark, fromX: before.x, fromY: before.y, fromZ: before.z, fromVisible: before.visible,
          fromScreen: before.screen, fromHand: before.hand, fromState: before.state,
          holderId: actors.get(mark.holder)?.id, fromHolderId: actors.get(before.holder)?.id,
          arcHeight: next.arcHeight, startDelay: next.startDelay ?? (next.fall ? 0.33 : undefined),
          endAt: next.endAt ?? next.releaseAt ?? (next.fall ? 0.74 : undefined), stateAt: next.stateAt };
      });
      const { prop, targets, ...camera } = stage.camera;
      const subjects = cast.filter(actor => targets?.includes(actor.name));
      const targetProp = props.get(prop);
      const midpoint = (axis, fallback) => {
        const values = subjects.map(actor => actor[axis]);
        return values.length ? (Math.min(...values) + Math.max(...values)) / 2 : fallback;
      };
      const resolvedCamera = {
        targetX: targetProp?.x ?? midpoint("x", spec.stage.width / 2),
        targetY: targetProp?.y ?? midpoint("y", spec.stage.depth / 2),
        yaw: 180, pitch: 16, zoom: 1, ...camera,
        subjectIds: targetProp ? [targetProp.id] : subjects.map(actor => actor.id),
      };
      cuts.push({ id: shot.id, sceneId: spec.id, number: shot.number, start: shot.start, end: shot.end, duration: shot.duration,
        cast, props: placed, camera: resolvedCamera, dialogue: lines, cue: shot.conti.content,
        blackout: Boolean(stage.blackout), blackoutAt: stage.blackoutAt });
    }
    return cuts;
  }

  function build(episode) {
    const shots = episode.items.filter(item => item.leaf);
    const byNumber = new Map(shots.map(shot => [shot.number, shot]));
    const covered = new Set();
    const scenes = [];
    const cuts = [];
    for (const spec of staging) {
      const scene = episode.script.scenes.find(item => item.id === spec.id);
      if (!scene) throw new Error("프리비즈 씬에 해당하는 3화 원문을 찾지 못했습니다.");
      const stage = spec.stage.time === "night" ? { ...spec.stage, setting: "room-night" } : spec.stage;
      scenes.push({ id: spec.id, title: scene.title, stage });
      cuts.push(...sceneCuts(spec, byNumber, covered));
    }
    if (shots.length !== cuts.length || shots.some((shot, index) => shot.id !== cuts[index].id)) {
      throw new Error("3화 프리비즈의 전체 컷 순서를 콘티와 맞춰 주세요.");
    }
    return { scenes, cuts };
  }
  const staging = [
  {
    "id": "S301",
    "stage": {
      "width": 10,
      "depth": 6,
      "setting": "room",
      "time": "morning"
    },
    "actors": {
      "나디아": {
        "x": 4.61,
        "y": 3.82,
        "facing": -31,
        "pose": "standing",
        "color": "#81a99a"
      },
      "트랑": {
        "x": 8.51,
        "y": 4.1,
        "facing": -94,
        "pose": "standing",
        "color": "#799cca"
      }
    },
    "props": {
      "desk": {
        "label": "창가 책상",
        "kind": "desk",
        "type": "fixture",
        "x": 3.44,
        "y": 4.35,
        "z": 0,
        "width": 2.5,
        "depth": 0.89,
        "height": 0.75,
        "size": 1.9,
        "color": "#b59b80"
      },
      "window": {
        "label": "창",
        "kind": "window",
        "type": "fixture",
        "x": 3.14,
        "y": 5.86,
        "z": 0.94,
        "width": 2.26,
        "depth": 0.1,
        "height": 1.32,
        "size": 1.5
      },
      "door": {
        "label": "출입문",
        "kind": "door",
        "type": "fixture",
        "x": 9.22,
        "y": 5.81,
        "z": 0,
        "width": 1.27,
        "depth": 0.13,
        "height": 2.11,
        "size": 1.25
      },
      "bed": {
        "label": "침대",
        "kind": "bed",
        "type": "fixture",
        "x": 1.23,
        "y": 4.4,
        "z": 0,
        "width": 1.35,
        "depth": 2.35,
        "height": 0.54,
        "size": 1.6
      },
      "chair": {
        "label": "책상 의자",
        "kind": "chair",
        "type": "fixture",
        "x": 4.17,
        "y": 5.04,
        "z": 0,
        "width": 0.57,
        "depth": 0.55,
        "height": 0.47,
        "size": 0.56
      },
      "familyFrame": {
        "label": "트랑 가족사진 액자",
        "kind": "frame",
        "type": "handheld",
        "x": 4.2,
        "y": 4.13,
        "z": 0.75,
        "width": 0.61,
        "depth": 0.08,
        "height": 0.48,
        "size": 0.52,
        "photoKey": "trang-family",
        "photoPeople": [
          "어머니",
          "아버지",
          "트랑",
          "언니",
          "남동생"
        ]
      },
      "bag": {
        "label": "나디아 가방",
        "kind": "bag",
        "type": "handheld",
        "x": 4.33,
        "y": 3.94,
        "z": 0.75,
        "width": 0.48,
        "depth": 0.29,
        "height": 0.39,
        "size": 0.38,
        "color": "#5b6f89"
      },
      "book": {
        "label": "책",
        "kind": "book",
        "type": "handheld",
        "x": 4.1,
        "y": 3.95,
        "z": 0.76,
        "width": 0.31,
        "depth": 0.25,
        "height": 0.05,
        "size": 0.26
      },
      "trangPhone": {
        "label": "트랑 휴대폰",
        "kind": "phone",
        "type": "handheld",
        "x": 8.3,
        "y": 4.08,
        "z": 0.91,
        "width": 0.25,
        "depth": 0.08,
        "height": 0.15,
        "size": 0.18,
        "visible": false
      }
    },
    "shots": [
      {
        "n": 1,
        "camera": {
          "targets": [
            "나디아",
            "트랑"
          ],
          "targetX": 5.9,
          "targetY": 4.4,
          "targetZ": 0.92,
          "yaw": 172,
          "pitch": 19,
          "zoom": 1.02,
          "fov": 63,
          "framing": "실내 전체숏"
        },
        "actors": {
          "나디아": {
            "activity": "reach"
          },
          "트랑": {
            "activity": "gesture"
          }
        }
      },
      {
        "n": 2,
        "camera": {
          "targets": [
            "트랑",
            "나디아"
          ],
          "targetX": 6.57,
          "targetY": 3.96,
          "targetZ": 1.05,
          "yaw": 151,
          "pitch": 14,
          "zoom": 0.98,
          "fov": 47,
          "framing": "문 쪽 사선 투숏"
        },
        "actors": {
          "트랑": {
            "activity": "speaking"
          },
          "나디아": {
            "activity": "reach"
          }
        },
        "props": {
          "book": {
            "holder": "나디아",
            "visible": false
          }
        }
      },
      {
        "n": 3,
        "camera": {
          "prop": "familyFrame",
          "targetX": 4.4,
          "targetY": 4.0,
          "targetZ": 0.53,
          "yaw": 178,
          "pitch": 27,
          "zoom": 1.22,
          "fov": 29,
          "framing": "책상 높이 인서트",
          "track": false,
          "overlay": false
        },
        "actors": {
          "나디아": {
            "x": 4.59,
            "y": 3.86,
            "facing": -108,
            "activity": "reach"
          }
        },
        "props": {
          "familyFrame": {
            "x": 4.63,
            "y": 3.79,
            "z": 0.04,
            "holder": null,
            "fall": true
          },
          "bag": {
            "holder": "나디아",
            "attachPoint": "back"
          }
        }
      },
      {
        "n": 4,
        "camera": {
          "targets": [
            "나디아"
          ],
          "targetX": 4.58,
          "targetY": 3.82,
          "targetZ": 0.78,
          "yaw": 155,
          "pitch": 8,
          "zoom": 1.35,
          "fov": 47,
          "framing": "낮은 사선 미디엄"
        },
        "actors": {
          "나디아": {
            "facing": 145,
            "activity": "reach",
            "bend": 0.64
          }
        },
        "props": {
          "familyFrame": {
            "holder": "나디아",
            "z": 0.94
          }
        }
      },
      {
        "n": 5,
        "camera": {
          "prop": "familyFrame",
          "yaw": 153,
          "pitch": 37,
          "zoom": 1.88,
          "fov": 29,
          "framing": "액자 가까이 인서트"
        },
        "actors": {
          "나디아": {
            "activity": "gesture",
            "facing": 108
          },
          "트랑": {
            "x": 5.61,
            "y": 3.48,
            "facing": -97,
            "activity": "gesture"
          }
        },
        "props": {
          "familyFrame": {
            "pointTarget": "어머니",
            "points": [
              "어머니"
            ]
          }
        }
      },
      {
        "n": 6,
        "camera": {
          "targets": [
            "나디아",
            "트랑"
          ],
          "targetX": 5.14,
          "targetY": 3.68,
          "targetZ": 1.13,
          "yaw": 147,
          "pitch": 15,
          "zoom": 1.3,
          "fov": 47,
          "framing": "액자 너머 투숏"
        },
        "actors": {
          "나디아": {
            "activity": "gesture"
          },
          "트랑": {
            "activity": "speaking"
          }
        },
        "props": {
          "familyFrame": {
            "pointTarget": "아버지",
            "points": [
              "아버지"
            ]
          }
        }
      },
      {
        "n": 7,
        "camera": {
          "targets": [
            "트랑"
          ],
          "targetX": 5.55,
          "targetY": 3.5,
          "targetZ": 1.2,
          "yaw": 245,
          "pitch": 12,
          "zoom": 1.39,
          "fov": 47,
          "framing": "나디아 어깨 너머 트랑"
        },
        "actors": {
          "나디아": {
            "activity": "speaking"
          },
          "트랑": {
            "facing": -70,
            "activity": "speaking"
          }
        },
        "props": {
          "familyFrame": {
            "pointTarget": null,
            "points": []
          }
        }
      },
      {
        "n": 8,
        "camera": {
          "targets": [
            "나디아",
            "트랑"
          ],
          "targetX": 6.75,
          "targetY": 4.49,
          "targetZ": 0.84,
          "yaw": 160,
          "pitch": 19,
          "zoom": 1.18,
          "fov": 63,
          "framing": "출입문 쪽 미디엄 와이드"
        },
        "actors": {
          "트랑": {
            "x": 9.46,
            "y": 5.78,
            "facing": 61,
            "activity": "run",
            "startDelay": 0.36,
            "visible": false
          },
          "나디아": {
            "x": 9.16,
            "y": 5.6,
            "facing": 68,
            "activity": "run",
            "startDelay": 0.36,
            "visible": false
          }
        },
        "props": {
          "familyFrame": {
            "holder": null,
            "x": 4.2,
            "y": 4.13,
            "z": 0.75,
            "releaseAt": 0.31
          },
          "trangPhone": {
            "holder": "트랑",
            "visible": true
          }
        }
      }
    ]
  },
  {
    "id": "S302",
    "stage": {
      "width": 10,
      "depth": 6,
      "setting": "classroom",
      "time": "day"
    },
    "actors": {
      "김 선생님": {
        "x": 5.49,
        "y": 5.03,
        "facing": -153,
        "pose": "standing",
        "color": "#9f91b8"
      },
      "트랑": {
        "x": 4.06,
        "y": 2.22,
        "facing": 0,
        "pose": "standing",
        "color": "#799cca"
      },
      "나디아": {
        "x": 5.7,
        "y": 2.35,
        "facing": -22,
        "pose": "seated",
        "color": "#81a99a"
      },
      "루카스": {
        "x": 4.0,
        "y": 4.17,
        "facing": 178,
        "pose": "seated",
        "color": "#d5ae64"
      },
      "아델": {
        "x": 5.7,
        "y": 4.17,
        "facing": -149,
        "pose": "seated",
        "color": "#c3899a"
      }
    },
    "props": {
      "board": {
        "label": "가족 소개하기",
        "kind": "board",
        "type": "fixture",
        "x": 5.0,
        "y": 5.8,
        "z": 0.9,
        "width": 4.08,
        "depth": 0.12,
        "height": 1.47,
        "size": 2.16,
        "title": "가족 소개하기",
        "rows": [
          "할아버지 · 할머니",
          "아버지 · 어머니",
          "형 · 오빠 · 누나 · 언니 · 남동생 · 여동생"
        ]
      },
      "table": {
        "label": "강의실 긴 테이블",
        "kind": "table",
        "type": "fixture",
        "x": 5.0,
        "y": 3.25,
        "z": 0,
        "width": 4.65,
        "depth": 1.16,
        "height": 0.74,
        "size": 2.0
      },
      "lectern": {
        "label": "교탁",
        "kind": "lectern",
        "type": "fixture",
        "x": 6.3,
        "y": 5.03,
        "z": 0,
        "width": 0.95,
        "depth": 0.56,
        "height": 0.9,
        "size": 0.86
      },
      "chairTrang": {
        "label": "트랑 좌석",
        "kind": "chair",
        "type": "fixture",
        "x": 4.06,
        "y": 2.35,
        "z": 0,
        "width": 0.61,
        "depth": 0.58,
        "height": 0.46,
        "size": 0.57
      },
      "chairNadia": {
        "label": "나디아 좌석",
        "kind": "chair",
        "type": "fixture",
        "x": 5.7,
        "y": 2.35,
        "z": 0,
        "width": 0.61,
        "depth": 0.58,
        "height": 0.46,
        "size": 0.57
      },
      "chairLucas": {
        "label": "루카스 좌석",
        "kind": "chair",
        "type": "fixture",
        "x": 4.0,
        "y": 4.17,
        "z": 0,
        "width": 0.61,
        "depth": 0.58,
        "height": 0.46,
        "size": 0.57
      },
      "chairAdele": {
        "label": "아델 좌석",
        "kind": "chair",
        "type": "fixture",
        "x": 5.7,
        "y": 4.17,
        "z": 0,
        "width": 0.61,
        "depth": 0.58,
        "height": 0.46,
        "size": 0.57
      },
      "lucasPhone": {
        "label": "루카스 가족사진 휴대폰",
        "kind": "phone",
        "type": "handheld",
        "x": 4.04,
        "y": 3.82,
        "z": 0.76,
        "width": 0.61,
        "depth": 0.08,
        "height": 0.33,
        "size": 0.42,
        "photoKey": "lucas-family",
        "photoPeople": [
          "할머니",
          "아버지",
          "형",
          "누나",
          "루카스"
        ],
        "visible": false
      }
    },
    "shots": [
      {
        "n": 9,
        "camera": {
          "targets": [
            "김 선생님",
            "트랑",
            "나디아",
            "루카스",
            "아델"
          ],
          "targetX": 5.0,
          "targetY": 3.81,
          "targetZ": 0.95,
          "yaw": 180,
          "pitch": 19,
          "zoom": 1.08,
          "fov": 63,
          "framing": "교실 정면 와이드"
        },
        "actors": {
          "트랑": {
            "y": 2.35,
            "pose": "seated",
            "activity": "sit"
          }
        }
      },
      {
        "n": 10,
        "camera": {
          "prop": "board",
          "targetX": 5.0,
          "targetY": 5.8,
          "targetZ": 1.63,
          "yaw": 180,
          "pitch": 6,
          "zoom": 0.59,
          "fov": 29,
          "framing": "칠판 인서트"
        }
      },
      {
        "n": 11,
        "camera": {
          "targets": [
            "김 선생님"
          ],
          "targetX": 5.45,
          "targetY": 4.94,
          "targetZ": 1.18,
          "yaw": 154,
          "pitch": 11,
          "zoom": 1.34,
          "fov": 47,
          "framing": "교탁 옆 선생님 미디엄"
        },
        "actors": {
          "김 선생님": {
            "facing": -120,
            "activity": "gesture"
          },
          "루카스": {
            "activity": "reach"
          }
        },
        "props": {
          "lucasPhone": {
            "visible": true,
            "holder": "루카스",
            "z": 1.02,
            "offsetX": 0.08,
            "offsetY": -0.38,
            "holderHeight": 1.02,
            "facing": 180
          }
        }
      },
      {
        "n": 12,
        "camera": {
          "targets": [
            "루카스",
            "트랑"
          ],
          "targetX": 4.12,
          "targetY": 3.4,
          "targetZ": 1.08,
          "yaw": 131,
          "pitch": 16,
          "zoom": 1.08,
          "fov": 47,
          "framing": "루카스와 맞은편 사선 투숏"
        },
        "actors": {
          "루카스": {
            "activity": "gesture",
            "gesture": "five"
          }
        }
      },
      {
        "n": 13,
        "camera": {
          "prop": "lucasPhone",
          "yaw": 176,
          "pitch": 43,
          "zoom": 2.0,
          "fov": 29,
          "framing": "휴대폰 위 인서트"
        },
        "actors": {
          "루카스": {
            "activity": "gesture"
          },
          "트랑": {
            "activity": "reach"
          }
        },
        "props": {
          "lucasPhone": {
            "pointTarget": "아버지",
            "points": [
              "아버지"
            ]
          }
        }
      },
      {
        "n": 14,
        "camera": {
          "prop": "lucasPhone",
          "yaw": 176,
          "pitch": 43,
          "zoom": 2.0,
          "fov": 29,
          "framing": "화면 가까운 인서트"
        },
        "actors": {
          "루카스": {
            "activity": "gesture"
          },
          "트랑": {
            "activity": "gesture"
          }
        },
        "props": {
          "lucasPhone": {
            "pointTarget": "누나",
            "points": [
              "할머니",
              "누나"
            ]
          }
        }
      },
      {
        "n": 15,
        "camera": {
          "targets": [
            "아델",
            "루카스"
          ],
          "targetX": 4.85,
          "targetY": 4.11,
          "targetZ": 1.06,
          "yaw": 158,
          "pitch": 13,
          "zoom": 1.31,
          "fov": 47,
          "framing": "아델·루카스 사선 투숏"
        },
        "actors": {
          "아델": {
            "facing": -97,
            "activity": "speaking"
          },
          "루카스": {
            "facing": 156,
            "activity": "gesture"
          }
        },
        "props": {
          "lucasPhone": {
            "pointTarget": "형",
            "points": [
              "형"
            ]
          }
        }
      },
      {
        "n": 16,
        "camera": {
          "targets": [
            "루카스"
          ],
          "targetX": 4.1,
          "targetY": 4.11,
          "targetZ": 1.12,
          "yaw": 120,
          "pitch": 10,
          "zoom": 1.27,
          "fov": 47,
          "framing": "아델 어깨 너머 루카스"
        },
        "actors": {
          "루카스": {
            "facing": 96,
            "activity": "speaking"
          },
          "아델": {
            "activity": "speaking"
          }
        },
        "props": {
          "lucasPhone": {
            "pointTarget": null
          }
        }
      },
      {
        "n": 17,
        "camera": {
          "targets": [
            "트랑",
            "나디아"
          ],
          "targetX": 4.9,
          "targetY": 2.36,
          "targetZ": 1.1,
          "yaw": 18,
          "pitch": 13,
          "zoom": 1.13,
          "fov": 47,
          "framing": "맞은편 청자 미디엄"
        },
        "actors": {
          "트랑": {
            "activity": "react"
          },
          "나디아": {
            "activity": "react"
          },
          "루카스": {
            "activity": "speaking"
          }
        }
      },
      {
        "n": 18,
        "camera": {
          "targets": [
            "루카스",
            "나디아"
          ],
          "targetX": 4.82,
          "targetY": 3.29,
          "targetZ": 1.1,
          "yaw": 113,
          "pitch": 15,
          "zoom": 1.06,
          "fov": 47,
          "framing": "루카스·나디아 투숏"
        },
        "actors": {
          "루카스": {
            "facing": 138,
            "activity": "speaking"
          },
          "나디아": {
            "facing": -41,
            "activity": "speaking"
          }
        }
      },
      {
        "n": 19,
        "camera": {
          "prop": "lucasPhone",
          "yaw": 176,
          "pitch": 43,
          "zoom": 2.16,
          "fov": 29,
          "framing": "폰 화면 인서트",
          "motion": "push"
        },
        "actors": {
          "루카스": {
            "activity": "reach",
            "gesture": "pinch"
          }
        },
        "props": {
          "lucasPhone": {
            "pointTarget": "누나",
            "points": [
              "누나"
            ],
            "screenZoom": 1.65
          }
        }
      }
    ]
  },
  {
    "id": "S303",
    "stage": {
      "width": 11,
      "depth": 6,
      "setting": "hallway"
    },
    "actors": {
      "트랑": {
        "x": 1.95,
        "y": 5.4,
        "facing": 135
      },
      "나디아": {
        "x": 2.65,
        "y": 5.55,
        "facing": 132
      },
      "아델": {
        "x": 3.2,
        "y": 5.35,
        "facing": 138
      },
      "정 선생님": {
        "x": 8.5,
        "y": 3.6,
        "facing": 270
      },
      "루카스": {
        "x": 2.6,
        "y": 5.6,
        "facing": 102,
        "visible": false
      }
    },
    "props": {
      "classroomDoor": {
        "label": "교실 문",
        "kind": "door",
        "type": "fixture",
        "x": 2.7,
        "y": 5.9,
        "width": 1.65,
        "depth": 0.16,
        "height": 2.35,
        "visible": true
      },
      "parcel": {
        "label": "소포 · From Emma",
        "kind": "parcel",
        "type": "handheld",
        "x": 8.2,
        "y": 3.6,
        "z": 1,
        "width": 0.42,
        "depth": 0.36,
        "height": 0.23,
        "holder": "정 선생님",
        "hand": "left",
        "forwardOffset": 0.28,
        "visible": true,
        "state": "닫힘",
        "screen": "From Emma"
      },
      "adelePhone": {
        "label": "아델 휴대폰",
        "kind": "phone",
        "type": "handheld",
        "x": 4.8,
        "y": 3.43,
        "z": 1,
        "width": 0.15,
        "depth": 0.07,
        "height": 0.25,
        "holder": "아델",
        "hand": "right",
        "forwardOffset": 0.2,
        "heightOffset": 0.25,
        "visible": false,
        "screen": "자매 사진 · 오른쪽이 언니",
        "photoKey": "adele-sister",
        "photoPeople": [
          "아델",
          "언니"
        ]
      },
      "magazine": {
        "label": "아델 언니가 실린 잡지",
        "kind": "magazine",
        "type": "handheld",
        "x": 5.06,
        "y": 3.6,
        "z": 1,
        "width": 0.36,
        "depth": 0.06,
        "height": 0.43,
        "holder": null,
        "hand": "right",
        "forwardOffset": 0.22,
        "heightOffset": 0.08,
        "visible": false,
        "state": "표지",
        "photoPeople": [
          "언니"
        ]
      }
    },
    "shots": [
      {
        "n": 20,
        "camera": {
          "targets": [
            "트랑",
            "나디아",
            "아델",
            "정 선생님"
          ],
          "targetX": 5.15,
          "targetY": 3.9,
          "targetZ": 0.82,
          "yaw": 161,
          "pitch": 16,
          "fov": 63,
          "zoom": 1.08,
          "framing": "복도 전체숏",
          "motion": "static"
        },
        "actors": {
          "트랑": {
            "x": 3.9,
            "y": 2.72,
            "facing": 130,
            "activity": "walk"
          },
          "나디아": {
            "x": 3.95,
            "y": 4.25,
            "facing": 126,
            "activity": "walk"
          },
          "아델": {
            "x": 4.85,
            "y": 3.55,
            "facing": 90,
            "activity": "walk"
          },
          "정 선생님": {
            "x": 6.55,
            "y": 3.58,
            "facing": 270,
            "activity": "walk"
          }
        }
      },
      {
        "n": 21,
        "camera": {
          "targets": [
            "아델",
            "정 선생님"
          ],
          "targetZ": 1.11,
          "yaw": 161,
          "pitch": 12,
          "fov": 47,
          "zoom": 1.16,
          "framing": "사선 투숏",
          "motion": "static"
        },
        "actors": {
          "트랑": {
            "facing": 58,
            "activity": "listen"
          },
          "나디아": {
            "facing": 128,
            "activity": "listen"
          },
          "아델": {
            "facing": 91,
            "activity": "reach"
          },
          "정 선생님": {
            "facing": 270,
            "activity": "reach"
          }
        },
        "props": {
          "parcel": {
            "holder": "아델",
            "hand": "left"
          }
        }
      },
      {
        "n": 22,
        "camera": {
          "prop": "parcel",
          "targetZ": 1.04,
          "yaw": 164,
          "pitch": 38,
          "fov": 28,
          "zoom": 2.14,
          "framing": "소포 라벨 인서트",
          "motion": "static"
        },
        "actors": {
          "트랑": {
            "activity": "look"
          },
          "아델": {
            "activity": "hold"
          },
          "정 선생님": {
            "activity": "hold"
          }
        }
      },
      {
        "n": 23,
        "camera": {
          "targets": [
            "트랑",
            "나디아"
          ],
          "targetX": 3.92,
          "targetY": 3.48,
          "targetZ": 1.13,
          "yaw": 108,
          "pitch": 12,
          "fov": 47,
          "zoom": 1.34,
          "framing": "미디엄 투숏",
          "motion": "static"
        },
        "actors": {
          "트랑": {
            "facing": 49,
            "activity": "speak"
          },
          "나디아": {
            "facing": 124,
            "activity": "speak"
          },
          "아델": {
            "facing": 270,
            "activity": "listen"
          }
        }
      },
      {
        "n": 24,
        "camera": {
          "prop": "adelePhone",
          "targetZ": 1.32,
          "yaw": 102,
          "pitch": 34,
          "fov": 29,
          "zoom": 2.3,
          "framing": "휴대폰 화면 인서트",
          "motion": "static"
        },
        "actors": {
          "트랑": {
            "facing": 53,
            "activity": "listen"
          },
          "나디아": {
            "facing": 123,
            "activity": "listen"
          },
          "아델": {
            "facing": 273,
            "activity": "gesture"
          }
        },
        "props": {
          "adelePhone": {
            "holder": "아델",
            "hand": "right",
            "visible": true
          }
        }
      },
      {
        "n": 25,
        "camera": {
          "targets": [
            "트랑",
            "나디아",
            "아델"
          ],
          "targetZ": 1.09,
          "yaw": 194,
          "pitch": 12,
          "fov": 47,
          "zoom": 0.94,
          "framing": "미디엄 쓰리숏",
          "motion": "static"
        },
        "actors": {
          "트랑": {
            "facing": 50,
            "activity": "gesture"
          },
          "나디아": {
            "activity": "speak"
          },
          "아델": {
            "activity": "react"
          }
        },
        "props": {
          "adelePhone": {
            "heightOffset": 0.03
          }
        }
      },
      {
        "n": 26,
        "camera": {
          "prop": "parcel",
          "targetZ": 1.15,
          "yaw": 192,
          "pitch": 38,
          "fov": 29,
          "zoom": 1.3,
          "framing": "상자와 잡지 인서트",
          "motion": "static",
          "overlay": false
        },
        "actors": {
          "트랑": {
            "activity": "listen"
          },
          "나디아": {
            "activity": "listen"
          },
          "아델": {
            "facing": 260,
            "activity": "reach"
          }
        },
        "props": {
          "adelePhone": {
            "visible": false
          },
          "parcel": {
            "state": "열림"
          },
          "magazine": {
            "visible": true,
            "holder": "아델",
            "state": "장 넘김"
          }
        }
      },
      {
        "n": 27,
        "camera": {
          "targets": [
            "아델"
          ],
          "targetZ": 1.1,
          "yaw": 205,
          "pitch": 12,
          "fov": 47,
          "zoom": 1.27,
          "framing": "인물과 잡지 미디엄",
          "motion": "static"
        },
        "actors": {
          "아델": {
            "facing": 264,
            "activity": "gesture"
          }
        },
        "props": {
          "magazine": {
            "state": "아델 언니 모델 사진",
            "screen": "언니 모델 사진",
            "photoKey": "adele-sister"
          }
        }
      },
      {
        "n": 28,
        "camera": {
          "targets": [
            "나디아"
          ],
          "targetX": 4.19,
          "targetY": 4.1,
          "targetZ": 1.16,
          "yaw": 132,
          "pitch": 11,
          "fov": 47,
          "zoom": 1.41,
          "framing": "잡지 너머 나디아 미디엄",
          "motion": "static"
        },
        "actors": {
          "나디아": {
            "facing": 127,
            "activity": "react"
          },
          "아델": {
            "activity": "hold"
          }
        }
      },
      {
        "n": 29,
        "camera": {
          "targets": [
            "루카스",
            "아델",
            "트랑",
            "나디아"
          ],
          "targetX": 4.7,
          "targetY": 4.08,
          "targetZ": 0.95,
          "yaw": 236,
          "pitch": 16,
          "fov": 58,
          "zoom": 1.45,
          "framing": "복도 사선 미디엄 와이드",
          "motion": "static"
        },
        "actors": {
          "루카스": {
            "x": 5.26,
            "y": 4.72,
            "facing": 195,
            "visible": true,
            "activity": "reach"
          },
          "아델": {
            "facing": 18,
            "activity": "react"
          },
          "나디아": {
            "facing": 70,
            "activity": "listen"
          },
          "트랑": {
            "facing": 32,
            "activity": "listen"
          }
        },
        "props": {
          "magazine": {
            "holder": "루카스",
            "hand": "right"
          }
        }
      },
      {
        "n": 30,
        "camera": {
          "targets": [
            "루카스",
            "아델"
          ],
          "targetZ": 1.11,
          "yaw": 245,
          "pitch": 12,
          "fov": 47,
          "zoom": 1.33,
          "framing": "측면 투숏",
          "motion": "static"
        },
        "actors": {
          "루카스": {
            "facing": 199,
            "activity": "speak"
          },
          "아델": {
            "facing": 19,
            "activity": "speak"
          }
        }
      },
      {
        "n": 31,
        "camera": {
          "targets": [
            "트랑",
            "나디아"
          ],
          "targetX": 4.14,
          "targetY": 3.67,
          "targetZ": 1.14,
          "yaw": 57,
          "pitch": 13,
          "fov": 47,
          "zoom": 1.18,
          "framing": "루카스 너머 반응 투숏",
          "motion": "static"
        },
        "actors": {
          "루카스": {
            "facing": 201,
            "activity": "react"
          },
          "아델": {
            "activity": "hold"
          },
          "트랑": {
            "facing": 16,
            "activity": "react"
          },
          "나디아": {
            "facing": 161,
            "activity": "react"
          }
        }
      }
    ]
  },
  {
    "id": "S304",
    "stage": {
      "width": 12,
      "depth": 6.5,
      "setting": "campus"
    },
    "actors": {
      "트랑": {
        "x": 2.15,
        "y": 2.65,
        "facing": 90
      },
      "나디아": {
        "x": 2.05,
        "y": 3.68,
        "facing": 90
      },
      "시우": {
        "x": 6.4,
        "y": 3.24,
        "facing": 90
      }
    },
    "props": {
      "trangPhone": {
        "label": "트랑 휴대폰 · 가족사진",
        "kind": "phone",
        "type": "handheld",
        "x": 7.5,
        "y": 2.55,
        "z": 1,
        "width": 0.15,
        "depth": 0.07,
        "height": 0.25,
        "holder": "트랑",
        "hand": "right",
        "forwardOffset": 0.25,
        "heightOffset": 0.2,
        "visible": false,
        "screen": "트랑의 가족사진",
        "photoKey": "trang-family",
        "photoPeople": [
          "어머니",
          "아버지",
          "트랑",
          "언니",
          "남동생"
        ]
      },
      "nadiaPhone": {
        "label": "나디아 휴대폰 · 가족사진",
        "kind": "phone",
        "type": "handheld",
        "x": 7.4,
        "y": 3.75,
        "z": 1,
        "width": 0.15,
        "depth": 0.07,
        "height": 0.25,
        "holder": "나디아",
        "hand": "right",
        "forwardOffset": 0.27,
        "heightOffset": 0.2,
        "visible": false,
        "screen": "나디아의 가족사진",
        "photoKey": "nadia-family",
        "photoPeople": [
          "오빠",
          "나디아",
          "여동생"
        ]
      }
    },
    "shots": [
      {
        "n": 32,
        "camera": {
          "targets": [
            "트랑",
            "나디아",
            "시우"
          ],
          "targetX": 5.1,
          "targetY": 3.18,
          "targetZ": 0.85,
          "yaw": 132,
          "pitch": 18,
          "fov": 63,
          "zoom": 1.15,
          "framing": "캠퍼스 이동 전체숏",
          "motion": "pan"
        },
        "actors": {
          "트랑": {
            "x": 3.8,
            "activity": "walk"
          },
          "나디아": {
            "x": 3.62,
            "activity": "walk"
          },
          "시우": {
            "x": 8.05,
            "activity": "walk"
          }
        }
      },
      {
        "n": 33,
        "camera": {
          "targets": [
            "트랑",
            "나디아"
          ],
          "targetZ": 1.11,
          "yaw": 140,
          "pitch": 13,
          "fov": 47,
          "zoom": 1.13,
          "framing": "걸음을 따르는 미디엄 투숏",
          "motion": "pan"
        },
        "actors": {
          "트랑": {
            "x": 5.28,
            "facing": 81,
            "activity": "gesture"
          },
          "나디아": {
            "x": 5.08,
            "facing": 98,
            "activity": "gesture"
          },
          "시우": {
            "x": 8.83,
            "activity": "walk"
          }
        }
      },
      {
        "n": 34,
        "camera": {
          "targets": [
            "트랑",
            "나디아",
            "시우"
          ],
          "targetZ": 0.99,
          "yaw": 78,
          "pitch": 16,
          "fov": 58,
          "zoom": 1.61,
          "framing": "반대 방향 미디엄 와이드",
          "motion": "static"
        },
        "actors": {
          "트랑": {
            "x": 7.33,
            "y": 2.56,
            "facing": 65,
            "activity": "walk"
          },
          "나디아": {
            "x": 7.14,
            "y": 3.79,
            "facing": 108,
            "activity": "walk"
          },
          "시우": {
            "x": 8.88,
            "y": 3.24,
            "facing": 246,
            "activity": "react"
          }
        }
      },
      {
        "n": 35,
        "camera": {
          "targets": [
            "트랑"
          ],
          "targetX": 7.53,
          "targetY": 2.79,
          "targetZ": 1.12,
          "yaw": 72,
          "pitch": 10,
          "fov": 47,
          "zoom": 1.26,
          "framing": "시우 어깨 너머 트랑 미디엄",
          "motion": "static"
        },
        "actors": {
          "트랑": {
            "activity": "react"
          },
          "나디아": {
            "activity": "listen"
          },
          "시우": {
            "activity": "hold"
          }
        }
      },
      {
        "n": 36,
        "camera": {
          "targets": [
            "시우",
            "트랑"
          ],
          "targetZ": 1.12,
          "yaw": 194,
          "pitch": 12,
          "fov": 47,
          "zoom": 1.38,
          "framing": "사선 미디엄 투숏",
          "motion": "static"
        },
        "actors": {
          "트랑": {
            "facing": 66,
            "activity": "listen"
          },
          "시우": {
            "facing": 247,
            "activity": "speak"
          }
        }
      },
      {
        "n": 37,
        "camera": {
          "targets": [
            "트랑"
          ],
          "targetZ": 1.16,
          "yaw": 135,
          "pitch": 10,
          "fov": 41,
          "zoom": 1.26,
          "framing": "트랑 미디엄",
          "motion": "static"
        },
        "actors": {
          "트랑": {
            "activity": "gesture"
          },
          "시우": {
            "activity": "hold"
          }
        }
      },
      {
        "n": 38,
        "camera": {
          "targets": [
            "트랑",
            "시우"
          ],
          "targetX": 8.08,
          "targetY": 2.8,
          "targetZ": 1.02,
          "yaw": 186,
          "pitch": 17,
          "fov": 47,
          "zoom": 1.3,
          "framing": "트랑과 시우 휴대폰 투숏",
          "motion": "static"
        },
        "actors": {
          "트랑": {
            "facing": 71,
            "activity": "reach"
          },
          "시우": {
            "facing": 242,
            "activity": "gesture"
          }
        },
        "props": {
          "trangPhone": {
            "visible": true
          }
        }
      },
      {
        "n": 39,
        "camera": {
          "targets": [
            "나디아",
            "트랑",
            "시우"
          ],
          "targetZ": 1.11,
          "yaw": 149,
          "pitch": 13,
          "fov": 47,
          "zoom": 1.06,
          "framing": "나디아가 들어오는 미디엄 쓰리숏",
          "motion": "static"
        },
        "actors": {
          "트랑": {
            "facing": 66,
            "activity": "speak"
          },
          "나디아": {
            "facing": 112,
            "activity": "react"
          },
          "시우": {
            "facing": 247,
            "activity": "speak"
          }
        },
        "props": {
          "trangPhone": {
            "heightOffset": 0
          }
        }
      },
      {
        "n": 40,
        "camera": {
          "targets": [
            "시우",
            "나디아"
          ],
          "targetZ": 1.1,
          "yaw": 24,
          "pitch": 13,
          "fov": 47,
          "zoom": 1.34,
          "framing": "시우와 나디아 사선 투숏",
          "motion": "static"
        },
        "actors": {
          "트랑": {
            "facing": 343,
            "activity": "listen"
          },
          "시우": {
            "facing": 288,
            "activity": "speak"
          },
          "나디아": {
            "facing": 106,
            "activity": "reach"
          }
        },
        "props": {
          "trangPhone": {
            "visible": false
          },
          "nadiaPhone": {
            "visible": true
          }
        }
      },
      {
        "n": 41,
        "camera": {
          "targets": [
            "시우",
            "트랑"
          ],
          "targetX": 7.99,
          "targetY": 2.98,
          "targetZ": 1.1,
          "yaw": 307,
          "pitch": 15,
          "fov": 47,
          "zoom": 1.15,
          "framing": "나디아 휴대폰 너머 투숏",
          "motion": "static"
        },
        "actors": {
          "트랑": {
            "facing": 354,
            "activity": "listen"
          },
          "시우": {
            "facing": 286,
            "activity": "speak"
          },
          "나디아": {
            "facing": 135,
            "activity": "gesture"
          }
        }
      }
    ]
  },
  {
    "id": "S305",
    "stage": {
      "width": 10,
      "depth": 6,
      "setting": "field"
    },
    "actors": {
      "트랑": {
        "x": 3.95,
        "y": 4.58,
        "facing": 114,
        "pose": "seated"
      },
      "시우": {
        "x": 5.1,
        "y": 4.58,
        "facing": 180,
        "pose": "seated"
      },
      "나디아": {
        "x": 6.2,
        "y": 4.58,
        "facing": -107,
        "pose": "seated"
      },
      "준영": {
        "x": 1.06,
        "y": 0.22,
        "facing": 32,
        "pose": "standing",
        "visible": false
      }
    },
    "props": {
      "bench": {
        "label": "운동장 옆 벤치",
        "kind": "bench",
        "type": "fixture",
        "x": 5.07,
        "y": 4.8,
        "z": 0,
        "width": 3.64,
        "depth": 0.7,
        "height": 0.46
      },
      "phone": {
        "label": "시우 휴대폰",
        "kind": "phone",
        "type": "handheld",
        "x": 4.92,
        "y": 4.25,
        "z": 0.83,
        "width": 0.15,
        "depth": 0.04,
        "height": 0.25,
        "holder": "시우",
        "hand": "left",
        "photoKey": "siwoo-family",
        "photoPeople": [
          "여동생"
        ],
        "screen": "여동생"
      },
      "football": {
        "label": "축구공",
        "kind": "ball",
        "type": "handheld",
        "x": 1.08,
        "y": 0.43,
        "z": 1.16,
        "size": 0.26,
        "width": 0.26,
        "depth": 0.26,
        "height": 0.26,
        "holder": null,
        "visible": false
      }
    },
    "shots": [
      {
        "n": 42,
        "camera": {
          "targets": [
            "트랑",
            "시우",
            "나디아"
          ],
          "targetX": 5.12,
          "targetY": 3.27,
          "targetZ": 0.58,
          "yaw": 167,
          "pitch": 19,
          "zoom": 1.03,
          "fov": 63,
          "framing": "운동장과 벤치 와이드",
          "motion": "static"
        },
        "actors": {
          "시우": {
            "activity": "gesture"
          },
          "트랑": {
            "activity": "listen"
          },
          "나디아": {
            "activity": "listen"
          }
        }
      },
      {
        "n": 43,
        "camera": {
          "targets": [
            "트랑",
            "시우",
            "나디아"
          ],
          "targetX": 5.04,
          "targetY": 4.49,
          "targetZ": 0.81,
          "yaw": 147,
          "pitch": 13,
          "zoom": 0.87,
          "fov": 47,
          "framing": "세 사람 옆 사선 미디엄",
          "motion": "static"
        },
        "actors": {
          "시우": {
            "facing": 167,
            "activity": "speaking"
          },
          "트랑": {
            "facing": 117,
            "activity": "react"
          }
        }
      },
      {
        "n": 44,
        "camera": {
          "prop": "phone",
          "targetX": 4.92,
          "targetY": 4.25,
          "targetZ": 0.92,
          "yaw": 127,
          "pitch": 47,
          "zoom": 1.83,
          "fov": 29,
          "framing": "휴대폰 인서트",
          "motion": "static"
        },
        "actors": {
          "트랑": {
            "facing": 112,
            "activity": "reach"
          },
          "시우": {
            "activity": "gesture"
          }
        },
        "props": {
          "phone": {
            "photoPeople": [
              "할머니",
              "할아버지"
            ],
            "points": [
              "할머니",
              "할아버지"
            ],
            "screen": "가족사진"
          }
        }
      },
      {
        "n": 45,
        "camera": {
          "targets": [
            "나디아",
            "시우"
          ],
          "targetX": 5.65,
          "targetY": 4.46,
          "targetZ": 0.83,
          "yaw": 196,
          "pitch": 12,
          "zoom": 1.26,
          "fov": 47,
          "framing": "나디아·시우 투숏",
          "motion": "static"
        },
        "actors": {
          "트랑": {
            "activity": "listen"
          },
          "나디아": {
            "facing": -93,
            "activity": "speaking"
          },
          "시우": {
            "facing": -133,
            "activity": "gesture"
          }
        },
        "props": {
          "phone": {
            "photoPeople": [
              "누나"
            ],
            "points": [],
            "screen": "누나"
          }
        }
      },
      {
        "n": 46,
        "camera": {
          "targets": [
            "트랑",
            "시우",
            "나디아"
          ],
          "targetX": 4.18,
          "targetY": 2.99,
          "targetZ": 0.8,
          "yaw": 169,
          "pitch": 22,
          "zoom": 1.04,
          "fov": 63,
          "framing": "운동장과 벤치 와이드",
          "motion": "static"
        },
        "actors": {
          "트랑": {
            "facing": -161,
            "activity": "react"
          },
          "나디아": {
            "facing": -141,
            "activity": "react"
          },
          "시우": {
            "x": 5.03,
            "y": 4.28,
            "facing": -150,
            "pose": "standing",
            "activity": "rise"
          }
        },
        "props": {
          "football": {
            "x": 2.79,
            "y": 2.52,
            "z": 1.27,
            "visible": true,
            "arcHeight": 0.38
          }
        }
      },
      {
        "n": 47,
        "camera": {
          "targets": [
            "시우",
            "트랑"
          ],
          "targetX": 3.76,
          "targetY": 3.53,
          "targetZ": 0.99,
          "yaw": 109,
          "pitch": 15,
          "zoom": 1.45,
          "fov": 63,
          "framing": "벤치 옆 측면 미디엄 와이드",
          "motion": "static"
        },
        "actors": {
          "시우": {
            "x": 4.22,
            "y": 3.62,
            "facing": -152,
            "activity": "reach"
          },
          "트랑": {
            "facing": -173,
            "activity": "react"
          },
          "나디아": {
            "activity": "listen"
          }
        },
        "props": {
          "football": {
            "x": 3.84,
            "y": 3.82,
            "z": 0.94,
            "holder": "시우",
            "arcHeight": 0.1
          }
        }
      },
      {
        "n": 48,
        "camera": {
          "targets": [
            "시우",
            "트랑"
          ],
          "targetX": 4.5,
          "targetY": 4.0,
          "targetZ": 0.91,
          "yaw": 127,
          "pitch": 13,
          "zoom": 1.18,
          "fov": 47,
          "framing": "공을 쥔 시우와 벤치 투숏",
          "motion": "static"
        },
        "actors": {
          "시우": {
            "facing": -12,
            "activity": "speaking"
          },
          "트랑": {
            "facing": 164,
            "activity": "reply"
          },
          "나디아": {
            "facing": -111,
            "activity": "listen"
          }
        },
        "props": {
          "football": {
            "arcHeight": 0
          }
        }
      },
      {
        "n": 49,
        "camera": {
          "targets": [
            "준영",
            "시우"
          ],
          "targetX": 3.68,
          "targetY": 2.78,
          "targetZ": 0.79,
          "yaw": 157,
          "pitch": 16,
          "zoom": 1.25,
          "fov": 63,
          "framing": "운동장 쪽 미디엄 와이드",
          "motion": "static"
        },
        "actors": {
          "준영": {
            "x": 2.96,
            "y": 3.3,
            "facing": 76,
            "visible": true,
            "activity": "run"
          },
          "시우": {
            "facing": -104,
            "activity": "react"
          },
          "트랑": {
            "facing": -145,
            "activity": "listen"
          }
        }
      },
      {
        "n": 50,
        "camera": {
          "targets": [
            "시우",
            "준영"
          ],
          "targetX": 3.63,
          "targetY": 3.47,
          "targetZ": 1.08,
          "yaw": 170,
          "pitch": 11,
          "zoom": 1.63,
          "fov": 47,
          "framing": "시우·준영 손과 얼굴 투숏",
          "motion": "static"
        },
        "actors": {
          "준영": {
            "x": 3.08,
            "y": 3.34,
            "facing": 77,
            "activity": "reach"
          },
          "시우": {
            "facing": -108,
            "activity": "reach"
          }
        },
        "props": {
          "football": {
            "x": 3.25,
            "y": 2.96,
            "z": 0.94,
            "holder": "준영",
            "arcHeight": 0
          }
        }
      },
      {
        "n": 51,
        "camera": {
          "targets": [
            "트랑",
            "나디아"
          ],
          "targetX": 5.08,
          "targetY": 4.46,
          "targetZ": 0.8,
          "yaw": 218,
          "pitch": 18,
          "zoom": 1.11,
          "fov": 47,
          "framing": "준영 어깨 너머 트랑·나디아 투숏",
          "motion": "static"
        },
        "actors": {
          "준영": {
            "facing": 44,
            "activity": "speaking"
          },
          "시우": {
            "facing": -86,
            "activity": "listen"
          },
          "트랑": {
            "facing": -143,
            "activity": "reply"
          },
          "나디아": {
            "facing": -113,
            "activity": "reply"
          }
        }
      },
      {
        "n": 52,
        "camera": {
          "targets": [
            "트랑",
            "나디아",
            "시우",
            "준영"
          ],
          "targetX": 4.68,
          "targetY": 4.0,
          "targetZ": 0.87,
          "yaw": 186,
          "pitch": 14,
          "zoom": 0.9,
          "fov": 47,
          "framing": "벤치 옆 네 사람 미디엄",
          "motion": "static"
        },
        "actors": {
          "준영": {
            "facing": 54,
            "activity": "speaking"
          },
          "시우": {
            "facing": -102,
            "activity": "speaking"
          },
          "트랑": {
            "activity": "listen"
          },
          "나디아": {
            "activity": "listen"
          }
        }
      },
      {
        "n": 53,
        "camera": {
          "targets": [
            "트랑",
            "준영"
          ],
          "targetX": 3.55,
          "targetY": 3.94,
          "targetZ": 0.87,
          "yaw": 114,
          "pitch": 12,
          "zoom": 1.37,
          "fov": 47,
          "framing": "트랑·준영 사선 투숏",
          "motion": "static"
        },
        "actors": {
          "트랑": {
            "facing": -145,
            "activity": "speaking"
          },
          "준영": {
            "facing": 36,
            "activity": "shake"
          },
          "시우": {
            "activity": "listen"
          }
        }
      },
      {
        "n": 54,
        "camera": {
          "targets": [
            "준영"
          ],
          "targetX": 3.21,
          "targetY": 3.65,
          "targetZ": 0.97,
          "yaw": 44,
          "pitch": 16,
          "zoom": 1.15,
          "fov": 47,
          "framing": "트랑·나디아 어깨 너머 준영 미디엄",
          "motion": "static"
        },
        "actors": {
          "트랑": {
            "activity": "speaking"
          },
          "준영": {
            "facing": 44,
            "activity": "shake"
          },
          "나디아": {
            "activity": "speaking"
          }
        }
      },
      {
        "n": 55,
        "camera": {
          "targets": [
            "나디아",
            "트랑"
          ],
          "targetX": 5.65,
          "targetY": 4.46,
          "targetZ": 0.85,
          "yaw": 194,
          "pitch": 12,
          "zoom": 1.25,
          "fov": 47,
          "framing": "나디아 중심 반응 투숏",
          "motion": "static"
        },
        "actors": {
          "준영": {
            "activity": "speaking"
          },
          "트랑": {
            "activity": "listen"
          },
          "나디아": {
            "facing": -118,
            "activity": "react"
          }
        }
      },
      {
        "n": 56,
        "camera": {
          "targets": [
            "트랑",
            "나디아",
            "시우",
            "준영"
          ],
          "targetX": 4.54,
          "targetY": 3.92,
          "targetZ": 0.87,
          "yaw": 175,
          "pitch": 14,
          "zoom": 1.5,
          "fov": 63,
          "framing": "네 사람 미디엄 와이드",
          "motion": "static"
        },
        "actors": {
          "시우": {
            "x": 3.72,
            "y": 3.31,
            "facing": -81,
            "activity": "embrace",
            "armTarget": "준영"
          },
          "준영": {
            "facing": 57,
            "activity": "react"
          },
          "트랑": {
            "facing": -148,
            "activity": "reply"
          },
          "나디아": {
            "activity": "react"
          }
        }
      }
    ]
  },
  {
    "id": "S306",
    "stage": {
      "width": 10,
      "depth": 6,
      "setting": "room",
      "time": "night"
    },
    "actors": {
      "트랑": {
        "x": 4.17,
        "y": 5.18,
        "facing": -147,
        "pose": "standing",
        "color": "#799cca"
      }
    },
    "props": {
      "desk": {
        "label": "창가 책상",
        "kind": "desk",
        "type": "fixture",
        "x": 3.44,
        "y": 4.35,
        "z": 0,
        "width": 2.5,
        "depth": 0.89,
        "height": 0.75,
        "size": 1.9,
        "color": "#b59b80"
      },
      "window": {
        "label": "창",
        "kind": "window",
        "type": "fixture",
        "x": 3.14,
        "y": 5.86,
        "z": 0.94,
        "width": 2.26,
        "depth": 0.1,
        "height": 1.32,
        "size": 1.5
      },
      "door": {
        "label": "출입문",
        "kind": "door",
        "type": "fixture",
        "x": 9.22,
        "y": 5.81,
        "z": 0,
        "width": 1.27,
        "depth": 0.13,
        "height": 2.11,
        "size": 1.25
      },
      "bed": {
        "label": "침대",
        "kind": "bed",
        "type": "fixture",
        "x": 1.23,
        "y": 4.4,
        "z": 0,
        "width": 1.35,
        "depth": 2.35,
        "height": 0.54,
        "size": 1.6
      },
      "chair": {
        "label": "책상 의자",
        "kind": "chair",
        "type": "fixture",
        "x": 4.17,
        "y": 5.04,
        "z": 0,
        "width": 0.57,
        "depth": 0.55,
        "height": 0.47,
        "size": 0.56
      },
      "familyFrame": {
        "label": "트랑 가족사진 액자",
        "kind": "frame",
        "type": "handheld",
        "x": 4.2,
        "y": 4.13,
        "z": 0.75,
        "width": 0.61,
        "depth": 0.08,
        "height": 0.48,
        "size": 0.52,
        "photoKey": "trang-family",
        "photoPeople": [
          "어머니",
          "아버지",
          "트랑",
          "언니",
          "남동생"
        ]
      },
      "selfiePhone": {
        "label": "셀카 녹화 휴대폰",
        "kind": "phone",
        "type": "handheld",
        "x": 3.71,
        "y": 4.18,
        "z": 0.75,
        "width": 0.28,
        "depth": 0.09,
        "height": 0.45,
        "size": 0.34,
        "screen": "off",
        "facing": 31
      }
    },
    "shots": [
      {
        "n": 57,
        "camera": {
          "targets": [
            "트랑"
          ],
          "targetX": 4.02,
          "targetY": 4.57,
          "targetZ": 0.98,
          "yaw": 145,
          "pitch": 20,
          "zoom": 1.14,
          "fov": 47,
          "framing": "기숙사 책상 사선 미디엄"
        },
        "actors": {
          "트랑": {
            "y": 5.04,
            "pose": "seated",
            "activity": "sit"
          }
        },
        "props": {
          "selfiePhone": {
            "screen": "recording"
          }
        }
      },
      {
        "n": 58,
        "camera": {
          "targets": [
            "트랑"
          ],
          "targetX": 4.05,
          "targetY": 5.03,
          "targetZ": 1.1,
          "yaw": 209,
          "pitch": 9,
          "zoom": 1.3,
          "fov": 47,
          "framing": "폰 셀카 정면 미디엄"
        },
        "actors": {
          "트랑": {
            "activity": "gesture",
            "gesture": "wave"
          }
        },
        "props": {
          "familyFrame": {
            "holder": "트랑",
            "holderHeight": 1.12
          }
        }
      },
      {
        "n": 59,
        "camera": {
          "prop": "familyFrame",
          "yaw": 209,
          "pitch": 15,
          "zoom": 1.99,
          "fov": 29,
          "framing": "액자 가까이 인서트"
        },
        "actors": {
          "트랑": {
            "activity": "gesture"
          }
        },
        "props": {
          "familyFrame": {
            "pointTarget": "아버지",
            "points": [
              "어머니",
              "아버지"
            ]
          }
        }
      },
      {
        "n": 60,
        "camera": {
          "targets": [
            "트랑"
          ],
          "targetX": 3.89,
          "targetY": 5.02,
          "targetZ": 1.16,
          "yaw": 209,
          "pitch": 9,
          "zoom": 1.39,
          "fov": 47,
          "framing": "액자와 얼굴 셀카 정면"
        },
        "actors": {
          "트랑": {
            "facing": -151,
            "activity": "speaking"
          }
        },
        "props": {
          "familyFrame": {
            "pointTarget": null,
            "points": []
          }
        }
      },
      {
        "n": 61,
        "camera": {
          "targets": [
            "트랑"
          ],
          "targetX": 4.06,
          "targetY": 5.02,
          "targetZ": 1.24,
          "yaw": 209,
          "pitch": 11,
          "zoom": 1.31,
          "fov": 47,
          "framing": "셀카 가까운 미디엄"
        },
        "actors": {
          "트랑": {
            "activity": "gesture",
            "gesture": "heart"
          }
        }
      },
      {
        "n": 62,
        "camera": {
          "prop": "selfiePhone",
          "targetX": 3.71,
          "targetY": 4.18,
          "targetZ": 0.98,
          "yaw": 30,
          "pitch": 34,
          "zoom": 2.04,
          "fov": 29,
          "framing": "정지 버튼 인서트"
        },
        "actors": {
          "트랑": {
            "activity": "reach",
            "gesture": "tap"
          }
        },
        "props": {
          "selfiePhone": {
            "screen": "stopped",
            "pointTarget": "정지 버튼"
          }
        },
        "blackout": true,
        "blackoutAt": 0.79,
        "endTitle": "Trang's Seoul Soul"
      }
    ]
  }
];

  globalThis.StudioEpisode3Previs = Object.freeze({ build });
})();
