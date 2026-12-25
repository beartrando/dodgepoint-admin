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
    routes = {
        "POST /auth/signIn": ({body}) => body.password === "right password" ? session(1) : {status: 401, body: {error: {}}},
        "GET /management/battles": () => ({body: {items: [BATTLE]}}),
        "POST /management/battles/stop": () => ({body: {stopped: true}}),
        "POST /management/battles/create": () => ({body: {battleId: "b2"}}),
        "GET /management/kept": () => ({body: {}}),
        "POST /management/kept": () => ({body: {battleId: "b3"}}),
        "POST /management/kept/stop": () => ({body: {battleIds: ["b1"]}}),
        "GET /management/defaults": () => ({body: {items: [{}, {game: "GAME_SPIN_SWORD", settings: {startSwords: 7, startLives: 3}}]}}),
        "POST /management/defaults": () => ({body: {}}),
    };
    vi.stubGlobal("fetch", async (path: string, init: RequestInit) => {
        const headers = init.headers as Record<string, string>;
        const call = {method: init.method!, path, body: init.body ? JSON.parse(String(init.body)) : undefined, token: headers.Authorization?.slice(7)};
        calls.push(call);
        const {status = 200, body = {}} = routes[`${init.method} ${path}`]!(call);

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

    const card = (await screen.findByText("Spin Sword Arena")).closest("li")!;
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

test("постоянный бой: включение, отметка в списке, выключение — после подтверждения", async () => {
    await enter();
    fireEvent.click(await screen.findByRole("button", {name: "Новый бой"}));
    fireEvent.click(screen.getByLabelText("Приватный"));
    fireEvent.click(screen.getByLabelText(/^Постоянный/));
    expect(screen.queryByLabelText("Приватный")).toBeNull();
    routes["GET /management/kept"] = () => ({body: {items: [{launch: {game: "GAME_SPIN_SWORD", bots: 10, size: 20}, battleId: "b1"}]}});
    fireEvent.click(screen.getByRole("button", {name: "Включить постоянный бой"}));

    const card = (await screen.findByText(/Постоянный бой включён/)).closest("section")!;
    expect(sentTo("/management/battles/create")).toHaveLength(0);
    expect(sentTo("/management/kept")[0]!.body).toEqual({
        game: "GAME_SPIN_SWORD", private: false, loop: false, bots: 10, size: 20, departureThreshold: 21, settings: {arena: "ARENA_OPEN"},
    });
    expect(screen.getByText(/публичный, постоянный/)).toBeTruthy();

    fireEvent.click(within(card).getByRole("button", {name: "Выключить"}));
    expect(sentTo("/management/kept/stop")).toHaveLength(0);
    fireEvent.click(within(card).getByRole("button", {name: "Да, выключить"}));
    await waitFor(() => expect(sentTo("/management/kept/stop").map(c => c.body)).toEqual([{game: "GAME_SPIN_SWORD"}]));
});

test("значения по умолчанию: «вернуть как было» убирает одно, остальные остаются", async () => {
    await enter();
    fireEvent.click(await screen.findByRole("button", {name: "По умолчанию"}));
    fireEvent.click(await screen.findByRole("button", {name: "Вернуть как было: Мечей на входе"}));
    fireEvent.click(screen.getByRole("button", {name: "Сохранить"}));

    await screen.findByText("Сохранено");
    expect(sentTo("/management/defaults")[0]!.body).toEqual({game: "GAME_SPIN_SWORD", settings: {startLives: 3}});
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
    const settings = {startSwords: 0, swordsOnly: false, speed: 0.1, bonusWeights: [{kind: "BONUS_HEART", weight: 0}]};

    expect(toSettings(toValues(settings))).toEqual(settings);
    expect(toValues({bonusWeights: [{kind: "BONUS_HEART"}]})).toEqual({BONUS_HEART: "0"});
    expect(() => toSettings({startSwords: "1001"})).toThrow("от 0 до 1000");
    expect(() => toSettings({startSwords: "1.5"})).toThrow("целое");
    expect(() => toSettings({speed: "abc"})).toThrow("Скорость боя");
});
