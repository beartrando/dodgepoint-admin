import {cleanup, fireEvent, render, screen, waitFor, within} from "@testing-library/react";
import {afterEach, beforeEach, expect, test, vi} from "vitest";
import App from "./App";
import {toSettings, toValues} from "./settings";

type Reply = {status?: number; body?: unknown};
type Call = {method: string; path: string; body: any; token: string | undefined};

let calls: Call[];
let routes: Record<string, (call: Call) => Reply>;

const BATTLE = {battleId: "b1", game: "GAME_SPIN_SWORD", players: 2, bots: 8, size: 20, settings: {startSwords: 0, swordsOnly: true}};
const session = (n: number) => ({body: {session: {accessToken: `a${n}`, refreshToken: `r${n}`}}});
const sentTo = (path: string, method = "POST") => calls.filter(call => call.path === path && call.method === method);

beforeEach(() => {
    calls = [];
    sessionStorage.clear();
    localStorage.clear();
    let pins: string[] = [];
    let presets: any[] = [];
    routes = {
        "POST /auth/signIn": ({body}) => body.password === "right password" ? session(1) : {status: 401, body: {error: {}}},
        "GET /management/battles": () => ({body: {items: [BATTLE]}}),
        "POST /management/battles/stop": () => ({body: {stopped: true}}),
        "POST /management/battles/create": () => ({body: {battleId: "b2"}}),
        "GET /management/battles/participants?battleId=b1": () => ({body: {items: [
            {profileId: "bot1", nickname: "Робот", bot: true, active: true, lives: 2.5, swords: 3, skin: "SWORD_SKIN_ROCK"},
            {profileId: "p1", nickname: "Лена", active: true, lives: 5, swords: 40, skin: "SWORD_SKIN_BLADE", swordsLocked: true},
        ]}}),
        "POST /management/battles/participant": () => ({body: {}}),
        "POST /management/battles/settings": () => ({body: {}}),
        "POST /management/battles/bots": () => ({body: {}}),
        "POST /management/battles/kick": () => ({body: {}}),
        "GET /management/pins": () => ({body: {profileIds: pins}}),
        "POST /management/pins": ({body}) => { pins = body.pinned ? [body.profileId] : []; return {body: {}}; },
        "GET /management/presets": () => ({body: {items: presets}}),
        "POST /management/presets": ({body}) => { presets = [...presets.filter(p => p.name !== body.name), {id: body.name, ...body}]; return {body: {}}; },
        "POST /management/presets/remove": ({body}) => { presets = presets.filter(p => p.id !== body.id); return {body: {}}; },
        "GET https://media.beartrando.org/uat/music/albums.json": () => ({body: {albums: [
            {name: "main", title: "Основной", tracks: [{id: "main/battle-1", title: "Битва"}]},
            {name: "vikings", title: "Викинги", tracks: [{id: "vikings/1-hall-1", title: "Чертог"}, {id: "vikings/2-oars-1", title: "Гребцы"}]},
        ]}}),
        "GET /management/bans": () => ({body: {items: [{profileId: "p9", nickname: "Злюка"}]}}),
        "POST /management/bans": () => ({body: {}}),
        "POST /management/bans/remove": () => ({body: {}}),
        "GET /management/kept": () => ({body: {}}),
        "POST /management/kept": () => ({body: {battleId: "b3"}}),
        "POST /management/kept/stop": () => ({body: {battleIds: ["b1"]}}),
        "GET /management/defaults": () => ({body: {items: [{}, {game: "GAME_SPIN_SWORD", settings: {startSwords: 7, startLives: 3, tuning: {"swords.damage": 4}}, bots: 12, size: 30}]}}),
        "POST /management/defaults": () => ({body: {}}),
    };
    vi.stubGlobal("fetch", async (path: string, init: RequestInit = {}) => {
        const headers = (init.headers ?? {}) as Record<string, string>;
        const method = init.method ?? "GET";
        const call = {method, path, body: init.body ? JSON.parse(String(init.body)) : undefined, token: headers.Authorization?.slice(7)};
        calls.push(call);
        const {status = 200, body = {}} = routes[`${method} ${path}`]!(call);

        return new Response(JSON.stringify(body), {status});
    });
});
afterEach(cleanup);

async function enter(password = "right password") {
    render(<App/>);
    fireEvent.change(screen.getByLabelText("Логин"), {target: {value: "boss"}});
    fireEvent.change(screen.getByLabelText("Пароль"), {target: {value: password}});
    fireEvent.click(screen.getByRole("button", {name: "Войти"}));
}

test("неверный пароль — отказ, запросов к боям нет", async () => {
    await enter("wrong");

    expect((await screen.findByRole("alert")).textContent).toContain("Неверный логин или пароль");
    expect(sentTo("/management/battles", "GET")).toHaveLength(0);
});

test("список боёв с параметрами; остановка — только после подтверждения", async () => {
    await enter();

    const card = (await screen.findByText("Spin Sword Arena", {selector: "strong"})).closest("li")!;
    expect(card.textContent).toContain("игроков 2, ботов 8, мест 20");
    expect(card.textContent).toContain("Мечей на входе0");
    expect(card.textContent).toContain("Только мечида");

    fireEvent.click(within(card).getByRole("button", {name: "Остановить"}));
    expect(card.textContent).toContain("В нём игроков: 2");
    expect(sentTo("/management/battles/stop")).toHaveLength(0);

    fireEvent.click(within(card).getByRole("button", {name: "Да, остановить"}));
    await waitFor(() => expect(sentTo("/management/battles/stop").map(c => c.body)).toEqual([{battleId: "b1"}]));
});

test("создание: уходит только заданное, боты не уходят из боя", async () => {
    await enter();
    fireEvent.click(await screen.findByRole("button", {name: "Новый бой"}));
    await waitFor(() => expect(screen.getByLabelText("Мечей на входе").getAttribute("placeholder")).toBe("по умолчанию: 7"));

    fireEvent.change(screen.getByLabelText("Ботов"), {target: {value: "100"}});
    fireEvent.change(screen.getByLabelText("Скорость боя"), {target: {value: "0,1"}});
    fireEvent.click(screen.getByRole("button", {name: "Создать бой"}));
    expect((await screen.findByRole("alert")).textContent).toBe("Ботов больше, чем мест в бою");
    expect(sentTo("/management/battles/create")).toHaveLength(0);

    fireEvent.change(screen.getByLabelText("Мест в бою"), {target: {value: "120"}});
    fireEvent.click(screen.getByRole("button", {name: "Создать бой"}));
    await screen.findByText(/Идущие бои/);
    expect(sentTo("/management/battles/create")[0]!.body).toEqual({
        game: "GAME_SPIN_SWORD", private: false, loop: false, bots: 100, size: 120, departureThreshold: 121, settings: {speed: 0.1, arena: "ARENA_OPEN"},
    });
});

test("песни (TASK-254): по одной и альбомом; ни одной — по умолчанию; меняются и в идущем бою (TASK-284)", async () => {
    await enter();
    fireEvent.click(await screen.findByRole("button", {name: "Новый бой"}));

    const vikings = within(await screen.findByRole("group", {name: "Альбом «Викинги»"}));
    const album = vikings.getByLabelText<HTMLInputElement>("Весь альбом «Викинги»");
    const create = async () => {
        fireEvent.click(screen.getByRole("button", {name: "Создать бой"}));
        await screen.findByText(/Идущие бои/);

        return last("/management/battles/create").settings.musicTracks;
    };

    fireEvent.click(album);
    expect(vikings.getAllByRole<HTMLInputElement>("checkbox").every(box => box.checked)).toBe(true);
    fireEvent.click(album);
    fireEvent.click(vikings.getByLabelText("Чертог"));
    expect(album.indeterminate).toBe(true);
    fireEvent.click(screen.getByLabelText("Битва"));
    expect(await create()).toEqual(["vikings/1-hall-1", "main/battle-1"]);

    fireEvent.click(screen.getByRole("button", {name: "Новый бой"}));
    expect(await create()).toBeUndefined();

    fireEvent.click(await screen.findByRole("button", {name: "Управлять"}));
    await screen.findByText("Лена");
    fireEvent.click(await screen.findByLabelText("Весь альбом «Викинги»"));
    fireEvent.click(screen.getByRole("button", {name: "Изменить идущий бой"}));
    await waitFor(() => expect(last("/management/battles/settings").settings.musicTracks).toEqual(["vikings/1-hall-1", "vikings/2-oars-1"]));
});

test("песни (TASK-254): список не загрузился — отмеченное не теряется; старую версию видно и можно снять", async () => {
    const settings = {musicTracks: ["vikings/1-hall-0"]};
    const albums = routes["GET https://media.beartrando.org/uat/music/albums.json"]!;
    routes["GET /management/defaults"] = () => ({body: {items: [{game: "GAME_SPIN_SWORD", settings}]}});
    routes["GET https://media.beartrando.org/uat/music/albums.json"] = () => ({status: 500, body: {}});
    await enter();
    fireEvent.click(await screen.findByRole("button", {name: "По умолчанию"}));
    expect((await screen.findByRole("alert")).textContent).toContain("Список песен не загрузился");
    expect(screen.getByText(/Отмечено: 1/)).toBeTruthy();
    cleanup();

    routes["GET https://media.beartrando.org/uat/music/albums.json"] = albums;
    render(<App/>);
    fireEvent.click(await screen.findByRole("button", {name: "По умолчанию"}));
    fireEvent.click(await screen.findByLabelText("vikings/1-hall-0"));
    expect(screen.getByText(/Ничего не отмечено/)).toBeTruthy();
});

test("свободные бои: с ботами и без — отдельно; выключение — после подтверждения", async () => {
    await enter();
    fireEvent.click(await screen.findByRole("button", {name: "Свободные бои"}));

    const section = async (name: RegExp) => (await screen.findByRole("heading", {name})).closest("section")!;
    let bots = await section(/^С ботами — выключены/);
    fireEvent.click(within(bots).getByRole("button", {name: "Настроить и включить"}));
    await waitFor(() => expect((within(bots).getByLabelText("Ботов") as HTMLInputElement).value).toBe("12"));
    expect(within(bots).queryByLabelText(/Команд/)).toBeNull();
    fireEvent.change(within(bots).getByLabelText("Мест в бою"), {target: {value: "12"}});
    fireEvent.click(within(bots).getByRole("button", {name: "Включить"}));
    expect((await within(bots).findByRole("alert")).textContent).toContain("меньше, чем мест");

    fireEvent.change(within(bots).getByLabelText("Мест в бою"), {target: {value: "20"}});
    routes["GET /management/kept"] = () => ({body: {items: [{launch: {game: "GAME_SPIN_SWORD", bots: 12, size: 20, randomArena: true}, battleIds: ["b1"]}, {launch: {bots: 3, size: 9}}]}});
    fireEvent.click(within(bots).getByRole("button", {name: "Включить"}));
    bots = await section(/^С ботами — включены/);
    expect(bots.textContent).toContain("Ботов 12, мест 20. Идёт боёв: 1.");
    expect(sentTo("/management/kept")[0]!.body).toEqual({game: "GAME_SPIN_SWORD", noBots: false, bots: 12, size: 20, randomArena: true, settings: {}});

    const empty = await section(/^Без ботов — выключены/);
    fireEvent.click(within(empty).getByRole("button", {name: "Настроить и включить"}));
    expect(within(empty).queryByLabelText("Ботов")).toBeNull();
    fireEvent.change(within(empty).getByLabelText("Мест в бою"), {target: {value: "8"}});
    fireEvent.change(within(empty).getByLabelText("Арена"), {target: {value: "ARENA_COLUMN"}});
    fireEvent.click(within(empty).getByRole("button", {name: "Включить"}));
    await waitFor(() => expect(sentTo("/management/kept")[1]?.body).toEqual({game: "GAME_SPIN_SWORD", noBots: true, size: 8, randomArena: false, settings: {arena: "ARENA_COLUMN"}}));

    fireEvent.click(within(bots).getByRole("button", {name: "Выключить"}));
    expect(sentTo("/management/kept/stop")).toHaveLength(0);
    fireEvent.click(within(bots).getByRole("button", {name: "Да, выключить"}));
    await waitFor(() => expect(sentTo("/management/kept/stop").map(c => c.body)).toEqual([{game: "GAME_SPIN_SWORD", noBots: false}]));

    fireEvent.click(screen.getByRole("button", {name: "Бои"}));
    expect(await screen.findByText(/публичный, свободный/)).toBeTruthy();
});

test("игра выбирается в меню: разделы показывают её, выбор запоминается", async () => {
    routes["GET /management/battles"] = () => ({body: {items: [BATTLE, {battleId: "d1", bots: 3, size: 9}]}});
    await enter();
    await screen.findByText("Идущие бои — 1");
    expect(screen.queryByText(/d1/)).toBeNull();

    fireEvent.change(screen.getByLabelText("Игра"), {target: {value: "GAME_DODGEPOINT"}});
    expect(await screen.findByText(/d1/)).toBeTruthy();
    expect(screen.queryByText(/b1/)).toBeNull();

    fireEvent.click(screen.getByRole("button", {name: "Новый бой"}));
    fireEvent.click(screen.getByRole("button", {name: "Создать бой"}));
    await waitFor(() => expect(sentTo("/management/battles/create")[0]?.body.game).toBe("GAME_DODGEPOINT"));
    cleanup();
    render(<App/>);
    expect((screen.getByLabelText("Игра") as HTMLSelectElement).value).toBe("GAME_DODGEPOINT");
});

test("значения по умолчанию: «вернуть как было» убирает одно, остальные остаются", async () => {
    await enter();
    fireEvent.click(await screen.findByRole("button", {name: "По умолчанию"}));
    fireEvent.click(await screen.findByRole("button", {name: "Вернуть как было: Мечей на входе"}));
    fireEvent.click(screen.getByRole("button", {name: "Сохранить"}));

    await screen.findByText("Сохранено");
    expect(sentTo("/management/defaults")[0]!.body).toEqual({game: "GAME_SPIN_SWORD", settings: {startLives: 3, tuning: {"swords.damage": 4}}, bots: 12, size: 30});
});

test("токен истёк — обновляется сам; обновить нельзя — вход заново", async () => {
    let valid = "a2";
    routes["GET /management/battles"] = ({token}) => token === valid ? {body: {items: [BATTLE]}} : {status: 401};
    routes["POST /auth/refreshTokens"] = ({body}) => body.token === "r1" ? session(2) : {status: 401, body: {error: {}}};
    await enter();

    await screen.findByText("Spin Sword Arena");
    expect(sentTo("/auth/refreshTokens")).toHaveLength(1);

    valid = "a3";
    await screen.findByRole("button", {name: "Войти"}, {timeout: 4000});
    expect(sessionStorage.length).toBe(0);
});

test("нет прав — понятный отказ, вход не сбрасывается", async () => {
    routes["GET /management/battles"] = () => ({status: 403, body: {error: {details: "x"}}});
    await enter();

    expect((await screen.findByRole("alert")).textContent).toBe("Нет прав на это действие");
    expect(screen.getByRole("button", {name: "Выйти"})).toBeTruthy();
});

test("параметры: туда и обратно без потерь, ноль — не «не задано»", () => {
    const settings = {startSwords: 0, swordsOnly: false, speed: 0.1, musicTracks: ["main/battle", "vikings/4-pyre"], bonusWeights: [{kind: "BONUS_HEART", weight: 0}]};

    expect(toSettings(toValues(settings))).toEqual(settings);
    expect(toValues({bonusWeights: [{kind: "BONUS_HEART"}]})).toEqual({BONUS_HEART: "0"});
    expect(() => toSettings({startSwords: "1001"})).toThrow("от 0 до 1000");
    expect(() => toSettings({startSwords: "1.5"})).toThrow("целое");
    expect(() => toSettings({speed: "abc"})).toThrow("Скорость боя");
});

/** Открыть управление боем. */
async function control() {
    await enter();
    fireEvent.click(await screen.findByRole("button", {name: "Управлять"}));
    await screen.findByText("Лена");

    return (name: string) => within(screen.getByRole("listitem", {name}));
}

const last = (path: string) => sentTo(path).at(-1)?.body;

test("участник: каждая кнопка меняет только своё", async () => {
    const row = await control();
    const path = "/management/battles/participant";
    const who = {battleId: "b1", profileId: "p1"};
    const steps: Array<[() => HTMLElement, object]> = [
        [() => row("Лена").getByLabelText("Бессмертный"), {immortal: true}],
        [() => row("Лена").getByLabelText("Число мечей зафиксировано"), {swordsLocked: false}],
        [() => row("Лена").getByRole("button", {name: "Добавить меч"}), {addSwords: 1}],
        [() => row("Лена").getByRole("button", {name: "Убрать меч"}), {addSwords: -1}],
        [() => row("Лена").getByRole("button", {name: "Снять апгрейд"}), {removeUpgrade: true}],
    ];

    for (const [button, change] of steps) {
        await waitFor(() => expect((button() as HTMLButtonElement).disabled).toBe(false));
        fireEvent.click(button());
        await waitFor(() => expect(last(path)).toEqual({...who, ...change}));
    }

    expect(sentTo(path)).toHaveLength(steps.length);
    expect(row("Робот").queryByRole("button", {name: "Снять апгрейд"})).toBeNull();
});

test("команда: выбор переводит игрока, в списке — команды с целой базой; без баз выбора нет", async () => {
    const row = await control();
    const path = "GET /management/battles/participants?battleId=b1";

    expect(row("Лена").queryByLabelText("Команда")).toBeNull();

    let team = 1;
    routes[path] = () => ({body: {items: [{profileId: "p1", nickname: "Лена", active: true, lives: 5, swords: 40, team}], teams: [1, 3]}});
    const select = () => row("Лена").getByLabelText("Команда") as HTMLSelectElement;
    await waitFor(() => expect(select().value).toBe("1"), {timeout: 4000});
    expect([...select().options].map(option => option.text)).toEqual(["1", "3"]);

    team = 3;
    fireEvent.change(select(), {target: {value: "3"}});
    await waitFor(() => expect(last("/management/battles/participant")).toEqual({battleId: "b1", profileId: "p1", team: 3}));
    await waitFor(() => expect([select().value, select().disabled]).toEqual(["3", false]));
});

test("число мечей: обновляется само, пока поле не в фокусе; введённое — станет числом мечей", async () => {
    const row = await control();
    const path = "GET /management/battles/participants?battleId=b1";
    const swords = (count: number) => { routes[path] = () => ({body: {items: [{profileId: "p1", nickname: "Лена", active: true, lives: 5, swords: count}]}}); };
    const field = () => row("Лена").getByLabelText("Мечей") as HTMLInputElement;

    expect(field().value).toBe("40");
    swords(44);
    await waitFor(() => expect(field().value).toBe("44"), {timeout: 4000});

    field().focus();
    fireEvent.change(field(), {target: {value: "100"}});
    swords(50);
    const seen = sentTo("/management/battles/participants?battleId=b1", "GET").length;
    await waitFor(() => expect(sentTo("/management/battles/participants?battleId=b1", "GET").length).toBeGreaterThan(seen), {timeout: 4000});
    expect(field().value).toBe("100");

    fireEvent.click(row("Лена").getByRole("button", {name: "Задать число мечей"}));
    await waitFor(() => expect(last("/management/battles/participant")).toEqual({battleId: "b1", profileId: "p1", addSwords: 50}));
    await waitFor(() => expect(field().value).toBe("50"));

    field().focus();
    fireEvent.change(field(), {target: {value: "1001"}});
    expect((row("Лена").getByRole("button", {name: "Задать число мечей"}) as HTMLButtonElement).disabled).toBe(true);
}, 15000);

test("закреплённый — первым и после перезагрузки страницы", async () => {
    const row = await control();
    const names = () => screen.getAllByRole("listitem").map(item => item.getAttribute("aria-label")).filter(Boolean);

    expect(names()).toEqual(["Лена", "Робот"]);
    fireEvent.click(row("Робот").getByRole("button", {name: "Закрепить"}));
    await waitFor(() => expect(names()).toEqual(["Робот", "Лена"]));

    cleanup();
    sessionStorage.clear();
    const again = await control();
    await waitFor(() => expect(names()).toEqual(["Робот", "Лена"]));
    fireEvent.click(again("Робот").getByRole("button", {name: "Открепить"}));
    await waitFor(() => expect(names()).toEqual(["Лена", "Робот"]));
});

test("кик и бан — после подтверждения; бота банить нельзя", async () => {
    const row = await control();

    expect(row("Робот").queryByRole("button", {name: "Забанить"})).toBeNull();
    fireEvent.click(row("Лена").getByRole("button", {name: "Выгнать"}));
    expect(sentTo("/management/battles/kick")).toHaveLength(0);
    fireEvent.click(row("Лена").getByRole("button", {name: "Да, выгнать"}));
    await waitFor(() => expect(last("/management/battles/kick")).toEqual({battleId: "b1", profileId: "p1"}));

    fireEvent.click(row("Лена").getByRole("button", {name: "Забанить"}));
    fireEvent.click(row("Лена").getByRole("button", {name: "Да, забанить"}));
    await waitFor(() => expect(last("/management/bans")).toEqual({profileId: "p1"}));
});

test("боты и параметры идущего боя; их же — по умолчанию", async () => {
    await control();
    fireEvent.change(screen.getByLabelText("Держать в бою ботов"), {target: {value: "0"}});
    fireEvent.click(screen.getByRole("button", {name: "Применить"}));
    await waitFor(() => expect(last("/management/battles/bots")).toEqual({battleId: "b1", count: 0}));

    expect(screen.queryByLabelText("Только мечи")).toBeNull();
    fireEvent.change(screen.getByLabelText("Диаметр арены"), {target: {value: "2500"}});
    fireEvent.click(screen.getByRole("button", {name: "Изменить идущий бой"}));
    await waitFor(() => expect(last("/management/battles/settings")).toEqual({battleId: "b1", settings: {startSwords: 0, arenaSize: 2500}}));

    fireEvent.click(screen.getByRole("button", {name: "Сделать параметрами по умолчанию"}));
    expect(sentTo("/management/defaults")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", {name: "Да, сделать параметрами по умолчанию"}));
    await waitFor(() => expect(last("/management/defaults")).toEqual({
        game: "GAME_SPIN_SWORD", settings: {startSwords: 0, swordsOnly: true, arenaSize: 2500},
        bots: 12, size: 30,
    }));
});

test("список банов: разбанить", async () => {
    await enter();
    fireEvent.click(await screen.findByRole("button", {name: "Баны"}));
    await screen.findByText("Злюка");
    fireEvent.click(screen.getByRole("button", {name: "Разбанить"}));
    fireEvent.click(screen.getByRole("button", {name: "Да, разбанить"}));
    await waitFor(() => expect(last("/management/bans/remove")).toEqual({profileId: "p9"}));
});

test("остальные параметры: туда и обратно, ноль не теряется", () => {
    const settings = {startSwords: 1, tuning: {"swords.damage": 0, "bot.turnRate": 90}};

    expect(toSettings(toValues(settings))).toEqual(settings);
    expect(() => toSettings({"swords.upgradeRows": "2.5"})).toThrow("целое");
});

test("новый бой: боты и места — по умолчанию, пока их не изменили", async () => {
    await enter();
    fireEvent.click(await screen.findByRole("button", {name: "Новый бой"}));
    await waitFor(() => expect((screen.getByLabelText("Ботов") as HTMLInputElement).value).toBe("12"));
    expect((screen.getByLabelText("Мест в бою") as HTMLInputElement).value).toBe("30");
    expect(screen.getByLabelText("Урон меча").getAttribute("placeholder")).toBe("по умолчанию: 4");
});

test("TASK-223: смена пароля — проверка до отправки, отказ сервера, дальше работа с новым токеном", async () => {
    routes["POST /auth/changePassword"] = ({body}) => body.currentPassword === "right password"
        ? session(5) : {status: 400, body: {error: {code: 2, details: "Invalid login or password"}}};
    await enter();
    fireEvent.click(await screen.findByRole("button", {name: "Пароль"}));

    const fill = (current: string, next: string, repeat = next) => {
        fireEvent.change(screen.getByLabelText("Текущий пароль"), {target: {value: current}});
        fireEvent.change(screen.getByLabelText("Новый пароль"), {target: {value: next}});
        fireEvent.change(screen.getByLabelText("Новый пароль ещё раз"), {target: {value: repeat}});
        fireEvent.click(screen.getByRole("button", {name: "Сменить пароль"}));
    };

    fill("right password", "short");
    expect((await screen.findByRole("alert")).textContent).toContain("короче 10");
    fill("right password", "brand new password", "brand new passw0rd");
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("не совпадают"));
    expect(sentTo("/auth/changePassword")).toHaveLength(0);

    fill("wrong password", "brand new password");
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Текущий пароль неверный"));
    expect(sentTo("/auth/changePassword")).toHaveLength(1);

    fill("right password", "brand new password");
    expect((await screen.findByRole("status")).textContent).toContain("Пароль изменён");
    expect(sentTo("/auth/changePassword")[1]!.body).toEqual({currentPassword: "right password", newPassword: "brand new password"});
    expect((screen.getByLabelText("Новый пароль") as HTMLInputElement).value).toBe("");

    fireEvent.click(screen.getByRole("button", {name: "Баны"}));
    await waitFor(() => expect(sentTo("/management/bans", "GET").at(-1)?.token).toBe("a5"));
});

test("набор параметров: сохранить, заполнить им форму, заменить — с подтверждением, удалить", async () => {
    await enter();
    fireEvent.click(await screen.findByRole("button", {name: "Новый бой"}));
    const set = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), {target: {value}});
    const value = (label: string) => (screen.getByLabelText(label) as HTMLInputElement).value;

    await waitFor(() => expect(value("Мест в бою")).toBe("30"));
    set("Ботов", "15");
    set("Скорость боя", "0.5");
    set("Арена", "ARENA_COLUMN");
    set("Сохранить форму как", "Мясотест");
    fireEvent.click(screen.getByRole("button", {name: "Сохранить набор"}));
    await screen.findByText("Набор сохранён");
    expect(last("/management/presets")).toEqual({name: "Мясотест", data: {game: "GAME_SPIN_SWORD", bots: 15, size: 30, settings: {speed: 0.5, arena: "ARENA_COLUMN"}}});
    expect(sentTo("/management/battles/create")).toHaveLength(0);

    set("Ботов", "3");
    set("Скорость боя", "");
    set("Жизней на входе", "9");
    set("Арена", "ARENA_OPEN");
    set("Набор", "Мясотест");
    fireEvent.click(screen.getByRole("button", {name: "Заполнить форму"}));
    expect([value("Ботов"), value("Скорость боя"), value("Жизней на входе"), value("Арена")]).toEqual(["15", "0.5", "", "ARENA_COLUMN"]);

    set("Сохранить форму как", "Мясотест");
    fireEvent.click(screen.getByRole("button", {name: "Заменить набор"}));
    expect(sentTo("/management/presets")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", {name: "Да, заменить набор"}));
    await waitFor(() => expect(sentTo("/management/presets")).toHaveLength(2));

    fireEvent.click(screen.getByRole("button", {name: "Удалить набор"}));
    fireEvent.click(screen.getByRole("button", {name: "Да, удалить набор"}));
    await screen.findByText("сохранённых нет");
});

test("«Разрушить базу» (TASK-209): запускается новым боем, на ходу и по умолчанию команды не задать", async () => {
    routes["GET /management/battles"] = () => ({body: {items: [{...BATTLE, settings: {startSwords: 0, tuning: {"bases.teams": 3, "bases.health": 500}}}]}});
    await enter();
    fireEvent.click(await screen.findByRole("button", {name: "Новый бой"}));
    fireEvent.change(await screen.findByLabelText("Команд, у каждой своя база"), {target: {value: "2"}});
    fireEvent.click(screen.getByRole("button", {name: "Создать бой"}));
    await waitFor(() => expect(sentTo("/management/battles/create").at(-1)?.body.settings.tuning).toEqual({"bases.teams": 2}));

    fireEvent.click(screen.getByRole("button", {name: "По умолчанию"}));
    expect(await screen.findByLabelText("Прочность базы")).toBeTruthy();
    expect(screen.queryByLabelText("Команд, у каждой своя база")).toBeNull();
});

const LOOP_NOTE = /останутся и в следующих боях/;

test("обычный бой: изменения — только до его конца", async () => {
    await control();
    expect(screen.queryByText(LOOP_NOTE)).toBeNull();
    expect(screen.getByText(/Всё, кроме бана, действует до конца этого боя/)).toBeTruthy();
});

test("бой по кругу: видно, что изменения останутся и в следующих боях (TASK-243)", async () => {
    routes["GET /management/battles"] = () => ({body: {items: [{...BATTLE, loop: true}]}});
    await control();
    expect(screen.getAllByText(LOOP_NOTE)).toHaveLength(2);
});

test("TASK-268: игроки — доли без незаконченных дней, свой профиль помечается", async () => {
    let own = false;
    routes["GET /management/audience?game=GAME_SPIN_SWORD"] = () => ({body: {
        days: [
            {day: "2026-12-28", newcomers: 2, fought: 1},
            {day: "2026-12-20", newcomers: 4, fought: 3, day1: 1, day7: 1, returned: 2, day1Over: true, day7Over: true},
        ],
        profiles: [{profileId: "p1", nickname: "Лена", firstDay: "2026-12-20", lastDay: "2026-12-28", days: 3, battles: 9, ...(own ? {mark: "PROFILE_MARK_OWN"} : {})}],
    }});
    routes["POST /management/audience/mark"] = ({body}) => { own = body.own; return {body: {}}; };
    await enter();
    fireEvent.click(await screen.findByRole("button", {name: "Игроки"}));

    const cells = (await screen.findAllByRole("row")).slice(1).map(row => within(row).getAllByRole("cell").map(cell => cell.textContent));
    expect(cells).toEqual([
        ["6", "4 (67%)", "1 (25%)", "1 (25%)", "2 (33%)"],
        ["2", "1 (50%)", "ещё рано", "ещё рано", "0 (0%)"],
        ["4", "3 (75%)", "1 (25%)", "1 (25%)", "2 (50%)"],
    ]);

    fireEvent.click(screen.getByRole("button", {name: "Это свой: Лена"}));
    fireEvent.click(await screen.findByRole("button", {name: "Снять пометку: Лена"}));
    await screen.findByRole("button", {name: "Это свой: Лена"});
    expect(sentTo("/management/audience/mark").map(call => call.body)).toEqual([{profileId: "p1", own: true}, {profileId: "p1", own: false}]);
});
