(() => {
    "use strict";

    const radians = (degrees) => degrees * Math.PI / 180;
    const finite = (value, fallback) => Number.isFinite(value) ? value : fallback;
    const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
    const mix = (from, to, amount) => from + (to - from) * amount;
    const smooth = (progress) => progress * progress * (3 - 2 * progress);
    const timed = (item, progress) => {
        const begin = clamp(finite(item.startDelay, 0), 0, 0.99);
        const end = clamp(finite(item.endAt, 1), begin + 0.01, 1);
        return clamp((progress - begin) / (end - begin), 0, 1);
    };

    function cameraView(camera, stage, progress, screen) {
        const framing = String(camera.framing || "");
        const insert = /insert|인서트/i.test(framing);
        const close = /close|detail|클로즈|가까운/i.test(framing);
        const wide = /wide|full|master|전체|와이드/i.test(framing);
        const paired = /two.shot|투숏/i.test(framing);
        const yaw = radians(finite(camera.yaw, /over.the.shoulder|ots|어깨/i.test(framing) ? 16 : 0));
        const pitch = radians(clamp(finite(camera.pitch, wide ? 24 : 16), 4, 64));
        const yawX = Math.sin(yaw), yawY = Math.cos(yaw);
        const pitchZ = Math.sin(pitch), pitchDepth = Math.cos(pitch);
        const distance = Math.max(12, stage.width * 1.35);
        const toX = finite(camera.targetX, stage.width / 2);
        const toY = finite(camera.targetY, stage.depth / 2);
        const targetZ = finite(camera.targetZ, insert ? 0.32 : close ? 1.32 : wide ? 0.68 : 1.06);
        const targetX = mix(finite(camera.fromTargetX, toX), toX, progress);
        const targetY = mix(finite(camera.fromTargetY, toY), toY, progress);
        const targetPan = camera.motion === "pan" ? (progress - 0.5) * 0.68 : 0;
        const zoomMotion = camera.motion === "push" ? mix(0.94, 1.08, progress)
            : camera.motion === "pull" ? mix(1.08, 0.94, progress) : 1;
        const zoom = clamp(finite(camera.zoom, 1), 0.58, 3.2);
        const span = wide ? Math.max(stage.width * 1.05, stage.depth * 1.45) : insert ? 2.45
            : close ? 2.65 : paired ? 5.35 : 4.3;
        const baselineFov = wide ? 63 : close || insert ? 29 : 47;
        const fov = clamp(finite(camera.fov, baselineFov), 22, 80);
        const fovScale = Math.tan(radians(baselineFov / 2)) / Math.tan(radians(fov / 2));
        const lens = screen.width * distance / span * zoom * zoomMotion * fovScale;
        const eye = {
            x: targetX + targetPan + yawX * pitchDepth * distance,
            y: targetY + yawY * pitchDepth * distance,
            z: targetZ + pitchZ * distance,
        };
        function project(x, y, z) {
            const dx = x - eye.x, dy = y - eye.y, dz = z - eye.z;
            const path = dx * yawX + dy * yawY;
            const depth = Math.max(0.15, -path * pitchDepth - dz * pitchZ);
            const scale = lens / depth;
            return {
                x: screen.width / 2 + (dx * yawY - dy * yawX) * scale,
                y: screen.height * 0.5 - (dz * pitchDepth - path * pitchZ) * scale,
                scale,
                depth,
            };
        }
        return { eye, project };
    }

    function polygon(ctx, points, fill, stroke) {
        if (!points.length) return;
        ctx.beginPath();
        ctx.moveTo(points[0].x, points[0].y);
        for (const point of points.slice(1)) ctx.lineTo(point.x, point.y);
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
        if (stroke) {
            ctx.strokeStyle = stroke;
            ctx.lineWidth = 0.9;
            ctx.stroke();
        }
    }

    function line(ctx, from, to, color) {
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(to.x, to.y);
        ctx.strokeStyle = color;
        ctx.lineWidth = 0.8;
        ctx.stroke();
    }

    function drawStage(ctx, view, stage, screen) {
        const { width, depth } = stage;
        const { project } = view;
        const colors = {
            room: ["#e5d5c2", "#faf0de", "#d0bba2", "#b7a492", "#ded2c1"],
            "room-night": ["#293851", "#53617a", "#64758c", "#53647c", "#798ca7"],
            classroom: ["#cbd9df", "#eef3ef", "#b8c3bb", "#8b9c92", "#c8d0c7"],
            hallway: ["#d3dbe6", "#f1f3f8", "#bcc7d5", "#96a7b8", "#d3dce7"],
            campus: ["#c6dce8", "#f1f7ef", "#adc3a4", "#7e9c79", "#becbae"],
            field: ["#c8dfea", "#f1f8ed", "#a3bc92", "#7d9873", "#bdcdb4"],
        }[stage.setting] || ["#dae4ef", "#f5f8fc", "#c0cfdf", "#869eb7", "#a8b9cd"];
        const background = ctx.createLinearGradient(0, 0, 0, screen.height);
        background.addColorStop(0, colors[0]);
        background.addColorStop(1, colors[1]);
        ctx.fillStyle = background;
        ctx.fillRect(0, 0, screen.width, screen.height);

        const floor = [project(0, 0, 0), project(width, 0, 0), project(width, depth, 0), project(0, depth, 0)];
        polygon(ctx, floor, colors[2], colors[3]);
        for (let x = 1; x < width; x++) line(ctx, project(x, 0, 0), project(x, depth, 0), colors[4]);
        for (let y = 1; y < depth; y++) line(ctx, project(0, y, 0), project(width, y, 0), colors[4]);
    }

    function shadow(ctx, project, x, y, spread, opacity) {
        const points = [];
        for (let index = 0; index < 12; index++) {
            const angle = index * Math.PI / 6;
            points.push(project(x + Math.cos(angle) * spread, y + Math.sin(angle) * spread * 0.8, 0.003));
        }
        polygon(ctx, points, "rgba(32, 50, 71, " + opacity + ")");
    }

    const faces = [
        { points: [0, 1, 5, 4], nx: 0, ny: -1, nz: 0, shade: 0.12 },
        { points: [1, 2, 6, 5], nx: 1, ny: 0, nz: 0, shade: 0.27 },
        { points: [2, 3, 7, 6], nx: 0, ny: 1, nz: 0, shade: 0.05 },
        { points: [3, 0, 4, 7], nx: -1, ny: 0, nz: 0, shade: 0.22 },
        { points: [4, 5, 6, 7], nx: 0, ny: 0, nz: 1, shade: -0.21 },
    ];

    function box(queue, view, x, y, bottom, width, depth, height, facing, fill) {
        const cos = Math.cos(facing), sin = Math.sin(facing);
        const vertex = (dx, dy, dz) => view.project(x + dx * cos + dy * sin, y + dy * cos - dx * sin, bottom + dz);
        const hx = width / 2, hy = depth / 2;
        const corners = [
            vertex(-hx, -hy, 0), vertex(hx, -hy, 0), vertex(hx, hy, 0), vertex(-hx, hy, 0),
            vertex(-hx, -hy, height), vertex(hx, -hy, height), vertex(hx, hy, height), vertex(-hx, hy, height),
        ];
        const ex = view.eye.x - x, ey = view.eye.y - y, ez = view.eye.z - bottom - height / 2;
        for (const face of faces) {
            const normalX = face.nx * cos + face.ny * sin;
            const normalY = face.ny * cos - face.nx * sin;
            if (normalX * ex + normalY * ey + face.nz * ez <= 0) continue;
            const points = face.points.map((index) => corners[index]);
            const distance = points.reduce((sum, point) => sum + point.depth, 0) / 4;
            queue.push({ points, fill, distance, shade: face.shade });
        }
    }

    function actorPose(actor, cut, progress) {
        const time = timed(actor, progress);
        const x = finite(actor.x, 5), y = finite(actor.y, 3);
        const startX = finite(actor.fromX, x), startY = finite(actor.fromY, y);
        const distance = Math.hypot(x - startX, y - startY);
        const activity = String(actor.activity || "");
        const walk = distance > 0.12 || /walk|run|이동|걷|뛰|입장|퇴장/i.test(activity);
        const seated = actor.pose === "seated" || /sit|seated|앉/i.test(activity);
        const fromSeated = actor.fromPose ? actor.fromPose === "seated" : seated;
        const action = /reach|gesture|point|wave|catch|present|offer|give|embrace|speak|talk|react|손|고개|반응|말하|대사|짓/i.test(activity);
        const wave = /wave|손을 흔/i.test(activity);
        const bend = /bend|stoop|pick|숙이/i.test(activity)
            ? Math.sin(Math.PI * time) * clamp(finite(actor.bend, 0.5), 0.15, 0.67) : 0;
        const phase = time * Math.max(finite(cut.duration, 2), 0.36) * Math.PI * (walk ? 3.4 : 2.5);
        const gait = walk ? Math.sin(phase) * 0.16 : 0;
        const hand = action ? Math.sin(Math.PI * time) * (wave ? 0.45 + 0.12 * Math.sin(phase) : 0.19 + 0.1 * Math.sin(phase)) : 0;
        const bob = (walk ? Math.abs(Math.sin(phase)) * 0.055 : Math.sin(phase * 0.33) * 0.014) - bend;
        const move = walk ? time : smooth(time);
        const defaultFacing = walk && distance > 0.12 ? Math.atan2(x - startX, y - startY) : 0;
        const endFacing = Number.isFinite(actor.facing) ? radians(actor.facing) : defaultFacing;
        const fromFacing = Number.isFinite(actor.fromFacing) ? radians(actor.fromFacing) : endFacing;
        const turn = Math.atan2(Math.sin(endFacing - fromFacing), Math.cos(endFacing - fromFacing));
        return {
            x: mix(startX, x, move), y: mix(startY, y, move),
            facing: fromFacing + turn * smooth(Math.min(1, time * 2.2)) +
                (/shake/i.test(activity) ? Math.sin(time * 8 * Math.PI) * Math.sin(time * Math.PI) * 0.18 : 0),
            gait, bob, hand, seat: mix(Number(fromSeated), Number(seated), smooth(time)),
        };
    }

    function actorBlocks(ctx, queue, view, actor, pose, armTarget) {
        const { x, y, facing, gait, bob, hand, seat } = pose;
        const sin = Math.sin(facing), cos = Math.cos(facing);
        const color = typeof actor.color === "string" ? actor.color : "#5676a8";
        const trousers = "#35475c";
        const hip = mix(0.72, 0.52, seat);
        const localBox = (right, forward, z, width, depth, height, fill) => {
            box(queue, view, x + right * cos + forward * sin, y + forward * cos - right * sin,
                z, width, depth, height, facing, fill);
        };
        shadow(ctx, view.project, x, y, 0.45, 0.25);
        for (const side of [-1, 1]) {
            const stride = gait * side;
            const foot = mix(stride, 0.24, seat);
            const lift = gait * side > 0 ? Math.abs(gait) * 0.45 : 0;
            localBox(side * 0.12, foot, lift, 0.19, 0.30, 0.11, "#29394b");
            localBox(side * 0.12, foot * 0.65, 0.09 + lift, 0.19, 0.22, Math.max(0.06, hip - 0.07 + bob - lift), trousers);
        }
        localBox(0, 0, hip + bob, 0.51, 0.34, 0.51, color);
        localBox(-0.33, -gait * 0.7, hip + bob + 0.02, 0.145, 0.18, 0.46, color);
        if (armTarget) {
            const armX = x + 0.29 * cos;
            const armY = y - 0.29 * sin;
            const angle = Math.atan2(armTarget.x - armX, armTarget.y - armY);
            const length = Math.min(0.86, Math.hypot(armTarget.x - armX, armTarget.y - armY));
            box(queue, view, armX + Math.sin(angle) * length / 2, armY + Math.cos(angle) * length / 2,
                hip + 0.35 + bob, 0.14, length, 0.14, angle, color);
        } else {
            localBox(0.33, gait * 0.7 + hand, hip + bob + 0.02 + hand * 0.75, 0.145, 0.18, 0.46, color);
        }
        localBox(0, hand * 0.23, hip + 0.52 + bob, 0.29, 0.29, 0.29, color);
        return { point: view.project(x, y, hip + 0.87 + bob), name: actor.name, fill: color };
    }

    function propPose(prop, poses, progress) {
        const holderPosition = (holder, hand) => {
            const side = prop.attachPoint === "back" ? 0 : hand === "left" ? -1 : 1;
            const reach = 0.43 + holder.hand;
            const forward = finite(prop.forwardOffset, prop.attachPoint === "back" ? -0.29 : 0.1);
            return {
                x: holder.x + Math.cos(holder.facing) * reach * side + Math.sin(holder.facing) * forward + finite(prop.offsetX, 0),
                y: holder.y - Math.sin(holder.facing) * reach * side + Math.cos(holder.facing) * forward + finite(prop.offsetY, 0),
                z: finite(prop.holderHeight, mix(0.93, 0.7, holder.seat)) + holder.hand + finite(prop.heightOffset, 0),
                facing: holder.facing,
            };
        };
        const toX = finite(prop.x, 5), toY = finite(prop.y, 3), z = finite(prop.z, 0);
        const holder = poses.get(prop.holderId);
        const previous = poses.get(Object.hasOwn(prop, "fromHolderId") ? prop.fromHolderId : prop.holderId);
        const facing = radians(finite(prop.facing, 0));
        const start = previous ? holderPosition(previous, prop.fromHand || prop.hand)
            : { x: finite(prop.fromX, toX), y: finite(prop.fromY, toY), z: finite(prop.fromZ, z), facing };
        const end = holder ? holderPosition(holder, prop.hand) : { x: toX, y: toY, z, facing };
        const amount = smooth(timed(prop, progress));
        return {
            x: mix(start.x, end.x, amount),
            y: mix(start.y, end.y, amount),
            z: mix(start.z, end.z, amount) + 4 * finite(prop.arcHeight, 0) * amount * (1 - amount),
            facing: mix(start.facing, end.facing, amount),
        };
    }

    function propBlock(ctx, queue, view, prop, pose, progress) {
        const { x, y, z, facing } = pose;
        const fixture = prop.type === "fixture";
        const kind = String(prop.kind || "").toLowerCase();
        const defaults = {
            bench: [2.8, 0.68, 0.51, "#8d7051"], desk: [1.65, 0.85, 0.78, "#9e7954"],
            table: [3.28, 1.18, 0.78, "#ac8865"], chair: [0.55, 0.52, 0.72, "#6b7985"],
            bed: [1.32, 2.15, 0.55, "#8b9cba"], door: [1.02, 0.14, 2.25, "#927d68"],
            window: [1.8, 0.1, 1.05, "#91b3c2"], board: [2.9, 0.12, 1.38, "#466354"],
            frame: [0.31, 0.11, 0.24, "#896244"], photo: [0.31, 0.09, 0.23, "#896244"],
            "family-frame": [0.31, 0.11, 0.24, "#896244"],
            phone: [0.15, 0.06, 0.29, "#324050"], smartphone: [0.15, 0.06, 0.29, "#324050"],
            parcel: [0.4, 0.33, 0.27, "#ab845c"], package: [0.4, 0.33, 0.27, "#ab845c"],
            magazine: [0.3, 0.1, 0.38, "#779abc"], bag: [0.32, 0.28, 0.43, "#676382"],
            ball: [0.27, 0.27, 0.27, "#eee8d9"],
        }[kind] || (fixture ? [0.92, 0.92, 0.58, "#778c9e"] : [0.28, 0.28, 0.2, "#d19a40"]);
        const width = clamp(finite(prop.width, finite(prop.size, defaults[0])), 0.035, 10);
        const depth = clamp(finite(prop.depth, finite(prop.size, defaults[1])), 0.035, 10);
        const height = clamp(finite(prop.height, defaults[2]), 0.04, 3);
        const color = prop.color || defaults[3];
        shadow(ctx, view.project, x, y, Math.min(1.15, width * 0.62), 0.15);
        const part = (right, forward, bottom, w, d, h, fill = color) => {
            box(queue, view, x + right * Math.cos(facing) + forward * Math.sin(facing),
                y + forward * Math.cos(facing) - right * Math.sin(facing), z + bottom, w, d, h, facing, fill);
        };
        if (/^(?:bench|table|desk|chair)$/.test(kind)) {
            const seat = kind === "chair" ? height * 0.61 : height;
            for (const side of [-1, 1]) {
                part(side * width * 0.38, -depth * 0.31, 0, 0.1, 0.1, seat, "#565653");
                part(side * width * 0.38, depth * 0.31, 0, 0.1, 0.1, seat, "#565653");
            }
            part(0, 0, seat, width, depth, 0.09);
            if (kind === "bench" || kind === "chair") part(0, depth * 0.37, seat + 0.09, width, 0.09, 0.28);
        } else if (kind === "bed") {
            part(0, 0, 0, width, depth, height * 0.51, "#7f705f");
            part(0, 0, height * 0.51, width, depth, height * 0.49);
            part(0, depth * 0.31, height, width * 0.72, depth * 0.22, 0.12, "#e5e5db");
        } else if (/^(?:parcel|package)$/.test(kind) &&
            (progress < finite(prop.stateAt, 0.5) ? prop.fromState : prop.state) === "열림") {
            part(0, 0, 0, width, depth, height * 0.56, "#846748");
            for (const side of [-1, 1]) {
                part(side * width * 0.47, 0, height * 0.47, width * 0.14, depth, height * 0.43);
            }
            part(0, depth * 0.5, height * 0.48, width * 0.9, 0.055, height * 0.54);
        } else if (kind === "ball") {
            const center = view.project(x, y, z + height * 0.5);
            const circle = (radius, points) => Array.from({ length: points }, (_, index) => {
                const angle = index * Math.PI * 2 / points;
                return { x: center.x + Math.cos(angle) * radius, y: center.y + Math.sin(angle) * radius };
            });
            const radius = center.scale * width / 2;
            queue.push({ points: circle(radius, 20), fill: color, distance: center.depth, shade: -0.09 });
            queue.push({ points: circle(radius * 0.39, 5), fill: "#464b54", distance: center.depth - 0.005, shade: 0.08 });
        } else {
            part(0, 0, 0, width, depth, height);
        }
    }

    function drawInsert(ctx, prop, pose, view, screen, progress) {
        const kind = String(prop.kind || "").toLowerCase();
        const isPhone = /phone/.test(kind);
        const isFrame = /frame|photo/.test(kind);
        if (!(isPhone || isFrame || /^(?:board|parcel|package|magazine)$/.test(kind))) return;
        const state = progress < finite(prop.stateAt, 0.5) && prop.fromScreen !== undefined ? prop.fromScreen : prop.screen;
        const screenText = { off: "화면 꺼짐", recording: "셀카 녹화 · 정지", stopped: "정지" }[state] || state;
        const text = Array.isArray(screenText) ? screenText : screenText ? [screenText] : [];
        const point = view.project(pose.x, pose.y, pose.z + finite(prop.height, 0.23) / 2);
        const width = Math.min(screen.width * (isPhone ? 0.24 : /parcel|package/.test(kind) ? 0.34 : 0.59), 560);
        const height = width * (isPhone ? 1.27 : 0.54);
        const left = clamp(point.x - width / 2, 10, screen.width - width - 10);
        const top = clamp(point.y - height / 2, 8, screen.height - height - 8);
        ctx.fillStyle = isPhone ? "#243243" : kind === "board" ? "#354c41" : "#8d7259";
        ctx.fillRect(left, top, width, height);
        ctx.fillStyle = kind === "board" ? "#465f51" : isPhone ? "#e8edf2" : "#ebe1ce";
        ctx.fillRect(left + width * 0.035, top + height * 0.055, width * 0.93, height * 0.89);
        const center = left + width / 2;
        const print = (value, y, size) => {
            ctx.fillStyle = kind === "board" ? "#f1f3dc" : "#283145";
            ctx.font = "650 " + Math.round(size) + "px Studio, sans-serif";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(String(value), center, y, width * 0.84);
        };
        if (kind === "board") {
            print(prop.title || prop.label, top + height * 0.22, Math.max(12, width * 0.053));
            const rows = Array.isArray(prop.rows) ? prop.rows : text;
            rows.slice(0, 4).forEach((row, i) => print(Array.isArray(row) ? row.join("  ·  ") : row,
                top + height * (0.43 + i * 0.13), Math.max(10, width * 0.039)));
            return;
        }
        if (!isPhone && !isFrame && kind !== "magazine") {
            print(text[0] || prop.label, top + height * 0.53, Math.max(12, width * 0.1));
            return;
        }
        if (text.length === 1 && /정지|시간|시계|셀카|녹화/.test(String(text[0]))) {
            print(text[0], top + height * 0.53, Math.max(12, width * 0.09));
            return;
        }
        const people = Array.isArray(prop.photoPeople) ? prop.photoPeople : text.length ? text : [prop.label];
        const count = Math.max(1, Math.min(people.length, 5));
        const sequence = Array.isArray(prop.points) && prop.points.length ? prop.points : [prop.pointTarget];
        const chosen = sequence[Math.min(sequence.length - 1, Math.floor(progress * sequence.length))];
        const zoom = chosen ? clamp(finite(prop.screenZoom, 1), 1, 1.8) : 1;
        const focus = Math.max(0, people.indexOf(chosen));
        const tile = Math.min(width * 0.72 / count, height * 0.34);
        const colors = ["#a57559", "#6c8f8b", "#987c9f", "#7787a6", "#ada56e"];
        ctx.save();
        ctx.beginPath();
        ctx.rect(left + width * 0.035, top + height * 0.055, width * 0.93, height * 0.89);
        ctx.clip();
        for (let i = 0; i < count; i++) {
            const x = center + (i - mix((count - 1) / 2, focus, (zoom - 1) / 0.8)) * tile * 1.17 * zoom;
            const y = top + height * 0.42;
            const seed = [...String((prop.photoKey || prop.label) + people[i])].reduce((sum, letter) => sum + letter.codePointAt(0), 0);
            ctx.fillStyle = colors[seed % colors.length];
            ctx.beginPath();
            ctx.arc(x, y, tile * 0.29 * zoom, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillRect(x - tile * 0.31 * zoom, y + tile * 0.29 * zoom, tile * 0.62 * zoom, tile * 0.5 * zoom);
            if (chosen && people[i] === chosen) {
                ctx.strokeStyle = "#a84c2a";
                ctx.lineWidth = 2.5;
                ctx.strokeRect(x - tile * 0.45 * zoom, y - tile * 0.39 * zoom, tile * 0.9 * zoom, tile * 1.18 * zoom);
            }
        }
        ctx.restore();
        if (chosen || text[0]) print(chosen || text.join(" · "), top + height * 0.83, Math.max(9, width * 0.058));
    }

    function drawLabels(ctx, labels, screen) {
        const height = clamp(screen.width / 57, 13, 19);
        ctx.font = "600 " + Math.round(height * 0.75) + "px Studio, Pretendard, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const occupied = [];
        for (const { point, name, fill } of labels) {
            if (!name || point.x < 0 || point.x > screen.width || point.y < 0 || point.y > screen.height) continue;
            const width = Math.min(screen.width * 0.24, ctx.measureText(name).width + 18);
            const left = clamp(point.x - width / 2, 3, screen.width - width - 3);
            let top = Math.max(3, point.y - height - 3);
            for (const other of occupied) {
                if (left < other.right && left + width > other.left && top < other.top + height && top + height > other.top) {
                    top = Math.max(3, other.top - height - 2);
                }
            }
            occupied.push({ left, right: left + width, top });
            ctx.fillStyle = "#1c3044";
            ctx.fillRect(left, top, width, height);
            ctx.fillStyle = fill;
            ctx.fillRect(left, top, 3, height);
            ctx.fillStyle = "#ffffff";
            ctx.fillText(name, left + width / 2 + 1, top + height / 2 + 0.5, width - 8);
        }
    }

    function visibleAt(item, progress) {
        const end = item.visible !== false;
        const start = typeof item.fromVisible === "boolean" ? item.fromVisible : end;
        return (start && progress < 1) || (end && progress > 0);
    }

    function renderFrame(ctx, scene, cut, progress, screen) {
        const stage = {
            width: clamp(finite(scene?.stage?.width, 10), 4, 14),
            depth: clamp(finite(scene?.stage?.depth, 6), 3, 10),
            setting: scene?.stage?.setting,
        };
        if (cut.blackout && progress >= finite(cut.blackoutAt, 0.72)) {
            ctx.fillStyle = "#000";
            ctx.fillRect(0, 0, screen.width, screen.height);
            return;
        }
        const queue = [];
        const actors = cut.cast || [];
        const poses = new Map(actors.map((actor) => [actor.id, actorPose(actor, cut, progress)]));
        const props = (cut.props || []).filter((prop) => visibleAt(prop, progress));
        const placedProps = props.map((prop) => ({ prop, pose: propPose(prop, poses, progress) }));
        const camera = cut.camera || {};
        const insert = /insert|인서트/i.test(camera.framing)
            ? placedProps.find(({ prop }) => camera.subjectIds?.includes(prop.id)) : null;
        const propTarget = insert?.pose;
        const target = propTarget && camera.track !== false
            ? { ...camera, targetX: propTarget.x, targetY: propTarget.y,
                targetZ: finite(camera.targetZ, propTarget.z + (insert.prop.kind === "board" ? 0.65 : 0.12)) }
            : camera;
        const view = cameraView(target, stage, progress, screen);
        drawStage(ctx, view, stage, screen);
        for (const { prop, pose } of placedProps) propBlock(ctx, queue, view, prop, pose, progress);
        const labels = actors.filter((actor) => visibleAt(actor, progress))
            .map((actor) => actorBlocks(ctx, queue, view, actor, poses.get(actor.id), poses.get(actor.armTarget)));
        queue.sort((first, last) => last.distance - first.distance);
        for (const face of queue) {
            polygon(ctx, face.points, face.fill, "rgba(32, 50, 71, .22)");
            const overlay = face.shade < 0 ? "255,255,255," : "14,26,41,";
            polygon(ctx, face.points, "rgba(" + overlay + Math.abs(face.shade) + ")");
        }
        if (insert?.prop.kind && camera.overlay !== false) drawInsert(ctx, insert.prop, insert.pose, view, screen, progress);
        else drawLabels(ctx, labels, screen);
    }

    function mount(container, plan) {
        const stage = document.createElement("figure");
        stage.className = "studio-block-previs";
        const canvas = document.createElement("canvas");
        canvas.width = 960;
        canvas.height = 540;
        canvas.setAttribute("role", "img");
        canvas.setAttribute("aria-label", "인물과 카메라 배치를 재생하는 블록 프리비즈");
        const caption = document.createElement("figcaption");
        const sceneInfo = document.createElement("span");
        const format = document.createElement("span");
        format.textContent = "블록 프리비즈 · 무음";
        caption.append(sceneInfo, format);
        stage.append(canvas, caption);
        container.append(stage);

        const ctx = canvas.getContext("2d", { alpha: false });
        const scenes = new Map(plan.scenes.map((scene) => [scene.id, scene]));
        const cuts = new Map(plan.cuts.map((cut) => [cut.id, cut]));
        let current = null;
        let progress = 0;
        let destroyed = false;

        function draw() {
            if (destroyed || !ctx || !current) return;
            const bounds = canvas.getBoundingClientRect();
            const width = bounds.width || 960;
            const height = width * 9 / 16;
            const ratio = Math.min(window.devicePixelRatio || 1, 2);
            const bufferWidth = Math.max(1, Math.round(width * ratio));
            const bufferHeight = Math.max(1, Math.round(height * ratio));
            if (canvas.width !== bufferWidth || canvas.height !== bufferHeight) {
                canvas.width = bufferWidth;
                canvas.height = bufferHeight;
            }
            ctx.setTransform(bufferWidth / width, 0, 0, bufferHeight / height, 0, 0);
            renderFrame(ctx, scenes.get(current.sceneId), current, progress, { width, height });
        }

        function show(shotId, amount = 0) {
            const next = cuts.get(shotId);
            if (destroyed || !next) return;
            if (current !== next) {
                const scene = scenes.get(next.sceneId);
                sceneInfo.textContent = [scene?.title, next.number ? "컷 " + next.number : ""].filter(Boolean).join(" · ");
                canvas.dataset.shot = next.id;
            }
            current = next;
            progress = clamp(finite(amount, 0), 0, 1);
            draw();
        }

        const resize = new ResizeObserver(draw);
        resize.observe(canvas);
        if (plan.cuts.length) show(plan.cuts[0].id);
        return {
            canvas,
            show,
            destroy() {
                destroyed = true;
                resize.disconnect();
                stage.remove();
            },
        };
    }

    window.StudioPrevisPlayer = { mount };
})();
