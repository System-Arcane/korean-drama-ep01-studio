(() => {
    "use strict";

    const radians = (degrees) => degrees * Math.PI / 180;
    const finite = (value, fallback) => Number.isFinite(value) ? value : fallback;
    const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
    const mix = (from, to, amount) => from + (to - from) * amount;
    const smooth = (progress) => progress * progress * (3 - 2 * progress);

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
        const background = ctx.createLinearGradient(0, 0, 0, screen.height);
        background.addColorStop(0, "#dae4ef");
        background.addColorStop(1, "#f5f8fc");
        ctx.fillStyle = background;
        ctx.fillRect(0, 0, screen.width, screen.height);

        const floor = [project(0, 0, 0), project(width, 0, 0), project(width, depth, 0), project(0, depth, 0)];
        polygon(ctx, floor, "#c0cfdf", "#869eb7");
        for (let x = 1; x < width; x++) line(ctx, project(x, 0, 0), project(x, depth, 0), "#a8b9cd");
        for (let y = 1; y < depth; y++) line(ctx, project(0, y, 0), project(width, y, 0), "#a8b9cd");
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
        const x = finite(actor.x, 5), y = finite(actor.y, 3);
        const startX = finite(actor.fromX, x), startY = finite(actor.fromY, y);
        const distance = Math.hypot(x - startX, y - startY);
        const activity = String(actor.activity || "");
        const walk = distance > 0.12 || /walk|run|이동|걷|뛰|입장|퇴장/i.test(activity);
        const seated = actor.pose === "seated" || /sit|seated|앉/i.test(activity);
        const fromSeated = actor.fromPose ? actor.fromPose === "seated" : seated;
        const action = /reach|gesture|speak|talk|react|손|고개|반응|말하|대사|짓/i.test(activity);
        const phase = progress * Math.max(finite(cut.duration, 2), 0.36) * Math.PI * (walk ? 3.4 : 2.5);
        const gait = walk ? Math.sin(phase) * 0.16 : 0;
        const hand = action ? Math.sin(Math.PI * progress) * (0.15 + 0.14 * Math.sin(phase)) : 0;
        const bob = walk ? Math.abs(Math.sin(phase)) * 0.055 : Math.sin(phase * 0.33) * 0.014;
        const move = walk ? progress : smooth(progress);
        const defaultFacing = walk && distance > 0.12 ? Math.atan2(x - startX, y - startY) : 0;
        const endFacing = Number.isFinite(actor.facing) ? radians(actor.facing) : defaultFacing;
        const fromFacing = Number.isFinite(actor.fromFacing) ? radians(actor.fromFacing) : endFacing;
        const turn = Math.atan2(Math.sin(endFacing - fromFacing), Math.cos(endFacing - fromFacing));
        return {
            x: mix(startX, x, move), y: mix(startY, y, move),
            facing: fromFacing + turn * smooth(Math.min(1, progress * 2.2)),
            gait, bob, hand, seat: mix(Number(fromSeated), Number(seated), smooth(progress)),
        };
    }

    function actorBlocks(ctx, queue, view, actor, pose) {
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
            localBox(side * 0.12, foot * 0.65, 0.09 + lift, 0.19, 0.22, hip - 0.07 + bob - lift, trousers);
        }
        localBox(0, 0, hip + bob, 0.51, 0.34, 0.51, color);
        localBox(-0.33, -gait * 0.7, hip + bob + 0.02, 0.145, 0.18, 0.46, color);
        localBox(0.33, gait * 0.7 + hand, hip + bob + 0.02 + hand * 0.75, 0.145, 0.18, 0.46, color);
        localBox(0, hand * 0.23, hip + 0.52 + bob, 0.29, 0.29, 0.29, color);
        return { point: view.project(x, y, hip + 0.87 + bob), name: actor.name, fill: color };
    }

    function propPose(prop, poses, progress) {
        const holderPosition = (holder) => {
            const reach = 0.43 + holder.hand;
            return {
                x: holder.x + Math.cos(holder.facing) * reach,
                y: holder.y - Math.sin(holder.facing) * reach,
                z: mix(0.93, 0.7, holder.seat) + holder.hand,
                facing: holder.facing,
            };
        };
        const toX = finite(prop.x, 5), toY = finite(prop.y, 3), z = finite(prop.z, 0);
        const holder = poses.get(prop.holderId);
        const previous = poses.get(Object.hasOwn(prop, "fromHolderId") ? prop.fromHolderId : prop.holderId);
        const start = previous ? holderPosition(previous)
            : { x: finite(prop.fromX, toX), y: finite(prop.fromY, toY), z, facing: 0 };
        const end = holder ? holderPosition(holder) : { x: toX, y: toY, z, facing: 0 };
        const amount = smooth(progress);
        return {
            x: mix(start.x, end.x, amount),
            y: mix(start.y, end.y, amount),
            z: mix(start.z, end.z, amount),
            facing: mix(start.facing, end.facing, amount),
        };
    }

    function propBlock(ctx, queue, view, prop, pose) {
        const { x, y, z, facing } = pose;
        const fixture = prop.type === "fixture";
        const size = clamp(finite(prop.size, fixture ? 0.92 : 0.28), 0.12, 2.2);
        const height = clamp(finite(prop.height, fixture ? 0.58 : 0.2), 0.08, 1.7);
        shadow(ctx, view.project, x, y, size * 0.8, 0.18);
        box(queue, view, x, y, z, size, size, height, facing, fixture ? "#778c9e" : "#d19a40");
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
        };
        const queue = [];
        const actors = cut.cast || [];
        const poses = new Map(actors.map((actor) => [actor.id, actorPose(actor, cut, progress)]));
        const props = (cut.props || []).filter((prop) => visibleAt(prop, progress));
        const placedProps = props.map((prop) => ({ prop, pose: propPose(prop, poses, progress) }));
        const camera = cut.camera || {};
        const propTarget = /insert|인서트/i.test(camera.framing)
            ? placedProps.find(({ prop }) => camera.subjectIds?.includes(prop.id))?.pose : null;
        const target = propTarget
            ? { ...camera, targetX: propTarget.x, targetY: propTarget.y, targetZ: propTarget.z + 0.12 }
            : camera;
        const view = cameraView(target, stage, progress, screen);
        drawStage(ctx, view, stage, screen);
        for (const { prop, pose } of placedProps) propBlock(ctx, queue, view, prop, pose);
        const labels = actors.filter((actor) => visibleAt(actor, progress))
            .map((actor) => actorBlocks(ctx, queue, view, actor, poses.get(actor.id)));
        queue.sort((first, last) => last.distance - first.distance);
        for (const face of queue) {
            polygon(ctx, face.points, face.fill, "rgba(32, 50, 71, .22)");
            const overlay = face.shade < 0 ? "255,255,255," : "14,26,41,";
            polygon(ctx, face.points, "rgba(" + overlay + Math.abs(face.shade) + ")");
        }
        drawLabels(ctx, labels, screen);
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
