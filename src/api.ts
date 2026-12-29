import type {Settings} from "./settings";

export type Game = "GAME_SPIN_SWORD" | "GAME_DODGEPOINT" | "GAME_SHADOW_COMMANDOS";

/** Нули, false и пустые списки сервер в JSON не присылает. */
export type Battle = {
    battleId: string;
    game?: Game;
    players?: number;
    bots?: number;
    size?: number;
    createdAt?: string;
    private?: boolean;
    training?: boolean;
    noBots?: boolean;
    launched?: boolean;
    loop?: boolean;
    settings?: Settings;
};

export type Launch = {
    game: Game;
    bots?: number;
    size?: number;
    departureThreshold?: number;
    private: boolean;
    loop: boolean;
    settings: Settings;
};

/** Свободные бои (TASK-232): пока включены, бой с местами есть всегда. */
export type FreeLaunch = {
    game: Game;
    noBots: boolean;
    bots?: number;
    size: number;
    departureThreshold?: number;
    randomArena: boolean;
    settings: Settings;
};
export type Kept = {launch: Partial<FreeLaunch>; battleIds?: string[]};

/** Участник идущего боя; вышедших в списке нет. */
export type Participant = {
    profileId: string;
    nickname?: string;
    bot?: boolean;
    active?: boolean;
    lives?: number;
    swords?: number;
    skin?: string;
    immortal?: boolean;
    swordsLocked?: boolean;
    team?: number;
};

/** Чего нет — не меняется. */
export type Control = {immortal?: boolean; addSwords?: number; swordsLocked?: boolean; removeUpgrade?: boolean; team?: number};

/** Для новых боёв; нет числа ботов или мест — настройка сервера. */
export type Defaults = {settings: Settings; bots?: number; size?: number};

/** Набор параметров под именем (TASK-227); хранится на сервере. */
export type Preset = {id: string; name: string; game: Game; data: Defaults};

export type Ban = {profileId: string; nickname?: string; bannedAt?: string};

type Session = {accessToken: string; refreshToken: string};

/** Ответ-отказ сервера; status 0 — сервер недоступен. */
export class ApiError extends Error {
    constructor(readonly status: number, message: string, readonly code?: number | string) {
        super(message);
    }
}

const KEY = "session";

/** Сессия живёт, пока открыта вкладка. */
const session = {
    get: (): Session | null => JSON.parse(sessionStorage.getItem(KEY) ?? "null"),
    set: (value: Session | null) => value ? sessionStorage.setItem(KEY, JSON.stringify(value)) : sessionStorage.removeItem(KEY),
};

let signedOut = () => {};
let refreshing: Promise<boolean> | null = null;

export const onSignedOut = (listener: () => void) => { signedOut = listener; };
export const isSignedIn = () => session.get() !== null;

export function signOut() {
    session.set(null);
    signedOut();
}

async function send(method: string, path: string, body?: unknown, token?: string): Promise<Response> {
    try {
        return await fetch(path, {
            method,
            cache: "no-store",
            // Без этого заголовка gateway помечает JSON как protobuf.
            headers: {"X-Debug-Json": "1", ...(body ? {"Content-Type": "application/json"} : {}), ...(token ? {Authorization: `Bearer ${token}`} : {})},
            body: body ? JSON.stringify(body) : undefined,
        });
    } catch {
        throw new ApiError(0, "Сервер недоступен");
    }
}

const read = async (response: Response) => response.json().catch(() => null);

export async function signIn(login: string, password: string): Promise<void> {
    const response = await send("POST", "/auth/signIn", {login, password});

    if (response.status === 401) {
        throw new ApiError(401, "Неверный логин или пароль, либо вход временно закрыт");
    }

    const body = await read(response);

    if (!response.ok || !body?.session) {
        throw new ApiError(response.status, `Войти не удалось: ошибка ${response.status}`);
    }

    session.set({accessToken: body.session.accessToken, refreshToken: body.session.refreshToken});
}

/** Токен доступа живёт 15 минут. Запросы, получившие 401 одновременно, обновляют его один раз. */
function refresh(): Promise<boolean> {
    refreshing ??= (async () => {
        const response = await send("POST", "/auth/refreshTokens", {token: session.get()?.refreshToken});
        const body = await read(response);

        if (response.status >= 500) {
            throw new ApiError(response.status, `Ошибка сервера ${response.status}`);
        }

        if (!response.ok || !body?.session) {
            return false;
        }

        session.set({accessToken: body.session.accessToken, refreshToken: body.session.refreshToken});

        return true;
    })().finally(() => { refreshing = null; });

    return refreshing;
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const token = session.get()?.accessToken;
    let response = await send(method, path, body, token);

    if (response.status === 401) {
        // Пока запрос шёл, токен мог обновить другой.
        if (session.get()?.accessToken === token && !await refresh()) {
            signOut();
            throw new ApiError(401, "Войдите заново");
        }

        response = await send(method, path, body, session.get()?.accessToken);
    }

    const result = await read(response);

    if (!response.ok) {
        throw new ApiError(response.status, response.status === 403
            ? "Нет прав на это действие"
            : result?.error?.details ?? `Ошибка сервера ${response.status}`, result?.error?.code);
    }

    return result as T;
}

/** Сменить свой пароль (TASK-223): остальные входы закрываются, этот продолжается с новыми токенами. */
export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
    const body = await request<{session: Session}>("POST", "/auth/changePassword", {currentPassword, newPassword}).catch(e => {
        // ACCESS_DENIED из common/error.proto.
        throw e instanceof ApiError && e.code === 2
            ? new ApiError(e.status, "Текущий пароль неверный. После пяти ошибок подряд вход закрывается на 15 минут")
            : e;
    });

    session.set({accessToken: body.session.accessToken, refreshToken: body.session.refreshToken});
}

/** Новые игроки за день (TASK-268); day1Over, day7Over — день закончился, доля окончательная. */
export type AudienceDay = {day: string; newcomers: number; fought: number; day1: number; day7: number; returned: number; day1Over?: boolean; day7Over?: boolean};
export type AudienceProfile = {
    profileId: string; nickname: string; firstDay: string; lastDay: string; days: number; battles: number;
    mark?: "PROFILE_MARK_NONE" | "PROFILE_MARK_OWN" | "PROFILE_MARK_ROBOT";
};
export type Audience = {days: AudienceDay[]; profiles: AudienceProfile[]};

export const api = {
    battles: async () => (await request<{items?: Battle[]}>("GET", "/management/battles")).items ?? [],
    create: async (launch: Launch) => (await request<{battleId: string}>("POST", "/management/battles/create", launch)).battleId,
    stop: async (battleId: string) => (await request<{stopped?: boolean}>("POST", "/management/battles/stop", {battleId})).stopped ?? false,
    participants: async (battleId: string): Promise<{items: Participant[]; teams: number[]}> =>
        ({items: [], teams: [], ...await request<object>("GET", `/management/battles/participants?battleId=${encodeURIComponent(battleId)}`)}),
    control: (battleId: string, profileId: string, control: Control) =>
        request<unknown>("POST", "/management/battles/participant", {battleId, profileId, ...control}),
    changeSettings: (battleId: string, settings: Settings) => request<unknown>("POST", "/management/battles/settings", {battleId, settings}),
    setBots: (battleId: string, count: number) => request<unknown>("POST", "/management/battles/bots", {battleId, count}),
    kick: (battleId: string, profileId: string) => request<unknown>("POST", "/management/battles/kick", {battleId, profileId}),
    bans: async () => (await request<{items?: Ban[]}>("GET", "/management/bans")).items ?? [],
    ban: (profileId: string) => request<unknown>("POST", "/management/bans", {profileId}),
    unban: (profileId: string) => request<unknown>("POST", "/management/bans/remove", {profileId}),
    audience: async (game: Game): Promise<Audience> => {
        const {days = [], profiles = []} = await request<{days?: Array<Partial<AudienceDay>>; profiles?: Array<Partial<AudienceProfile>>}>("GET", `/management/audience?game=${game}`);

        // Нули и пустое в JSON не приходят.
        return {
            days: days.map(day => ({day: "", newcomers: 0, fought: 0, day1: 0, day7: 0, returned: 0, ...day})),
            profiles: profiles.map(profile => ({profileId: "", nickname: "", firstDay: "", lastDay: "", days: 0, battles: 0, ...profile})),
        };
    },
    markProfile: (profileId: string, own: boolean) => request<unknown>("POST", "/management/audience/mark", {profileId, own}),
    kept: async () => (await request<{items?: Kept[]}>("GET", "/management/kept")).items ?? [],
    keep: (launch: FreeLaunch) => request<unknown>("POST", "/management/kept", launch),
    unkeep: (game: Game, noBots: boolean) => request<unknown>("POST", "/management/kept/stop", {game, noBots}),
    defaults: async (game: Game): Promise<Defaults> => {
        const {items = []} = await request<{items?: Array<Partial<Defaults> & {game?: Game}>}>("GET", "/management/defaults");

        // Нулевое значение перечисления (Dodgepoint) в JSON не приходит.
        const {settings = {}, bots, size} = items.find(item => (item.game ?? "GAME_DODGEPOINT") === game) ?? {};

        return {settings, bots, size};
    },
    presets: async (): Promise<Preset[]> => {
        const {items = []} = await request<{items?: Array<{id: string; name: string; data?: Partial<Defaults> & {game?: Game}}>}>("GET", "/management/presets");

        return items.map(({id, name, data: {game = "GAME_DODGEPOINT" as Game, settings = {}, bots, size} = {}}) => ({id, name, game, data: {settings, bots, size}}));
    },
    savePreset: (game: Game, name: string, data: Defaults) => request<unknown>("POST", "/management/presets", {name, data: {game, ...data}}),
    deletePreset: (id: string) => request<unknown>("POST", "/management/presets/remove", {id}),
    pins: async () => (await request<{profileIds?: string[]}>("GET", "/management/pins")).profileIds ?? [],
    setPin: (profileId: string, pinned: boolean) => request<unknown>("POST", "/management/pins", {profileId, pinned}),
    setDefaults: (game: Game, defaults: Defaults) => request<unknown>("POST", "/management/defaults", {game, ...defaults}),
};
