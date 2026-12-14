"use strict";
const Simulation = (() => {
    const stamp = (seconds) =>
        new Date(seconds * 1000).toISOString().slice(0, 19).replace("T", " ");
    const day = (seconds) => stamp(seconds).slice(0, 10);
    const month = (seconds) => stamp(seconds).slice(0, 7);
    const clone = (value) => JSON.parse(JSON.stringify(value));
    function parse(text) {
        const lines = text
            .replace(/^\uFEFF/, "")
            .split(/\r?\n/)
            .map((text, i) => ({ text: text.split("#")[0].trim(), line: i + 1 }))
            .filter((row) => row.text);
        if (!lines.length) throw new Error("Hãy nhập dữ liệu vào ô đầu vào.");
        const config = lines.shift();
        if (!/^\d+\s+\d+$/.test(config.text))
            throw new Error(`Dòng ${config.line}: cần số điện thoại viên và sức chứa, ví dụ 3 5.`);
        const [count, capacity] = config.text.split(/\s+/).map(Number);
        if (count < 1 || count > 100 || capacity < 1 || capacity > 1000)
            throw new Error("Số điện thoại viên: 1–100; sức chứa: 1–1000.");
        const events = lines.map((row) => {
            const parts = row.text.split(/\s+/),
                [date, time, command, arg] = parts;
            if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}:\d{2}$/.test(time || ""))
                throw new Error(`Dòng ${row.line}: ngày giờ phải là YYYY-MM-DD HH:MM:SS.`);
            const at = Date.parse(`${date}T${time}Z`) / 1000;
            if (
                !Number.isFinite(at) ||
                stamp(at) !== `${date} ${time}` ||
                Number(date.slice(0, 4)) < 2000 ||
                Number(date.slice(0, 4)) > 2099
            )
                throw new Error(
                    `Dòng ${row.line}: ngày giờ không tồn tại hoặc ngoài năm 2000–2099.`,
                );
            if (!["CALL", "END", "CANCEL", "BUSY", "READY", "WAIT"].includes(command))
                throw new Error(`Dòng ${row.line}: lệnh không hợp lệ.`);
            if (parts.length !== (command === "WAIT" ? 3 : 4))
                throw new Error(`Dòng ${row.line}: thiếu hoặc thừa tham số.`);
            if (["CALL", "END", "CANCEL"].includes(command) && !/^\+?\d{3,20}$/.test(arg))
                throw new Error(
                    `Dòng ${row.line}: ${command} dùng số điện thoại, ví dụ END 0901000001.`,
                );
            if (["BUSY", "READY"].includes(command) && !/^[1-9]\d*$/.test(arg))
                throw new Error(`Dòng ${row.line}: cần mã điện thoại viên nguyên dương.`);
            return { at, command, arg, line: row.line };
        });
        if (!events.length) throw new Error("Test chưa có sự kiện.");
        events.forEach((event, i) => {
            if (i && event.at < events[i - 1].at)
                throw new Error(
                    `Dòng ${event.line}: thời gian phải tăng dần; được phép trùng thời điểm.`,
                );
        });
        if (events.length > 2000 || events.at(-1).at - events[0].at > 366 * 86400)
            throw new Error("Mỗi test tối đa 2000 sự kiện trong 366 ngày.");
        return { count, capacity, events };
    }
    function run(text) {
        const { count, capacity, events } = parse(text);
        const agents = Array.from({ length: count }, (_, i) => ({
            id: i + 1,
            busy: false,
            call: null,
        }));
        const idle = agents.map((a) => a.id),
            waiting = [],
            finished = [],
            archives = {},
            totals = {},
            frames = [];
        let now = events[0].at,
            nextId = 1,
            completedToday = 0,
            rejected = 0;
        const ensureMonth = () => {
            totals[month(now)] ||= Array(count).fill(0);
        };
        const snap = (type, message, ok = true, event = null) => {
            frames.push(
                clone({
                    now,
                    time: stamp(now),
                    type,
                    message,
                    ok,
                    event,
                    capacity,
                    agents,
                    idle,
                    waiting,
                    finished,
                    archives,
                    totals,
                    completedToday,
                    rejected,
                }),
            );
        };
        const accrue = (until) => {
            ensureMonth();
            agents.forEach((a, i) => {
                if (a.call) totals[month(now)][i] += until - now;
            });
            now = until;
            ensureMonth();
        };
        const assign = (id, call) => {
            call.agent = id;
            call.start = now;
            agents[id - 1].call = call;
        };
        const findActive = (phone) => agents.find((a) => a.call?.phone === phone);
        const cancel = (phone) => {
            const i = waiting.findIndex((c) => c.phone === phone);
            if (i < 0) throw new Error("Không có số điện thoại này trong hàng chờ.");
            waiting.splice(i, 1);
        };
        ensureMonth();
        snap("START", "Khởi tạo: hàng cuộc gọi rỗng, các điện thoại viên vào hàng rỗi.");
        for (const event of events) {
            while ((Math.floor(now / 86400) + 1) * 86400 <= event.at) {
                const oldDay = day(now),
                    oldMonth = month(now),
                    boundary = (Math.floor(now / 86400) + 1) * 86400;
                accrue(boundary);
                const records = finished.filter((c) => day(c.end) === oldDay);
                if (records.length)
                    archives[oldDay.slice(2).replaceAll("-", "") + ".tsv"] = records;
                completedToday = 0;
                snap(
                    "DAY",
                    `00:00 — lưu trữ ngày ${oldDay}. Giữ nguyên hàng đợi và các cuộc gọi đang trả lời.`,
                );
                if (oldMonth !== month(now))
                    snap(
                        "MONTH",
                        `Chốt giờ trả lời tháng ${oldMonth}. Thời lượng qua tháng đã được chia tại 00:00.`,
                    );
            }
            accrue(event.at);
            const { command, arg } = event;
            let message = "";
            try {
                if (command === "CALL") {
                    if (findActive(arg) || waiting.some((c) => c.phone === arg))
                        throw new Error(
                            "Số điện thoại đang có cuộc gọi; không nhận trùng để END không bị nhập nhằng.",
                        );
                    if (!idle.length && waiting.length >= capacity)
                        throw new Error("Hàng chờ đầy — từ chối cuộc gọi mới.");
                    const call = {
                        id: nextId++,
                        phone: arg,
                        received: now,
                        start: null,
                        end: null,
                        agent: null,
                    };
                    if (idle.length) {
                        const id = idle.shift();
                        assign(id, call);
                        message = `${arg} → ĐTV ${id} ở đầu hàng rỗi.`;
                    } else {
                        waiting.push(call);
                        message = `${arg} vào cuối hàng chờ.`;
                    }
                } else if (command === "CANCEL") {
                    cancel(arg);
                    message = `Khách ${arg} ngắt khi chờ; các khách phía sau dồn lên.`;
                } else if (command === "END") {
                    const agent = findActive(arg);
                    if (!agent) {
                        cancel(arg);
                        message = `${arg} kết thúc khi đang chờ → xóa khỏi hàng chờ.`;
                    } else {
                        const call = agent.call;
                        call.end = now;
                        finished.push(call);
                        completedToday++;
                        agent.call = null;
                        if (waiting.length) {
                            assign(agent.id, waiting.shift());
                            message = `Kết thúc ${arg}; ĐTV ${agent.id} nhận ngay khách đầu hàng chờ.`;
                        } else {
                            idle.push(agent.id);
                            message = `Kết thúc ${arg}; ĐTV ${agent.id} về cuối hàng rỗi.`;
                        }
                    }
                } else if (command === "BUSY" || command === "READY") {
                    const agent = agents[Number(arg) - 1];
                    if (!agent) throw new Error("Không tồn tại mã điện thoại viên này.");
                    if (agent.call)
                        throw new Error(
                            "Điện thoại viên đang trả lời; cần END số điện thoại trước.",
                        );
                    if (command === "BUSY") {
                        if (agent.busy) throw new Error("Điện thoại viên đã bận riêng.");
                        idle.splice(idle.indexOf(agent.id), 1);
                        agent.busy = true;
                        message = `ĐTV ${agent.id} rời hàng rỗi; các mã phía sau dồn lên.`;
                    } else {
                        if (!agent.busy) throw new Error("Điện thoại viên đã sẵn sàng.");
                        agent.busy = false;
                        if (waiting.length) assign(agent.id, waiting.shift());
                        else idle.push(agent.id);
                        message = `ĐTV ${agent.id} trở lại ${agent.call ? "và nhận khách đầu hàng chờ" : "cuối hàng rỗi"}.`;
                    }
                } else message = "Tiến đồng hồ mô phỏng đến mốc trong test.";
                snap(command, message, true, event);
            } catch (error) {
                rejected++;
                snap(command, error.message, false, event);
            }
        }
        return frames;
    }
    function files(frame) {
        const callRows = (calls) =>
            calls
                .map((c) =>
                    [c.id, c.phone, stamp(c.received), stamp(c.start), stamp(c.end), c.agent].join(
                        "\t",
                    ),
                )
                .join("\n") + "\n";
        const result = {};
        for (const [name, calls] of Object.entries(frame.archives)) result[name] = callRows(calls);
        const current = frame.finished.filter((c) => day(c.end) === day(frame.now));
        if (current.length) result["current.tsv"] = callRows(current);
        for (const [name, seconds] of Object.entries(frame.totals))
            result[name + "-hours.tsv"] =
                "Dien thoai vien\tThoi gian goi\n" +
                seconds.map((s, i) => {
                    const hours = String(Math.floor(s / 3600)).padStart(2, "0");
                    const minutes = String(Math.floor(s / 60) % 60).padStart(2, "0");
                    const remainingSeconds = String(s % 60).padStart(2, "0");
                    return `${i + 1}\t${hours}:${minutes}:${remainingSeconds}`;
                }).join("\n") +
                "\n";
        return result;
    }
    return { parse, run, files, stamp };
})();
if (typeof module !== "undefined") module.exports = Simulation;
